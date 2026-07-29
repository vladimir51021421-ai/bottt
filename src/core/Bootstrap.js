/**
 * @file Bootstrap.js
 * @description Создание зависимостей в строгом порядке и запуск приложения
 */

import { ConfigLoader } from '../config/ConfigLoader.js';
import { Logger } from '../logger/Logger.js';
import { EventBus } from './EventBus.js';
import { DependencyContainer } from './DependencyContainer.js';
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
    const container = new DependencyContainer();

    const config = new ConfigLoader().load();
    container.register('config', config);

    const logger = new Logger(config.logger);
    container.register('logger', logger);

    const eventBus = new EventBus(logger.child('EventBus'));
    container.register('eventBus', eventBus);

    const lifecycle = new Lifecycle(eventBus, logger.child('Lifecycle'));
    container.register('lifecycle', lifecycle);

    const shutdownManager = new ShutdownManager(eventBus, logger.child('ShutdownManager'));
    shutdownManager.setupSignalHandlers();
    container.register('shutdownManager', shutdownManager);

    const healthMonitor = new HealthMonitor(shutdownManager, logger.child('HealthMonitor'));
    container.register('healthMonitor', healthMonitor);

    const botClient = new BotClient(config.bot, logger.child('BotClient'), eventBus);
    container.register('botClient', botClient);

    const reconnectStrategy = new ReconnectStrategy(shutdownManager, logger.child('Reconnect'));
    container.register('reconnectStrategy', reconnectStrategy);

    return container;
  }

  static async start() {
    const container = Bootstrap._buildContainer();
    /** @type {Logger} */
    const logger = container.get('logger');
    /** @type {EventBus} */
    const eventBus = container.get('eventBus');
    /** @type {Lifecycle} */
    const lifecycle = container.get('lifecycle');
    /** @type {ShutdownManager} */
    const shutdownManager = container.get('shutdownManager');
    /** @type {HealthMonitor} */
    const healthMonitor = container.get('healthMonitor');
    /** @type {BotClient} */
    const botClient = container.get('botClient');
    /** @type {ReconnectStrategy} */
    const reconnectStrategy = container.get('reconnectStrategy');

    shutdownManager.registerHandler(() => {
      healthMonitor.stop();
      botClient.disconnect();
    });

    eventBus.onEvent(EVENTS.BOT_KICKED, (data) => reconnectStrategy.handleDisconnect(`kicked: ${data?.reason}`));
    eventBus.onEvent(EVENTS.BOT_DISCONNECT, (data) => reconnectStrategy.handleDisconnect(`disconnect: ${data?.reason}`));

    lifecycle.transitionTo(LIFECYCLE_STATES.INIT);
    lifecycle.transitionTo(LIFECYCLE_STATES.CONNECTING);

    try {
      const bot = await botClient.connect();
      container.register('bot', bot);

      new BotEvents(bot, eventBus, logger.child('BotEvents')).bind();

      const botCore = new BotCore(bot, container);
      container.register('botCore', botCore);
      botCore.start();

      shutdownManager.registerHandler(() => {
        botCore.stop();
      });

      healthMonitor.start();
      lifecycle.transitionTo(LIFECYCLE_STATES.READY);
      lifecycle.transitionTo(LIFECYCLE_STATES.RUNNING);

      eventBus.emitEvent(EVENTS.APP_READY);
      logger.info('Digital Farmer started and running.');

      return container;
    } catch (err) {
      const errObj = /** @type {Error} */ (err);
      logger.fatal('Failed during bootstrap startup', { error: errObj.message });
      lifecycle.transitionTo(LIFECYCLE_STATES.ERROR);
      await shutdownManager.gracefulExit(1, 'bootstrap_failure');
    }
  }
}



