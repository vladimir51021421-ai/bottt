/**
 * @file MemoryManager.js
 * @description Менеджер оперативной и долговременной памяти агента
 */

import { SQLiteMemoryStorage } from './SQLiteMemoryStorage.js';

/**
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class MemoryManager {
  /**
   * @param {SQLiteMemoryStorage|import('./MemoryStorage.js').MemoryStorage} [storage] 
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   */
  constructor(storage = undefined, eventBus = undefined, logger = undefined) {
    this.storage = storage || new SQLiteMemoryStorage('./data', logger);
    this.eventBus = eventBus;
    this.logger = logger;

    this.data = {
      stats: { harvestedTotal: 0, replantedTotal: 0 },
      chests: {},
      fields: {}
    };

    this.loadAll();
  }

  /**
   * Загрузка памяти с диска
   */
  loadAll() {
    const loaded = this.storage.load('bot_memory', null);
    if (loaded) {
      this.data = { ...this.data, ...loaded };
      if (this.logger) {
        this.logger.info('MemoryManager: Memory loaded from disk.');
      }
    }
  }

  /**
   * Сохранение памяти на диск
   */
  saveAll() {
    this.storage.save('bot_memory', this.data);
    if (this.eventBus) {
      this.eventBus.emitEvent('memory.saved', { timestamp: Date.now() });
    }
  }

  /**
   * Инкремент статистики урожая
   * @param {number} [count=1] 
   */
  addHarvestCount(count = 1) {
    this.data.stats.harvestedTotal += count;
  }
}

