/**
 * @file HealthMonitor.js
 * @description Watchdog-монитор с защитой от ложных срабатываний
 * Отслеживает реальную активность, а не просто время
 */

import { TIMEOUTS } from '../config/constants.js';

/**
 * @typedef {import('./ShutdownManager.js').ShutdownManager} ShutdownManager
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('./EventBus.js').EventBus} EventBus
 */

export class HealthMonitor {
  /**
   * @param {ShutdownManager} shutdownManager
   * @param {Logger} logger
   * @param {EventBus} [eventBus]
   * @param {{ maxInactivityMs?: number, checkIntervalMs?: number, idleThresholdMs?: number }} [options]
   */
  constructor(shutdownManager, logger, eventBus = undefined, options = {}) {
    this.shutdownManager = shutdownManager;
    this.logger = logger;
    this.eventBus = eventBus;

    // Настройки с защитой от ложных срабатываний
    this.maxInactivityMs = options.maxInactivityMs ?? TIMEOUTS.HEALTH_MONITOR_MAX_INACTIVITY_MS ?? 120000;
    this.checkIntervalMs = options.checkIntervalMs ?? TIMEOUTS.HEALTH_MONITOR_CHECK_INTERVAL_MS ?? 10000;
    this.idleThresholdMs = options.idleThresholdMs ?? 60000;

    this.lastProgressAt = Date.now();
    this.lastActivityAt = Date.now();
    this.isIdle = false;
    this.consecutiveFailures = 0;
    this.maxConsecutiveFailures = 3;

    /** @type {NodeJS.Timeout | null} */
    this._timer = null;
    this._isRunning = false;

    this._metrics = {
      touches: 0,
      idlePeriods: 0,
      lastResetAt: Date.now()
    };
  }

  /**
   * Обновляет отметку активного прогресса
   */
  touch() {
    const now = Date.now();
    this.lastProgressAt = now;
    this.lastActivityAt = now;
    this.isIdle = false;
    this.consecutiveFailures = 0;
    this._metrics.touches++;
  }

  /**
   * Отметка любой активности
   */
  heartbeat() {
    this.lastActivityAt = Date.now();
  }

  /**
   * Запуск мониторинга
   */
  start() {
    if (this._isRunning) return;
    this._isRunning = true;
    this.touch();

    this._timer = setInterval(() => this._check(), this.checkIntervalMs);
    this._timer.unref?.();

    this.logger?.info('[HealthMonitor] Started', {
      maxInactivityMs: this.maxInactivityMs,
      checkIntervalMs: this.checkIntervalMs
    });
  }

  /**
   * Остановка мониторинга
   */
  stop() {
    this._isRunning = false;
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this.logger?.info('[HealthMonitor] Stopped');
  }

  /**
   * Проверка состояния
   * @private
   */
  _check() {
    if (!this._isRunning) return;

    const now = Date.now();
    const timeSinceProgress = now - this.lastProgressAt;
    const timeSinceActivity = now - this.lastActivityAt;

    // Определяем idle-режим
    if (timeSinceActivity > this.idleThresholdMs && !this.isIdle) {
      this.isIdle = true;
      this._metrics.idlePeriods++;
      this.logger?.debug('[HealthMonitor] Entering idle mode');
    }

    // В idle-режиме не считаем отсутствие прогресса ошибкой
    if (this.isIdle) {
      this.heartbeat();
      return;
    }

    // Проверка на реальное зависание
    if (timeSinceProgress > this.maxInactivityMs) {
      this.consecutiveFailures++;
      
      this.logger?.warn(`[HealthMonitor] Inactivity detected (${Math.round(timeSinceProgress/1000)}s), failure ${this.consecutiveFailures}/${this.maxConsecutiveFailures}`);

      if (this.consecutiveFailures >= this.maxConsecutiveFailures) {
        this.logger?.error('[HealthMonitor] Max consecutive failures reached. Escalating restart...');
        this._escalate();
      }
    } else {
      this.consecutiveFailures = 0;
    }
  }

  /**
   * Эскалация — graceful restart
   * @private
   */
  async _escalate() {
    this.stop();
    
    try {
      await this.shutdownManager.gracefulExit(1, 'health_monitor_timeout');
    } catch (err) {
      this.logger?.fatal('[HealthMonitor] Failed to graceful exit', { error: err.message });
      process.exit(1);
    }
  }

  /**
   * Получение метрик
   * @returns {Object}
   */
  getMetrics() {
    return {
      ...this._metrics,
      isIdle: this.isIdle,
      isRunning: this._isRunning,
      lastProgressAgo: Date.now() - this.lastProgressAt,
      lastActivityAgo: Date.now() - this.lastActivityAt,
      consecutiveFailures: this.consecutiveFailures
    };
  }
}
