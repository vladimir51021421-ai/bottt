/**
 * @file WoodlandMansionRaid.js
 * @description Исследование лесного особняка — сбор тотемов и лута
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Ценные предметы в особняке
 */
const VALUABLE_ITEMS = Object.freeze({
  totem_of_undying: { priority: 10 },
  emerald: { priority: 8 },
  diamond: { priority: 8 },
  enchanted_book: { priority: 7 },
  golden_apple: { priority: 6 },
  enchanted_golden_apple: { priority: 10 },
  iron_ingot: { priority: 4 },
  gold_ingot: { priority: 5 }
});

/**
 * Враждебные мобы в особняке
 */
const HOSTILE_MOBS = Object.freeze([
  'vindicator',
  'evoker',
  'vex',
  'witch'
]);

export class WoodlandMansionRaid {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.minHealth]
   * @param {boolean} [options.killHostiles]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.minHealth = options.minHealth || 8;
    this.killHostiles = options.killHostiles ?? true;

    this._isActive = false;
    this._mansionCenter = null;
    this._exploredRooms = new Set();
    this._totemsFound = 0;
    this._chestsLooted = 0;
    this._mobsKilled = 0;
  }

  /**
   * Поиск лесного особняка
   * @returns {Promise<Object|null>}
   */
  async findMansion() {
    const pos = this.bot.entity?.position;
    if (!pos) return null;

    // Ищем характерные блоки особняка (тёмный дуб)
    const mansionBlocks = ['dark_oak_planks', 'dark_oak_log', 'dark_oak_stairs'];
    
    for (let dx = -128; dx <= 128; dx += 16) {
      for (let dz = -128; dz <= 128; dz += 16) {
        for (let dy = 50; dy <= 100; dy += 8) {
          const block = this.bot.blockAt(pos.offset(dx, dy - pos.y, dz));
          if (block && mansionBlocks.includes(block.name)) {
            this._mansionCenter = { x: pos.x + dx, y: dy, z: pos.z + dz };
            this.logger?.info(`[MansionRaid] Mansion found at ${this._mansionCenter.x}, ${this._mansionCenter.z}`);
            this.eventBus?.emitEvent('mansionraid:found', this._mansionCenter);
            return this._mansionCenter;
          }
        }
      }
    }

    return null;
  }

  /**
   * Запуск рейда на особняк
   * @returns {Promise<Object>}
   */
  async startRaid() {
    if (this._isActive) {
      return { status: 'already_active' };
    }

    this._isActive = true;
    this._totemsFound = 0;
    this._chestsLooted = 0;
    this._mobsKilled = 0;
    this._exploredRooms.clear();

    this.logger?.info('[MansionRaid] Starting Woodland Mansion raid...');
    this.eventBus?.emitEvent('mansionraid:started', {});

    try {
      // Ищем особняк если не знаем где
      if (!this._mansionCenter) {
        const found = await this.findMansion();
        if (!found) {
          return { status: 'mansion_not_found' };
        }
      }

      // Исследуем особняк по этажам
      for (let floor = 0; floor < 3 && this._isActive; floor++) {
        await this._exploreFloor(floor);
      }

      this.logger?.info(`[MansionRaid] Raid completed: ${this._totemsFound} totems, ${this._chestsLooted} chests`);
      this.eventBus?.emitEvent('mansionraid:completed', {
        totemsFound: this._totemsFound,
        chestsLooted: this._chestsLooted,
        mobsKilled: this._mobsKilled
      });

      return {
        status: 'completed',
        totemsFound: this._totemsFound,
        chestsLooted: this._chestsLooted,
        mobsKilled: this._mobsKilled
      };

    } catch (err) {
      this.logger?.error('[MansionRaid] Raid failed', { error: err.message });
      return { status: 'error', error: err.message };
    } finally {
      this._isActive = false;
    }
  }

  /**
   * Исследование одного этажа
   * @param {number} floor
   * @private
   */
  async _exploreFloor(floor) {
    if (!this._mansionCenter) return;

    const baseY = this._mansionCenter.y + floor * 8;
    this.logger?.info(`[MansionRaid] Exploring floor ${floor + 1}...`);

    // Сканируем комнаты на этаже
    for (let dx = -30; dx <= 30 && this._isActive; dx += 10) {
      for (let dz = -30; dz <= 30 && this._isActive; dz += 10) {
        const roomKey = `${floor}_${dx}_${dz}`;
        if (this._exploredRooms.has(roomKey)) continue;

        const roomPos = {
          x: this._mansionCenter.x + dx,
          y: baseY,
          z: this._mansionCenter.z + dz
        };

        // Проверяем здоровье
        if (this.bot.health < this.minHealth) {
          await this._retreat();
          continue;
        }

        // Убиваем врагов
        if (this.killHostiles) {
          await this._clearHostiles(roomPos);
        }

        // Ищем сундуки
        await this._lootChests(roomPos);

        // Ищем эвокеров (дропают тотемы)
        await this._huntEvokers(roomPos);

        this._exploredRooms.add(roomKey);
      }
    }
  }

  /**
   * Очистка комнаты от врагов
   * @param {Object} center
   * @private
   */
  async _clearHostiles(center) {
    const pos = this.bot.entity?.position;
    if (!pos) return;

    for (const entity of Object.values(this.bot.entities)) {
      if (!HOSTILE_MOBS.includes(entity.name)) continue;
      
      const dist = entity.position?.distanceTo(center);
      if (dist && dist < 15) {
        try {
          await this._navigateTo(entity.position, 3);
          
          const sword = this._findBestSword();
          if (sword) {
            await this.bot.equip(sword, 'hand');
          }
          
          await this.bot.attack(entity);
          this._mobsKilled++;
          
          this.eventBus?.emitEvent('mansionraid:mob_killed', { 
            type: entity.name, 
            count: this._mobsKilled 
          });
        } catch (err) {
          this.logger?.debug('[MansionRaid] Attack failed', { error: err.message });
        }
      }
    }
  }

  /**
   * Лутание сундуков
   * @param {Object} center
   * @private
   */
  async _lootChests(center) {
    const radius = 10;

    for (let dx = -radius; dx <= radius; dx += 2) {
      for (let dy = -3; dy <= 3; dy += 2) {
        for (let dz = -radius; dz <= radius; dz += 2) {
          const pos = { x: center.x + dx, y: center.y + dy, z: center.z + dz };
          const block = this.bot.blockAt(pos);

          if (block?.name === 'chest') {
            try {
              await this._navigateTo(pos, 2);
              const chest = await this.bot.openChest(block);
              
              // Забираем ценные предметы
              for (const item of chest.containerItems()) {
                if (VALUABLE_ITEMS[item.name]) {
                  await chest.withdraw(item.type, null, item.count);
                  
                  if (item.name === 'totem_of_undying') {
                    this._totemsFound++;
                    this.eventBus?.emitEvent('mansionraid:totem_found', { count: this._totemsFound });
                  }
                }
              }
              
              chest.close();
              this._chestsLooted++;
              
            } catch (err) {
              this.logger?.debug('[MansionRaid] Chest loot failed', { error: err.message });
            }
          }
        }
      }
    }
  }

  /**
   * Охота на эвокеров (дропают тотемы)
   * @param {Object} center
   * @private
   */
  async _huntEvokers(center) {
    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'evoker') continue;
      
      const dist = entity.position?.distanceTo(center);
      if (dist && dist < 20) {
        try {
          await this._navigateTo(entity.position, 3);
          
          const sword = this._findBestSword();
          if (sword) {
            await this.bot.equip(sword, 'hand');
          }
          
          await this.bot.attack(entity);
          this._mobsKilled++;
          
          // Эвокер всегда дропает тотем
          this._totemsFound++;
          this.eventBus?.emitEvent('mansionraid:evoker_killed', { totems: this._totemsFound });
          
        } catch (err) {
          this.logger?.debug('[MansionRaid] Evoker hunt failed', { error: err.message });
        }
      }
    }
  }

  /**
   * Отступление
   * @private
   */
  async _retreat() {
    this.logger?.warn('[MansionRaid] Low health, retreating...');
    this.eventBus?.emitEvent('mansionraid:retreating', { health: this.bot.health });
    
    // Выходим из особняка
    if (this._mansionCenter) {
      const exitPos = {
        x: this._mansionCenter.x + 40,
        y: this._mansionCenter.y,
        z: this._mansionCenter.z + 40
      };
      await this._navigateTo(exitPos, 5);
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
      this.logger?.debug('[MansionRaid] Navigation failed', { error: err.message });
    }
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
      totemsFound: this._totemsFound,
      chestsLooted: this._chestsLooted,
      mobsKilled: this._mobsKilled,
      roomsExplored: this._exploredRooms.size,
      mansionFound: !!this._mansionCenter
    };
  }
}