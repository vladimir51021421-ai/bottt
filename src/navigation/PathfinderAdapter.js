/**
 * @file PathfinderAdapter.js
 * @description Адаптер навигации поверх mineflayer-pathfinder с отключением прыжков на грядках
 */

import pathfinderPkg from 'mineflayer-pathfinder';
import { TIMEOUTS } from '../config/constants.js';

const { Movements, goals } = pathfinderPkg;
const { GoalNear, GoalBlock, GoalXZ } = goals;

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('vec3').Vec3} Vec3
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class PathfinderAdapter {
  /**
   * @param {Bot} bot 
   * @param {Logger} [logger] 
   * @param {EventBus} [eventBus] 
   */
  constructor(bot, logger = undefined, eventBus = undefined) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.isNavigating = false;
    this._configureMovements();
  }

  /**
   * Настраивает правила движения: запрещает прыжки для защиты грядок
   * @private
   */
  _configureMovements() {
    if (!this.bot || !this.bot.registry) return;
    const move = new Movements(this.bot);
    move.canDig = true;
    move.allowParkour = false;
    /** @type {any} */ (move).dontAllowJumping = true; // Критично для сохранения farmland
    this.bot.pathfinder.setMovements(move);
  }

  /**
   * Переход к указанной позиции X, Y, Z с заданной погрешностью
   * @param {number} x 
   * @param {number} y 
   * @param {number} z 
   * @param {number} [range=1] 
   * @param {number} [timeoutMs] 
   */
  async gotoNear(x, y, z, range = 1, timeoutMs = TIMEOUTS.NAVIGATION_TIMEOUT_MS) {
    this.isNavigating = true;
    if (this.eventBus) {
      this.eventBus.emitEvent('navigation.started', { target: { x, y, z }, range });
    }

    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        this.stop();
        reject(new Error(`Navigation timeout (${timeoutMs}ms) reaching (${x}, ${y}, ${z})`));
      }, timeoutMs);
    });

    try {
      const gotoPromise = this.bot.pathfinder.goto(new GoalNear(x, y, z, range));
      await Promise.race([gotoPromise, timeoutPromise]);

      if (this.eventBus) {
        this.eventBus.emitEvent('navigation.finished', { target: { x, y, z } });
      }
    } catch (err) {
      const error = /** @type {Error} */ (err);
      if (this.eventBus) {
        this.eventBus.emitEvent('navigation.fail', { target: { x, y, z }, reason: error.message });
      }
      throw error;
    } finally {
      clearTimeout(timer);
      this.isNavigating = false;
    }
  }

  /**
   * Переход к точным координатам блока
   * @param {number} x 
   * @param {number} y 
   * @param {number} z 
   */
  async gotoBlock(x, y, z) {
    return this.gotoNear(x, y, z, 0);
  }

  /**
   * Переход к координатам X, Z без учета высоты Y
   * @param {number} x 
   * @param {number} z 
   * @param {number} [range=1] 
   */
  async gotoXZ(x, z, range = 1) {
    this.isNavigating = true;
    try {
      await this.bot.pathfinder.goto(new GoalXZ(x, z));
    } finally {
      this.isNavigating = false;
    }
  }

  /**
   * Универсальный переход к объекту с координатами { x, y, z }
   * @param {{ x: number, y: number, z: number }} pos 
   * @param {number} [range=1] 
   */
  async goTo(pos, range = 1) {
    return this.gotoNear(pos.x, pos.y, pos.z, range);
  }

  /**
   * Принудительная остановка навигации
   */
  stop() {

    if (this.bot && this.bot.pathfinder) {
      this.bot.pathfinder.stop();
    }
    this.isNavigating = false;
  }
}
