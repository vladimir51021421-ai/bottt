/**
 * @file AutoSleep.js
 * @description Автоматический сон — бот спит ночью, чтобы пропустить её
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class AutoSleep {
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
    this.isSleeping = false;
    this.bedPosition = null;
    this._checkInterval = null;
  }

  /**
   * Включает автосон
   */
  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.logger.info('[AutoSleep] Enabled');
    this._startCheckLoop();
  }

  /**
   * Выключает автосон
   */
  disable() {
    this.enabled = false;
    if (this._checkInterval) {
      clearInterval(this._checkInterval);
      this._checkInterval = null;
    }
    this.logger.info('[AutoSleep] Disabled');
  }

  /**
   * Запускает цикл проверки времени
   * @private
   */
  _startCheckLoop() {
    this._checkInterval = setInterval(async () => {
      if (!this.enabled || !this.bot?.entity) return;
      
      try {
        await this._checkAndSleep();
      } catch (err) {
        this.logger.error('[AutoSleep] Error', { error: err.message });
      }
    }, 5000); // Проверка каждые 5 секунд
  }

  /**
   * Проверяет время и ложится спать если ночь
   * @private
   */
  async _checkAndSleep() {
    if (this.isSleeping) return;
    
    const timeOfDay = this.bot.time?.timeOfDay || 0;
    const isNight = timeOfDay >= 13000 && timeOfDay <= 23000;
    
    if (isNight) {
      this.logger.info('[AutoSleep] Night detected, going to sleep...');
      await this.goToSleep();
    }
  }

  /**
   * Ложится спать
   * @returns {Promise<boolean>}
   */
  async goToSleep() {
    if (this.isSleeping) return true;
    
    // Ищем кровать
    const bed = this._findBed();
    if (!bed) {
      this.logger.warn('[AutoSleep] No bed found nearby');
      return false;
    }
    
    this.bedPosition = bed.position;
    this.logger.info(`[AutoSleep] Found bed at ${bed.position.x}, ${bed.position.y}, ${bed.position.z}`);
    
    try {
      // Подходим к кровати
      const pathfinderPkg = await import('mineflayer-pathfinder');
      const { goals } = pathfinderPkg.default || pathfinderPkg;
      await this.bot.pathfinder.goto(new goals.GoalNear(
        bed.position.x,
        bed.position.y,
        bed.position.z,
        2
      ));
      
      // Ложимся спать
      await this.bot.sleep(bed);
      this.isSleeping = true;
      
      this.logger.info('[AutoSleep] Sleeping...');
      this.eventBus.emitEvent('sleep:started', { position: bed.position });
      
      // Ждём пробуждения
      this.bot.once('wake', () => {
        this.isSleeping = false;
        this.logger.info('[AutoSleep] Woke up');
        this.eventBus.emitEvent('sleep:ended', {});
      });
      
      return true;
      
    } catch (err) {
      this.logger.error('[AutoSleep] Failed to sleep', { error: err.message });
      this.isSleeping = false;
      return false;
    }
  }

  /**
   * Просыпается
   */
  async wakeUp() {
    if (!this.isSleeping) return;
    
    try {
      await this.bot.wake();
      this.isSleeping = false;
      this.logger.info('[AutoSleep] Woke up manually');
    } catch (err) {
      this.logger.warn('[AutoSleep] Failed to wake up', { error: err.message });
    }
  }

  /**
   * Находит кровать рядом
   * @returns {Object|null}
   * @private
   */
  _findBed() {
    const pos = this.bot.entity.position;
    const searchRadius = 16;
    
    for (let dx = -searchRadius; dx <= searchRadius; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dz = -searchRadius; dz <= searchRadius; dz++) {
          const block = this.bot.blockAt(pos.offset(dx, dy, dz));
          if (block && block.name.includes('bed') && !block.name.includes('bedrock')) {
            return block;
          }
        }
      }
    }
    
    return null;
  }

  /**
   * Ставит кровать (если есть в инвентаре)
   * @returns {Promise<boolean>}
   */
  async placeBed() {
    const bed = this.bot.inventory.items().find(i => i.name.includes('bed') && !i.name.includes('bedrock'));
    if (!bed) {
      this.logger.warn('[AutoSleep] No bed in inventory');
      return false;
    }
    
    const pos = this.bot.entity.position;
    const referenceBlock = this.bot.blockAt(pos.offset(0, -1, 0));
    
    if (!referenceBlock) return false;
    
    try {
      await this.bot.equip(bed, 'hand');
      await this.bot.placeBlock(referenceBlock, { x: 0, y: 1, z: 0 });
      this.logger.info('[AutoSleep] Bed placed');
      return true;
    } catch (err) {
      this.logger.error('[AutoSleep] Failed to place bed', { error: err.message });
      return false;
    }
  }

  /**
   * Получает статус
   * @returns {Object}
   */
  getStatus() {
    return {
      enabled: this.enabled,
      isSleeping: this.isSleeping,
      bedPosition: this.bedPosition,
      timeOfDay: this.bot.time?.timeOfDay || 0,
      isNight: (this.bot.time?.timeOfDay || 0) >= 13000
    };
  }
}
