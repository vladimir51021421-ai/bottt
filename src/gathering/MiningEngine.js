/**
 * @file MiningEngine.js
 * @description Движок подземной добычи руды (vein mining, safe digging, факелы)
 */

import { THRESHOLDS } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class MiningEngine {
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
  }

  /**
   * Проверка безопасности копки блока
   * @param {import('vec3').Vec3} pos 
   * @returns {boolean}
   */
  isSafeToDig(pos) {
    if (!this.bot) return true;

    // Проверка блока сверху на сыпучий гравий/песок/лаву
    const above = this.bot.blockAt(pos.offset(0, 1, 0));
    if (above && (above.name === 'lava' || above.name === 'flowing_lava' || above.name === 'water' || above.name === 'gravel' || above.name === 'sand')) {
      return false;
    }

    // Проверка блока снизу на лаву или пропасть
    const below = this.bot.blockAt(pos.offset(0, -1, 0));
    if (below && (below.name === 'lava' || below.name === 'flowing_lava')) {
      return false;
    }

    return true;
  }

  /**
   * Докопка всей жилы руды (Vein Mining Flood Fill BFS)
   * @param {import('prismarine-block').Block} startOre 
   */
  async digVein(startOre) {
    if (!this.bot || !startOre) return;

    const oreName = startOre.name;
    const queue = [startOre];
    const visited = new Set();
    visited.add(`${startOre.position.x},${startOre.position.y},${startOre.position.z}`);

    if (this.logger) {
      this.logger.info(`Starting vein mining for ${oreName} at ${startOre.position}`);
    }

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;

      if (!this.isSafeToDig(current.position)) {
        if (this.logger) {
          this.logger.warn(`Unsafe block detected at ${current.position}, skipping dig.`);
        }
        continue;
      }

      await this.navigation.goTo(current.position);
      await this.actuator.dig(current);
      await this.placeTorchIfDark(current.position);

      // Проверка 6 смежных блоков
      const offsets = [
        { x: 1, y: 0, z: 0 }, { x: -1, y: 0, z: 0 },
        { x: 0, y: 1, z: 0 }, { x: 0, y: -1, z: 0 },
        { x: 0, y: 0, z: 1 }, { x: 0, y: 0, z: -1 }
      ];

      for (const off of offsets) {
        const neighborPos = current.position.offset(off.x, off.y, off.z);
        const key = `${neighborPos.x},${neighborPos.y},${neighborPos.z}`;

        if (!visited.has(key)) {
          visited.add(key);
          const neighbor = this.bot.blockAt(neighborPos);
          if (neighbor && neighbor.name === oreName) {
            queue.push(neighbor);
          }
        }
      }
    }
  }

  /**
   * Установка факела в темноте
   * @param {import('vec3').Vec3} pos 
   */
  async placeTorchIfDark(pos) {
    if (!this.bot) return;
    const block = this.bot.blockAt(pos);
    if (!block || (block.light !== undefined && block.light > 7)) return;

    const torch = this.bot.inventory.items().find(i => i.name === 'torch');
    if (!torch) return;

    const solidBelow = this.bot.blockAt(pos.offset(0, -1, 0));
    if (solidBelow && solidBelow.name !== 'air' && solidBelow.name !== 'lava') {
      await this.actuator.equip(torch, 'hand');
      await this.actuator.placeBlock(solidBelow, /** @type {any} */ ({ x: 0, y: 1, z: 0 }));
    }
  }
}
