/**
 * @file TrapDetector.js
 * @description Распознавание ловушек (TNT, лава, обсидиан)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Типы ловушек
 */
const TRAP_TYPES = Object.freeze({
  TNT: 'tnt',
  LAVA: 'lava',
  OBSIDIAN_CAGE: 'obsidian_cage',
  PITFALL: 'pitfall',
  PRESSURE_PLATE: 'pressure_plate',
  TRIPWIRE: 'tripwire',
  DISPENSER: 'dispenser'
});

/**
 * Опасные блоки и их типы ловушек
 */
const DANGEROUS_BLOCKS = Object.freeze({
  tnt: TRAP_TYPES.TNT,
  lava: TRAP_TYPES.LAVA,
  obsidian: TRAP_TYPES.OBSIDIAN_CAGE,
  stone_pressure_plate: TRAP_TYPES.PRESSURE_PLATE,
  oak_pressure_plate: TRAP_TYPES.PRESSURE_PLATE,
  tripwire: TRAP_TYPES.TRIPWIRE,
  tripwire_hook: TRAP_TYPES.TRIPWIRE,
  dispenser: TRAP_TYPES.DISPENSER
});

export class TrapDetector {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.scanRadius]
   * @param {number} [options.scanInterval]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.scanRadius = options.scanRadius || 10;
    this.scanInterval = options.scanInterval || 2000;

    this._isScanning = false;
    this._scanTimer = null;
    this._detectedTraps = new Map();
  }

  /**
   * Запуск сканирования
   */
  start() {
    if (this._isScanning) return;
    this._isScanning = true;

    this.logger?.info('[TrapDetector] Started');

    this._scanTimer = setInterval(() => {
      this._scanForTraps();
    }, this.scanInterval);
  }

  /**
   * Остановка
   */
  stop() {
    this._isScanning = false;
    if (this._scanTimer) {
      clearInterval(this._scanTimer);
      this._scanTimer = null;
    }
  }

  /**
   * Сканирование на ловушки
   * @private
   */
  _scanForTraps() {
    const pos = this.bot.entity?.position;
    if (!pos) return;

    const traps = [];

    for (let dx = -this.scanRadius; dx <= this.scanRadius; dx++) {
      for (let dy = -5; dy <= 5; dy++) {
        for (let dz = -this.scanRadius; dz <= this.scanRadius; dz++) {
          const blockPos = pos.offset(dx, dy, dz);
          const block = this.bot.blockAt(blockPos);
          
          if (!block) continue;

          const trapType = DANGEROUS_BLOCKS[block.name];
          if (trapType) {
            const trap = {
              type: trapType,
              position: { x: blockPos.x, y: blockPos.y, z: blockPos.z },
              block: block.name,
              distance: Math.sqrt(dx*dx + dy*dy + dz*dz).toFixed(1)
            };
            
            const key = `${blockPos.x},${blockPos.y},${blockPos.z}`;
            if (!this._detectedTraps.has(key)) {
              this._detectedTraps.set(key, trap);
              traps.push(trap);
            }
          }
        }
      }
    }

    // Проверка на обсидиановую клетку
    const obsidianCage = this._detectObsidianCage(pos);
    if (obsidianCage) {
      traps.push(obsidianCage);
    }

    // Проверка на яму
    const pitfall = this._detectPitfall(pos);
    if (pitfall) {
      traps.push(pitfall);
    }

    // Эмитим события для новых ловушек
    for (const trap of traps) {
      this.logger?.warn(`[TrapDetector] ${trap.type} detected at ${trap.position.x},${trap.position.y},${trap.position.z}`);
      this.eventBus?.emitEvent('trap:detected', trap);
    }
  }

  /**
   * Обнаружение обсидиановой клетки
   * @param {Object} pos
   * @returns {Object|null}
   * @private
   */
  _detectObsidianCage(pos) {
    // Проверяем, окружены ли мы обсидианом
    let obsidianCount = 0;
    const checkRadius = 2;

    for (let dx = -checkRadius; dx <= checkRadius; dx++) {
      for (let dy = 0; dy <= 3; dy++) {
        for (let dz = -checkRadius; dz <= checkRadius; dz++) {
          if (dx === 0 && dz === 0) continue;
          
          const block = this.bot.blockAt(pos.offset(dx, dy, dz));
          if (block?.name === 'obsidian') {
            obsidianCount++;
          }
        }
      }
    }

    // Если много обсидиана вокруг — возможно клетка
    if (obsidianCount > 10) {
      return {
        type: TRAP_TYPES.OBSIDIAN_CAGE,
        position: { x: pos.x, y: pos.y, z: pos.z },
        block: 'obsidian',
        distance: '0'
      };
    }

    return null;
  }

  /**
   * Обнаружение ямы
   * @param {Object} pos
   * @returns {Object|null}
   * @private
   */
  _detectPitfall(pos) {
    // Проверяем, есть ли под нами глубокая яма
    let airCount = 0;
    
    for (let dy = -1; dy >= -10; dy--) {
      const block = this.bot.blockAt(pos.offset(0, dy, 0));
      if (block?.name === 'air' || block?.name === 'cave_air') {
        airCount++;
      } else {
        break;
      }
    }

    // Если под нами больше 5 блоков воздуха — яма
    if (airCount > 5) {
      return {
        type: TRAP_TYPES.PITFALL,
        position: { x: pos.x, y: pos.y - airCount, z: pos.z },
        block: 'air',
        distance: airCount.toString()
      };
    }

    return null;
  }

  /**
   * Проверка, безопасна ли позиция
   * @param {Object} position
   * @returns {{ safe: boolean, threats: Array }}
   */
  isPositionSafe(position) {
    const threats = [];

    for (let dx = -3; dx <= 3; dx++) {
      for (let dy = -2; dy <= 2; dy++) {
        for (let dz = -3; dz <= 3; dz++) {
          const block = this.bot.blockAt(position.offset(dx, dy, dz));
          
          if (block && DANGEROUS_BLOCKS[block.name]) {
            threats.push({
              type: DANGEROUS_BLOCKS[block.name],
              block: block.name,
              offset: { x: dx, y: dy, z: dz }
            });
          }
        }
      }
    }

    return {
      safe: threats.length === 0,
      threats
    };
  }

  /**
   * Получение всех обнаруженных ловушек
   * @returns {Array}
   */
  getDetectedTraps() {
    return Array.from(this._detectedTraps.values());
  }

  /**
   * Очистка истории ловушек
   */
  clearTraps() {
    this._detectedTraps.clear();
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    const traps = Array.from(this._detectedTraps.values());
    const byType = {};
    
    for (const trap of traps) {
      byType[trap.type] = (byType[trap.type] || 0) + 1;
    }

    return {
      totalTraps: traps.length,
      byType,
      isScanning: this._isScanning
    };
  }
}