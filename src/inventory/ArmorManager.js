/**
 * @file ArmorManager.js
 * @description Автоматическая экипировка лучшей доступной брони
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

const ARMOR_TIERS = /** @type {Record<string, number>} */ ({
  leather: 1, golden: 2, chainmail: 3, iron: 4, diamond: 5, netherite: 6
});

const ARMOR_SLOTS = /** @type {Record<string, string>} */ ({
  helmet: 'head', chestplate: 'torso', leggings: 'legs', boots: 'feet'
});

export class ArmorManager {
  /**
   * @param {Bot} bot 
   * @param {Logger} [logger] 
   */
  constructor(bot, logger = undefined) {
    this.bot = bot;
    this.logger = logger;
  }

  /**
   * Получить тир брони по имени предмета
   * @param {string} itemName 
   * @returns {number}
   */
  getArmorTier(itemName) {
    for (const [material, tier] of Object.entries(ARMOR_TIERS)) {
      if (itemName.startsWith(material + '_')) return tier;
    }
    return 0;
  }

  /**
   * Получить тип слота по имени предмета
   * @param {string} itemName 
   * @returns {string|null}
   */
  getSlotType(itemName) {
    for (const type of Object.keys(ARMOR_SLOTS)) {
      if (itemName.endsWith('_' + type)) return type;
    }
    if (itemName === 'turtle_helmet') return 'helmet';
    if (itemName === 'elytra') return 'chestplate';
    return null;
  }

  /**
   * Проверяет, есть ли в инвентаре броня лучше уже надетой хотя бы в одном
   * слоте. Используется GOAP-навыком equip_best_armor, чтобы не считать
   * "успехом" ситуацию, когда экипировать реально нечего (нет брони вообще).
   * @returns {boolean}
   */
  hasBetterArmorAvailable() {
    if (!this.bot) return false;
    const items = this.bot.inventory.items();

    for (const slotType of Object.keys(ARMOR_SLOTS)) {
      const currentArmor = this._getEquippedArmor(slotType);
      const currentTier = currentArmor ? this.getArmorTier(currentArmor.name) : 0;

      const hasBetter = items.some(
        (i) => this.getSlotType(i.name) === slotType && this.getArmorTier(i.name) > currentTier
      );
      if (hasBetter) return true;
    }

    return false;
  }

  /**
   * Автоматическая экипировка лучшей брони из инвентаря
   */
  async equipBestArmor() {
    if (!this.bot) return;

    const items = this.bot.inventory.items();

    for (const [slotType, destination] of Object.entries(ARMOR_SLOTS)) {
      const currentArmor = this._getEquippedArmor(slotType);
      const currentTier = currentArmor ? this.getArmorTier(currentArmor.name) : 0;

      const candidates = items.filter(i => {
        const st = this.getSlotType(i.name);
        return st === slotType && this.getArmorTier(i.name) > currentTier;
      }).sort((a, b) => this.getArmorTier(b.name) - this.getArmorTier(a.name));

      if (candidates.length > 0) {
        const best = candidates[0];
        try {
          await this.bot.equip(best, /** @type {any} */ (destination));
          if (this.logger) {
            this.logger.info(`ArmorManager: Equipped ${best.name} → ${destination}`);
          }
        } catch (err) {
          if (this.logger) {
            this.logger.warn(`ArmorManager: Failed to equip ${best.name}`);
          }
        }
      }
    }
  }

  /**
   * Получить экипированную броню в слоте
   * @private
   * @param {string} slotType 
   */
  _getEquippedArmor(slotType) {
    if (!this.bot) return null;
    const slotMap = /** @type {Record<string, number>} */ ({
      helmet: 5, chestplate: 6, leggings: 7, boots: 8
    });
    const slot = slotMap[slotType];
    if (slot === undefined) return null;
    return this.bot.inventory.slots[slot] || null;
  }
}
