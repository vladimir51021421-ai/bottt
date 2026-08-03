/**
 * @file WorldStateMapper.js
 * @description Маппер WorldModel → плоское GOAP-состояние (Record<string, any>)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 */

export class WorldStateMapper {
  /**
   * @param {Bot} bot 
   */
  constructor(bot) {
    this.bot = bot;
  }

  /**
   * Генерация плоского GOAP-состояния из текущего инвентаря и окружения бота
   * @returns {Record<string, any>}
   */
  getState() {
    if (!this.bot) return {};

    const inv = this.bot.inventory.items();
    const has = (/** @type {string} */ name) => inv.some(i => i.name.includes(name));
    const count = (/** @type {string} */ name) => inv.filter(i => i.name.includes(name)).reduce((a, i) => a + i.count, 0);

    return {
      // Ресурсы
      hasLogs: has('_log') || has('_wood'),
      hasPlanks: has('planks'),
      hasSticks: has('stick'),
      hasCobblestone: has('cobblestone') || has('stone'),
      hasRawIron: has('raw_iron'),
      hasIronIngots: has('iron_ingot'),
      hasDiamonds: has('diamond'),
      hasCoal: has('coal'),
      hasFood: has('bread') || has('cooked_') || has('apple') || has('carrot') || has('potato'),
      hasObsidian: count('obsidian') >= 10,
      hasBlazeRods: has('blaze_rod'),
      hasEnderPearls: has('ender_pearl'),
      hasEnderEyes: has('ender_eye'),

      // Инструменты
      hasPickaxe: has('_pickaxe'),
      hasStonePickaxe: has('stone_pickaxe') || has('iron_pickaxe') || has('diamond_pickaxe') || has('netherite_pickaxe'),
      hasIronPickaxe: has('iron_pickaxe') || has('diamond_pickaxe') || has('netherite_pickaxe'),
      hasDiamondPickaxe: has('diamond_pickaxe') || has('netherite_pickaxe'),
      hasSword: has('_sword'),
      hasAxe: has('_axe'),

      // Прочее
      hasCraftingTable: has('crafting_table'),
      hasFurnace: has('furnace'),
      hasArmor: this._hasAnyArmor(),
      hasBed: has('_bed'),
      hasBucket: has('bucket'),

      // Здоровье
      isWellFed: this.bot.food >= 18,
      isHealthy: this.bot.health >= 16,
      isAlive: this.bot.health > 0,

      // Среда
      areaCleared: !Object.values(this.bot.entities).some((/** @type {any} */ e) =>
        e && e.type === 'hostile' && e.position &&
        this.bot.entity.position.distanceTo(e.position) <= 16
      )
    };
  }

  /**
   * @private
   * @returns {boolean}
   */
  _hasAnyArmor() {
    if (!this.bot) return false;
    const slots = this.bot.inventory.slots;
    return !!(slots[5] || slots[6] || slots[7] || slots[8]);
  }
}
