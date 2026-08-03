/**
 * @file SelfLearning.js
 * @description Обучение на собственном опыте — улучшение стратегий
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 */

/**
 * @typedef {Object} Experience
 * @property {string} id
 * @property {string} action
 * @property {Object} context
 * @property {Object} result
 * @property {number} reward
 * @property {number} timestamp
 */

/**
 * @typedef {Object} Strategy
 * @property {string} id
 * @property {string} name
 * @property {Object} conditions
 * @property {Object} actions
 * @property {number} successRate
 * @property {number} usageCount
 */

export class SelfLearning {
  /**
   * @param {SQLiteMemoryStorage} storage
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.learningRate]
   * @param {number} [options.explorationRate]
   * @param {number} [options.maxExperiences]
   */
  constructor(storage, logger = undefined, eventBus = undefined, options = {}) {
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    this.learningRate = options.learningRate || 0.1;
    this.explorationRate = options.explorationRate || 0.2;
    this.maxExperiences = options.maxExperiences || 1000;

    /** @type {Map<string, Experience>} */
    this._experiences = new Map();
    
    /** @type {Map<string, Strategy>} */
    this._strategies = new Map();
    
    /** @type {Map<string, number>} */
    this._qTable = new Map(); // state-action -> Q-value

    this._initialized = false;
  }

  /**
   * Инициализация — загрузка из БД
   */
  async init() {
    if (this._initialized) return;

    try {
      const experiences = this.storage.load('learning_experiences', []);
      for (const exp of experiences) {
        this._experiences.set(exp.id, exp);
      }

      const strategies = this.storage.load('learning_strategies', []);
      for (const strat of strategies) {
        this._strategies.set(strat.id, strat);
      }

      const qTable = this.storage.load('learning_qtable', {});
      for (const [key, value] of Object.entries(qTable)) {
        this._qTable.set(key, value);
      }

      this._initialized = true;
      this.logger?.info(`[SelfLearning] Loaded ${this._experiences.size} experiences, ${this._strategies.size} strategies`);
    } catch (err) {
      this.logger?.warn('[SelfLearning] Init failed', { error: err.message });
    }
  }

  /**
   * Запись опыта
   * @param {string} action
   * @param {Object} context
   * @param {Object} result
   * @param {number} reward — положительный = успех, отрицательный = неудача
   */
  async recordExperience(action, context, result, reward) {
    await this.init();

    const id = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const experience = {
      id,
      action,
      context: this._normalizeContext(context),
      result,
      reward,
      timestamp: Date.now()
    };

    this._experiences.set(id, experience);

    // Ограничение размера
    if (this._experiences.size > this.maxExperiences) {
      const oldestKey = this._experiences.keys().next().value;
      this._experiences.delete(oldestKey);
    }

    // Обновление Q-таблицы
    this._updateQValue(action, context, reward);

    // Обновление стратегий
    this._updateStrategies(action, context, reward);

    // Персистентное сохранение
    this._persist();

    this.eventBus?.emitEvent('learning:experience', { action, reward });
  }

  /**
   * Получение рекомендуемого действия
   * @param {Object} context
   * @param {string[]} availableActions
   * @returns {string}
   */
  async recommendAction(context, availableActions) {
    await this.init();

    // Exploration vs Exploitation
    if (Math.random() < this.explorationRate) {
      // Exploration: случайный выбор
      return availableActions[Math.floor(Math.random() * availableActions.length)];
    }

    // Exploitation: выбор лучшего действия по Q-таблице
    const normalizedContext = this._normalizeContext(context);
    let bestAction = availableActions[0];
    let bestValue = -Infinity;

    for (const action of availableActions) {
      const key = this._getStateActionKey(normalizedContext, action);
      const value = this._qTable.get(key) || 0;
      
      if (value > bestValue) {
        bestValue = value;
        bestAction = action;
      }
    }

    return bestAction;
  }

  /**
   * Получение лучшей стратегии для контекста
   * @param {Object} context
   * @returns {Strategy|null}
   */
  async getBestStrategy(context) {
    await this.init();

    const normalizedContext = this._normalizeContext(context);
    let bestStrategy = null;
    let bestScore = -Infinity;

    for (const strategy of this._strategies.values()) {
      const matchScore = this._matchContext(normalizedContext, strategy.conditions);
      if (matchScore > 0) {
        const score = matchScore * strategy.successRate;
        if (score > bestScore) {
          bestScore = score;
          bestStrategy = strategy;
        }
      }
    }

    return bestStrategy;
  }

  /**
   * Обновление Q-значения
   * @param {string} action
   * @param {Object} context
   * @param {number} reward
   * @private
   */
  _updateQValue(action, context, reward) {
    const normalizedContext = this._normalizeContext(context);
    const key = this._getStateActionKey(normalizedContext, action);
    
    const oldValue = this._qTable.get(key) || 0;
    const newValue = oldValue + this.learningRate * (reward - oldValue);
    
    this._qTable.set(key, newValue);
  }

  /**
   * Обновление стратегий на основе опыта
   * @param {string} action
   * @param {Object} context
   * @param {number} reward
   * @private
   */
  _updateStrategies(action, context, reward) {
    const normalizedContext = this._normalizeContext(context);
    
    // Ищем подходящую стратегию
    for (const strategy of this._strategies.values()) {
      if (this._matchContext(normalizedContext, strategy.conditions) > 0.8) {
        // Обновляем статистику
        strategy.usageCount++;
        const successDelta = reward > 0 ? 1 : 0;
        strategy.successRate = strategy.successRate * 0.9 + successDelta * 0.1;
        return;
      }
    }

    // Создаём новую стратегию если награда высокая
    if (reward > 0.5) {
      const id = `strat_${Date.now()}`;
      this._strategies.set(id, {
        id,
        name: `Strategy for ${action}`,
        conditions: normalizedContext,
        actions: { primary: action },
        successRate: 0.5 + reward * 0.5,
        usageCount: 1
      });
    }
  }

  /**
   * Нормализация контекста для сравнения
   * @param {Object} context
   * @returns {Object}
   * @private
   */
  _normalizeContext(context) {
    const normalized = {};
    
    // Дискретизация числовых значений
    for (const [key, value] of Object.entries(context)) {
      if (typeof value === 'number') {
        if (key.includes('health') || key.includes('food')) {
          normalized[key] = value < 5 ? 'low' : value < 15 ? 'medium' : 'high';
        } else if (key.includes('distance')) {
          normalized[key] = value < 5 ? 'near' : value < 20 ? 'medium' : 'far';
        } else {
          normalized[key] = Math.round(value / 10) * 10;
        }
      } else {
        normalized[key] = value;
      }
    }
    
    return normalized;
  }

  /**
   * Ключ состояние-действие
   * @param {Object} context
   * @param {string} action
   * @returns {string}
   * @private
   */
  _getStateActionKey(context, action) {
    const contextStr = Object.entries(context)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join(',');
    return `${contextStr}|${action}`;
  }

  /**
   * Сравнение контекстов
   * @param {Object} context1
   * @param {Object} context2
   * @returns {number} 0-1
   * @private
   */
  _matchContext(context1, context2) {
    const keys1 = Object.keys(context1);
    const keys2 = Object.keys(context2);
    const allKeys = new Set([...keys1, ...keys2]);
    
    let matches = 0;
    for (const key of allKeys) {
      if (context1[key] === context2[key]) {
        matches++;
      }
    }
    
    return allKeys.size > 0 ? matches / allKeys.size : 0;
  }

  /**
   * Персистентное сохранение
   * @private
   */
  _persist() {
    try {
      this.storage.save('learning_experiences', Array.from(this._experiences.values()));
      this.storage.save('learning_strategies', Array.from(this._strategies.values()));
      this.storage.save('learning_qtable', Object.fromEntries(this._qTable));
    } catch (err) {
      this.logger?.warn('[SelfLearning] Persist failed', { error: err.message });
    }
  }

  /**
   * Статистика обучения
   * @returns {Object}
   */
  getStats() {
    const strategies = Array.from(this._strategies.values());
    return {
      totalExperiences: this._experiences.size,
      totalStrategies: strategies.length,
      avgSuccessRate: strategies.length > 0 
        ? strategies.reduce((a, s) => a + s.successRate, 0) / strategies.length 
        : 0,
      qTableSize: this._qTable.size,
      explorationRate: this.explorationRate
    };
  }

  /**
   * Сброс обучения
   */
  async reset() {
    this._experiences.clear();
    this._strategies.clear();
    this._qTable.clear();
    this._persist();
    this.logger?.info('[SelfLearning] Learning data reset');
  }
}