/**
 * @file ShutdownManager.js
 * @description Безопасное и корректное завершение процесса (Graceful Shutdown)
 */

import { EVENTS } from '../config/constants.js';

/**
 * @typedef {import('./EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ShutdownManager {
  /**
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   */
  constructor(eventBus, logger) {
    this.eventBus = eventBus;
    this.logger = logger;
    /** @type {Array<() => (Promise<void> | void)>} */
    this.handlers = [];
    this.isShuttingDown = false;
  }

  /**
   * Регистрирует коллбэк, вызываемый при завершении работы
   * @param {() => (Promise<void> | void)} handler 
   */
  registerHandler(handler) {
    this.handlers.push(handler);
  }

  /**
   * Инициализирует слушатели системных сигналов
   */
  setupSignalHandlers() {
    process.on('SIGINT', () => this.gracefulExit(0, 'SIGINT'));
    process.on('SIGTERM', () => this.gracefulExit(0, 'SIGTERM'));

    process.on('uncaughtException', (error) => {
      if (this.logger) {
        this.logger.fatal('Uncaught exception detected', { error: error.message, stack: error.stack });
      }
      this.gracefulExit(1, 'uncaughtException');
    });

    process.on('unhandledRejection', (reason) => {
      if (this.logger) {
        this.logger.fatal('Unhandled promise rejection detected', { reason: String(reason) });
      }
      this.gracefulExit(1, 'unhandledRejection');
    });
  }

  /**
   * Запускает корректный выгрузочный цикл
   * @param {number} code 
   * @param {string} reason 
   */
  async gracefulExit(code = 0, reason = 'manual') {
    if (this.isShuttingDown) return;
    this.isShuttingDown = true;

    if (this.logger) {
      this.logger.info(`Shutting down application (reason: ${reason}, code: ${code})...`);
    }

    if (this.eventBus) {
      this.eventBus.emitEvent(EVENTS.APP_SHUTDOWN, { reason, code });
    }

    for (const handler of this.handlers) {
      try {
        await handler();
      } catch (err) {
        const errObj = /** @type {Error} */ (err);
        if (this.logger) {
          this.logger.error('Error during shutdown handler execution', { error: errObj.message });
        }
      }
    }

    if (this.logger) {
      this.logger.info('Graceful shutdown completed.');
    }
    process.exit(code);
  }
}

