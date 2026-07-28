/**
 * DecisionEngine - Главный мозг бота, принимает решения
 * @module decision/DecisionEngine
 */

class DecisionEngine {
  /**
   * Создаёт экземпляр DecisionEngine
   * @param {MemoryManager} memory - Менеджер памяти
   * @param {Object} planner - Планировщик задач
   * @param {Object} logger - Экземпляр Logger
   * @param {EventBus} eventBus - Шина событий
   * @param {Object} config - Конфигурация
   */
  constructor(memory, planner, logger, eventBus, config) {
    this.memory = memory;
    this.planner = planner;
    this.logger = logger;
    this.eventBus = eventBus;
    this.config = config;
    
    this.currentDecision = null;
    this.lastDecisionTime = 0;
    this.decisionCooldown = 1000; // мс между решениями
    
    this._setupPriorities();
  }

  /**
   * Настройка приоритетов решений
   * @private
   */
  _setupPriorities() {
    // Приоритеты от высшего к низшему
    this.priorities = [
      { name: 'SURVIVAL', weight: 100 },
      { name: 'COMBAT', weight: 90 },
      { name: 'HUNGER', weight: 80 },
      { name: 'HEALTH', weight: 75 },
      { name: 'FARMING', weight: 60 },
      { name: 'STORAGE', weight: 50 },
      { name: 'EXPLORATION', weight: 30 },
      { name: 'IDLE', weight: 10 }
    ];
  }

  /**
   * Принятие решения на основе состояния мира
   * @param {Object} worldState - Состояние мира
   * @returns {Object|null} Решение (задача)
   */
  decide(worldState) {
    if (!worldState) {
      return null;
    }

    const now = Date.now();
    if (now - this.lastDecisionTime < this.decisionCooldown) {
      return null;
    }
    this.lastDecisionTime = now;

    this.logger.debug('DecisionEngine evaluating...', { 
      health: worldState.health, 
      food: worldState.food,
      dangers: worldState.dangers.length
    });

    // Оценка каждой категории приоритетов
    const survivalNeed = this._evaluateSurvival(worldState);
    const combatNeed = this._evaluateCombat(worldState);
    const hungerNeed = this._evaluateHunger(worldState);
    const healthNeed = this._evaluateHealth(worldState);
    const farmingNeed = this._evaluateFarming(worldState);
    const storageNeed = this._evaluateStorage(worldState);

    // Выбор наивысшего приоритета
    const needs = [
      { type: 'SURVIVAL', need: survivalNeed, priority: 100 },
      { type: 'COMBAT', need: combatNeed, priority: 90 },
      { type: 'HUNGER', need: hungerNeed, priority: 80 },
      { type: 'HEALTH', need: healthNeed, priority: 75 },
      { type: 'FARMING', need: farmingNeed, priority: 60 },
      { type: 'STORAGE', need: storageNeed, priority: 50 }
    ];

    // Сортировка по произведению need * priority
    needs.sort((a, b) => (b.need * b.priority) - (a.need * a.priority));

    const topNeed = needs[0];
    
    if (topNeed.need <= 0) {
      // Нет срочных нужд - бездействие
      return this._createDecision('IDLE', 'No urgent needs');
    }

    const decision = this._createDecisionForType(topNeed.type, worldState);
    
    if (decision) {
      this.currentDecision = decision;
      this.logger.info('Decision made', { type: decision.type, reason: decision.reason });
      
      // Публикация события о новом решении
      this.eventBus.publish('decision:made', decision);
    }

    return decision;
  }

  /**
   * Создание решения для типа нужды
   * @param {string} type - Тип нужды
   * @param {Object} worldState - Состояние мира
   * @returns {Object|null} Решение
   * @private
   */
  _createDecisionForType(type, worldState) {
    switch (type) {
      case 'SURVIVAL':
        return this._handleSurvival(worldState);
      case 'COMBAT':
        return this._handleCombat(worldState);
      case 'HUNGER':
        return this._handleHunger(worldState);
      case 'HEALTH':
        return this._handleHealth(worldState);
      case 'FARMING':
        return this._handleFarming(worldState);
      case 'STORAGE':
        return this._handleStorage(worldState);
      default:
        return null;
    }
  }

  /**
   * Оценка выживания (лава, падение, и т.д.)
   * @param {Object} worldState - Состояние мира
   * @returns {number} Уровень нужды (0-1)
   * @private
   */
  _evaluateSurvival(worldState) {
    let need = 0;

    for (const danger of worldState.dangers) {
      if (danger.type === 'lava' && danger.distance < 2) {
        need = Math.max(need, 0.9);
      }
      if (danger.type === 'low_altitude') {
        need = Math.max(need, 0.8);
      }
    }

    return need;
  }

  /**
   * Оценка боевой ситуации
   * @param {Object} worldState - Состояние мира
   * @returns {number} Уровень нужды (0-1)
   * @private
   */
  _evaluateCombat(worldState) {
    if (!this.config.combat?.enabled) return 0;

    let need = 0;

    for (const hostile of worldState.entities.hostile) {
      const dist = Math.sqrt(
        Math.pow(hostile.position.x - worldState.position.x, 2) +
        Math.pow(hostile.position.z - worldState.position.z, 2)
      );
      
      if (dist < 4) {
        need = Math.max(need, 0.95);
      } else if (dist < 8) {
        need = Math.max(need, 0.7);
      } else if (dist < 16) {
        need = Math.max(need, 0.4);
      }
    }

    return need;
  }

  /**
   * Оценка голода
   * @param {Object} worldState - Состояние мира
   * @returns {number} Уровень нужды (0-1)
   * @private
   */
  _evaluateHunger(worldState) {
    if (worldState.food >= 18) return 0;
    if (worldState.food >= 14) return 0.3;
    if (worldState.food >= 10) return 0.5;
    if (worldState.food >= 6) return 0.7;
    return 0.9;
  }

  /**
   * Оценка здоровья
   * @param {Object} worldState - Состояние мира
   * @returns {number} Уровень нужды (0-1)
   * @private
   */
  _evaluateHealth(worldState) {
    const maxHealth = 20;
    const healthPercent = worldState.health / maxHealth;

    if (healthPercent >= 0.9) return 0;
    if (healthPercent >= 0.7) return 0.3;
    if (healthPercent >= 0.5) return 0.5;
    if (healthPercent >= 0.3) return 0.7;
    return 0.9;
  }

  /**
   * Оценка необходимости фарминга
   * @param {Object} worldState - Состояние мира
   * @returns {number} Уровень нужды (0-1)
   * @private
   */
  _evaluateFarming(worldState) {
    if (!this.config.farming?.enabled) return 0;

    let need = 0;
    const matureCrops = worldState.blocks.crops.filter(c => c.mature).length;
    const totalCrops = worldState.blocks.crops.length;

    if (matureCrops > 0) {
      need = Math.min(0.8, matureCrops / 10);
    }

    // Если день и нет других срочных нужд
    if (worldState.time.isDay && need === 0 && totalCrops > 0) {
      need = 0.3;
    }

    return need;
  }

  /**
   * Оценка необходимости разгрузки инвентаря
   * @param {Object} worldState - Состояние мира
   * @returns {number} Уровень нужды (0-1)
   * @private
   */
  _evaluateStorage(worldState) {
    const fullSlots = worldState.inventory.filter(i => i.count >= 64).length;
    const totalSlots = worldState.inventory.length;

    if (fullSlots >= 5) return 0.8;
    if (fullSlots >= 3) return 0.6;
    if (fullSlots >= 1) return 0.4;
    if (totalSlots >= 30) return 0.3;

    return 0;
  }

  /**
   * Обработка нужды выживания
   * @param {Object} worldState - Состояние мира
   * @returns {Object} Решение
   * @private
   */
  _handleSurvival(worldState) {
    for (const danger of worldState.dangers) {
      if (danger.type === 'lava') {
        return this._createDecision('MOVE_AWAY', 'Avoid lava', { danger });
      }
      if (danger.type === 'low_altitude') {
        return this._createDecision('MOVE_UP', 'Avoid low altitude', { y: worldState.position.y });
      }
    }
    return null;
  }

  /**
   * Обработка боевой нужды
   * @param {Object} worldState - Состояние мира
   * @returns {Object} Решение
   * @private
   */
  _handleCombat(worldState) {
    const nearestHostile = worldState.entities.hostile.reduce((nearest, current) => {
      const distCurrent = Math.sqrt(
        Math.pow(current.position.x - worldState.position.x, 2) +
        Math.pow(current.position.z - worldState.position.z, 2)
      );
      
      if (!nearest || distCurrent < nearest.dist) {
        return { entity: current, dist: distCurrent };
      }
      return nearest;
    }, null);

    if (nearestHostile && nearestHostile.dist < 4) {
      return this._createDecision('FIGHT', 'Defend from hostile mob', { 
        target: nearestHostile.entity,
        distance: nearestHostile.dist
      });
    }

    if (this.config.combat?.fleeFromHostile && nearestHostile && nearestHostile.dist < 8) {
      return this._createDecision('FLEE', 'Flee from hostile mob', {
        target: nearestHostile.entity,
        distance: nearestHostile.dist
      });
    }

    return null;
  }

  /**
   * Обработка нужды в еде
   * @param {Object} worldState - Состояние мира
   * @returns {Object} Решение
   * @private
   */
  _handleHunger(worldState) {
    const foodItem = worldState.inventory.find(i => 
      ['bread', 'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'golden_carrot', 'potato'].includes(i.name)
    );

    if (foodItem) {
      return this._createDecision('EAT', 'Eat food to restore hunger', { food: foodItem });
    }

    return this._createDecision('FIND_FOOD', 'Need to find or cook food');
  }

  /**
   * Обработка нужды в здоровье
   * @param {Object} worldState - Состояние мира
   * @returns {Object} Решение
   * @private
   */
  _handleHealth(worldState) {
    if (worldState.health < 10) {
      return this._createDecision('REST', 'Rest to regenerate health', { health: worldState.health });
    }
    return null;
  }

  /**
   * Обработка нужды в фарминге
   * @param {Object} worldState - Состояние мира
   * @returns {Object} Решение
   * @private
   */
  _handleFarming(worldState) {
    const matureCrops = worldState.blocks.crops.filter(c => c.mature);
    
    if (matureCrops.length > 0) {
      return this._createDecision('HARVEST', 'Harvest mature crops', { 
        crops: matureCrops.slice(0, 10)
      });
    }

    return null;
  }

  /**
   * Обработка нужды в разгрузке
   * @param {Object} worldState - Состояние мира
   * @returns {Object} Решение
   * @private
   */
  _handleStorage(worldState) {
    const chests = worldState.blocks.chests;
    
    if (chests.length > 0) {
      return this._createDecision('DEPOSIT', 'Deposit items to chest', { 
        chests: chests.slice(0, 5)
      });
    }

    return this._createDecision('FIND_STORAGE', 'Need to find storage');
  }

  /**
   * Создание объекта решения
   * @param {string} type - Тип решения
   * @param {string} reason - Причина
   * @param {Object} [data] - Дополнительные данные
   * @returns {Object} Решение
   * @private
   */
  _createDecision(type, reason, data = {}) {
    return {
      type,
      reason,
      data,
      timestamp: Date.now(),
      priority: this.priorities.find(p => p.name === type)?.weight || 0
    };
  }

  /**
   * Получение текущего решения
   * @returns {Object|null} Текущее решение
   */
  getCurrentDecision() {
    return this.currentDecision;
  }

  /**
   * Сброс текущего решения
   */
  resetDecision() {
    this.currentDecision = null;
    this.logger.debug('Decision reset');
  }
}

module.exports = DecisionEngine;
