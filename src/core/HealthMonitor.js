/**
 * @file HealthMonitor.js
 * @description Watchdog-монитор активности агента по метке времени lastProgressAt
 */

import { TIMEOUTS } from '../config/constants.js';

/**
 * @typedef {import('./ShutdownManager.js').ShutdownManager} ShutdownManager
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class HealthMonitor {
  /**
   * @param {ShutdownManager} shutdownManager 
   * @param {Logger} logger 
   */
  constructor(shutdownManager, logger) {
    this.shutdownManager = shutdownManager;
    this.logger = logger;
    this.lastProgressAt = Date.now();
    /** @type {NodeJS.Timeout | null} */
    this.timer = null;
    this.maxInactivityMs = TIMEOUTS.HEALTH_MONITOR_MAX_INACTIVITY_MS;
  }

  /**
   * Обновляет отметку активного прогресса
   */
  touch() {
    this.lastProgressAt = Date.now();
  }

  /**
   * Запускает периодическую проверку зависания
   */
  start() {
    this.touch();
    this.timer = setInterval(() => {
      const inactivity = Date.now() - this.lastProgressAt;
      if (inactivity > this.maxInactivityMs) {
        this.logger.error(`[HealthMonitor] Inactivity timeout (${inactivity}ms > ${this.maxInactivityMs}ms). Escalating restart...`);
        this.stop();
        this.shutdownManager.gracefulExit(1, 'health_monitor_timeout');
      }
    }, TIMEOUTS.HEALTH_MONITOR_CHECK_INTERVAL_MS);
  }

  /**
   * Останавливает проверку
   */
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

