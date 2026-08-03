/**
 * @file CombatEngine.js
 * @description Движок боя (PvE + MobFarm + PvP control)
 */

import { selectBestWeapon, WEAPON_REGISTRY } from './WeaponRegistry.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../perception/WorldModel.js').WorldModel} WorldModel
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class CombatEngine {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   * @param {WorldModel} [worldModel] 
   * @param {Logger} [logger] 
   * @param {Record<string, any>} [config] 
   */
  constructor(bot, actuator, navigation, worldModel = undefined, logger = undefined, config = {}) {
    this.bot = bot;
    this.actuator = actuator;
    this.navigation = navigation;
    this.worldModel = worldModel;
    this.logger = logger;
    this.allowPvP = config.allowPvP ?? false;
    this.lastAttackTime = 0;
    this.healthPotionThreshold = config.healthPotionThreshold ?? 10;
    this._lastHealth = this.bot ? (this.bot.health ?? 20) : 20;
  }

  /**
   * Привязать реакции к событиям Mineflayer
   * @param {import('mineflayer').Bot} bot
   */
  bind(bot) {
    if (!bot) return;
    this._lastHealth = bot.health ?? this._lastHealth;

    bot.on('health', async () => {
      try {
        const current = bot.health ?? 20;
        if (current < this._lastHealth) {
          // получили урон: попытаться использовать зелье и экипировать щит
          if (this.logger) this.logger.info(`CombatEngine: health dropped ${this._lastHealth} -> ${current}`);
          await this.tryUseHealthPotion();
          await this.equipShieldIfAvailable();

          // Если есть враждебные сущности на расстоянии >5, попробовать стрелять
          const hostiles = Object.values(bot.entities).filter(e => e && e.type === 'hostile' && e.position);
          if (hostiles.length > 0) {
            const nearest = hostiles.reduce((acc, e) => {
              const dist = bot.entity.position.distanceTo(e.position);
              return (!acc || dist < acc.dist) ? { e, dist } : acc;
            }, null);
            if (nearest && nearest.dist > 6) {
              await this.rangedAttack(nearest.e);
            } else if (nearest) {
              // близкий враг — пытаться кайтить
              await this.kiteTarget(nearest.e);
            }
          }
        }
        this._lastHealth = current;
      } catch (e) {
        const err = /** @type {any} */ (e);
        if (this.logger) this.logger.warn(`CombatEngine: health handler failed: ${err?.message || err}`);
      }
    });
  }

  /**
   * Проверка возможности вступления в бой
   * @param {import('prismarine-entity').Entity} target 
   * @returns {boolean}
   */
  shouldEngage(target) {
    if (!target || !this.bot) return false;
    if (target.type === 'player' && !this.allowPvP) {
      if (this.logger) {
        this.logger.warn(`PvP is disabled! Ignoring player target ${target.username || target.name}`);
      }
      return false;
    }

    if (this.bot.health !== undefined && this.bot.health < 6) {
      return false; // Низкое здоровье - отступать
    }

    return true;
  }

  /**
   * Экипировка лучшего оружия из инвентаря
   * @param {import('prismarine-entity').Entity} [target] 
   */
  async equipBestWeapon(target = undefined) {
    if (!this.bot) return;
    const items = this.bot.inventory.items().map(i => ({ name: i.name, rawItem: i }));
    const best = selectBestWeapon(items, target?.type);

    if (best) {
      await this.actuator.equip(best.rawItem, 'hand');
    }
  }

  /**
   * Попробовать экипировать щит в офф-хенд
   */
  async equipShieldIfAvailable() {
    if (!this.bot || !this.actuator) return false;
    const shield = this.bot.inventory.items().find(i => i.name && i.name.includes('shield'));
    if (shield) {
      try {
        await this.actuator.equip(shield, 'off-hand');
        return true;
      } catch (e) {
        const err = /** @type {any} */ (e);
        if (this.logger) this.logger.debug(`CombatEngine: failed to equip shield: ${err?.message || err}`);
      }
    }
    return false;
  }

  /**
   * Использование лечебной зелья из инвентаря если есть и если HP низкий
   */
  async tryUseHealthPotion() {
    if (!this.bot || !this.actuator) return false;
    if (this.bot.health > this.healthPotionThreshold) return false;

    const potion = this.bot.inventory.items().find(i => i.name && (i.name.includes('potion') || i.name.includes('splash')));
    if (!potion) return false;

    try {
      await this.actuator.equip(potion, 'hand');
      await this.actuator.consume();
      if (this.logger) this.logger.info('CombatEngine: consumed health potion');
      return true;
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (this.logger) this.logger.warn(`CombatEngine: failed to use potion: ${err?.message || err}`);
      return false;
    }
  }

  /**
   * Простая дальняя атака с луком: экипировать лук, зарядить и выстрелить
   * @param {import('prismarine-entity').Entity} target
   */
  async rangedAttack(target) {
    if (!this.bot || !target) return;
    const bowItem = this.bot.inventory.items().find(i => i.name && (i.name.includes('bow') || i.name.includes('crossbow')));
    const arrow = this.bot.inventory.items().find(i => i.name && i.name.includes('arrow'));
    if (!bowItem || !arrow) {
      if (this.logger) this.logger.debug('CombatEngine: no bow or arrows available for ranged attack');
      return;
    }

    try {
      await this.actuator.equip(bowItem, 'hand');
      await this.actuator.lookAt(target.position);
      // charge and release
      this.bot.activateItem();
      await new Promise(r => setTimeout(r, 700));
      this.bot.deactivateItem();
      // slight delay for projectile
      await new Promise(r => setTimeout(r, 200));
      if (this.logger) this.logger.debug('CombatEngine: fired ranged shot');
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (this.logger) this.logger.warn(`CombatEngine: ranged attack failed: ${err?.message || err}`);
    }
  }

  /**
   * Одиночная атака с учетом задержки кулдауна 1.9+
   * @param {import('prismarine-entity').Entity} target 
   */
  async attack(target) {
    if (!this.bot || !this.shouldEngage(target)) return;

    // If health low - attempt to use potion first
    await this.tryUseHealthPotion();

    await this.equipBestWeapon(target);

    // If held item is a bow/crossbow - do ranged attack
    const held = this.bot.heldItem;
    if (held && (held.name.includes('bow') || held.name.includes('crossbow'))) {
      await this.rangedAttack(target);
      return;
    }

    const mainHand = this.bot.heldItem;
    const reg = /** @type {Record<string, any>} */ (WEAPON_REGISTRY);
    const weaponStats = mainHand && reg[mainHand.name] ? reg[mainHand.name] : { cooldownMs: 625 };


    const now = Date.now();
    const timeSinceLast = now - this.lastAttackTime;

    if (timeSinceLast < weaponStats.cooldownMs) {
      const waitMs = weaponStats.cooldownMs - timeSinceLast;
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }

    await this.actuator.lookAt(target.position);
    this.bot.attack(target);
    this.lastAttackTime = Date.now();

    // If target is very close, ensure shield equipped
    try {
      const dist = this.bot.entity.position.distanceTo(target.position);
      if (dist <= 3) {
        await this.equipShieldIfAvailable();
      }
    } catch (e) {
      /* ignore */
    }
  }

  /**
   * Режим кайта (отступление между выстрелами/ударами)
   * @param {import('prismarine-entity').Entity} target 
   */
  async kiteTarget(target) {
    if (!this.bot || !target) return;
    const dist = this.bot.entity.position.distanceTo(target.position);

    if (dist < 4) {
      // Отступить на 3-4 блока назад
      const vec = this.bot.entity.position.minus(target.position).normalize().scaled(3);
      const dest = this.bot.entity.position.plus(vec);
      await this.navigation.goTo(dest);
    }
  }
}
