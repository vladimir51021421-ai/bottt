/**
 * @file MultiBotLauncher.js
 * @description Запуск и координация нескольких ботов через SwarmCoordinator
 * Реализует паттерн Factory + Coordinator для multi-bot архитектуры
 */

import { SwarmCoordinator } from './SwarmCoordinator.js';
import { BotClient } from '../bot/Client.js';
import { BotEvents } from '../bot/Events.js';
import { BotCore } from '../core/BotCore.js';
import { EventBus } from '../core/EventBus.js';
import { EVENTS } from '../config/constants.js';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/ServiceRegistry.js').ServiceRegistry} ServiceRegistry
 */

/**
 * @typedef {Object} BotInstanceConfig
 * @property {string} username
 * @property {string} host
 * @property {number} port
 * @property {string} [auth]
 * @property {string} [version]
 * @property {'miner' | 'builder' | 'fighter' | 'farmer' | 'scout'} [role]
 */

/**
 * @typedef {Object} ManagedBot
 * @property {string} id
 * @property {string} username
 * @property {any} bot
 * @property {BotCore} botCore
 * @property {EventBus} eventBus
 * @property {'connecting' | 'online' | 'offline' | 'error'} status
 */

export class MultiBotLauncher {
  /**
   * @param {Logger} logger
   * @param {ServiceRegistry} registry
   * @param {Object} [options]
   * @param {number} [options.maxBots]
   * @param {number} [options.spawnDelayMs]
   */
  constructor(logger, registry, options = {}) {
    this.logger = logger.child('MultiBotLauncher');
    this.registry = registry;
    this.maxBots = options.maxBots ?? 5;
    this.spawnDelayMs = options.spawnDelayMs ?? 5000;

    /** @type {Map<string, ManagedBot>} */
    this.bots = new Map();

    this.swarmCoordinator = new SwarmCoordinator(
      this.logger.child('Swarm'),
      registry.get('eventBus'),
      { checkInterval: 5000, heartbeatTimeout: 15000 }
    );

    this._isRunning = false;
    this._botCounter = 0;
  }

  /**
   * Запуск multi-bot системы
   * @param {BotInstanceConfig[]} botConfigs
   * @returns {Promise<void>}
   */
  async launch(botConfigs) {
    if (this._isRunning) {
      this.logger.warn('[MultiBot] Already running');
      return;
    }

    this._isRunning = true;
    const configs = botConfigs.slice(0, this.maxBots);

    this.logger.info(`[MultiBot] Launching ${configs.length} bots...`);

    for (const config of configs) {
      try {
        await this._spawnBot(config);
        // Задержка между спавнами для избежания flood
        await this._delay(this.spawnDelayMs);
      } catch (err) {
        this.logger.error(`[MultiBot] Failed to spawn bot ${config.username}`, {
          error: err.message
        });
      }
    }

    this.swarmCoordinator.startMonitoring();
    this.logger.info(`[MultiBot] ${this.bots.size} bots online, swarm active`);
  }

  /**
   * Спавн одного бота
   * @param {BotInstanceConfig} config
   * @returns {Promise<ManagedBot>}
   * @private
   */
  async _spawnBot(config) {
    const botId = `bot_${++this._botCounter}_${config.username}`;
    const botEventBus = new EventBus(this.logger.child(`EventBus:${config.username}`));

    this.logger.info(`[MultiBot] Spawning ${config.username}...`);

    // Создаём BotClient
    const botClient = new BotClient(
      {
        username: config.username,
        host: config.host,
        port: config.port,
        auth: config.auth || 'offline',
        version: config.version || false
      },
      this.logger.child(`Client:${config.username}`),
      botEventBus
    );

    const managedBot = /** @type {ManagedBot} */ ({
      id: botId,
      username: config.username,
      bot: null,
      botCore: null,
      eventBus: botEventBus,
      status: 'connecting'
    });

    this.bots.set(botId, managedBot);

    try {
      const bot = await botClient.connect();
      managedBot.bot = bot;
      managedBot.status = 'online';

      // Привязка событий
      const botEvents = new BotEvents(bot, botEventBus, this.logger.child(`Events:${config.username}`));
      botEvents.bind();

      // Создаём BotCore для этого бота
      const botRegistry = this._createBotRegistry(bot, botEventBus);
      const botCore = new BotCore(bot, botRegistry);
      managedBot.botCore = botCore;
      botCore.start();

      // Регистрация в Swarm
      this.swarmCoordinator.registerBot(botId, config.username, bot, config.role || 'scout');
      this.swarmCoordinator.bindSwarmChat(bot, botId);

      // Heartbeat
      this._startHeartbeat(botId, bot);

      // Обработка отключения
      botEventBus.onEvent(EVENTS.BOT_DISCONNECT, () => {
        managedBot.status = 'offline';
        this.swarmCoordinator.unregisterBot(botId);
      });

      botEventBus.onEvent(EVENTS.BOT_KICKED, (data) => {
        managedBot.status = 'error';
        this.logger.warn(`[MultiBot] ${config.username} kicked: ${data?.reason}`);
        this.swarmCoordinator.unregisterBot(botId);
      });

      this.logger.info(`[MultiBot] ${config.username} online [${botId}]`);
      return managedBot;

    } catch (err) {
      managedBot.status = 'error';
      this.bots.delete(botId);
      throw err;
    }
  }

  /**
   * Создание изолированного registry для бота
   * @param {any} bot
   * @param {EventBus} eventBus
   * @returns {ServiceRegistry}
   * @private
   */
  _createBotRegistry(bot, eventBus) {
    // Клонируем базовый registry с переопределением bot-specific сервисов
    const { ServiceRegistry } = this.registry.get('serviceRegistryConstructor') || {};
    
    // Используем родительский registry как базу
    const botRegistry = Object.create(Object.getPrototypeOf(this.registry));
    botRegistry._services = new Map(this.registry._services);
    botRegistry._services.set('bot', { name: 'bot', instance: bot, priority: 20 });
    botRegistry._services.set('eventBus', { name: 'eventBus', instance: eventBus, priority: 2 });
    
    return botRegistry;
  }

  /**
   * Heartbeat для бота
   * @param {string} botId
   * @param {any} bot
   * @private
   */
  _startHeartbeat(botId, bot) {
    const interval = setInterval(() => {
      if (bot?.entity) {
        this.swarmCoordinator.receiveHeartbeat(botId);
      }
    }, 5000);
    
    if (typeof interval.unref === 'function') interval.unref();
  }

  /**
   * Назначение задачи конкретному боту
   * @param {string} botId
   * @param {string} task
   */
  assignTask(botId, task) {
    this.swarmCoordinator.assignTask(botId, task);
  }

  /**
   * Broadcast команда всем ботам
   * @param {string} command
   */
  broadcastCommand(command) {
    for (const managed of this.bots.values()) {
      if (managed.bot && managed.status === 'online') {
        try {
          managed.bot.chat(command);
        } catch (err) {
          this.logger.warn(`[MultiBot] Broadcast to ${managed.username} failed`, {
            error: err.message
          });
        }
      }
    }
  }

  /**
   * Статус всех ботов
   * @returns {Object}
   */
  getStatus() {
    const swarmStatus = this.swarmCoordinator.getSwarmStatus();
    return {
      totalBots: this.bots.size,
      onlineBots: Array.from(this.bots.values()).filter(b => b.status === 'online').length,
      swarm: swarmStatus,
      bots: Array.from(this.bots.values()).map(b => ({
        id: b.id,
        username: b.username,
        status: b.status
      }))
    };
  }

  /**
   * Graceful shutdown всех ботов
   * @returns {Promise<void>}
   */
  async shutdown() {
    this.logger.info('[MultiBot] Shutting down all bots...');
    this._isRunning = false;
    this.swarmCoordinator.stopMonitoring();

    const shutdownPromises = [];
    for (const managed of this.bots.values()) {
      shutdownPromises.push(
        (async () => {
          try {
            if (managed.botCore) managed.botCore.stop();
            if (managed.bot) managed.bot.quit();
          } catch (err) {
            this.logger.warn(`[MultiBot] Error stopping ${managed.username}`, {
              error: err.message
            });
          }
        })()
      );
    }

    await Promise.allSettled(shutdownPromises);
    this.bots.clear();
    this.logger.info('[MultiBot] All bots stopped');
  }

  /**
   * @param {number} ms
   * @returns {Promise<void>}
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}