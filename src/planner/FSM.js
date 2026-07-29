/**
 * @file FSM.js
 * @description Конечный автомат состояний высокоуровневого поведения агента
 */

export const AGENT_STATES = Object.freeze({
  IDLE: 'IDLE',
  FARMING: 'FARMING',
  DEPOSITING: 'DEPOSITING',
  EATING: 'EATING',
  FLEEING: 'FLEEING',
  EQUIPPING: 'EQUIPPING'
});

/**
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {keyof typeof AGENT_STATES} AgentState
 */

export class FSM {
  /**
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   */
  constructor(eventBus = undefined, logger = undefined) {
    this.eventBus = eventBus;
    this.logger = logger;
    /** @type {AgentState} */
    this.currentState = AGENT_STATES.IDLE;
  }

  /**
   * @returns {AgentState}
   */
  getState() {
    return this.currentState;
  }

  /**
   * Переход в новое состояние
   * @param {AgentState} newState 
   */
  transitionTo(newState) {
    if (!Object.values(AGENT_STATES).includes(newState)) {
      throw new Error(`Invalid FSM state: ${newState}`);
    }

    const prev = this.currentState;
    this.currentState = newState;

    if (this.logger) {
      this.logger.info(`FSM: ${prev} -> ${newState}`);
    }

    if (this.eventBus) {
      this.eventBus.emitEvent('fsm.changed', { from: prev, to: newState });
    }
  }
}
