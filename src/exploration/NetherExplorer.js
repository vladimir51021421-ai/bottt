/**
 * @file NetherExplorer.js
 * @description Автоматическое исследование Незера с поиском крепостей
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('vec3').Vec3} Vec3
 */

/**
 * Опасные блоки в Незере
 */
const DANGEROUS_BLOCKS = new Set([
  'lava', 'fire', 'soul_fire', 'magma_block', 'lava_cauldron'
]);

/**
 * Ценные блоки для сбора
 */
const VALUABLE_BLOCKS = new Set([
  'ancient_debris', 'nether_quartz_ore', 'nether_gold_ore',
  'glowstone', 'nether_wart', 'shroomlight'
]);

export class NetherExplorer {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.explorationRadius]
   * @param {number} [options.maxLavaDistance]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.explorationRadius = options.explorationRadius || 128;
    this.maxLavaDistance = options.maxLavaDistance || 3;

    this._isExploring = false;
    this._visitedChunks = new Set();
    this._foundStructures = [];
    this._collectedResources = new Map();
  }

  /**
   * Проверка, находимся ли в Незере
   * @returns {boolean}
   */
  isInNether() {
    const dimension = this.bot.game?.dimension;
    return dimension === 'the_nether' || dimension === 'minecraft:the_nether';
  }

  /**
   * Начать исследование Незера
   * @returns {Promise<Object>}
   */
  async explore() {
    if (this._isExploring) {
      return { status: 'already_exploring' };
    }

    if (!this.isInNether()) {
      this.logger?.warn('[Nether] Not in Nether dimension');
      return { status: 'wrong_dimension' };
    }

    this._isExploring = true;
    this.logger?.info('[Nether] Starting exploration...');
    this.eventBus?.emitEvent('nether:exploration_started', {});

    const results = {
      chunksExplored: 0,
      structuresFound: [],
      resourcesCollected: {},
      fortresses: []
    };

    try {
      const startPos = this.bot.entity?.position?.floored();
      if (!startPos) throw new Error('No position');

      // Спиральное исследование
      const directions = [
        { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }, { x: 0, z: -1 }
      ];

      let currentPos = startPos.clone();
      let dirIndex = 0;
      let stepsInDir = 1;
      let stepsTaken = 0;
      let turns = 0;

      for (let i = 0; i < 100 && this._isExploring; i++) {
        // Проверяем текущий чанк
        const chunkKey = `${Math.floor(currentPos.x / 16)},${Math.floor(currentPos.z / 16)}`;
        
        if (!this._visitedChunks.has(chunkKey)) {
          this._visitedChunks.add(chunkKey);
          results.chunksExplored++;

          // Сканируем на структуры
          const structures = await this._scanForStructures(currentPos);
          results.structuresFound.push(...structures);

          // Ищем крепости
          const fortress = await this._findFortress(currentPos);
          if (fortress) {
            results.fortresses.push(fortress);
            this.eventBus?.emitEvent('nether:fortress_found', fortress);
          }

          // Собираем ресурсы
          const resources = await this._collectNearbyResources(currentPos);
          for (const [name, count] of Object.entries(resources)) {
            results.resourcesCollected[name] = (results.resourcesCollected[name] || 0) + count;
          }
        }

        // Двигаемся по спирали
        const dir = directions[dirIndex];
        currentPos = currentPos.offset(dir.x * 16, 0, dir.z * 16);
        stepsTaken++;

        if (stepsTaken >= stepsInDir) {
          stepsTaken = 0;
          dirIndex = (dirIndex + 1) % 4;
          turns++;
          if (turns % 2 === 0) stepsInDir++;
        }

        // Навигация к следующей точке
        await this._navigateToSafe(currentPos);
      }

      this.logger?.info(`[Nether] Exploration complete: ${results.chunksExplored} chunks`);
      this.eventBus?.emitEvent('nether:exploration_completed', results);

      return { status: 'completed', ...results };

    } catch (err) {
      this.logger?.error('[Nether] Exploration failed', { error: err.message });
      return { status: 'error', error: err.message };
    } finally {
      this._isExploring = false;
    }
  }

  /**
   * Сканирование на структуры
   * @param {Vec3} center
   * @returns {Promise<Array>}
   * @private
   */
  async _scanForStructures(center) {
    const structures = [];
    const scanRadius = 32;

    for (let dx = -scanRadius; dx <= scanRadius; dx += 8) {
      for (let dz = -scanRadius; dz <= scanRadius; dz += 8) {
        for (let dy = -16; dy <= 16; dy += 4) {
          const pos = center.offset(dx, dy, dz);
          const block = this.bot.blockAt(pos);
          
          if (!block) continue;

          // Признаки крепости
          if (block.name === 'nether_bricks' || block.name === 'nether_brick_fence') {
            structures.push({
              type: 'fortress_indicator',
              position: { x: pos.x, y: pos.y, z: pos.z },
              block: block.name
            });
          }

          // Бастион
          if (block.name === 'blackstone' || block.name === 'polished_blackstone_bricks') {
            structures.push({
              type: 'bastion_indicator',
              position: { x: pos.x, y: pos.y, z: pos.z },
              block: block.name
            });
          }
        }
      }
    }

    return structures;
  }

  /**
   * Поиск крепости Незера
   * @param {Vec3} center
   * @returns {Promise<Object|null>}
   * @private
   */
  async _findFortress(center) {
    // Ищем характерные блоки крепости
    const fortressBlocks = ['nether_bricks', 'nether_brick_stairs', 'nether_brick_fence'];
    
    for (let dx = -48; dx <= 48; dx += 4) {
      for (let dz = -48; dz <= 48; dz += 4) {
        for (let dy = -8; dy <= 32; dy += 4) {
          const pos = center.offset(dx, dy, dz);
          const block = this.bot.blockAt(pos);
          
          if (block && fortressBlocks.includes(block.name)) {
            return {
              type: 'nether_fortress',
              center: { x: pos.x, y: pos.y, z: pos.z },
              discoveredAt: Date.now()
            };
          }
        }
      }
    }
    return null;
  }

  /**
   * Сбор ближайших ресурсов
   * @param {Vec3} center
   * @returns {Promise<Object>}
   * @private
   */
  async _collectNearbyResources(center) {
    const collected = {};
    const collectRadius = 16;

    for (let dx = -collectRadius; dx <= collectRadius; dx += 2) {
      for (let dz = -collectRadius; dz <= collectRadius; dz += 2) {
        for (let dy = -8; dy <= 8; dy += 2) {
          const pos = center.offset(dx, dy, dz);
          const block = this.bot.blockAt(pos);
          
          if (block && VALUABLE_BLOCKS.has(block.name)) {
            // Проверяем безопасность
            if (this._isSafeToApproach(pos)) {
              collected[block.name] = (collected[block.name] || 0) + 1;
            }
          }
        }
      }
    }

    return collected;
  }

  /**
   * Проверка безопасности подхода
   * @param {Vec3} pos
   * @returns {boolean}
   * @private
   */
  _isSafeToApproach(pos) {
    // Проверяем лаву рядом
    for (let dx = -this.maxLavaDistance; dx <= this.maxLavaDistance; dx++) {
      for (let dz = -this.maxLavaDistance; dz <= this.maxLavaDistance; dz++) {
        for (let dy = -2; dy <= 2; dy++) {
          const checkPos = pos.offset(dx, dy, dz);
          const block = this.bot.blockAt(checkPos);
          if (block && DANGEROUS_BLOCKS.has(block.name)) {
            return false;
          }
        }
      }
    }
    return true;
  }

  /**
   * Безопасная навигация
   * @param {Vec3} target
   * @private
   */
  async _navigateToSafe(target) {
    try {
      const pathfinderPkg = await import('mineflayer-pathfinder');
      const { goals } = pathfinderPkg.default || pathfinderPkg;
      
      const goal = new goals.GoalNear(target.x, target.y, target.z, 4);
      await this.bot.pathfinder.goto(goal);
    } catch (err) {
      this.logger?.debug('[Nether] Navigation failed', { error: err.message });
    }
  }

  /**
   * Остановка исследования
   */
  stop() {
    this._isExploring = false;
    this.logger?.info('[Nether] Exploration stopped');
  }

  /**
   * Статистика исследования
   * @returns {Object}
   */
  getStats() {
    return {
      chunksExplored: this._visitedChunks.size,
      structuresFound: this._foundStructures.length,
      isExploring: this._isExploring
    };
  }
}