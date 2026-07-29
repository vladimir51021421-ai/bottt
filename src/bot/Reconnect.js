/**
 * @file Reconnect.js
 * @description Стратегия переподключения: сохранить память и перезапустить процесс (Exit Code 1)
 */

/**
 * @typedef {import('../core/ShutdownManager.js').ShutdownManager} ShutdownManager
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ReconnectStrategy {
  /**
   * @param {ShutdownManager} shutdownManager 
   * @param {Logger} logger 
   */
  constructor(shutdownManager, logger) {
    this.shutdownManager = shutdownManager;
    this.logger = logger;
  }

  /**
   * Вызывается при дисконнекте/кике
   * @param {string} reason 
   */
  handleDisconnect(reason) {
    this.logger.warn(`Disconnect detected (${reason}). Requesting restart...`);
    this.shutdownManager.gracefulExit(1, `reconnect:${reason}`);
  }
}

