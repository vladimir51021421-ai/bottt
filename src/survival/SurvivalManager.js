/**
 * @file SurvivalManager.js
 * @description Менеджер выживания (питание, сон, состояние здоровья/сытости)
 */

import { EVENTS, THRESHOLDS } from '../config/constants.js';
import { sortFoodByEfficiency } from './FoodRegistry.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class SurvivalManager {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {EventBus} eventBus 
   * @param {Logger} [logger] 
   * @param {Record<string, any>} [config] 
   */
  constructor(bot, actuator, eventBus, logger = undefined, config = {}) {
    this.bot = bot;
    this.actuator = actuator;
    this.eventBus = eventBus;
    this.logger = logger;

    this.config = {
      foodThreshold: config.foodThreshold ?? THRESHOLDS.FOOD_THRESHOLD,
      sleepAtNight: config.sleepAtNight ?? true,
      activeAtNight: config.activeAtNight ?? false
    };
    this.isEating = false;
    this.isSleeping = false;
  }

  /**
   * Подключение слушателей
   */
  bind() {
    if (!this.bot) return;

    this.bot.on('health', () => this.checkHunger());
    this.bot.on('time', () => this.checkNightAndSleep());
    this.bot.on('wake', () => {
      this.isSleeping = false;
      if (this.logger) {
        this.logger.info('Bot woke up from bed.');
      }
    });
  }

  /**
   * Проверка сытости и автоматическое поедание лучший еды
   */
  async checkHunger() {
    if (!this.bot || this.isEating) return;

    const food = this.bot.food;
    if (food !== undefined && food <= this.config.foodThreshold) {
      await this.autoEat();
    }
  }

  /**
   * Поиск и поглощение лучшей еды из инвентаря
   */
  async autoEat() {
    if (!this.bot || this.isEating) return;
    this.isEating = true;

    try {
      const items = this.bot.inventory.items().map(i => ({ name: i.name, count: i.count, rawItem: /** @type {any} */ (i) }));
      const bestFoods = sortFoodByEfficiency(items);

      if (bestFoods.length === 0) {
        if (this.logger) {
          this.logger.warn('Hunger threshold reached, but NO FOOD found in inventory!');
        }
        return;
      }

      const foodToEat = /** @type {any} */ (bestFoods[0]);
      if (this.logger) {
        this.logger.info(`Eating food: ${foodToEat.name} (count: ${foodToEat.count})`);
      }

      await this.actuator.equip(foodToEat.rawItem, 'hand');

      await this.actuator.consume();

      this.eventBus.emitEvent(EVENTS.SURVIVAL_EAT, { item: foodToEat.name });
    } catch (err) {
      const error = /** @type {Error} */ (err);
      if (this.logger) {
        this.logger.error('Failed during autoEat execution', { error: error.message });
      }
    } finally {
      this.isEating = false;
    }
  }

  /**
   * Определение ночи и засыпание при необходимости
   */
  async checkNightAndSleep() {
    if (!this.bot || !this.config.sleepAtNight || this.config.activeAtNight || this.isSleeping) return;

    const timeOfDay = this.bot.time?.timeOfDay;
    // Minecraft night is between 13000 and 23000 ticks
    const isNight = timeOfDay !== undefined && timeOfDay >= 13000 && timeOfDay <= 23000;

    if (isNight) {
      await this.trySleep();
    }
  }

  /**
   * Попытка уснуть в ближайшей кровати
   */
  async trySleep() {
    if (!this.bot || this.isSleeping) return;

    const bed = this.bot.findBlock({
      matching: block => block.name.endsWith('_bed'),
      maxDistance: 32
    });

    if (!bed) {
      if (this.logger) {
        this.logger.debug('Night detected, but no bed found nearby.');
      }
      return;
    }

    try {
      this.isSleeping = true;
      if (this.logger) {
        this.logger.info(`Sleeping in bed at position ${bed.position}`);
      }
      await this.bot.sleep(bed);
      this.eventBus.emitEvent(EVENTS.SURVIVAL_SLEEP, { bedPosition: bed.position });
    } catch (err) {
      const error = /** @type {Error} */ (err);
      this.isSleeping = false;
      if (this.logger) {
        this.logger.warn('Failed to sleep in bed (maybe monsters nearby or obstructed)', { error: error.message });
      }
    }
  }


}
