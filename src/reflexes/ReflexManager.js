/**
 * @file ReflexManager.js
 * @description Рефлекторный слой безопасности (Уровень 1 - Прерывания с высшим приоритетом)
 */

import { EVENTS, THRESHOLDS } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ReflexManager {
  /**
   * @param {Bot} bot 
   * @param {EventBus} eventBus 
   * @param {Logger} [logger] 
   */
  constructor(bot, eventBus, logger = undefined) {
    this.bot = bot;
    this.eventBus = eventBus;
    this.logger = logger;
    this.enabled = true;
    this._isInterrupted = false;
  }


  /**
   * Подключение обработчиков рефлексов
   */
  bind() {
    if (!this.bot) return;

    // Реакция на изменение здоровья
    this.bot.on('health', () => this.checkHealth());

    // Реакция на тик физики (проверка лавы, удушья, падения)
    this.bot.on('physicsTick', () => this.checkEnvironment());

    // Высокоприоритетный перехват событий EventBus
    this.eventBus.onEvent(EVENTS.COMBAT_DAMAGE, (data) => this.handleDamage(data), { priority: 'critical' });
  }

  /**
   * Проверка уровня здоровья (HP < threshold -> экстренное прерывание)
   */
  checkHealth() {
    if (!this.enabled || !this.bot) return;

    const health = this.bot.health;
    if (health !== undefined && health <= THRESHOLDS.CRITICAL_HEALTH_THRESHOLD) {
      if (this.logger) {
        this.logger.warn(`CRITICAL REFLEX TRIGGERED: Low Health (${health} HP)`);
      }
      this.interrupt('critical_health', { health });
    }
  }

  /**
   * Проверка параметров окружения (удушье, лава, критическая высота)
   */
  checkEnvironment() {
    if (!this.enabled || !this.bot || !this.bot.entity) return;

    // 1. Проверка удушья (кислород)
    const oxygen = this.bot.oxygenLevel;
    if (oxygen !== undefined && oxygen <= THRESHOLDS.MIN_OXYGEN_LEVEL) {
      if (this.logger) {
        this.logger.warn(`REFLEX TRIGGERED: Drowning detected (Oxygen: ${oxygen})`);
      }
      this.bot.setControlState('jump', true); // Экстренное всплытие
      this.interrupt('drowning', { oxygen });
    } else if (oxygen > THRESHOLDS.MIN_OXYGEN_LEVEL && this.bot.controlState?.jump) {
      // Сброс автоматического прыжка после всплытия
      if ((/** @type {any} */ (this.bot.entity)).isInWater) {
        this.bot.setControlState('jump', false);
      }
    }


    // 2. Проверка стояния в лаве / огонь
    const feetBlock = this.bot.blockAt(this.bot.entity.position);
    if (feetBlock && (feetBlock.name === 'lava' || feetBlock.name === 'flowing_lava')) {
      if (this.logger) {
        this.logger.error('CRITICAL REFLEX TRIGGERED: Standing in LAVA!');
      }
      this.interrupt('lava', { position: this.bot.entity.position });
      this.bot.setControlState('jump', true);
    }
  }


  /**
   * Валидация безопасности перемещения в блок
   * @param {import('vec3').Vec3} targetPos 
   * @returns {boolean}
   */
  isMoveSafe(targetPos) {
    if (!this.bot) return true;

    const block = this.bot.blockAt(targetPos);
    if (!block) return true;

    // Опасные блоки
    if (block.name === 'lava' || block.name === 'flowing_lava' || block.name === 'fire') {
      return false;
    }

    // Проверка высоты падения
    const belowBlock = this.bot.blockAt(targetPos.offset(0, -1, 0));
    if (!belowBlock || belowBlock.name === 'air') {
      let fallDistance = 0;
      for (let y = 1; y <= THRESHOLDS.MAX_SAFE_FALL_HEIGHT + 1; y++) {
        const checkBlock = this.bot.blockAt(targetPos.offset(0, -y, 0));
        if (checkBlock && checkBlock.name !== 'air') {
          if (checkBlock.name === 'water' || checkBlock.name === 'flowing_water') {
            return true; // Вода смягчает падение
          }
          break;
        }
        fallDistance++;
      }
      if (fallDistance > THRESHOLDS.MAX_SAFE_FALL_HEIGHT) {
        return false; // Слишком высокое падение
      }
    }

    return true;
  }

  /**
   * Реакция на урон
   * @param {Record<string, any>} data 
   */
  handleDamage(data) {
    if (this.bot.health <= THRESHOLDS.CRITICAL_HEALTH_THRESHOLD) {
      this.interrupt('damage_critical', data);
    }
  }

  /**
   * Прерывание всех текущих действий планировщика и pathfinder
   * @param {string} reason 
   * @param {Record<string, any>} [details] 
   */
  interrupt(reason, details = {}) {
    this._isInterrupted = true;

    // Сброс пути pathfinder
    if (this.bot.pathfinder) {
      try {
        this.bot.pathfinder.setGoal(null);
      } catch (err) {
        // Игнорируем ошибки при очистке пути
      }
    }

    // Извещение шины событий
    this.eventBus.emitEvent(EVENTS.REFLEX_INTERRUPT, {
      reason,
      details,
      timestamp: Date.now()
    });
  }

  resetInterrupt() {
    this._isInterrupted = false;
  }
}
