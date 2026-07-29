/**
 * @file StuckDetector.js
 * @description Детектор застревания агента при навигации
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('./PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {Object} StuckDetectorOptions
 * @property {number} [checkIntervalMs=2000]
 * @property {number} [stuckThresholdMs=5000]
 */

export class StuckDetector {
  /**
   * @param {Bot} bot 
   * @param {PathfinderAdapter} adapter 
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   * @param {StuckDetectorOptions} [options] 
   */
  constructor(bot, adapter, eventBus = undefined, logger = undefined, options = {}) {
    this.bot = bot;
    this.adapter = adapter;
    this.eventBus = eventBus;
    this.logger = logger;
    this.checkIntervalMs = options.checkIntervalMs || 2000;
    this.stuckThresholdMs = options.stuckThresholdMs || 5000;

    /** @type {NodeJS.Timeout | null} */
    this.timer = null;
    this.lastPosition = null;
    this.lastMovedAt = Date.now();
  }


  /**
   * Запускает фоновый мониторинг
   */
  start() {
    this.stop();
    this.lastMovedAt = Date.now();
    this.lastPosition = this.bot.entity ? this.bot.entity.position.clone() : null;

    this.timer = setInterval(() => {
      if (!this.adapter.isNavigating || !this.bot.entity) return;

      const currentPos = this.bot.entity.position;
      if (this.lastPosition) {
        const dist = currentPos.distanceTo(this.lastPosition);
        if (dist > 0.5) {
          this.lastMovedAt = Date.now();
          this.lastPosition = currentPos.clone();
          return;
        }
      } else {
        this.lastPosition = currentPos.clone();
      }

      const stuckDuration = Date.now() - this.lastMovedAt;
      if (stuckDuration >= this.stuckThresholdMs) {
        if (this.logger) {
          this.logger.warn(`StuckDetector: Bot stuck for ${stuckDuration}ms. Cancelling navigation.`);
        }
        this.adapter.stop();
        if (this.eventBus) {
          this.eventBus.emitEvent('navigation.stuck', { position: currentPos, stuckDuration });
        }
        this.lastMovedAt = Date.now();
      }
    }, this.checkIntervalMs);
  }

  /**
   * Останавливает мониторинг
   */
  stop() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
