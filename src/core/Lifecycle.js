/**
 * @file Lifecycle.js
 * @description Управление жизненным циклом приложения: LOADING -> INIT -> CONNECTING -> READY -> RUNNING -> PAUSED -> STOPPING -> STOPPED -> ERROR
 */

/**
 * @typedef {import('./EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {keyof typeof LIFECYCLE_STATES} LifecycleState
 */

export const LIFECYCLE_STATES = Object.freeze({
  LOADING: 'LOADING',
  INIT: 'INIT',
  CONNECTING: 'CONNECTING',
  READY: 'READY',
  RUNNING: 'RUNNING',
  PAUSED: 'PAUSED',
  STOPPING: 'STOPPING',
  STOPPED: 'STOPPED',
  ERROR: 'ERROR'
});

export class Lifecycle {
  /**
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   */
  constructor(eventBus, logger) {
    this.eventBus = eventBus;
    this.logger = logger;
    /** @type {LifecycleState} */
    this.currentState = LIFECYCLE_STATES.LOADING;
  }

  /**
   * Получить текущее состояние
   * @returns {LifecycleState}
   */
  getState() {
    return this.currentState;
  }

  /**
   * Перевести жизненный цикл в новое состояние
   * @param {LifecycleState} newState 
   */
  transitionTo(newState) {
    if (!Object.values(LIFECYCLE_STATES).includes(newState)) {
      throw new Error(`Invalid lifecycle state: ${newState}`);
    }

    const previousState = this.currentState;
    this.currentState = newState;

    if (this.logger) {
      this.logger.info(`Lifecycle transition: ${previousState} -> ${newState}`);
    }

    if (this.eventBus) {
      this.eventBus.emitEvent('fsm.changed', { from: previousState, to: newState });
    }
  }
}


