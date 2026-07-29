/**
 * @file ToolManager.js
 * @description Менеджер инструментов (прочность, подбор лучшей мотыги/топора)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('prismarine-item').Item} Item
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 */

export class ToolManager {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   */
  constructor(bot, actuator) {
    this.bot = bot;
    this.actuator = actuator;
    this.hoeNames = ['netherite_hoe', 'diamond_hoe', 'iron_hoe', 'stone_hoe', 'wooden_hoe'];
  }

  /**
   * Находит и экипирует лучшую мотыгу в инвентаре
   */
  async equipBestHoe() {
    if (!this.bot || !this.bot.inventory) return false;

    const items = this.bot.inventory.items();
    for (const hoeName of this.hoeNames) {
      const hoe = items.find(i => i.name === hoeName);
      if (hoe) {
        await this.actuator.equip(hoe, 'hand');
        return true;
      }
    }
    return false;
  }
}
