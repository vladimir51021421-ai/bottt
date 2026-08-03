/**
 * @file ShutdownManager.js
 * @description Enterprise-grade Graceful Shutdown с таймаутами и приоритетами
 */

import { EVENTS } from '../config/constants.js';

/**
 * @typedef {import('./EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

/**
 * @typedef {Object} ShutdownHandler
 * @property {string} name
 * @property {() => (Promise<void> | void)} handler
 * @property {number} priority — меньше = раньше выполняется
 * @property {number} timeoutMs
 */

export class ShutdownManager {
  /**
   * @param {EventBus} [eventBus]
   * @param {Logger} [logger]
   */
  constructor(eventBus, logger) {
    this.eventBus = eventBus;
    this.logger = logger;
    /** @type {ShutdownHandler[]} */
    this._handlers = [];
    this._isShuttingDown = false;
    this._shutdownPromise = null;
    this._defaultTimeoutMs = 10000;
  }

  /**
   * Регистрирует обработчик завершения
   * @param {() => (Promise<void> | void)} handler
   * @param {{ name?: string, priority?: number, timeoutMs?: number }} [options]
   */
  registerHandler(handler, options = {}) {
    this._handlers.push({
      name: options.name || `handler_${this._handlers.length}`,
      handler,
      priority: options.priority ?? 100,
      timeoutMs: options.timeoutMs ?? this._defaultTimeoutMs
    });
  }

  /**
   * Инициализирует слушатели системных сигналов
   */
  setupSignalHandlers() {
    process.on('SIGINT', () => this.gracefulExit(0, 'SIGINT'));
    process.on('SIGTERM', () => this.gracefulExit(0, 'SIGTERM'));

    process.on('uncaughtException', (error) => {
      this.logger?.fatal('Uncaught exception detected', { 
        error: error.message, 
        stack: error.stack 
      });
      this.gracefulExit(1, 'uncaughtException');
    });

    process.on('unhandledRejection', (reason, promise) => {
      this.logger?.fatal('Unhandled promise rejection detected', { 
        reason: String(reason),
        stack: reason instanceof Error ? reason.stack : undefined
      });
      this.gracefulExit(1, 'unhandledRejection');
    });
  }

  /**
   * Запускает корректный выгрузочный цикл
   * @param {number} code
   * @param {string} reason
   * @returns {Promise<void>}
   */
  async gracefulExit(code = 0, reason = 'manual') {
    // Защита от повторного вызова
    if (this._isShuttingDown) {
      return this._shutdownPromise;
    }
    
    this._isShuttingDown = true;
    this._shutdownPromise = this._performShutdown(code, reason);
    
    return this._shutdownPromise;
  }

  /**
   * Выполняет shutdown
   * @param {number} code
   * @param {string} reason
   * @private
   */
  async _performShutdown(code, reason) {
    this.logger?.info(`Initiating graceful shutdown (reason: ${reason}, code: ${code})...`);

    // Эмитим событие начала shutdown
    if (this.eventBus) {
      try {
        this.eventBus.emitEvent(EVENTS.APP_SHUTDOWN, { reason, code });
      } catch (err) {
        this.logger?.warn('Error emitting shutdown event', { error: err.message });
      }
    }

    // Сортируем обработчики по приоритету
    const sortedHandlers = [...this._handlers].sort((a, b) => a.priority - b.priority);

    // Выполняем обработчики с таймаутами
    for (const { name, handler, timeoutMs } of sortedHandlers) {
      try {
        this.logger?.debug(`Executing shutdown handler: ${name}`);
        
        await Promise.race([
          handler(),
          this._createTimeout(timeoutMs, name)
        ]);
        
        this.logger?.debug(`Shutdown handler '${name}' completed`);
      } catch (err) {
        this.logger?.error(`Shutdown handler '${name}' failed`, { 
          error: err.message 
        });
      }
    }

    this.logger?.info('Graceful shutdown completed.');
    
    // Даём время на flush логов
    await this._delay(100);
    
    process.exit(code);
  }

  /**
   * Создаёт promise с таймаутом
   * @param {number} ms
   * @param {string} handlerName
   * @returns {Promise<never>}
   * @private
   */
  _createTimeout(ms, handlerName) {
    return new Promise((_, reject) => {
      setTimeout(() => {
        reject(new Error(`Shutdown handler '${handlerName}' timed out after ${ms}ms`));
      }, ms);
    });
  }

  /**
   * @param {number} ms
   * @returns {Promise<void>}
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Проверка состояния
   * @returns {boolean}
   */
  isShuttingDown() {
    return this._isShuttingDown;
  }
}
