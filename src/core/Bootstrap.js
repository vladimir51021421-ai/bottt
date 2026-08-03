/**
 * @file Bootstrap.js
 * @description Enterprise-grade Bootstrap с ServiceRegistry и Graceful Shutdown
 */

import { ConfigLoader } from '../config/ConfigLoader.js';
import { Logger } from '../logger/Logger.js';
import { EventBus } from './EventBus.js';
import { ServiceRegistry } from './ServiceRegistry.js';
import { Lifecycle, LIFECYCLE_STATES } from './Lifecycle.js';
import { ShutdownManager } from './ShutdownManager.js';
import { HealthMonitor } from './HealthMonitor.js';
import { BotClient } from '../bot/Client.js';
import { BotEvents } from '../bot/Events.js';
import { ReconnectStrategy } from '../bot/Reconnect.js';
import { EVENTS } from '../config/constants.js';
import { BotCore } from './BotCore.js';

export class Bootstrap {
  /**
   * Инициализация инфраструктурных сервисов
   * @private
   */
  static _buildContainer() {
    const registry = new ServiceRegistry();

    // 1. Конфигурация
    const config = new ConfigLoader().load();
    registry.register('config', config, { priority: 0 });

    // 2. Логгер
    const logger = new Logger(config.logger);
    registry.register('logger', logger, { priority: 1 });

    // 3. EventBus
    const eventBus = new EventBus(logger.child('EventBus'));
    registry.register('eventBus', eventBus, { priority: 2 });

    // 4. Lifecycle
    const lifecycle = new Lifecycle(eventBus, logger.child('Lifecycle'));
    registry.register('lifecycle', lifecycle, { priority: 3 });

    // 5. ShutdownManager
    const shutdownManager = new ShutdownManager(eventBus, logger.child('ShutdownManager'));
    shutdownManager.setupSignalHandlers();
    registry.register('shutdownManager', shutdownManager, { priority: 4 });

    // 6. HealthMonitor
    const healthMonitor = new HealthMonitor(
      shutdownManager, 
      logger.child('HealthMonitor'),
      eventBus,
      config.health
    );
    registry.register('healthMonitor', healthMonitor, { priority: 5 });

    // 7. BotClient
    const botClient = new BotClient(config.bot, logger.child('BotClient'), eventBus);
    registry.register('botClient', botClient, { priority: 10 });

    // 8. ReconnectStrategy
    const reconnectStrategy = new ReconnectStrategy(shutdownManager, logger.child('Reconnect'), botClient);
    registry.register('reconnectStrategy', reconnectStrategy, { priority: 11 });

    return registry;
  }

  /**
   * Запуск приложения
   */
  static async start() {
    const registry = Bootstrap._buildContainer();
    
    const logger = registry.get('logger');
    const eventBus = registry.get('eventBus');
    const lifecycle = registry.get('lifecycle');
    const shutdownManager = registry.get('shutdownManager');
    const healthMonitor = registry.get('healthMonitor');
    const botClient = registry.get('botClient');
    const reconnectStrategy = registry.get('reconnectStrategy');
    const config = registry.get('config');

    // Подписка healthMonitor на события прогресса
    const progressEvents = [
      'plan:start', 'plan:step', 'plan:complete',
      'agent:goal_selected', 'agent:tick',
      EVENTS.BOT_SPAWN, EVENTS.BOT_RESPAWN
    ];
    
    for (const event of progressEvents) {
      eventBus.onEvent(event, () => healthMonitor.touch());
    }

    // Heartbeat на любое событие бота
    eventBus.onEvent(EVENTS.BOT_LOGIN, () => healthMonitor.heartbeat());

    // Регистрация shutdown handlers
    shutdownManager.registerHandler(async () => {
      logger.info('[Bootstrap] Shutting down services...');
      healthMonitor.stop();
      botClient.disconnect();
    }, { name: 'core_shutdown', priority: 10 });

    // Обработка дисконнектов
    eventBus.onEvent(EVENTS.BOT_KICKED, (data) => {
      reconnectStrategy.handleDisconnect(`kicked: ${data?.reason}`);
    });
    
    eventBus.onEvent(EVENTS.BOT_DISCONNECT, (data) => {
      reconnectStrategy.handleDisconnect(`disconnect: ${data?.reason}`);
    });

    // Переходы состояния
    lifecycle.transitionTo(LIFECYCLE_STATES.INIT);
    lifecycle.transitionTo(LIFECYCLE_STATES.CONNECTING);

    try {
      // Подключение бота
      const bot = await botClient.connect();
      registry.register('bot', bot, { priority: 20 });

      // Привязка событий бота
      const botEvents = new BotEvents(bot, eventBus, logger.child('BotEvents'));
      botEvents.bind();
      registry.register('botEvents', botEvents, { priority: 21 });

      // Создание BotCore
      const botCore = new BotCore(bot, registry);
      registry.register('botCore', botCore, { priority: 30 });
      
      // Запуск BotCore
      botCore.start();

      // Shutdown handler для BotCore
      shutdownManager.registerHandler(async () => {
        botCore.stop();
      }, { name: 'botcore_shutdown', priority: 20 });

      // Запуск HealthMonitor
      healthMonitor.start();

      // Финальные переходы
      lifecycle.transitionTo(LIFECYCLE_STATES.READY);
      lifecycle.transitionTo(LIFECYCLE_STATES.RUNNING);

      eventBus.emitEvent(EVENTS.APP_READY);
      logger.info('🌾 Digital Farmer started and running.');

      return registry;
      
    } catch (err) {
      logger.fatal('Failed during bootstrap startup', { error: err.message, stack: err.stack });
      lifecycle.transitionTo(LIFECYCLE_STATES.ERROR);
      await shutdownManager.gracefulExit(1, 'bootstrap_failure');
    }
  }
}
