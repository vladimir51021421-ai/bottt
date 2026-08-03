/**
 * @file Reconnect.js
 * @description Стратегия переподключения с exponential backoff и защитой от зомби
 */

import { TIMEOUTS } from '../config/constants.js';

/**
 * @typedef {import('../core/ShutdownManager.js').ShutdownManager} ShutdownManager
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('./Client.js').BotClient} BotClient
 */

export class ReconnectStrategy {
  /**
   * @param {ShutdownManager} shutdownManager
   * @param {Logger} logger
   * @param {BotClient} [botClient]
   */
  constructor(shutdownManager, logger, botClient = null) {
    this.shutdownManager = shutdownManager;
    this.logger = logger;
    this.botClient = botClient;
    
    this._isReconnecting = false;
    this._reconnectAttempts = 0;
    this._maxAttempts = TIMEOUTS.RECONNECT_MAX_ATTEMPTS || 10;
    this._baseDelayMs = TIMEOUTS.RECONNECT_BASE_DELAY_MS || 5000;
    this._maxDelayMs = TIMEOUTS.RECONNECT_MAX_DELAY_MS || 60000;
    this._reconnectTimer = null;
  }

  /**
   * Устанавливает BotClient для переподключения
   * @param {BotClient} client
   */
  setBotClient(client) {
    this.botClient = client;
  }

  /**
   * Вызывается при дисконнекте/кике
   * @param {string} reason 
   */
  async handleDisconnect(reason) {
    if (this._isReconnecting) {
      this.logger?.debug('[Reconnect] Already reconnecting, skipping...');
      return;
    }

    if (this.shutdownManager.isShuttingDown()) {
      this.logger?.info('[Reconnect] Shutdown in progress, not reconnecting');
      return;
    }

    this.logger?.warn(`[Reconnect] Disconnect detected: ${reason}`);
    
    // Если есть BotClient — пытаемся переподключиться
    if (this.botClient) {
      await this._attemptReconnect();
    } else {
      // Иначе — graceful restart процесса
      this.logger?.warn('[Reconnect] No BotClient available, requesting restart...');
      await this.shutdownManager.gracefulExit(1, `reconnect:${reason}`);
    }
  }

  /**
   * Попытка переподключения с exponential backoff
   * @private
   */
  async _attemptReconnect() {
    if (this._isReconnecting) return;
    this._isReconnecting = true;

    while (this._reconnectAttempts < this._maxAttempts) {
      if (this.shutdownManager.isShuttingDown()) {
        this._isReconnecting = false;
        return;
      }

      this._reconnectAttempts++;
      const delay = Math.min(
        this._baseDelayMs * Math.pow(2, this._reconnectAttempts - 1),
        this._maxDelayMs
      );

      this.logger?.info(`[Reconnect] Attempt ${this._reconnectAttempts}/${this._maxAttempts} in ${delay}ms...`);

      await this._delay(delay);

      try {
        const bot = await this.botClient.connect();
        if (bot) {
          this.logger?.info('[Reconnect] Successfully reconnected!');
          this._reconnectAttempts = 0;
          this._isReconnecting = false;
          return;
        }
      } catch (err) {
        this.logger?.error(`[Reconnect] Attempt ${this._reconnectAttempts} failed`, { 
          error: err.message 
        });
      }
    }

    // Все попытки исчерпаны
    this.logger?.error('[Reconnect] Max attempts reached, requesting restart...');
    this._isReconnecting = false;
    await this.shutdownManager.gracefulExit(1, 'reconnect_max_attempts');
  }

  /**
   * Отмена переподключения
   */
  cancel() {
    if (this._reconnectTimer) {
      clearTimeout(this._reconnectTimer);
      this._reconnectTimer = null;
    }
    this._isReconnecting = false;
    this._reconnectAttempts = 0;
  }

  /**
   * @param {number} ms
   * @returns {Promise<void>}
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => {
      this._reconnectTimer = setTimeout(resolve, ms);
    });
  }

  /**
   * Статус
   * @returns {Object}
   */
  getStatus() {
    return {
      isReconnecting: this._isReconnecting,
      attempts: this._reconnectAttempts,
      maxAttempts: this._maxAttempts
    };
  }
}
