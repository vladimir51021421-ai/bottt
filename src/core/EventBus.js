/**
 * @file EventBus.js
 * @description Центральная шина событий (EventEmitter). Односторонние события module.action
 */

import EventEmitter from 'events';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class EventBus extends EventEmitter {
  /**
   * @param {Logger} [logger]
   */
  constructor(logger) {
    super();
    this.logger = logger;
    this.setMaxListeners(100);
  }

  /**
   * Публикация события без ожидания ответа
   * @param {string} eventName 
   * @param {Record<string, any>} [payload] 
   */
  emitEvent(eventName, payload = {}) {
    if (this.logger) {
      this.logger.debug(`EventBus emitted [${eventName}]`, payload);
    }
    this.emit(eventName, payload);
  }

  /**
   * Подписка на событие
   * @param {string} eventName 
   * @param {(...args: any[]) => void} handler 
   */
  onEvent(eventName, handler) {
    this.on(eventName, handler);
  }

  /**
   * Одноразовая подписка
   * @param {string} eventName 
   * @param {(...args: any[]) => void} handler 
   */
  onceEvent(eventName, handler) {
    this.once(eventName, handler);
  }

  /**
   * Отписка от события
   * @param {string} eventName 
   * @param {(...args: any[]) => void} handler 
   */
  offEvent(eventName, handler) {
    this.off(eventName, handler);
  }
}


