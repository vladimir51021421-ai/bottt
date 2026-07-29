/**
 * @file Planner.js
 * @description Планировщик задач, связывающий решения DecisionEngine с очередью TaskQueue
 */

import { TaskQueue } from './TaskQueue.js';
import { FSM, AGENT_STATES } from './FSM.js';

/**
 * @typedef {import('../decision/DecisionEngine.js').DecisionEngine} DecisionEngine
 * @typedef {import('../decision/UtilityAI.js').UtilityContext} UtilityContext
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class Planner {
  /**
   * @param {DecisionEngine} decisionEngine 
   * @param {EventBus} [eventBus] 
   * @param {Logger} [logger] 
   */
  constructor(decisionEngine, eventBus = undefined, logger = undefined) {
    this.decisionEngine = decisionEngine;
    this.eventBus = eventBus;
    this.logger = logger;
    this.taskQueue = new TaskQueue();
    this.fsm = new FSM(eventBus, logger);
  }

  /**
   * Планирует следующий шаг агента на основе текущего состояния мира
   * @param {UtilityContext} context 
   */
  plan(context) {
    const decision = this.decisionEngine.decide(context);

    switch (decision) {
      case 'FLEE':
        this.fsm.transitionTo(AGENT_STATES.FLEEING);
        this.taskQueue.enqueue({ id: `flee-${Date.now()}`, type: 'FLEE', priority: 100 });
        break;
      case 'EAT':
        this.fsm.transitionTo(AGENT_STATES.EATING);
        this.taskQueue.enqueue({ id: `eat-${Date.now()}`, type: 'EAT', priority: 80 });
        break;
      case 'DEPOSIT':
        this.fsm.transitionTo(AGENT_STATES.DEPOSITING);
        this.taskQueue.enqueue({ id: `deposit-${Date.now()}`, type: 'DEPOSIT', priority: 60 });
        break;
      case 'FARM':
        this.fsm.transitionTo(AGENT_STATES.FARMING);
        this.taskQueue.enqueue({ id: `farm-${Date.now()}`, type: 'FARM', priority: 40 });
        break;
      default:
        this.fsm.transitionTo(AGENT_STATES.IDLE);
        break;
    }

    if (this.eventBus) {
      this.eventBus.emitEvent('planner.task.created', { decision, queueSize: this.taskQueue.size() });
    }

    return decision;
  }
}
