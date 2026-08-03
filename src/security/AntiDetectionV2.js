/**
 * @file AntiDetectionV2.js
 * @description Продвинутая имитация человеческого поведения
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Паттерны человеческого поведения
 */
const BEHAVIOR_PATTERNS = Object.freeze({
  // Микро-движения мыши
  MICRO_MOVEMENTS: {
    minInterval: 500,
    maxInterval: 3000,
    maxAngle: 0.1
  },
  // Случайные паузы
  RANDOM_PAUSES: {
    minDuration: 200,
    maxDuration: 2000,
    probability: 0.05
  },
  // Осмотр по сторонам
  LOOK_AROUND: {
    interval: 10000,
    duration: 2000,
    probability: 0.3
  },
  // Прыжки
  RANDOM_JUMPS: {
    interval: 30000,
    probability: 0.1
  },
  // Переключение предметов
  ITEM_SWITCH: {
    interval: 15000,
    probability: 0.15
  }
});

export class AntiDetectionV2 {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.enabled = options.enabled ?? true;

    this._isRunning = false;
    this._intervals = [];
    this._lastAction = Date.now();
    this._actionCount = 0;
    this._sessionStart = Date.now();
  }

  /**
   * Запуск антидетекта
   */
  start() {
    if (this._isRunning || !this.enabled) return;
    this._isRunning = true;
    this._sessionStart = Date.now();

    this.logger?.info('[AntiDetection] Started');

    // Микро-движения
    this._startMicroMovements();
    
    // Случайные паузы
    this._startRandomPauses();
    
    // Осмотр по сторонам
    this._startLookAround();
    
    // Случайные прыжки
    this._startRandomJumps();
    
    // Переключение предметов
    this._startItemSwitch();
  }

  /**
   * Остановка
   */
  stop() {
    this._isRunning = false;
    
    for (const interval of this._intervals) {
      clearInterval(interval);
    }
    this._intervals = [];
    
    this.logger?.info('[AntiDetection] Stopped');
  }

  /**
   * Микро-движения мыши
   * @private
   */
  _startMicroMovements() {
    const config = BEHAVIOR_PATTERNS.MICRO_MOVEMENTS;
    
    const interval = setInterval(() => {
      if (!this._isRunning || !this.bot?.entity) return;
      
      // Случайное микро-движение
      const currentYaw = this.bot.entity.yaw;
      const currentPitch = this.bot.entity.pitch;
      
      const deltaYaw = (Math.random() - 0.5) * config.maxAngle;
      const deltaPitch = (Math.random() - 0.5) * config.maxAngle * 0.5;
      
      this.bot.look(currentYaw + deltaYaw, currentPitch + deltaPitch, false);
      
    }, this._randomBetween(config.minInterval, config.maxInterval));
    
    this._intervals.push(interval);
  }

  /**
   * Случайные паузы в действиях
   * @private
   */
  _startRandomPauses() {
    const config = BEHAVIOR_PATTERNS.RANDOM_PAUSES;
    
    const interval = setInterval(() => {
      if (!this._isRunning) return;
      
      if (Math.random() < config.probability) {
        const pauseDuration = this._randomBetween(config.minDuration, config.maxDuration);
        
        // Эмитим событие паузы для других модулей
        this.eventBus?.emitEvent('antidetect:pause', { duration: pauseDuration });
        
        this.logger?.debug(`[AntiDetection] Random pause: ${pauseDuration}ms`);
      }
    }, 1000);
    
    this._intervals.push(interval);
  }

  /**
   * Осмотр по сторонам
   * @private
   */
  _startLookAround() {
    const config = BEHAVIOR_PATTERNS.LOOK_AROUND;
    
    const interval = setInterval(async () => {
      if (!this._isRunning || !this.bot?.entity) return;
      
      if (Math.random() < config.probability) {
        const originalYaw = this.bot.entity.yaw;
        
        // Осматриваемся
        for (let i = 0; i < 4; i++) {
          const newYaw = originalYaw + (Math.PI / 2) * (i + 1);
          await this.bot.look(newYaw, 0, true);
          await this._delay(config.duration / 4);
        }
        
        // Возвращаем взгляд
        await this.bot.look(originalYaw, 0, true);
        
        this.logger?.debug('[AntiDetection] Looked around');
      }
    }, config.interval);
    
    this._intervals.push(interval);
  }

  /**
   * Случайные прыжки
   * @private
   */
  _startRandomJumps() {
    const config = BEHAVIOR_PATTERNS.RANDOM_JUMPS;
    
    const interval = setInterval(() => {
      if (!this._isRunning || !this.bot?.entity) return;
      
      if (Math.random() < config.probability) {
        this.bot.setControlState('jump', true);
        setTimeout(() => {
          this.bot.setControlState('jump', false);
        }, 200);
        
        this.logger?.debug('[AntiDetection] Random jump');
      }
    }, config.interval);
    
    this._intervals.push(interval);
  }

  /**
   * Переключение предметов в руке
   * @private
   */
  _startItemSwitch() {
    const config = BEHAVIOR_PATTERNS.ITEM_SWITCH;
    
    const interval = setInterval(async () => {
      if (!this._isRunning || !this.bot?.entity) return;
      
      if (Math.random() < config.probability) {
        const items = this.bot.inventory.items();
        if (items.length > 1) {
          const randomItem = items[Math.floor(Math.random() * items.length)];
          try {
            await this.bot.equip(randomItem, 'hand');
            this.logger?.debug(`[AntiDetection] Switched to ${randomItem.name}`);
          } catch { /* ignore */ }
        }
      }
    }, config.interval);
    
    this._intervals.push(interval);
  }

  /**
   * Добавление человеческой задержки к действию
   * @param {Function} action
   * @returns {Promise<any>}
   */
  async withHumanDelay(action) {
    // Случайная задержка перед действием
    const delay = this._randomBetween(50, 300);
    await this._delay(delay);
    
    // Выполняем действие
    const result = await action();
    
    // Случайная задержка после действия
    const postDelay = this._randomBetween(30, 150);
    await this._delay(postDelay);
    
    this._actionCount++;
    this._lastAction = Date.now();
    
    return result;
  }

  /**
   * Проверка на подозрительную активность
   * @returns {boolean}
   */
  isSuspiciousActivity() {
    const sessionDuration = Date.now() - this._sessionStart;
    const actionsPerMinute = (this._actionCount / sessionDuration) * 60000;
    
    // Слишком много действий в минуту — подозрительно
    if (actionsPerMinute > 60) return true;
    
    // Слишком равномерные интервалы — подозрительно
    // (в реальной реализации — анализ паттернов)
    
    return false;
  }

  /**
   * @param {number} min
   * @param {number} max
   * @returns {number}
   * @private
   */
  _randomBetween(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  /**
   * @param {number} ms
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    return {
      enabled: this.enabled,
      isRunning: this._isRunning,
      actionCount: this._actionCount,
      sessionDuration: Date.now() - this._sessionStart
    };
  }
}