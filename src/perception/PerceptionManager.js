/**
 * @file PerceptionManager.js
 * @description Агрегатор систем восприятия окружающего мира
 */

import { CropScanner } from './CropScanner.js';
import { ChestIndexer } from './ChestIndexer.js';
import { EntityTracker } from './EntityTracker.js';
import { SpatialGrid } from './SpatialGrid.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class PerceptionManager {
  /**
   * @param {Bot} bot 
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   */
  constructor(bot, eventBus = undefined, logger = undefined) {
    this.bot = bot;
    this.eventBus = eventBus;
    this.logger = logger;

    this.cropScanner = new CropScanner(bot);
    this.chestIndexer = new ChestIndexer();
    this.entityTracker = new EntityTracker(bot);
    this.spatialGrid = new SpatialGrid(16);
  }

  /**
   * Полное обновление картины мира
   */
  update() {
    const crops = this.cropScanner.scan(32);
    const hostiles = this.entityTracker.getHostileEntities(16);
    const droppedItems = this.entityTracker.getDroppedItems(16);

    if (this.eventBus) {
      if (crops.mature.length > 0) {
        this.eventBus.emitEvent('perception.crops_scanned', { count: crops.mature.length });
      }
      if (hostiles.length > 0) {
        this.eventBus.emitEvent('danger.detected', { hostiles });
      }
    }

    return { crops, hostiles, droppedItems };
  }
}
