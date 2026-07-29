/**
 * @file ActuatorManager.js
 * @description Исполнитель атомарных физических действий Mineflayer с mutex-блокировкой параллельного выполнения
 */

import { TIMEOUTS } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('prismarine-block').Block} Block
 * @typedef {import('prismarine-item').Item} Item
 * @typedef {import('vec3').Vec3} Vec3
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ActuatorManager {
  /**
   * @param {Bot} bot 
   * @param {Logger} [logger] 
   */
  constructor(bot, logger = undefined) {
    this.bot = bot;
    this.logger = logger;
    this.isLocked = false;
  }

  /**
   * Захватывает mutex
   * @private
   */
  _acquireLock() {
    if (this.isLocked) {
      throw new Error('ActuatorManager mutex lock: concurrent action execution is prohibited');
    }
    this.isLocked = true;
  }

  /**
   * Освобождает mutex
   * @private
   */
  _releaseLock() {
    this.isLocked = false;
  }

  /**
   * Оборачивает асинхронное действие в mutex и таймаут
   * @template T
   * @param {string} name 
   * @param {() => Promise<T>} fn 
   * @param {number} [timeoutMs] 
   * @returns {Promise<T>}
   */
  async executeAtomic(name, fn, timeoutMs = TIMEOUTS.ACTUATOR_DEFAULT_MS) {
    this._acquireLock();
    if (this.logger) {
      this.logger.debug(`[ActuatorManager] Executing atomic action: ${name}`);
    }

    let timer;
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new Error(`Atomic action [${name}] timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    });

    try {
      const result = await Promise.race([fn(), timeoutPromise]);
      return /** @type {T} */ (result);
    } finally {
      clearTimeout(timer);
      this._releaseLock();
    }
  }

  /**
   * Добыча блока
   * @param {Block} block 
   */
  async dig(block) {
    return this.executeAtomic(`dig:${block.name}`, async () => {
      await this.bot.dig(block);
    });
  }

  /**
   * Установка блока
   * @param {Block} referenceBlock 
   * @param {Vec3} faceVector 
   */
  async placeBlock(referenceBlock, faceVector) {
    return this.executeAtomic(`placeBlock:${referenceBlock.name}`, async () => {
      await this.bot.placeBlock(referenceBlock, faceVector);
    });
  }

  /**
   * Экипировка предмета в руку или броню
   * @param {Item} item 
   * @param {'hand'|'head'|'torso'|'legs'|'feet'|'off-hand'} destination 
   */
  async equip(item, destination) {
    return this.executeAtomic(`equip:${item.name}:${destination}`, async () => {
      await this.bot.equip(item, destination);
    });
  }

  /**
   * Потребление пищи
   */
  async consume() {
    return this.executeAtomic('consume', async () => {
      await this.bot.consume();
    });
  }

  /**
   * Открытие сундука
   * @param {Block} chestBlock 
   */
  async openChest(chestBlock) {
    return this.executeAtomic(`openChest:${chestBlock.position}`, async () => {
      return await this.bot.openChest(chestBlock);
    });
  }

  /**
   * Взгляд на точку
   * @param {Vec3} position 
   */
  async lookAt(position) {
    return this.executeAtomic(`lookAt:${position}`, async () => {
      await this.bot.lookAt(position);
    });
  }
}
