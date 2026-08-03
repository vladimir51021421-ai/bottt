/**
 * @file OceanMonumentRaid.js
 * @description Рейд на океанический монумент — фарм стражей и призмарина
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Ценные блоки в монументе
 */
const VALUABLE_BLOCKS = Object.freeze({
  prismarine: true,
  prismarine_bricks: true,
  dark_prismarine: true,
  sea_lantern: true,
  wet_sponge: true,
  gold_block: true
});

/**
 * Дроп со стражей
 */
const GUARDIAN_DROPS = Object.freeze([
  'prismarine_shard',
  'prismarine_crystals',
  'raw_cod',
  'raw_salmon'
]);

export class OceanMonumentRaid {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.minOxygen]
   * @param {number} [options.maxGuardians]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.minOxygen = options.minOxygen || 4;
    this.maxGuardians = options.maxGuardians || 50;

    this._isActive = false;
    this._guardiansKilled = 0;
    this._blocksCollected = {};
    this._monumentCenter = null;
  }

  /**
   * Поиск океанического монумента
   * @returns {Promise<Object|null>}
   */
  async findMonument() {
    const pos = this.bot.entity?.position;
    if (!pos) return null;

    // Ищем призмарин в радиусе 64 блоков
    for (let dx = -64; dx <= 64; dx += 8) {
      for (let dz = -64; dz <= 64; dz += 8) {
        for (let dy = 20; dy <= 60; dy += 4) {
          const block = this.bot.blockAt(pos.offset(dx, dy - pos.y, dz));
          if (block && VALUABLE_BLOCKS[block.name]) {
            this._monumentCenter = { x: pos.x + dx, y: dy, z: pos.z + dz };
            this.logger?.info(`[OceanRaid] Monument found at ${this._monumentCenter.x}, ${this._monumentCenter.z}`);
            return this._monumentCenter;
          }
        }
      }
    }

    return null;
  }

  /**
   * Запуск рейда на монумент
   * @returns {Promise<Object>}
   */
  async startRaid() {
    if (this._isActive) {
      return { status: 'already_active' };
    }

    this._isActive = true;
    this._guardiansKilled = 0;
    this._blocksCollected = {};

    this.logger?.info('[OceanRaid] Starting Ocean Monument raid...');
    this.eventBus?.emitEvent('oceanraid:started', {});

    try {
      // Проверяем снаряжение
      const hasWaterBreathing = this._checkWaterBreathing();
      if (!hasWaterBreathing) {
        this.logger?.warn('[OceanRaid] No water breathing - limited time');
      }

      // Ищем монумент если не знаем где
      if (!this._monumentCenter) {
        const found = await this.findMonument();
        if (!found) {
          return { status: 'monument_not_found' };
        }
      }

      // Фармим стражей
      await this._farmGuardians();

      // Собираем блоки
      await this._collectBlocks();

      this.logger?.info(`[OceanRaid] Raid completed: ${this._guardiansKilled} guardians killed`);
      this.eventBus?.emitEvent('oceanraid:completed', {
        guardiansKilled: this._guardiansKilled,
        blocksCollected: this._blocksCollected
      });

      return {
        status: 'completed',
        guardiansKilled: this._guardiansKilled,
        blocksCollected: this._blocksCollected
      };

    } catch (err) {
      this.logger?.error('[OceanRaid] Raid failed', { error: err.message });
      return { status: 'error', error: err.message };
    } finally {
      this._isActive = false;
    }
  }

  /**
   * Проверка водного дыхания
   * @returns {boolean}
   * @private
   */
  _checkWaterBreathing() {
    // Проверяем эффекты
    const effects = this.bot.entity?.effects || {};
    for (const effect of Object.values(effects)) {
      if (effect.id === 13) return true; // Water Breathing
    }

    // Проверяем зелья в инвентаре
    const potion = this.bot.inventory.items().find(i => 
      i.name?.includes('water_breathing') || i.name?.includes('potion')
    );
    
    return !!potion;
  }

  /**
   * Фарм стражей
   * @private
   */
  async _farmGuardians() {
    this.logger?.info('[OceanRaid] Farming guardians...');

    while (this._guardiansKilled < this.maxGuardians && this._isActive) {
      // Проверка кислорода
      if (this.bot.oxygenLevel < this.minOxygen * 20) {
        await this._surface();
        continue;
      }

      // Ищем стража
      const guardian = this._findNearestGuardian();
      if (!guardian) {
        await this._delay(2000);
        continue;
      }

      try {
        // Подплываем и атакуем
        await this._navigateTo(guardian.position, 3);
        
        const sword = this._findBestSword();
        if (sword) {
          await this.bot.equip(sword, 'hand');
        }
        
        await this.bot.attack(guardian);
        this._guardiansKilled++;
        
        this.eventBus?.emitEvent('oceanraid:guardian_killed', { count: this._guardiansKilled });

      } catch (err) {
        this.logger?.debug('[OceanRaid] Attack failed', { error: err.message });
      }

      await this._delay(500);
    }
  }

  /**
   * Поиск ближайшего стража
   * @returns {Object|null}
   * @private
   */
  _findNearestGuardian() {
    const pos = this.bot.entity?.position;
    if (!pos) return null;

    let nearest = null;
    let minDist = 32;

    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'guardian' && entity.name !== 'elder_guardian') continue;
      
      const dist = entity.position?.distanceTo(pos);
      if (dist && dist < minDist) {
        minDist = dist;
        nearest = entity;
      }
    }

    return nearest;
  }

  /**
   * Всплытие для воздуха
   * @private
   */
  async _surface() {
    this.logger?.debug('[OceanRaid] Surfacing for air...');
    
    const pos = this.bot.entity?.position;
    if (!pos) return;

    // Плывём вверх
    this.bot.setControlState('jump', true);
    await this._delay(2000);
    this.bot.setControlState('jump', false);
  }

  /**
   * Сбор ценных блоков
   * @private
   */
  async _collectBlocks() {
    if (!this._monumentCenter) return;

    this.logger?.info('[OceanRaid] Collecting valuable blocks...');

    const center = this._monumentCenter;
    const radius = 30;

    for (let dx = -radius; dx <= radius; dx += 2) {
      for (let dy = -10; dy <= 20; dy += 2) {
        for (let dz = -radius; dz <= radius; dz += 2) {
          if (!this._isActive) return;

          const pos = { x: center.x + dx, y: center.y + dy, z: center.z + dz };
          const block = this.bot.blockAt(pos);

          if (block && VALUABLE_BLOCKS[block.name]) {
            // Проверка кислорода
            if (this.bot.oxygenLevel < this.minOxygen * 20) {
              await this._surface();
            }

            try {
              await this._navigateTo(pos, 3);
              await this.bot.dig(block);
              
              this._blocksCollected[block.name] = (this._blocksCollected[block.name] || 0) + 1;
            } catch (err) {
              // Игнорируем ошибки копания
            }
          }
        }
      }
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
      this.logger?.debug('[OceanRaid] Navigation failed', { error: err.message });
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
   * Остановка рейда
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
      guardiansKilled: this._guardiansKilled,
      blocksCollected: this._blocksCollected,
      monumentFound: !!this._monumentCenter
    };
  }
}