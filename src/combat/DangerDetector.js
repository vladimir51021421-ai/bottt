/**
 * @file DangerDetector.js
 * @description Детектор опасности в окружающей среде (враждебные мобы, лава, падения)
 */

import { EntityTracker } from '../perception/EntityTracker.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class DangerDetector {
  /**
   * @param {Bot} bot 
   * @param {Logger} [logger] 
   */
  constructor(bot, logger = undefined) {
    this.bot = bot;
    this.logger = logger;
    this.entityTracker = new EntityTracker(bot);
  }

  /**
   * Возвращает нормализованный уровень опасности (от 0.0 до 1.0)
   * @returns {number}
   */
  getDangerLevel() {
    if (!this.bot || !this.bot.entity) return 0;

    const hostiles = this.entityTracker.getHostileEntities(12);
    if (hostiles.length === 0) return 0;

    const myPos = this.bot.entity.position;
    let minDistance = 999;
    for (const mob of hostiles) {
      const dist = myPos.distanceTo(mob.position);
      if (dist < minDistance) {
        minDistance = dist;
      }
    }

    if (minDistance <= 4) return 1.0;
    if (minDistance <= 8) return 0.7;
    return 0.3;
  }
}
