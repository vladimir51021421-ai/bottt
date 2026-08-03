/**
 * @file BossFightEngine.js
 * @description Стратегии боя с боссами (Дракон Края и Иссушитель)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../combat/CombatEngine.js').CombatEngine} CombatEngine
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class BossFightEngine {
  /**
   * @param {Bot} bot 
   * @param {CombatEngine} combatEngine 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, combatEngine, navigation, logger = undefined, eventBus = undefined) {
    this.bot = bot;
    this.combatEngine = combatEngine;
    this.navigation = navigation;
    this.logger = logger;
    this.eventBus = eventBus;
    this.inBossFight = false;
    this._stopRequested = false;
    this._lastPhase = null;
  }

  /**
   * Бой с Драконом Края (Ender Dragon Strategy)
   * 1. Уничтожить Кристаллы Края из лука
   * 2. Ждать приземления на алтарь
   * 3. Наносить урон в ближнем бою
   */
  async fightEnderDragon() {
    this.inBossFight = true;
    this._stopRequested = false;
    this._emit('bossfight.start', { boss: 'ender_dragon' });

    if (this.logger) this.logger.info('BossFightEngine: Starting Ender Dragon fight procedure...');

    while (!this._stopRequested && this.bot) {
      const dragon = Object.values(this.bot.entities).find(e => e && e.name === 'ender_dragon');
      if (!dragon) {
        if (this.logger) this.logger.info('BossFightEngine: Ender Dragon defeated or not found!');
        break;
      }

      // Если есть кристаллы — уничтожаем их дистанционно
      const crystals = Object.values(this.bot.entities).filter(e => e && e.name === 'end_crystal');
      if (crystals.length > 0) {
        this._setPhase('destroy_crystals');
        for (const c of crystals) {
          try {
            if (this.logger) this.logger.info(`BossFightEngine: Shooting crystal at ${c.position}`);
            await this.combatEngine.rangedAttack(c);
            await new Promise(r => setTimeout(r, 300));
          } catch (e) {
            // ignore and continue
          }
        }
        await new Promise(r => setTimeout(r, 500));
        continue;
      }

      // Фаза: дракон в полёте -> использовать дальнюю тактику и держать дистанцию
      const dist = this.bot.entity.position.distanceTo(dragon.position);
      const flying = dragon.position.y > this.bot.entity.position.y + 4;
      if (flying) {
        this._setPhase('ranged_kite');
        // Держать дистанцию и стрелять, если есть лук
        await this.combatEngine.rangedAttack(dragon);
        await this.combatEngine.kiteTarget(dragon);
        await new Promise(r => setTimeout(r, 500));
        continue;
      }

      // Дракон приземлился — ближний бой
      this._setPhase('melee');
      // если HP низкий — отступить и восстановиться
      if (this.bot.health !== undefined && this.bot.health < 8) {
        this._setPhase('retreat');
        if (this.logger) this.logger.info('BossFightEngine: low HP — retreating to safe position');
        await this._retreatAndRecover();
        continue;
      }

      // Наносим урон в ближнем бою
      try {
        await this.combatEngine.attack(dragon);
      } catch (e) {
        if (this.logger) this.logger.warn(`BossFightEngine: melee attack failed: ${e?.message || e}`);
      }

      await new Promise(r => setTimeout(r, 400));
    }

    this.inBossFight = false;
    this._emit('bossfight.stop', { boss: 'ender_dragon' });
  }

  /**
   * Бой с Иссушителем (Wither Strategy)
   * 1. Соблюдать дистанцию в дальнем бою при высокой HP
   * 2. Переходить в ближний бой при получении щита Иссушителя (HP < 50%)
   */
  async fightWither() {
    this.inBossFight = true;
    this._stopRequested = false;
    this._emit('bossfight.start', { boss: 'wither' });

    if (this.logger) this.logger.info('BossFightEngine: Starting Wither fight procedure...');

    while (!this._stopRequested && this.bot) {
      const wither = Object.values(this.bot.entities).find(e => e && e.name === 'wither');
      if (!wither) {
        if (this.logger) this.logger.info('BossFightEngine: Wither defeated or not found!');
        break;
      }

      // Сообщаем фазу
      this._setPhase('engage_wither');

      // Если HP низкий — попытаться использовать зелье и отступить
      if (this.bot.health !== undefined && this.bot.health < 12) {
        await this._retreatAndRecover();
        continue;
      }

      // Стандартная атака
      try {
        await this.combatEngine.attack(wither);
      } catch (e) {
        if (this.logger) this.logger.warn(`BossFightEngine: wither attack failed: ${e?.message || e}`);
      }

      await new Promise(r => setTimeout(r, 500));
    }

    this.inBossFight = false;
    this._emit('bossfight.stop', { boss: 'wither' });
  }

  /**
   * Прерывание боя
   */
  stop() {
    this._stopRequested = true;
    this.inBossFight = false;
  }

  /** @private */
  _emit(event, payload) {
    if (this.eventBus) this.eventBus.emitEvent(event, payload || {});
  }

  /** @private */
  _setPhase(phase) {
    if (phase !== this._lastPhase) {
      this._lastPhase = phase;
      this._emit('bossfight.phase', { phase });
      if (this.logger) this.logger.info(`BossFightEngine: phase -> ${phase}`);
    }
  }

  /** @private */
  async _retreatAndRecover() {
    // Простая стратегия: отойти на 8 блоков назад и попытаться восстановить здоровье
    try {
      const dir = this.bot.entity.position.minus(this.bot.entity.position).normalize();
      const dest = this.bot.entity.position.plus({ x: 0, y: 0, z: 8 });
      await this.navigation.goTo(dest, 2);
      // Попытаться использовать зелье
      await this.combatEngine.tryUseHealthPotion();
      // подожди немного
      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      if (this.logger) this.logger.warn(`BossFightEngine: retreat failed: ${e?.message || e}`);
    }
  }
}
