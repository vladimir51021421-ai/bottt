/**
 * @file ElytraFlight.js
 * @description Автоматические полёты на элитрах с управлением фейерверками
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('vec3').Vec3} Vec3
 */

/**
 * Состояния полёта
 */
const FLIGHT_STATES = Object.freeze({
  IDLE: 'idle',
  PREPARING: 'preparing',
  LAUNCHING: 'launching',
  GLIDING: 'gliding',
  BOOSTING: 'boosting',
  LANDING: 'landing',
  EMERGENCY: 'emergency'
});

export class ElytraFlight {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.minDurability]
   * @param {number} [options.emergencyLandingHeight]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.minDurability = options.minDurability || 10;
    this.emergencyLandingHeight = options.emergencyLandingHeight || 20;

    this._state = FLIGHT_STATES.IDLE;
    this._isFlying = false;
    this._targetPosition = null;
    this._flightPath = [];
  }

  /**
   * Проверка наличия элитр
   * @returns {boolean}
   */
  hasElytra() {
    // Проверяем надетые элитры
    const chestSlot = this.bot.inventory.slots[38]; // Chestplate slot
    if (chestSlot?.name === 'elytra') return true;

    // Проверяем в инвентаре
    return this.bot.inventory.items().some(i => i.name === 'elytra');
  }

  /**
   * Проверка прочности элитр
   * @returns {number}
   */
  getElytraDurability() {
    const chestSlot = this.bot.inventory.slots[38];
    if (chestSlot?.name === 'elytra') {
      return chestSlot.maxDurability - (chestSlot.durabilityUsed || 0);
    }
    return 0;
  }

  /**
   * Экипировка элитр
   * @returns {Promise<boolean>}
   */
  async equipElytra() {
    try {
      const elytra = this.bot.inventory.items().find(i => i.name === 'elytra');
      if (!elytra) return false;

      await this.bot.equip(elytra, 'torso');
      this.logger?.info('[Elytra] Equipped');
      return true;
    } catch (err) {
      this.logger?.warn('[Elytra] Failed to equip', { error: err.message });
      return false;
    }
  }

  /**
   * Запуск полёта к цели
   * @param {Vec3|Object} target
   * @returns {Promise<Object>}
   */
  async flyTo(target) {
    if (this._isFlying) {
      return { status: 'already_flying' };
    }

    if (!this.hasElytra()) {
      return { status: 'no_elytra' };
    }

    const durability = this.getElytraDurability();
    if (durability < this.minDurability) {
      return { status: 'low_durability', durability };
    }

    this._isFlying = true;
    this._targetPosition = target;
    this._state = FLIGHT_STATES.PREPARING;

    this.logger?.info(`[Elytra] Flying to ${target.x}, ${target.y}, ${target.z}`);
    this.eventBus?.emitEvent('elytra:flight_started', { target });

    try {
      // Экипируем элитры если не надеты
      await this.equipElytra();

      // Набираем высоту
      await this._gainAltitude();

      // Запускаем планирование
      await this._startGlide();

      // Летим к цели
      await this._navigateToTarget(target);

      // Приземляемся
      await this._land();

      this._state = FLIGHT_STATES.IDLE;
      this.logger?.info('[Elytra] Flight completed');
      this.eventBus?.emitEvent('elytra:flight_completed', { target });

      return { status: 'completed', target };

    } catch (err) {
      this.logger?.error('[Elytra] Flight failed', { error: err.message });
      this._state = FLIGHT_STATES.EMERGENCY;
      await this._emergencyLand();
      return { status: 'error', error: err.message };
    } finally {
      this._isFlying = false;
    }
  }

  /**
   * Набор высоты для старта
   * @private
   */
  async _gainAltitude() {
    this._state = FLIGHT_STATES.LAUNCHING;
    const pos = this.bot.entity?.position;
    if (!pos) throw new Error('No position');

    // Ищем высокую точку рядом или строим столб
    const targetHeight = Math.max(pos.y + 30, 100);

    // Прыгаем и используем фейерверк для взлёта
    const firework = this._findFirework();
    if (firework) {
      await this.bot.equip(firework, 'hand');
    }

    // Прыжок для активации элитр
    this.bot.setControlState('jump', true);
    await this._delay(500);
    this.bot.setControlState('jump', false);

    // Активируем элитры (второй прыжок в воздухе)
    await this._delay(200);
    this.bot.setControlState('jump', true);
    await this._delay(100);
    this.bot.setControlState('jump', false);

    // Используем фейерверк для набора высоты
    if (firework) {
      await this._useFirework();
    }
  }

  /**
   * Начало планирования
   * @private
   */
  async _startGlide() {
    this._state = FLIGHT_STATES.GLIDING;
    
    // Наклоняемся вперёд для планирования
    const pos = this.bot.entity?.position;
    if (pos && this._targetPosition) {
      const yaw = this._calculateYaw(pos, this._targetPosition);
      const pitch = -0.3; // Небольшой наклон вниз для планирования
      
      await this.bot.look(yaw, pitch, true);
    }
  }

  /**
   * Навигация к цели в полёте
   * @param {Object} target
   * @private
   */
  async _navigateToTarget(target) {
    const maxIterations = 100;
    let iterations = 0;

    while (iterations < maxIterations && this._isFlying) {
      const pos = this.bot.entity?.position;
      if (!pos) break;

      const distance = Math.sqrt(
        Math.pow(target.x - pos.x, 2) +
        Math.pow(target.z - pos.z, 2)
      );

      // Достигли цели
      if (distance < 10) {
        break;
      }

      // Проверка высоты
      if (pos.y < this.emergencyLandingHeight) {
        // Используем фейерверк для набора высоты
        const firework = this._findFirework();
        if (firework) {
          this._state = FLIGHT_STATES.BOOSTING;
          await this._useFirework();
        } else {
          // Нет фейерверков — готовимся к посадке
          break;
        }
      }

      // Корректируем курс
      const yaw = this._calculateYaw(pos, target);
      const pitch = this._calculatePitch(pos, target, distance);
      await this.bot.look(yaw, pitch, true);

      // Проверка прочности
      if (this.getElytraDurability() < this.minDurability) {
        this.logger?.warn('[Elytra] Low durability, preparing to land');
        break;
      }

      iterations++;
      await this._delay(100);
    }
  }

  /**
   * Посадка
   * @private
   */
  async _land() {
    this._state = FLIGHT_STATES.LANDING;
    
    // Наклоняемся вниз для снижения
    const pos = this.bot.entity?.position;
    if (pos) {
      await this.bot.look(this.bot.entity.yaw, 0.5, true);
    }

    // Ждём приземления
    let attempts = 0;
    while (attempts < 50) {
      const currentPos = this.bot.entity?.position;
      if (!currentPos) break;

      // Проверяем, на земле ли
      const blockBelow = this.bot.blockAt(currentPos.offset(0, -1, 0));
      if (blockBelow && blockBelow.name !== 'air') {
        break;
      }

      attempts++;
      await this._delay(200);
    }
  }

  /**
   * Аварийная посадка
   * @private
   */
  async _emergencyLand() {
    this._state = FLIGHT_STATES.EMERGENCY;
    this.logger?.warn('[Elytra] Emergency landing!');
    this.eventBus?.emitEvent('elytra:emergency_landing', {});

    // Резкое снижение
    await this.bot.look(this.bot.entity?.yaw || 0, 1.0, true);
    await this._land();
  }

  /**
   * Поиск фейерверка в инвентаре
   * @returns {Object|null}
   * @private
   */
  _findFirework() {
    return this.bot.inventory.items().find(i => 
      i.name === 'firework_rocket' || i.name === 'fireworks'
    );
  }

  /**
   * Использование фейерверка
   * @private
   */
  async _useFirework() {
    try {
      const firework = this._findFirework();
      if (!firework) return;

      await this.bot.equip(firework, 'hand');
      await this.bot.activateItem();
      await this._delay(100);
      this.bot.deactivateItem();

      this.logger?.debug('[Elytra] Firework used');
      this.eventBus?.emitEvent('elytra:boost', {});
    } catch (err) {
      this.logger?.debug('[Elytra] Firework failed', { error: err.message });
    }
  }

  /**
   * Расчёт угла yaw к цели
   * @param {Object} from
   * @param {Object} to
   * @returns {number}
   * @private
   */
  _calculateYaw(from, to) {
    const dx = to.x - from.x;
    const dz = to.z - from.z;
    return Math.atan2(-dx, dz);
  }

  /**
   * Расчёт угла pitch к цели
   * @param {Object} from
   * @param {Object} to
   * @param {number} distance
   * @returns {number}
   * @private
   */
  _calculatePitch(from, to, distance) {
    const dy = to.y - from.y;
    // Оптимальный угол планирования ~ -10 градусов
    const optimalGlide = -0.17;
    
    if (dy > 0) {
      // Нужно набрать высоту
      return Math.max(-0.5, Math.atan2(dy, distance));
    } else {
      // Планируем вниз
      return Math.min(0.3, optimalGlide + Math.atan2(dy, distance) * 0.5);
    }
  }

  /**
   * @param {number} ms
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Остановка полёта
   */
  stop() {
    this._isFlying = false;
    this._state = FLIGHT_STATES.IDLE;
  }

  /**
   * Текущий статус
   * @returns {Object}
   */
  getStatus() {
    return {
      state: this._state,
      isFlying: this._isFlying,
      hasElytra: this.hasElytra(),
      durability: this.getElytraDurability(),
      target: this._targetPosition
    };
  }
}