/**
 * @file Client.js
 * @description Создание экземпляра mineflayer бота с защитой от race conditions
 */

import mineflayer from 'mineflayer';
import pathfinderPkg from 'mineflayer-pathfinder';
import { TIMEOUTS } from '../config/constants.js';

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
    this._isConnecting = false;
    this._connectionPromise = null;
    this._reconnectAttempts = 0;
    this._maxReconnectAttempts = TIMEOUTS.RECONNECT_MAX_ATTEMPTS || 10;
    this._reconnectTimer = null;
    this._isShuttingDown = false;
  }

  /**
   * Подключение к серверу Minecraft
   * Защищено от race conditions — только одно подключение одновременно
   * @returns {Promise<Bot>}
   */
  async connect() {
    // Защита от параллельных подключений
    if (this._isConnecting && this._connectionPromise) {
      this.logger?.debug('[BotClient] Connection already in progress, waiting...');
      return this._connectionPromise;
    }

    if (this.isConnected && this.bot) {
      this.logger?.debug('[BotClient] Already connected');
      return this.bot;
    }

    this._isConnecting = true;
    this._connectionPromise = this._doConnect();
    
    try {
      const bot = await this._connectionPromise;
      this._reconnectAttempts = 0;
      return bot;
    } finally {
      this._isConnecting = false;
      this._connectionPromise = null;
    }
  }

  /**
   * Внутренний метод подключения
   * @returns {Promise<Bot>}
   * @private
   */
  _doConnect() {
    return new Promise((resolve, reject) => {
      const timeoutMs = TIMEOUTS.CONNECTION_TIMEOUT_MS || 30000;
      let timeoutId = null;
      let resolved = false;

      const cleanup = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
      };

      try {
        const botOptions = {
          username: this.config.username,
          host: this.config.host,
          port: this.config.port,
          auth: /** @type {any} */ (this.config.auth || 'offline'),
          version: /** @type {any} */ (this.config.version ?? false),
          hideErrors: false
        };

        this.logger?.info(`[BotClient] Connecting to ${botOptions.host}:${botOptions.port}...`);
        
        // Очищаем старый инстанс если есть
        if (this.bot) {
          try {
            this.bot.quit();
          } catch (e) {
            // Игнорируем ошибки при закрытии старого соединения
          }
          this.bot = null;
        }

        this.bot = mineflayer.createBot(botOptions);
        this.bot.loadPlugin(pathfinder);

        // Таймаут подключения
        timeoutId = setTimeout(() => {
          if (!resolved) {
            resolved = true;
            cleanup();
            const err = new Error(`Connection timeout (${timeoutMs}ms)`);
            this.logger?.error('[BotClient] ' + err.message);
            this._cleanupBot();
            reject(err);
          }
        }, timeoutMs);

        // Успешный спавн
        this.bot.once('spawn', () => {
          if (resolved) return;
          resolved = true;
          cleanup();
          
          this.isConnected = true;
          this.logger?.info(`[BotClient] Bot spawned as ${this.bot.username}`);
          
          // Обработчик отключения — НЕ создаём здесь reconnect
          // Это делает ReconnectStrategy через EventBus
          this.bot.once('end', (reason) => {
            this.isConnected = false;
            this.logger?.warn(`[BotClient] Connection ended: ${reason}`);
            // НЕ вызываем connect() здесь — это делает ReconnectStrategy
          });

          resolve(this.bot);
        });

        // Ошибка подключения
        this.bot.once('error', (err) => {
          if (resolved) return;
          resolved = true;
          cleanup();
          
          this.logger?.error('[BotClient] Connection error', { error: err.message });
          this._cleanupBot();
          reject(err);
        });

      } catch (error) {
        resolved = true;
        cleanup();
        this.logger?.error('[BotClient] Failed to create bot instance', { 
          error: error.message 
        });
        reject(error);
      }
    });
  }

  /**
   * Очистка ресурсов бота
   * @private
   */
  _cleanupBot() {
    if (this.bot) {
      try {
        this.bot.removeAllListeners();
        this.bot.quit();
      } catch (e) {
        // Игнорируем
      }
      this.bot = null;
    }
    this.isConnected = false;
  }

  /**
   * Попытка переподключения с exponential backoff
   * @returns {Promise<Bot|null>}
   */
  async reconnect() {
    if (this._isShuttingDown) {
      this.logger?.info('[BotClient] Shutdown in progress, skipping reconnect');
      return null;
    }

    if (this._reconnectAttempts >= this._maxReconnectAttempts) {
      this.logger?.error('[BotClient] Max reconnect attempts reached');
      return null;
    }

    this._reconnectAttempts++;
    const delay = Math.min(
      (TIMEOUTS.RECONNECT_BASE_DELAY_MS || 5000) * Math.pow(2, this._reconnectAttempts - 1),
      TIMEOUTS.RECONNECT_MAX_DELAY_MS || 60000
    );

    this.logger?.info(`[BotClient] Reconnecting in ${delay}ms (attempt ${this._reconnectAttempts}/${this._maxReconnectAttempts})...`);

    return new Promise((resolve) => {
      this._reconnectTimer = setTimeout(async () => {
        try {
          const bot = await this.connect();
          resolve(bot);
        } catch (err) {
          this.logger?.error('[BotClient] Reconnect failed', { error: err.message });
          resolve(null);
        }
      }, delay);
    });
  }

  /**
   * Закрытие соединения
   */
  disconnect() {
    this._isShuttingDown = true;
    
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }

    if (this.bot) {
      this.logger?.info('[BotClient] Disconnecting bot...');
      try {
        this.bot.quit();
      } catch (e) {
        // Игнорируем ошибки при отключении
      }
      this.bot = null;
    }
    
    this.isConnected = false;
    this._isConnecting = false;
  }

  /**
   * @returns {Bot | null}
   */
  getBot() {
    return this.bot;
  }

  /**
   * Сброс счётчика переподключений
   */
  resetReconnectAttempts() {
    this._reconnectAttempts = 0;
  }
}
