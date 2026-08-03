/**
 * @file HomeSystem.js
 * @description Система умного дома — бот запоминает дом, возвращается, защищает
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class HomeSystem {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    
    this.homePosition = null;
    this.homeRadius = 32; // Радиус защиты дома
    this.chestPositions = [];
    this.bedPosition = null;
    this.farmPositions = [];
    
    this._autoReturnEnabled = true;
    this._guardEnabled = false;
  }

  /**
   * Устанавливает текущую позицию как дом
   */
  setHome() {
    const pos = this.bot.entity?.position;
    if (!pos) return false;
    
    this.homePosition = {
      x: Math.floor(pos.x),
      y: Math.floor(pos.y),
      z: Math.floor(pos.z)
    };
    
    this.logger.info(`[Home] Home set at ${this.homePosition.x}, ${this.homePosition.y}, ${this.homePosition.z}`);
    this.eventBus.emitEvent('home:set', this.homePosition);
    
    // Автоматически сканируем территорию
    this._scanHomeArea();
    
    return true;
  }

  /**
   * Сканирует территорию дома — находит сундуки, кровати, фермы
   * @private
   */
  _scanHomeArea() {
    if (!this.homePosition) return;
    
    const { x, y, z } = this.homePosition;
    const radius = this.homeRadius;
    
    this.chestPositions = [];
    this.farmPositions = [];
    
    // Сканируем блоки в радиусе
    for (let dx = -radius; dx <= radius; dx += 2) {
      for (let dy = -5; dy <= 5; dy++) {
        for (let dz = -radius; dz <= radius; dz += 2) {
          const block = this.bot.blockAt(this.bot.entity.position.offset(dx, dy, dz));
          if (!block) continue;
          
          // Сундуки
          if (block.name === 'chest' || block.name === 'barrel') {
            this.chestPositions.push({ x: block.position.x, y: block.position.y, z: block.position.z });
          }
          
          // Кровати
          if (block.name.includes('bed')) {
            this.bedPosition = { x: block.position.x, y: block.position.y, z: block.position.z };
          }
          
          // Фермы (пашня)
          if (block.name === 'farmland') {
            this.farmPositions.push({ x: block.position.x, y: block.position.y, z: block.position.z });
          }
        }
      }
    }
    
    this.logger.info(`[Home] Scanned: ${this.chestPositions.length} chests, ${this.farmPositions.length} farmland, bed: ${this.bedPosition ? 'yes' : 'no'}`);
  }

  /**
   * Возвращается домой
   * @returns {Promise<boolean>}
   */
  async goHome() {
    if (!this.homePosition) {
      this.logger.warn('[Home] No home position set');
      return false;
    }
    
    this.logger.info('[Home] Returning home...');
    this.eventBus.emitEvent('home:returning', this.homePosition);
    
    // Используем pathfinder для возврата (динамический импорт для ESM)
    const pathfinderPkg = await import('mineflayer-pathfinder');
    const { goals } = pathfinderPkg.default || pathfinderPkg;
    const goal = new goals.GoalBlock(this.homePosition.x, this.homePosition.y, this.homePosition.z);
    
    try {
      await this.bot.pathfinder.goto(goal);
      this.logger.info('[Home] Arrived home');
      this.eventBus.emitEvent('home:arrived', this.homePosition);
      return true;
    } catch (err) {
      this.logger.error('[Home] Failed to return home', { error: err.message });
      return false;
    }
  }

  /**
   * Проверяет, находится ли бот дома
   * @returns {boolean}
   */
  isAtHome() {
    if (!this.homePosition || !this.bot.entity) return false;
    
    const pos = this.bot.entity.position;
    const distance = Math.sqrt(
      Math.pow(pos.x - this.homePosition.x, 2) +
      Math.pow(pos.z - this.homePosition.z, 2)
    );
    
    return distance <= this.homeRadius;
  }

  /**
   * Включает режим охраны дома
   */
  enableGuard() {
    this._guardEnabled = true;
    this.logger.info('[Home] Guard mode enabled');
    this._startGuardLoop();
  }

  /**
   * Выключает режим охраны
   */
  disableGuard() {
    this._guardEnabled = false;
    this.logger.info('[Home] Guard mode disabled');
  }

  /**
   * Цикл охраны — атакует враждебных мобов рядом с домом
   * @private
   */
  _startGuardLoop() {
    if (!this._guardEnabled) return;
    
    setInterval(() => {
      if (!this._guardEnabled || !this.homePosition) return;
      
      // Ищем враждебных мобов рядом с домом
      for (const entity of Object.values(this.bot.entities)) {
        if (entity.type !== 'hostile') continue;
        
        const distance = entity.position?.distanceTo(this.bot.entity.position);
        if (distance && distance < this.homeRadius) {
          this.logger.info(`[Home] Guard: attacking ${entity.name}`);
          this.eventBus.emitEvent('home:threat', { entity: entity.name, distance });
          
          // Атакуем
          this.bot.attack(entity);
          break;
        }
      }
    }, 2000);
  }

  /**
   * Получает ближайший сундук
   * @returns {Object|null}
   */
  getNearestChest() {
    if (this.chestPositions.length === 0) return null;
    
    const pos = this.bot.entity?.position;
    if (!pos) return this.chestPositions[0];
    
    let nearest = null;
    let minDist = Infinity;
    
    for (const chest of this.chestPositions) {
      const dist = Math.sqrt(
        Math.pow(pos.x - chest.x, 2) +
        Math.pow(pos.z - chest.z, 2)
      );
      if (dist < minDist) {
        minDist = dist;
        nearest = chest;
      }
    }
    
    return nearest;
  }

  /**
   * Получает статус дома
   * @returns {Object}
   */
  getStatus() {
    return {
      hasHome: !!this.homePosition,
      position: this.homePosition,
      chests: this.chestPositions.length,
      farms: this.farmPositions.length,
      hasBed: !!this.bedPosition,
      isAtHome: this.isAtHome(),
      guardEnabled: this._guardEnabled
    };
  }
}
