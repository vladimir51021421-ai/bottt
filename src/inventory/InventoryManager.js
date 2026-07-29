/**
 * @file InventoryManager.js
 * @description Менеджер инвентаря агента (заполненность, выгрузка предметов в сундук)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('prismarine-block').Block} Block
 */

export class InventoryManager {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   */
  constructor(bot, actuator, navigation) {
    this.bot = bot;
    this.actuator = actuator;
    this.navigation = navigation;
  }

  /**
   * Проверяет, заполнен ли инвентарь
   * @returns {boolean}
   */
  isFull() {
    if (!this.bot || !this.bot.inventory) return false;
    return this.bot.inventory.emptySlotCount() === 0;
  }

  /**
   * Складывает продукцию урожая в открытый сундук
   * @param {Block} chestBlock 
   * @param {string[]} cropItemNames 
   */
  async depositHarvestToChest(chestBlock, cropItemNames = ['wheat', 'carrot', 'potato', 'beetroot']) {
    await this.navigation.gotoNear(chestBlock.position.x, chestBlock.position.y, chestBlock.position.z, 1);
    const chestContainer = await this.actuator.openChest(chestBlock);

    const items = this.bot.inventory.items();
    for (const item of items) {
      if (cropItemNames.includes(item.name)) {
        await chestContainer.deposit(item.type, null, item.count);
      }
    }

    chestContainer.close();
  }
}
