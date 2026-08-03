/**
 * @file EndRaidMode.js
 * @description Автоматический фарм Энда — убийство дракона и сбор ресурсов
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('vec3').Vec3} Vec3
 */

/**
 * Фазы боя с драконом
 */
const DRAGON_PHASES = Object.freeze({
  SEARCHING: 'searching',
  DESTROYING_CRYSTALS: 'destroying_crystals',
  ATTACKING_DRAGON: 'attacking_dragon',
  WAITING_PERCH: 'waiting_perch',
  COLLECTING_LOOT: 'collecting_loot',
  COMPLETED: 'completed'
});

export class EndRaidMode {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.minHealth]
   * @param {number} [options.crystalSearchRadius]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.minHealth = options.minHealth || 10;
    this.crystalSearchRadius = options.crystalSearchRadius || 64;

    this._phase = DRAGON_PHASES.SEARCHING;
    this._isActive = false;
    this._crystalsDestroyed = 0;
    this._dragonKilled = false;
  }

  /**
   * Проверка, находимся ли в Энде
   * @returns {boolean}
   */
  isInEnd() {
    const dimension = this.bot.game?.dimension;
    return dimension === 'the_end' || dimension === 'minecraft:the_end';
  }

  /**
   * Запуск рейда в Энд
   * @returns {Promise<Object>}
   */
  async startRaid() {
    if (this._isActive) {
      return { status: 'already_active' };
    }

    if (!this.isInEnd()) {
      this.logger?.warn('[EndRaid] Not in End dimension');
      return { status: 'wrong_dimension' };
    }

    this._isActive = true;
    this._phase = DRAGON_PHASES.SEARCHING;
    this._crystalsDestroyed = 0;
    this._dragonKilled = false;

    this.logger?.info('[EndRaid] Starting End raid...');
    this.eventBus?.emitEvent('endraid:started', {});

    try {
      // Фаза 1: Уничтожение кристаллов
      this._phase = DRAGON_PHASES.DESTROYING_CRYSTALS;
      await this._destroyAllCrystals();

      // Фаза 2: Атака дракона
      this._phase = DRAGON_PHASES.ATTACKING_DRAGON;
      await this._killDragon();

      // Фаза 3: Сбор лута
      this._phase = DRAGON_PHASES.COLLECTING_LOOT;
      const loot = await this._collectLoot();

      this._phase = DRAGON_PHASES.COMPLETED;
      this.logger?.info('[EndRaid] Raid completed!');
      this.eventBus?.emitEvent('endraid:completed', { loot });

      return {
        status: 'completed',
        crystalsDestroyed: this._crystalsDestroyed,
        dragonKilled: this._dragonKilled,
        loot
      };

    } catch (err) {
      this.logger?.error('[EndRaid] Raid failed', { error: err.message });
      this.eventBus?.emitEvent('endraid:failed', { error: err.message });
      return { status: 'error', error: err.message };
    } finally {
      this._isActive = false;
    }
  }

  /**
   * Уничтожение всех кристаллов Энда
   * @private
   */
  async _destroyAllCrystals() {
    this.logger?.info('[EndRaid] Destroying End Crystals...');

    let attempts = 0;
    const maxAttempts = 20;

    while (attempts < maxAttempts && this._isActive) {
      const crystal = this._findNearestCrystal();
      
      if (!crystal) {
        this.logger?.info('[EndRaid] All crystals destroyed');
        break;
      }

      // Проверка здоровья
      if (this.bot.health < this.minHealth) {
        this.logger?.warn('[EndRaid] Low health, retreating');
        await this._retreat();
        continue;
      }

      try {
        // Подходим к кристаллу
        await this._navigateTo(crystal.position, 4);
        
        // Атакуем кристалл
        await this.bot.attack(crystal);
        this._crystalsDestroyed++;
        
        this.logger?.info(`[EndRaid] Crystal destroyed (${this._crystalsDestroyed})`);
        this.eventBus?.emitEvent('endraid:crystal_destroyed', { count: this._crystalsDestroyed });

      } catch (err) {
        this.logger?.warn('[EndRaid] Failed to destroy crystal', { error: err.message });
      }

      attempts++;
      await this._delay(500);
    }
  }

  /**
   * Поиск ближайшего кристалла
   * @returns {Object|null}
   * @private
   */
  _findNearestCrystal() {
    const pos = this.bot.entity?.position;
    if (!pos) return null;

    let nearest = null;
    let minDist = this.crystalSearchRadius;

    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'end_crystal' && entity.name !== 'ender_crystal') continue;
      
      const dist = entity.position?.distanceTo(pos);
      if (dist && dist < minDist) {
        minDist = dist;
        nearest = entity;
      }
    }

    return nearest;
  }

  /**
   * Убийство дракона
   * @private
   */
  async _killDragon() {
    this.logger?.info('[EndRaid] Hunting Ender Dragon...');

    let attempts = 0;
    const maxAttempts = 100;

    while (attempts < maxAttempts && this._isActive && !this._dragonKilled) {
      const dragon = this._findDragon();
      
      if (!dragon) {
        // Дракон мёртв или не найден
        this._dragonKilled = true;
        this.logger?.info('[EndRaid] Dragon killed!');
        this.eventBus?.emitEvent('endraid:dragon_killed', {});
        break;
      }

      // Проверка здоровья
      if (this.bot.health < this.minHealth) {
        await this._retreat();
        continue;
      }

      try {
        // Ждём, пока дракон сядет на фонтан (perch)
        if (this._isDragonPerching(dragon)) {
          this._phase = DRAGON_PHASES.WAITING_PERCH;
          await this._attackPerchingDragon(dragon);
        } else {
          // Атакуем в полёте (стрелами или ждём)
          await this._attackFlyingDragon(dragon);
        }
      } catch (err) {
        this.logger?.warn('[EndRaid] Attack failed', { error: err.message });
      }

      attempts++;
      await this._delay(1000);
    }
  }

  /**
   * Поиск дракона
   * @returns {Object|null}
   * @private
   */
  _findDragon() {
    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name === 'ender_dragon') {
        return entity;
      }
    }
    return null;
  }

  /**
   * Проверка, сидит ли дракон на фонтане
   * @param {Object} dragon
   * @returns {boolean}
   * @private
   */
  _isDragonPerching(dragon) {
    // Дракон сидит, если его Y близок к Y фонтана (обычно ~60-70)
    const pos = dragon.position;
    return pos && pos.y < 80 && Math.abs(pos.x) < 20 && Math.abs(pos.z) < 20;
  }

  /**
   * Атака сидящего дракона
   * @param {Object} dragon
   * @private
   */
  async _attackPerchingDragon(dragon) {
    // Подходим к фонтану
    await this._navigateTo(dragon.position, 5);
    
    // Атакуем мечом
    const sword = this._findBestSword();
    if (sword) {
      await this.bot.equip(sword, 'hand');
    }
    
    await this.bot.attack(dragon);
  }

  /**
   * Атака летящего дракона
   * @param {Object} dragon
   * @private
   */
  async _attackFlyingDragon(dragon) {
    // Ищем лук и стрелы
    const bow = this.bot.inventory.items().find(i => i.name === 'bow');
    const arrows = this.bot.inventory.items().find(i => i.name === 'arrow');
    
    if (bow && arrows && arrows.count > 0) {
      await this.bot.equip(bow, 'hand');
      // Стрельба по дракону
      // В реальной реализации — прицеливание и выстрел
      this.logger?.debug('[EndRaid] Shooting at dragon');
    } else {
      // Ждём, пока дракон сядет
      await this._delay(2000);
    }
  }

  /**
   * Поиск лучшего меча
   * @returns {Object|null}
   * @private
   */
  _findBestSword() {
    const swords = ['netherite_sword', 'diamond_sword', 'iron_sword', 'stone_sword', 'wooden_sword'];
    for (const name of swords) {
      const sword = this.bot.inventory.items().find(i => i.name === name);
      if (sword) return sword;
    }
    return null;
  }

  /**
   * Сбор лута после убийства дракона
   * @returns {Promise<Object>}
   * @private
   */
  async _collectLoot() {
    this.logger?.info('[EndRaid] Collecting loot...');
    
    const loot = {
      experience: 0,
      dragonEgg: false,
      items: []
    };

    // Ждём падения опыта
    await this._delay(3000);

    // Собираем опыт (просто стоим рядом)
    const fountainPos = { x: 0, y: 64, z: 0 };
    await this._navigateTo(fountainPos, 5);

    // Ищем яйцо дракона
    for (let dx = -5; dx <= 5; dx++) {
      for (let dy = -5; dy <= 10; dy++) {
        for (let dz = -5; dz <= 5; dz++) {
          const block = this.bot.blockAt({ x: dx, y: 64 + dy, z: dz });
          if (block?.name === 'dragon_egg') {
            loot.dragonEgg = true;
            this.logger?.info('[EndRaid] Dragon Egg found!');
            break;
          }
        }
      }
    }

    return loot;
  }

  /**
   * Отступление при низком здоровье
   * @private
   */
  async _retreat() {
    this.logger?.warn('[EndRaid] Retreating...');
    this.eventBus?.emitEvent('endraid:retreating', { health: this.bot.health });
    
    // Убегаем от центра
    const pos = this.bot.entity?.position;
    if (pos) {
      const escapePos = pos.offset(
        pos.x > 0 ? 30 : -30,
        0,
        pos.z > 0 ? 30 : -30
      );
      await this._navigateTo(escapePos, 5);
    }
  }

  /**
   * Навигация к точке
   * @param {Vec3|Object} target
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
      this.logger?.debug('[EndRaid] Navigation failed', { error: err.message });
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
    this.logger?.info('[EndRaid] Raid stopped');
  }

  /**
   * Текущий статус
   * @returns {Object}
   */
  getStatus() {
    return {
      active: this._isActive,
      phase: this._phase,
      crystalsDestroyed: this._crystalsDestroyed,
      dragonKilled: this._dragonKilled
    };
  }
}