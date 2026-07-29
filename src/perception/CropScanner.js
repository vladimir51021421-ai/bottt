/**
 * @file CropScanner.js
 * @description Сканер сельскохозяйственных культур с определением зрелости
 */

import { CROP_CONFIG } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('prismarine-block').Block} Block
 */

export class CropScanner {
  /**
   * @param {Bot} bot 
   */
  constructor(bot) {
    this.bot = bot;
    this.cropNames = ['wheat', 'carrots', 'potatoes', 'beetroots', 'nether_wart'];
  }

  /**
   * Сканирует область в радиусе на наличие грядок
   * @param {number} [radius=32] 
   * @returns {{ mature: Block[], growing: Block[] }}
   */
  scan(radius = CROP_CONFIG.SEARCH_RADIUS) {
    if (!this.bot || !this.bot.registry) {
      return { mature: [], growing: [] };
    }

    const cropIds = this.cropNames
      .map(name => this.bot.registry.blocksByName[name]?.id)
      .filter((id) => id !== undefined);

    if (cropIds.length === 0) return { mature: [], growing: [] };

    const positions = this.bot.findBlocks({
      matching: cropIds,
      maxDistance: radius,
      count: 100
    });

    /** @type {Block[]} */
    const mature = [];
    /** @type {Block[]} */
    const growing = [];

    for (const pos of positions) {
      const block = this.bot.blockAt(pos);
      if (!block) continue;

      if (this.isMature(block)) {
        mature.push(block);
      } else {
        growing.push(block);
      }
    }

    return { mature, growing };
  }

  /**
   * Проверяет зрелость блока культуры
   * @param {Block} block 
   * @returns {boolean}
   */
  isMature(block) {
    if (!block) return false;
    const maxAge = block.name === 'beetroots' || block.name === 'nether_wart' ? 3 : 7;

    // Сначала метаданные
    if (block.metadata >= maxAge) return true;

    // Свойства состояния блоков
    const blockAny = /** @type {any} */ (block);
    if (blockAny._properties && blockAny._properties.age !== undefined) {
      return parseInt(String(blockAny._properties.age), 10) >= maxAge;
    }

    return false;
  }
}
