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
   * Публикация отменяемого события
   * @param {string} eventName 
   * @param {Record<string, any>} [payload] 
   * @returns {{ cancelled: boolean, payload: Record<string, any> }}
   */
  emitCancellableEvent(eventName, payload = {}) {
    let cancelled = false;
    const eventObj = {
      ...payload,
      cancel: () => {
        cancelled = true;
      },
      get isCancelled() {
        return cancelled;
      }
    };

    const listeners = this.listeners(eventName);
    for (const listener of listeners) {
      if (cancelled) break;
      listener(eventObj);
    }

    return { cancelled, payload: eventObj };
  }

  /**
   * Подписка на событие с поддержкой приоритета
   * @param {string} eventName 
   * @param {(...args: any[]) => void} handler 
   * @param {{ priority?: 'critical' | 'high' | 'normal' }} [options]
   */
  onEvent(eventName, handler, options = {}) {
    if (options.priority === 'critical' || options.priority === 'high') {
      this.prependListener(eventName, handler);
    } else {
      this.on(eventName, handler);
    }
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



