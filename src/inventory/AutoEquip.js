/**
 * @file AutoEquip.js
 * @description Автоматическая экипировка инструментов и брони
 */

/** @typedef {import('mineflayer').Bot} Bot */

export class AutoEquip {
  /**
   * @param {Bot} bot
   * @param {import('./InventoryManager.js').InventoryManager} inventoryManager
   * @param {import('./ArmorManager.js').ArmorManager} armorManager
   * @param {any} [eventBus]
   * @param {any} [logger]
   * @param {{ intervalMs?: number }} [options]
   */
  constructor(bot, inventoryManager, armorManager, eventBus = undefined, logger = undefined, options = {}) {
    this.bot = bot;
    this.inventory = inventoryManager;
    this.armorManager = armorManager;
    this.eventBus = eventBus;
    this.logger = logger;
    this.intervalMs = options.intervalMs || 2000;
    this._interval = null;
  }

  start() {
    if (this._interval) return;
    // immediate check
    this._checkAndEquip().catch(() => {});
    this._interval = setInterval(() => {
      this._checkAndEquip().catch(() => {});
    }, this.intervalMs);
  }

  stop() {
    if (this._interval) {
      clearInterval(this._interval);
      this._interval = null;
    }
  }

  async _checkAndEquip() {
    if (!this.bot || !this.bot.inventory) return;

    try {
      // Equip best armor first
      if (this.armorManager && typeof this.armorManager.equipBestArmor === 'function') {
        await this.armorManager.equipBestArmor();
      }

      // Equip best tools (pickaxe, axe, shovel, sword, bow)
      await this._equipBestToolFor('_pickaxe');
      await this._equipBestToolFor('_axe');
      await this._equipBestToolFor('_shovel');
      await this._equipBestToolFor('_sword');
      // bows handled as ranged: try to keep in inventory, equip when appropriate

    } catch (e) {
      if (this.logger) this.logger.warn(`AutoEquip: check failed: ${e?.message || e}`);
    }
  }

  async _equipBestToolFor(suffix) {
    const items = this.bot.inventory.items();
    const candidates = items.filter(i => i.name.endsWith(suffix));
    if (!candidates || candidates.length === 0) return;
    const materialRank = (name) => {
      if (name.includes('netherite')) return 60;
      if (name.includes('diamond')) return 50;
      if (name.includes('iron')) return 40;
      if (name.includes('stone')) return 30;
      if (name.includes('golden') || name.includes('gold')) return 20;
      if (name.includes('wooden') || name.includes('wood')) return 10;
      return 0;
    };

    const getEnchantCount = (item) => {
      try {
        // try common locations for enchant tags safely
        const nbt = item && item.nbt;
        if (!nbt) return 0;
        // prismarine representation varies; try multiple paths
        const ench = nbt.value?.Enchantments || nbt.value?.ench || nbt.value?.tag?.ench;
        if (Array.isArray(ench)) return ench.length;
        // fallback for other shapes
        return Object.keys(nbt.value || {}).filter(k => /ench/i.test(k)).length;
      } catch (e) {
        return 0;
      }
    };

    const getDurabilityFactor = (item) => {
      try {
        // attempt common fields: Damage in nbt, damage property, or durability
        const nbt = item && item.nbt;
        const dmg = nbt?.value?.Damage?.value ?? item.damage ?? item.wear ?? item.durability;
        const max = item.maxDamage ?? item.maxDurability ?? 100;
        if (typeof dmg === 'number' && typeof max === 'number' && max > 0) {
          const remaining = Math.max(0, (max - dmg) / max);
          return remaining; // 0..1
        }
        return 1;
      } catch (e) {
        return 1;
      }
    };

    const scoreItem = (item) => {
      let score = materialRank(item.name || '');
      score += getEnchantCount(item) * 8;
      score += Math.round(getDurabilityFactor(item) * 10);
      return score;
    };

    candidates.sort((a, b) => scoreItem(b) - scoreItem(a));
    const best = candidates[0];

    const held = this.bot.heldItem;
    const heldScore = (held && held.name && held.name.endsWith(suffix)) ? scoreItem(held) : -1;
    const bestScore = scoreItem(best);

    if (bestScore > heldScore + 1) {
      try {
        await this.bot.equip(best, 'hand');
        if (this.logger) this.logger.info(`AutoEquip: Equipped best tool ${best.name} (score ${bestScore})`);
        if (this.eventBus) this.eventBus.emitEvent('autoequip.equipped', { item: best.name });
      } catch (e) {
        if (this.logger) this.logger.warn(`AutoEquip: Failed to equip ${best.name}`);
      }
    }

    // Try to equip shield to off-hand if available
    try {
      const shields = this.bot.inventory.items().filter(i => i.name === 'shield');
      if (shields.length > 0) {
        const offhand = this.bot.heldItemInHand?.offHand || this.bot.inventory.slots[40] || null;
        // if no shield currently in off-hand
        if (!offhand || (offhand && offhand.name !== 'shield')) {
          const shield = shields[0];
          await this.bot.equip(shield, 'off-hand');
          if (this.logger) this.logger.info('AutoEquip: Equipped shield to off-hand');
          if (this.eventBus) this.eventBus.emitEvent('autoequip.equipped', { item: 'shield', slot: 'off-hand' });
        }
      }
    } catch (e) {
      // ignore off-hand equip failures
    }
  }
}
