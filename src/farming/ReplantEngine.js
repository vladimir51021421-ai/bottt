/**
 * @file ReplantEngine.js
 * @description Движок автоматической посадки семян на грядку после сбора урожая
 */

import vec3Pkg from 'vec3';
import { CropRegistry } from './CropRegistry.js';

const Vec3 = /** @type {any} */ (vec3Pkg);

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('vec3').Vec3} Vec3
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ReplantEngine {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, actuator, navigation, logger = undefined) {
    this.bot = bot;
    this.actuator = actuator;
    this.navigation = navigation;
    this.logger = logger;
    this.cropRegistry = new CropRegistry();
  }

  /**
   * Посадка семян на указанную позицию грядки
   * @param {Vec3} position 
   * @param {string} cropName 
   */
  async replant(position, cropName) {
    const seedName = this.cropRegistry.getSeedName(cropName);
    if (!seedName) return false;

    const seedItem = this.bot.inventory.items().find(item => item.name === seedName);
    if (!seedItem) {
      if (this.logger) {
        this.logger.warn(`ReplantEngine: No seeds [${seedName}] found in inventory`);
      }
      return false;
    }

    const farmlandPos = position.offset(0, -1, 0);
    const farmlandBlock = this.bot.blockAt(farmlandPos);
    if (!farmlandBlock || (farmlandBlock.name !== 'farmland' && farmlandBlock.name !== 'soul_sand')) {
      return false;
    }

    await this.actuator.equip(seedItem, 'hand');
    await this.actuator.placeBlock(farmlandBlock, new Vec3(0, 1, 0));

    if (this.logger) {
      this.logger.info(`ReplantEngine: Replanted ${cropName} seeds at (${position.x}, ${position.y}, ${position.z})`);
    }
    return true;
  }
}
