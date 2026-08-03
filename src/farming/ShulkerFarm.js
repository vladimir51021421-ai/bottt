/**
 * @file ShulkerFarm.js
 * @description Автоматическая ферма шалкеров в Энде
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class ShulkerFarm {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.maxShulkers]
   * @param {number} [options.searchRadius]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.maxShulkers = options.maxShulkers || 20;
    this.searchRadius = options.searchRadius || 64;

    this._isActive = false;
    this._shulkersKilled = 0;
    this._shellsCollected = 0;
    this._endCityLocation = null;
  }

  /**
   * Проверка, в Энде ли мы
   * @returns {boolean}
   */
  isInEnd() {
    const dimension = this.bot.game?.dimension;
    return dimension === 'the_end' || dimension === 'minecraft:the_end';
  }

  /**
   * Поиск Энд-города
   * @returns {Promise<Object|null>}
   */
  async findEndCity() {
    if (!this.isInEnd()) return null;

    const pos = this.bot.entity?.position;
    if (!pos) return null;

    // Ищем характерные блоки Энд-города
    const cityBlocks = ['purpur_block', 'purpur_pillar', 'end_stone_bricks', 'purpur_stairs'];

    for (let dx = -128; dx <= 128; dx += 16) {
      for (let dz = -128; dz <= 128; dz += 16) {
        for (let dy = 40; dy <= 80; dy += 8) {
          const block = this.bot.blockAt(pos.offset(dx, dy - pos.y, dz));
          if (block && cityBlocks.includes(block.name)) {
            this._endCityLocation = { x: pos.x + dx, y: dy, z: pos.z + dz };
            this.logger?.info(`[ShulkerFarm] End City found at ${this._endCityLocation.x}, ${this._endCityLocation.z}`);
            this.eventBus?.emitEvent('shulkerfarm:city_found', this._endCityLocation);
            return this._endCityLocation;
          }
        }
      }
    }

    return null;
  }

  /**
   * Запуск фермы шалкеров
   * @returns {Promise<Object>}
   */
  async startFarming() {
    if (this._isActive) {
      return { status: 'already_active' };
    }

    if (!this.isInEnd()) {
      return { status: 'wrong_dimension' };
    }

    this._isActive = true;
    this._shulkersKilled = 0;
    this._shellsCollected = 0;

    this.logger?.info('[ShulkerFarm] Starting shulker farming...');
    this.eventBus?.emitEvent('shulkerfarm:started', {});

    try {
      // Ищем Энд-город если не знаем где
      if (!this._endCityLocation) {
        const found = await this.findEndCity();
        if (!found) {
          return { status: 'city_not_found' };
        }
      }

      // Фармим шалкеров
      while (this._shulkersKilled < this.maxShulkers && this._isActive) {
        const shulker = this._findNearestShulker();
        
        if (!shulker) {
          // Ищем в другой части города
          await this._exploreCity();
          continue;
        }

        // Проверка здоровья
        if (this.bot.health < 10) {
          await this._retreat();
          continue;
        }

        try {
          await this._killShulker(shulker);
        } catch (err) {
          this.logger?.debug('[ShulkerFarm] Kill failed', { error: err.message });
        }

        await this._delay(500);
      }

      this.logger?.info(`[ShulkerFarm] Farming completed: ${this._shulkersKilled} shulkers, ${this._shellsCollected} shells`);
      this.eventBus?.emitEvent('shulkerfarm:completed', {
        shulkersKilled: this._shulkersKilled,
        shellsCollected: this._shellsCollected
      });

      return {
        status: 'completed',
        shulkersKilled: this._shulkersKilled,
        shellsCollected: this._shellsCollected
      };

    } catch (err) {
      this.logger?.error('[ShulkerFarm] Farming failed', { error: err.message });
      return { status: 'error', error: err.message };
    } finally {
      this._isActive = false;
    }
  }

  /**
   * Поиск ближайшего шалкера
   * @returns {Object|null}
   * @private
   */
  _findNearestShulker() {
    const pos = this.bot.entity?.position;
    if (!pos) return null;

    let nearest = null;
    let minDist = this.searchRadius;

    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'shulker') continue;
      
      const dist = entity.position?.distanceTo(pos);
      if (dist && dist < minDist) {
        minDist = dist;
        nearest = entity;
      }
    }

    return nearest;
  }

  /**
   * Убийство шалкера
   * @param {Object} shulker
   * @private
   */
  async _killShulker(shulker) {
    // Подходим к шалкеру
    await this._navigateTo(shulker.position, 4);

    // Экипируем меч
    const sword = this._findBestSword();
    if (sword) {
      await this.bot.equip(sword, 'hand');
    }

    // Атакуем
    // Шалкеры телепортируются при уроне, поэтому атакуем быстро
    for (let i = 0; i < 10; i++) {
      if (!shulker.isValid) break;
      
      await this.bot.attack(shulker);
      await this._delay(200);

      // Шалкер мог телепортироваться — ищем заново
      if (!shulker.isValid) {
        const newShulker = this._findNearestShulker();
        if (newShulker) {
          shulker = newShulker;
          await this._navigateTo(shulker.position, 4);
        }
      }
    }

    this._shulkersKilled++;
    this.eventBus?.emitEvent('shulkerfarm:shulker_killed', { count: this._shulkersKilled });

    // Собираем дроп
    await this._collectDrops(shulker.position);
  }

  /**
   * Сбор дропа
   * @param {Object} position
   * @private
   */
  async _collectDrops(position) {
    // Ждём падения предметов
    await this._delay(500);

    // Ищем предметы рядом
    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'item') continue;
      
      const dist = entity.position?.distanceTo(position);
      if (dist && dist < 5) {
        // Проверяем, шалкеровый панцирь ли это
        const item = entity.item;
        if (item?.name === 'shulker_shell') {
          this._shellsCollected++;
          this.eventBus?.emitEvent('shulkerfarm:shell_collected', { count: this._shellsCollected });
        }

        // Подбираем
        try {
          await this._navigateTo(entity.position, 1);
        } catch { /* ignore */ }
      }
    }
  }

  /**
   * Исследование города
   * @private
   */
  async _exploreCity() {
    if (!this._endCityLocation) return;

    // Случайное смещение для исследования
    const offset = {
      x: this._endCityLocation.x + (Math.random() - 0.5) * 40,
      y: this._endCityLocation.y + Math.floor(Math.random() * 20),
      z: this._endCityLocation.z + (Math.random() - 0.5) * 40
    };

    await this._navigateTo(offset, 5);
  }

  /**
   * Отступление
   * @private
   */
  async _retreat() {
    this.logger?.warn('[ShulkerFarm] Low health, retreating...');
    
    const pos = this.bot.entity?.position;
    if (pos) {
      // Уходим от города
      const escapePos = pos.offset(
        pos.x > this._endCityLocation?.x ? 30 : -30,
        0,
        pos.z > this._endCityLocation?.z ? 30 : -30
      );
      await this._navigateTo(escapePos, 5);
    }
  }

  /**
   * Поиск лучшего меча
   * @returns {Object|null}
   * @private
   */
  _findBestSword() {
    const swords = ['netherite_sword', 'diamond_sword', 'iron_sword', 'stone_sword'];
    for (const name of swords) {
      const sword = this.bot.inventory.items().find(i => i.name === name);
      if (sword) return sword;
    }
    return null;
  }

  /**
   * Навигация
   * @param {Object} target
   * @param {number} range
   * @private
   */
  async _navigateTo(target, range = 2) {
    try {
      const pathfinderPkg = await import('mineflayer-pathfinder');
      const { goals } = pathfinderPkg.default || pathfinderPkg;
      
      const goal = new goals.GoalNear(target.x, target.y, target.z, range);
      await this.bot.pathfinder.goto(goal);
    } catch (err) {
      this.logger?.debug('[ShulkerFarm] Navigation failed', { error: err.message });
    }
  }

  /**
   * @param {number} ms
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Остановка фермы
   */
  stop() {
    this._isActive = false;
  }

  /**
   * Статус
   * @returns {Object}
   */
  getStatus() {
    return {
      active: this._isActive,
      shulkersKilled: this._shulkersKilled,
      shellsCollected: this._shellsCollected,
      cityFound: !!this._endCityLocation
    };
  }
}