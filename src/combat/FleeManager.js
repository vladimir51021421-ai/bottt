/**
 * @file FleeManager.js
 * @description Управление убеганием/отступлением агента при опасности
 */

import vec3Pkg from 'vec3';

const Vec3 = /** @type {any} */ (vec3Pkg);

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class FleeManager {
  /**
   * @param {Bot} bot 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, navigation, logger = undefined) {
    this.bot = bot;
    this.navigation = navigation;
    this.logger = logger;
  }

  /**
   * Запускает отступление в противоположную от угрозы сторону
   * @param {Vec3} threatPosition 
   * @param {number} [fleeDistance=16] 
   */
  async fleeFrom(threatPosition, fleeDistance = 16) {
    if (!this.bot || !this.bot.entity) return;

    const myPos = this.bot.entity.position;
    const direction = myPos.minus(threatPosition).normalize();
    const targetPos = myPos.plus(direction.scaled(fleeDistance));

    if (this.logger) {
      this.logger.warn(`FleeManager: Escaping threat to (${targetPos.x.toFixed(1)}, ${targetPos.y.toFixed(1)}, ${targetPos.z.toFixed(1)})`);
    }

    await this.navigation.gotoXZ(targetPos.x, targetPos.z, 2);
  }
}
