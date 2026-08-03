/**
 * @file PlanExecutor.js
 * @description Последовательное исполнение GOAP-плана с обработкой ошибок и ре-планированием
 */

/**
 * @typedef {import('../skills/SkillRegistry.js').SkillRegistry} SkillRegistry
 * @typedef {import('./GOAPPlanner.js').GOAPPlanner} GOAPPlanner
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class PlanExecutor {
  /**
   * @param {SkillRegistry} skillRegistry 
   * @param {GOAPPlanner} planner 
   * @param {EventBus} eventBus 
   * @param {Logger} [logger] 
   */
  constructor(skillRegistry, planner, eventBus, logger = undefined) {
    this.skillRegistry = skillRegistry;
    this.planner = planner;
    this.eventBus = eventBus;
    this.logger = logger;
    this.isExecuting = false;
    /** @type {string[]} */
    this.currentPlan = [];
    this.currentStep = 0;

  }

  /**
   * Исполнение плана
   * @param {string[]} plan 
   * @param {Record<string, any>} [goalState] 
   * @param {Record<string, any>} [currentState] 
   * @returns {Promise<{ success: boolean, completedSteps: number, error?: string }>}
   */
  async execute(plan, goalState = {}, currentState = {}) {
    this.currentPlan = plan;
    this.currentStep = 0;
    this.isExecuting = true;

    this.eventBus.emitEvent('plan:start', { plan, steps: plan.length });

    for (let i = 0; i < plan.length; i++) {
      if (!this.isExecuting) {
        return { success: false, completedSteps: i, error: 'Plan cancelled' };
      }

      const skillName = plan[i];
      const skill = this.skillRegistry.get(skillName);

      if (!skill) {
        const err = `Skill not found: ${skillName}`;
        if (this.logger) this.logger.error(err);
        this.eventBus.emitEvent('plan:fail', { step: i, skill: skillName, error: err });
        this.isExecuting = false;
        return { success: false, completedSteps: i, error: err };
      }

      this.currentStep = i;
      this.eventBus.emitEvent('plan:step', { step: i, skill: skillName, total: plan.length });

      try {
        if (this.logger) {
          this.logger.info(`PlanExecutor: Step ${i + 1}/${plan.length} — executing skill "${skillName}"`);
        }
        await skill.execute();
      } catch (err) {
        const error = /** @type {Error} */ (err);
        if (this.logger) {
          this.logger.error(`PlanExecutor: Skill "${skillName}" failed at step ${i + 1}: ${error.message}`);
        }

        // Попытка ре-планирования
        if (Object.keys(goalState).length > 0 && currentState) {
          if (this.logger) {
            this.logger.info('PlanExecutor: Attempting re-plan...');
          }

          const replan = this.planner.plan(currentState, goalState);
          if (replan) {
            if (this.logger) {
              this.logger.info(`PlanExecutor: Re-plan found with ${replan.plan.length} steps`);
            }
            return this.execute(replan.plan, goalState, currentState);
          }
        }

        this.eventBus.emitEvent('plan:fail', { step: i, skill: skillName, error: error.message });
        this.isExecuting = false;
        return { success: false, completedSteps: i, error: error.message };
      }
    }

    this.eventBus.emitEvent('plan:complete', { steps: plan.length });
    this.isExecuting = false;
    return { success: true, completedSteps: plan.length };
  }

  /**
   * Отмена текущего плана
   */
  cancel() {
    this.isExecuting = false;
    if (this.logger) {
      this.logger.info('PlanExecutor: Plan cancelled.');
    }
  }
}
