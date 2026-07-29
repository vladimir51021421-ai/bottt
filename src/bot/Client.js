/**
 * @file Client.js
 * @description Создание экземпляра mineflayer бота и управление его онлайн-статусом
 */

import mineflayer from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';

const { pathfinder } = pathfinderPkg;

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('mineflayer').BotOptions} BotOptions
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class BotClient {
  /**
   * @param {BotOptions} config 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(config, logger, eventBus) {
    this.config = config;
    this.logger = logger;
    this.eventBus = eventBus;
    /** @type {Bot | null} */
    this.bot = null;
    this.isConnected = false;
  }

  /**
   * Подключение к серверу Minecraft
   * @returns {Promise<Bot>}
   */
  async connect() {
    return new Promise((resolve, reject) => {
      try {
        const botOptions = {
          username: this.config.username,
          host: this.config.host,
          port: this.config.port,
          auth: /** @type {any} */ (this.config.auth || 'offline'),
          version: this.config.version ?? false
        };

        this.logger.info(`Connecting bot to ${botOptions.host}:${botOptions.port}...`);
        this.bot = mineflayer.createBot(botOptions);

        this.bot.loadPlugin(pathfinder);

        const connectionTimeout = setTimeout(() => {
          if (!this.isConnected) {
            const err = new Error('Connection timeout (30000ms)');
            this.logger.error(err.message);
            reject(err);
          }
        }, 30000);

        this.bot.once('spawn', () => {
          clearTimeout(connectionTimeout);
          this.isConnected = true;
          if (this.bot) {
            this.logger.info(`Bot spawned successfully as ${this.bot.username}`);
            resolve(this.bot);
          }
        });

        this.bot.once('error', (err) => {
          clearTimeout(connectionTimeout);
          this.logger.error('Mineflayer connection error', { error: err.message });
          reject(err);
        });
      } catch (error) {
        const errObj = /** @type {Error} */ (error);
        this.logger.error('Failed to create mineflayer instance', { error: errObj.message });
        reject(error);
      }
    });
  }

  /**
   * Закрытие соединения
   */
  disconnect() {
    if (this.bot) {
      this.logger.info('Disconnecting bot...');
      this.bot.quit();
      this.bot = null;
      this.isConnected = false;
    }
  }

  /**
   * @returns {Bot | null}
   */
  getBot() {
    return this.bot;
  }
}

