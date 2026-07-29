/**
 * @file HarvestEngine.js
 * @description Движок сбора зрелого урожая
 */

/**
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('prismarine-block').Block} Block
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class HarvestEngine {
  /**
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(actuator, navigation, logger = undefined) {
    this.actuator = actuator;
    this.navigation = navigation;
    this.logger = logger;
  }

  /**
   * Сбор блока урожая
   * @param {Block} cropBlock 
   */
  async harvestBlock(cropBlock) {
    if (!cropBlock) return;
    const pos = cropBlock.position;

    if (this.logger) {
      this.logger.info(`HarvestEngine: Harvesting ${cropBlock.name} at (${pos.x}, ${pos.y}, ${pos.z})`);
    }

    await this.navigation.gotoNear(pos.x, pos.y, pos.z, 1);
    await this.actuator.dig(cropBlock);
  }
}
