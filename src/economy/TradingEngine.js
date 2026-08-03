/**
 * @file TradingEngine.js
 * @description Система торговли с жителями (Villager Trading)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class TradingEngine {
  /**
   * @param {Bot} bot 
   * @param {PathfinderAdapter} navigation 
   * @param {SQLiteMemoryStorage} [storage] 
   * @param {Logger} [logger] 
   */
  constructor(bot, navigation, storage = undefined, logger = undefined) {
    this.bot = bot;
    this.navigation = navigation;
    this.storage = storage;
    this.logger = logger;
  }

  /**
   * Сканирование и получение всех доступных сделок у жителей поблизости
   * @param {number} [radius=16] 
   * @returns {Promise<Array<{ villagerId: number, profession?: string, trades: any[] }>>}
   */
  async scanVillagers(radius = 16) {
    if (!this.bot) return [];

    const villagers = Object.values(this.bot.entities).filter(e => {
      if (!e || !e.position) return false;
      return e.name === 'villager' && this.bot.entity.position.distanceTo(e.position) <= radius;
    });

    const results = [];

    for (const villager of villagers) {
      try {
        await this.navigation.goTo(villager.position);
        const merchant = await this.bot.openVillager(villager);
        const trades = merchant.trades || [];
        
        results.push({
          villagerId: villager.id,
          trades
        });

        if (this.storage) {
          this.storage.saveLocation({
            id: `villager_${villager.id}`,
            name: `Villager ${villager.id}`,
            x: villager.position.x,
            y: villager.position.y,
            z: villager.position.z,
            category: 'villager',
            notes: `Trades count: ${trades.length}`
          });
        }

        merchant.close();
      } catch (err) {
        if (this.logger) {
          this.logger.warn(`TradingEngine: Failed to open villager ${villager.id}`);
        }
      }
    }

    return results;
  }

  /**
   * Совершение конкретной сделки с жителем
   * @param {import('prismarine-entity').Entity} villager 
   * @param {number} tradeIndex 
   * @param {number} [times=1] 
   */
  async executeTrade(villager, tradeIndex, times = 1) {
    if (!this.bot || !villager) return;

    await this.navigation.goTo(villager.position);
    const merchant = await this.bot.openVillager(villager);

    if (this.logger) {
      this.logger.info(`TradingEngine: Executing trade #${tradeIndex} x ${times} with villager`);
    }

    await this.bot.trade(merchant, tradeIndex, times);
    merchant.close();
  }
}
