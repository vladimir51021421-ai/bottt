/**
 * @file FarmingService.js
 * @description Высокоуровневый сервис полного цикла фермерства (сканирование, сбор, пересадка)
 */

import { HarvestEngine } from './HarvestEngine.js';
import { ReplantEngine } from './ReplantEngine.js';
import { FarmFieldManager } from './FarmFieldManager.js';
import { CropScanner } from '../perception/CropScanner.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class FarmingService {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, actuator, navigation, logger = undefined) {
    this.bot = bot;
    this.harvestEngine = new HarvestEngine(actuator, navigation, logger);
    this.replantEngine = new ReplantEngine(bot, actuator, navigation, logger);
    this.fieldManager = new FarmFieldManager();
    this.cropScanner = new CropScanner(bot);
    this.logger = logger;
  }

  /**
   * Запуск одного полноциклового прохода по обработке урожая
   * @param {number} [radius=32] 
   */
  async processCycle(radius = 32) {
    const { mature } = this.cropScanner.scan(radius);
    if (this.logger) {
      this.logger.info(`FarmingService: Found ${mature.length} mature crops to harvest.`);
    }

    let processedCount = 0;
    for (const cropBlock of mature) {
      try {
        const cropName = cropBlock.name;
        const pos = cropBlock.position;

        await this.harvestEngine.harvestBlock(cropBlock);
        await this.replantEngine.replant(pos, cropName);

        processedCount++;
      } catch (err) {
        const error = /** @type {Error} */ (err);
        if (this.logger) {
          this.logger.error(`FarmingService: Error processing crop`, { error: error.message });
        }
      }
    }

    return processedCount;
  }
}
