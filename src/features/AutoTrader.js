/**
 * @file AutoTrader.js
 * @description Автоматическая торговля с жителями деревни
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class AutoTrader {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    
    this.enabled = false;
    this.tradeInterval = null;
    this.tradeRadius = 32;
    this.maxTradesPerVillager = 3;
    this.tradedVillagers = new Map(); // villagerId -> tradeCount
  }

  /**
   * Включает автоторговлю
   */
  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.logger.info('[AutoTrader] Enabled');
    this._startTrading();
  }

  /**
   * Выключает автоторговлю
   */
  disable() {
    this.enabled = false;
    if (this.tradeInterval) {
      clearInterval(this.tradeInterval);
      this.tradeInterval = null;
    }
    this.logger.info('[AutoTrader] Disabled');
  }

  /**
   * Запускает цикл торговли
   * @private
   */
  _startTrading() {
    this.tradeInterval = setInterval(async () => {
      if (!this.enabled || !this.bot?.entity) return;
      
      try {
        await this._findAndTrade();
      } catch (err) {
        this.logger.error('[AutoTrader] Trade error', { error: err.message });
      }
    }, 10000); // Каждые 10 секунд
  }

  /**
   * Ищет жителей и торгует с ними
   * @private
   */
  async _findAndTrade() {
    const villager = this._findNearestVillager();
    if (!villager) return;
    
    // Проверяем лимит сделок
    const tradedCount = this.tradedVillagers.get(villager.id) || 0;
    if (tradedCount >= this.maxTradesPerVillager) return;
    
    this.logger.info(`[AutoTrader] Found villager at ${villager.position}`);
    
    // Подходим к жителю
    const pathfinderPkg = await import('mineflayer-pathfinder');
    const { goals } = pathfinderPkg.default || pathfinderPkg;
    const goal = new goals.GoalNear(villager.position.x, villager.position.y, villager.position.z, 2);
    
    try {
      await this.bot.pathfinder.goto(goal);
      
      // Открываем торговлю
      const tradeWindow = await this.bot.openVillager(villager);
      
      // Ищем выгодные сделки
      const trades = tradeWindow.trades;
      for (let i = 0; i < trades.length; i++) {
        const trade = trades[i];
        
        // Проверяем, есть ли у нас нужные предметы
        if (this._canTrade(trade)) {
          this.logger.info(`[AutoTrader] Trading: ${this._getTradeDescription(trade)}`);
          
          await this.bot.trade(tradeWindow, i);
          this.tradedVillagers.set(villager.id, tradedCount + 1);
          
          this.eventBus.emitEvent('trade:completed', {
            villager: villager.id,
            trade: this._getTradeDescription(trade)
          });
          
          break; // Одна сделка за раз
        }
      }
      
      tradeWindow.close();
      
    } catch (err) {
      this.logger.warn('[AutoTrader] Trade failed', { error: err.message });
    }
  }

  /**
   * Находит ближайшего жителя
   * @returns {Object|null}
   * @private
   */
  _findNearestVillager() {
    const pos = this.bot.entity.position;
    let nearest = null;
    let minDist = this.tradeRadius;
    
    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'villager' && entity.name !== 'wandering_trader') continue;
      
      const dist = entity.position?.distanceTo(pos);
      if (dist && dist < minDist) {
        minDist = dist;
        nearest = entity;
      }
    }
    
    return nearest;
  }

  /**
   * Проверяет, можем ли мы совершить сделку
   * @param {Object} trade 
   * @returns {boolean}
   * @private
   */
  _canTrade(trade) {
    if (!trade.inputItem1) return false;
    
    const item1 = this.bot.inventory.items().find(i => i.name === trade.inputItem1.name);
    if (!item1 || item1.count < trade.inputItem1.count) return false;
    
    if (trade.inputItem2) {
      const item2 = this.bot.inventory.items().find(i => i.name === trade.inputItem2.name);
      if (!item2 || item2.count < trade.inputItem2.count) return false;
    }
    
    return true;
  }

  /**
   * Формирует описание сделки
   * @param {Object} trade 
   * @returns {string}
   * @private
   */
  _getTradeDescription(trade) {
    const input1 = `${trade.inputItem1.count}x ${trade.inputItem1.name}`;
    const input2 = trade.inputItem2 ? ` + ${trade.inputItem2.count}x ${trade.inputItem2.name}` : '';
    const output = `${trade.outputItem.count}x ${trade.outputItem.name}`;
    return `${input1}${input2} → ${output}`;
  }

  /**
   * Получает статистику торговли
   * @returns {Object}
   */
  getStats() {
    return {
      enabled: this.enabled,
      villagersTraded: this.tradedVillagers.size,
      totalTrades: Array.from(this.tradedVillagers.values()).reduce((a, b) => a + b, 0)
    };
  }
}
