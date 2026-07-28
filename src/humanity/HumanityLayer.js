/**
 * HumanityLayer - Слой человеческого поведения (естественные задержки, движения)
 * @module humanity/HumanityLayer
 */

class HumanityLayer {
  /**
   * Создаёт экземпляр HumanityLayer
   * @param {Object} bot - Экземпляр Mineflayer бота
   * @param {Object} logger - Экземпляр Logger
   * @param {Object} config - Конфигурация
   */
  constructor(bot, logger, config) {
    this.bot = bot;
    this.logger = logger;
    this.config = config || {};
    
    this.enabled = this.config.enabled !== false;
    this.delayMin = this.config.randomDelayMin || 100;
    this.delayMax = this.config.randomDelayMax || 500;
    this.lookAroundChance = this.config.lookAroundChance || 0.1;
    
    this.lastLookTime = 0;
    this.lookInterval = 5000; // мс между осмотрами
  }

  /**
   * Применение случайной задержки для естественности
   * @param {number} [fixedDelay] - Фиксированная задержка вместо случайной
   * @returns {Promise<void>}
   */
  async applyDelay(fixedDelay) {
    if (!this.enabled) {
      return;
    }

    const delay = fixedDelay || this._getRandomDelay();
    
    if (delay > 0) {
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  /**
   * Естественный осмотр по сторонам
   * @returns {Promise<void>}
   */
  async lookAround() {
    if (!this.enabled || !this.bot.entity) {
      return;
    }

    const now = Date.now();
    if (now - this.lastLookTime < this.lookInterval) {
      return;
    }

    if (Math.random() > this.lookAroundChance) {
      return;
    }

    this.lastLookTime = now;

    try {
      // Случайный поворот камеры
      const yawOffset = (Math.random() - 0.5) * 60; // ±30 градусов
      const pitchOffset = (Math.random() - 0.5) * 20; // ±10 градусов

      const currentYaw = this.bot.entity.yaw;
      const currentPitch = this.bot.entity.pitch;

      const newYaw = currentYaw + (yawOffset * Math.PI / 180);
      const newPitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, currentPitch + (pitchOffset * Math.PI / 180)));

      this.bot.look(newYaw, newPitch, false);

      // Возврат к нормальному виду через короткое время
      await new Promise(resolve => setTimeout(resolve, 500 + Math.random() * 500));
      
      this.bot.look(currentYaw, currentPitch, false);

      this.logger.debug('Look around performed');
    } catch (error) {
      this.logger.warning('Look around failed', { error: error.message });
    }
  }

  /**
   * Получение случайной задержки в заданном диапазоне
   * @returns {number} Задержка в мс
   * @private
   */
  _getRandomDelay() {
    const range = this.delayMax - this.delayMin;
    return this.delayMin + Math.random() * range;
  }

  /**
   * Добавление микро-пауз между действиями
   * @returns {Promise<void>}
   */
  async microPause() {
    if (!this.enabled) {
      return;
    }
    
    const pause = 50 + Math.random() * 100; // 50-150 мс
    await new Promise(resolve => setTimeout(resolve, pause));
  }

  /**
   * Имитация "раздумий" перед важным действием
   * @returns {Promise<void>}
   */
  async think() {
    if (!this.enabled) {
      return;
    }
    
    const thinkTime = 200 + Math.random() * 400; // 200-600 мс
    this.logger.debug('Thinking...', { duration: thinkTime });
    await new Promise(resolve => setTimeout(resolve, thinkTime));
  }

  /**
   * Проверка: включён ли слой человечности
   * @returns {boolean}
   */
  isEnabled() {
    return this.enabled;
  }

  /**
   * Включение/выключение слоя
   * @param {boolean} enabled - Статус
   */
  setEnabled(enabled) {
    this.enabled = enabled;
    this.logger.info(`Humanity layer ${enabled ? 'enabled' : 'disabled'}`);
  }

  /**
   * Настройка параметров
   * @param {Object} params - Новые параметры
   */
  configure(params) {
    if (typeof params.enabled === 'boolean') {
      this.enabled = params.enabled;
    }
    if (typeof params.randomDelayMin === 'number') {
      this.delayMin = params.randomDelayMin;
    }
    if (typeof params.randomDelayMax === 'number') {
      this.delayMax = params.randomDelayMax;
    }
    if (typeof params.lookAroundChance === 'number') {
      this.lookAroundChance = Math.max(0, Math.min(1, params.lookAroundChance));
    }
    
    this.logger.debug('Humanity layer reconfigured', params);
  }
}

module.exports = HumanityLayer;
