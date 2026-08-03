/**
 * @file AutoDefense.js
 * @description Автоматическая защита — отражает атаки, убегает от опасности
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class AutoDefense {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    
    this.enabled = true;
    this.pvpEnabled = false; // PvP выключен по умолчанию
    this.fleeThreshold = 6; // Убегать при HP < 6
    this.attackRange = 4;
    this.fleeDistance = 24;
    
    this._defenseInterval = null;
    this._lastAttacker = null;
    this._isFleeing = false;
  }

  /**
   * Включает автозащиту
   */
  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.logger.info('[AutoDefense] Enabled');
    this._startDefenseLoop();
  }

  /**
   * Выключает автозащиту
   */
  disable() {
    this.enabled = false;
    if (this._defenseInterval) {
      clearInterval(this._defenseInterval);
      this._defenseInterval = null;
    }
    this.logger.info('[AutoDefense] Disabled');
  }

  /**
   * Включает PvP-режим (атаковать игроков)
   */
  enablePvP() {
    this.pvpEnabled = true;
    this.logger.info('[AutoDefense] PvP mode enabled');
  }

  /**
   * Выключает PvP-режим
   */
  disablePvP() {
    this.pvpEnabled = false;
    this.logger.info('[AutoDefense] PvP mode disabled');
  }

  /**
   * Запускает цикл защиты
   * @private
   */
  _startDefenseLoop() {
    this._defenseInterval = setInterval(async () => {
      if (!this.enabled || !this.bot?.entity) return;
      
      try {
        await this._checkThreats();
      } catch (err) {
        this.logger.error('[AutoDefense] Error', { error: err.message });
      }
    }, 500); // Проверка каждые 500мс
  }

  /**
   * Проверяет угрозы и реагирует
   * @private
   */
  async _checkThreats() {
    const health = this.bot.health;
    const pos = this.bot.entity.position;
    
    // Критическое здоровье — убегаем!
    if (health <= this.fleeThreshold && !this._isFleeing) {
      await this._flee();
      return;
    }
    
    // Ищем ближайшую угрозу
    const threat = this._findNearestThreat();
    
    if (threat) {
      const distance = threat.position.distanceTo(pos);
      
      // Если угроза близко — атакуем или убегаем
      if (distance <= this.attackRange) {
        if (health > this.fleeThreshold) {
          await this._attack(threat);
        } else {
          await this._flee();
        }
      }
    }
  }

  /**
   * Находит ближайшую угрозу
   * @returns {Object|null}
   * @private
   */
  _findNearestThreat() {
    const pos = this.bot.entity.position;
    let nearest = null;
    let minDist = 16; // Радиус обнаружения
    
    for (const entity of Object.values(this.bot.entities)) {
      // Враждебные мобы
      if (entity.type === 'hostile') {
        const dist = entity.position?.distanceTo(pos);
        if (dist && dist < minDist) {
          minDist = dist;
          nearest = entity;
        }
      }
      
      // Игроки (только если PvP включен)
      if (this.pvpEnabled && entity.type === 'player' && entity.username !== this.bot.username) {
        const dist = entity.position?.distanceTo(pos);
        if (dist && dist < minDist) {
          minDist = dist;
          nearest = entity;
        }
      }
    }
    
    return nearest;
  }

  /**
   * Атакует цель
   * @param {Object} target 
   * @private
   */
  async _attack(target) {
    if (this._lastAttacker === target.id) return; // Уже атакуем
    
    this._lastAttacker = target.id;
    this.logger.info(`[AutoDefense] Attacking ${target.name || target.username}`);
    
    this.eventBus.emitEvent('defense:attack', {
      target: target.name || target.username,
      distance: target.position.distanceTo(this.bot.entity.position)
    });
    
    // Экипируем лучшее оружие
    await this._equipBestWeapon();
    
    // Атакуем
    this.bot.attack(target);
    
    // Сбрасываем через 2 секунды
    setTimeout(() => {
      this._lastAttacker = null;
    }, 2000);
  }

  /**
   * Убегает от опасности
   * @private
   */
  async _flee() {
    if (this._isFleeing) return;
    
    this._isFleeing = true;
    this.logger.warn('[AutoDefense] Fleeing from danger!');
    
    this.eventBus.emitEvent('defense:flee', { health: this.bot.health });
    
    // Находим безопасное направление (противоположное от угрозы)
    const threat = this._findNearestThreat();
    if (threat) {
      const pos = this.bot.entity.position;
      const threatPos = threat.position;
      
      // Вектор от угрозы
      const dx = pos.x - threatPos.x;
      const dz = pos.z - threatPos.z;
      
      // Нормализуем и умножаем на дистанцию
      const len = Math.sqrt(dx * dx + dz * dz) || 1;
      const fleeX = pos.x + (dx / len) * this.fleeDistance;
      const fleeZ = pos.z + (dz / len) * this.fleeDistance;
      
      // Бежим!
      const pathfinderPkg = await import('mineflayer-pathfinder');
      const { goals } = pathfinderPkg.default || pathfinderPkg;
      const goal = new goals.GoalNear(fleeX, pos.y, fleeZ, 2);
      
      try {
        await this.bot.pathfinder.goto(goal);
      } catch (err) {
        this.logger.warn('[AutoDefense] Flee failed', { error: err.message });
      }
    }
    
    this._isFleeing = false;
  }

  /**
   * Экипирует лучшее оружие из инвентаря
   * @private
   */
  async _equipBestWeapon() {
    const weapons = ['netherite_sword', 'diamond_sword', 'iron_sword', 'stone_sword', 'wooden_sword',
                     'netherite_axe', 'diamond_axe', 'iron_axe', 'stone_axe', 'wooden_axe'];
    
    for (const weaponName of weapons) {
      const weapon = this.bot.inventory.items().find(i => i.name === weaponName);
      if (weapon) {
        try {
          await this.bot.equip(weapon, 'hand');
          return;
        } catch (err) {
          // Игнорируем ошибки экипировки
        }
      }
    }
  }

  /**
   * Получает статус защиты
   * @returns {Object}
   */
  getStatus() {
    return {
      enabled: this.enabled,
      pvpEnabled: this.pvpEnabled,
      isFleeing: this._isFleeing,
      health: this.bot.health,
      fleeThreshold: this.fleeThreshold
    };
  }
}
