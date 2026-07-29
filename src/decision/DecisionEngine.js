/**
 * @file DecisionEngine.js
 * @description Движок принятия решений на базе Utility AI и Behavior Tree
 */

import { UtilityAI } from './UtilityAI.js';

/**
 * @typedef {import('./UtilityAI.js').UtilityContext} UtilityContext
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class DecisionEngine {
  /**
   * @param {Logger} [logger] 
   */
  constructor(logger = undefined) {
    this.logger = logger;
    this.utilityAI = new UtilityAI();
  }

  /**
   * Принимает высшее решение на основе контекста
   * @param {UtilityContext} context 
   * @returns {string} Выбранное действие (FLEE, EAT, DEPOSIT, FARM, IDLE)
   */
  decide(context) {
    const evaluated = this.utilityAI.evaluate(context);
    const topChoice = evaluated[0];

    if (this.logger) {
      this.logger.debug(`DecisionEngine selected: ${topChoice.action} (score: ${topChoice.score})`);
    }

    return topChoice.action;
  }
}
