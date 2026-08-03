/**
 * @file VillagerTradingAI.js
 * @description AI для автоматической торговли с жителями — поиск выгодных сделок
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Ценность предметов в изумрудах (для оценки выгодности)
 */
const ITEM_VALUES = Object.freeze({
  emerald: 1,
  diamond: 8,
  iron_ingot: 0.25,
  gold_ingot: 0.5,
  wheat: 0.05,
  carrot: 0.05,
  potato: 0.05,
  bread: 0.1,
  coal: 0.1,
  book: 0.5,
  paper: 0.1,
  leather: 0.2,
  rotten_flesh: 0.05,
  string: 0.1,
  feather: 0.05,
  egg: 0.05,
  pumpkin: 0.1,
  melon: 0.05
});

/**
 * Приоритетные профессии жителей
 */
const PROFESSION_PRIORITY = Object.freeze({
  librarian: 10,    // Книги, зачарования
  fletcher: 8,      // Стрелы, луки
  armorer: 7,       // Броня
  weaponsmith: 7,   // Оружие
  toolsmith: 7,     // Инструменты
  farmer: 5,        // Еда
  cleric: 4,        // Редстоун, лазурит
  butcher: 3,       // Мясо
  fisherman: 2,     // Рыба
  shepherd: 2,      // Шерсть
  leatherworker: 2, // Кожа
  mason: 1,         // Камень
  nitwit: 0,        // Бесполезен
  none: 0
});

export class VillagerTradingAI {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.searchRadius]
   * @param {number} [options.minProfitRatio]
   * @param {number} [options.maxTradesPerVillager]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.searchRadius = options.searchRadius || 48;
    this.minProfitRatio = options.minProfitRatio || 1.2; // Минимум 20% выгоды
    this.maxTradesPerVillager = options.maxTradesPerVillager || 5;

    /** @type {Map<number, { trades: number, lastTrade: number }>} */
    this._villagerHistory = new Map();
    this._isTrading = false;
  }

  /**
   * Поиск и выполнение выгодных сделок
   * @returns {Promise<{ traded: number, profit: number }>}
   */
  async findAndExecuteTrades() {
    if (this._isTrading) return { traded: 0, profit: 0 };
    this._isTrading = true;

    let totalTraded = 0;
    let totalProfit = 0;

    try {
      const villagers = this._findVillagers();
      
      // Сортируем по приоритету профессии
      const sorted = villagers.sort((a, b) => {
        const profA = this._getVillagerProfession(a);
        const profB = this._getVillagerProfession(b);
        return (PROFESSION_PRIORITY[profB] || 0) - (PROFESSION_PRIORITY[profA] || 0);
      });

      for (const villager of sorted) {
        const result = await this._tradeWithVillager(villager);
        totalTraded += result.traded;
        totalProfit += result.profit;
      }

      return { traded: totalTraded, profit: totalProfit };
    } finally {
      this._isTrading = false;
    }
  }

  /**
   * Поиск жителей в радиусе
   * @returns {Array}
   * @private
   */
  _findVillagers() {
    const pos = this.bot.entity?.position;
    if (!pos) return [];

    const villagers = [];
    for (const entity of Object.values(this.bot.entities)) {
      if (entity.name !== 'villager' && entity.name !== 'wandering_trader') continue;
      
      const dist = entity.position?.distanceTo(pos);
      if (dist && dist <= this.searchRadius) {
        villagers.push(entity);
      }
    }
    return villagers;
  }

  /**
   * Получение профессии жителя
   * @param {Object} villager
   * @returns {string}
   * @private
   */
  _getVillagerProfession(villager) {
    // Профессия определяется по metadata или villagerData
    const data = villager.villagerData || villager.metadata;
    if (data?.profession) return data.profession;
    if (typeof data === 'number') {
      const professions = ['none', 'armorer', 'butcher', 'cartographer', 'cleric', 
                          'farmer', 'fisherman', 'fletcher', 'leatherworker', 
                          'librarian', 'mason', 'nitwit', 'shepherd', 'toolsmith', 'weaponsmith'];
      return professions[data] || 'none';
    }
    return 'none';
  }

  /**
   * Торговля с конкретным жителем
   * @param {Object} villager
   * @returns {Promise<{ traded: number, profit: number }>}
   * @private
   */
  async _tradeWithVillager(villager) {
    const history = this._villagerHistory.get(villager.id) || { trades: 0, lastTrade: 0 };
    
    // Проверка лимита
    if (history.trades >= this.maxTradesPerVillager) {
      return { traded: 0, profit: 0 };
    }

    // Кулдаун 30 секунд между сделками с одним жителем
    if (Date.now() - history.lastTrade < 30000) {
      return { traded: 0, profit: 0 };
    }

    let traded = 0;
    let profit = 0;

    try {
      // Подходим к жителю
      const pathfinderPkg = await import('mineflayer-pathfinder');
      const { goals } = pathfinderPkg.default || pathfinderPkg;
      const goal = new goals.GoalNear(villager.position.x, villager.position.y, villager.position.z, 2);
      await this.bot.pathfinder.goto(goal);

      // Открываем торговлю
      const tradeWindow = await this.bot.openVillager(villager);
      const trades = tradeWindow.trades || [];

      // Анализируем и сортируем сделки по выгодности
      const analyzedTrades = trades
        .map((trade, index) => ({
          trade,
          index,
          profitRatio: this._calculateProfitRatio(trade)
        }))
        .filter(t => t.profitRatio >= this.minProfitRatio && this._canAfford(t.trade))
        .sort((a, b) => b.profitRatio - a.profitRatio);

      // Выполняем лучшие сделки
      for (const { trade, index, profitRatio } of analyzedTrades.slice(0, 3)) {
        try {
          await this.bot.trade(tradeWindow, index);
          traded++;
          profit += (profitRatio - 1) * this._getTradeCost(trade);
          
          this.logger?.info(`[TradingAI] Traded: ${this._describeTrade(trade)} (profit: ${(profitRatio * 100 - 100).toFixed(0)}%)`);
          this.eventBus?.emitEvent('trading:deal', {
            villager: villager.id,
            trade: this._describeTrade(trade),
            profitRatio
          });
        } catch (err) {
          this.logger?.warn('[TradingAI] Trade failed', { error: err.message });
        }
      }

      tradeWindow.close();

      // Обновляем историю
      this._villagerHistory.set(villager.id, {
        trades: history.trades + traded,
        lastTrade: Date.now()
      });

    } catch (err) {
      this.logger?.warn('[TradingAI] Failed to trade with villager', { error: err.message });
    }

    return { traded, profit };
  }

  /**
   * Расчёт выгодности сделки
   * @param {Object} trade
   * @returns {number} Коэффициент выгоды (>1 = выгодно)
   * @private
   */
  _calculateProfitRatio(trade) {
    const inputValue = this._getItemValue(trade.inputItem1) * (trade.inputItem1?.count || 1);
    const input2Value = trade.inputItem2 
      ? this._getItemValue(trade.inputItem2) * (trade.inputItem2?.count || 1)
      : 0;
    const outputValue = this._getItemValue(trade.outputItem) * (trade.outputItem?.count || 1);

    const totalInput = inputValue + input2Value;
    if (totalInput === 0) return outputValue > 0 ? 10 : 0;

    return outputValue / totalInput;
  }

  /**
   * Стоимость сделки в "изумрудном эквиваленте"
   * @param {Object} trade
   * @returns {number}
   * @private
   */
  _getTradeCost(trade) {
    return this._getItemValue(trade.inputItem1) * (trade.inputItem1?.count || 1);
  }

  /**
   * Ценность предмета
   * @param {Object} item
   * @returns {number}
   * @private
   */
  _getItemValue(item) {
    if (!item?.name) return 0;
    return ITEM_VALUES[item.name] || 0.1;
  }

  /**
   * Проверка, можем ли позволить сделку
   * @param {Object} trade
   * @returns {boolean}
   * @private
   */
  _canAfford(trade) {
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
   * Описание сделки
   * @param {Object} trade
   * @returns {string}
   * @private
   */
  _describeTrade(trade) {
    const in1 = `${trade.inputItem1?.count || 0}x ${trade.inputItem1?.name || '?'}`;
    const in2 = trade.inputItem2 ? ` + ${trade.inputItem2.count}x ${trade.inputItem2.name}` : '';
    const out = `${trade.outputItem?.count || 0}x ${trade.outputItem?.name || '?'}`;
    return `${in1}${in2} → ${out}`;
  }

  /**
   * Статистика торговли
   * @returns {Object}
   */
  getStats() {
    return {
      villagersTraded: this._villagerHistory.size,
      totalTrades: Array.from(this._villagerHistory.values()).reduce((a, b) => a + b.trades, 0)
    };
  }
}