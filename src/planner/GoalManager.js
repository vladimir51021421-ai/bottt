/**
 * @file GoalManager.js
 * @description Иерархическое управление целями агента
 */

/**
 * @typedef {Object} Goal
 * @property {string} id
 * @property {string} name
 * @property {number} priority - 0..100
 * @property {Record<string, any>} preconditions
 * @property {Record<string, any>} targetState
 * @property {(worldModel: any) => boolean} isAchieved
 * @property {string|null} [parentId]
 * @property {'pending'|'active'|'completed'|'failed'} [status]
 * @property {number|null} [failedAt] - timestamp когда цель провалилась
 */

export class GoalManager {
  /**
   * @param {import('../logger/Logger.js').Logger} [logger] 
   */
  constructor(logger = undefined) {
    /** @type {Map<string, Goal>} */
    this.goals = new Map();
    this.logger = logger;
  }

  /**
   * Добавление цели
   * @param {Goal} goal 
   */
  addGoal(goal) {
    goal.status = goal.status || 'pending';
    goal.parentId = goal.parentId || null;
    this.goals.set(goal.id, goal);
    if (this.logger) {
      this.logger.info(`GoalManager: Added goal [${goal.id}] "${goal.name}" priority=${goal.priority}`);
    }
  }

  /**
   * Удаление цели и всех дочерних целей
   * @param {string} goalId 
   */
  removeGoal(goalId) {
    // Удаление дочерних целей рекурсивно
    for (const [id, goal] of this.goals.entries()) {
      if (goal.parentId === goalId) {
        this.removeGoal(id);
      }
    }
    this.goals.delete(goalId);
  }

  /**
   * Получение наивысшей приоритетной достижимой цели
   * @param {any} worldModel 
   * @returns {Goal | null}
   */
  getActiveGoal(worldModel) {
    const now = Date.now();
    const RETRY_COOLDOWN_MS = 60000; // проваленная цель переоценивается заново через минуту

    const pending = Array.from(this.goals.values())
      .filter((g) => {
        if (g.status === 'completed') return false;
        if (g.status === 'failed') {
          // Даём цели шанс снова стать актуальной (например, бот нашёл броню
          // позже) вместо того, чтобы блокировать её навсегда.
          if (g.failedAt && now - g.failedAt >= RETRY_COOLDOWN_MS) {
            g.status = 'pending';
            g.failedAt = null;
          } else {
            return false;
          }
        }
        return true;
      })
      .filter((g) => !g.isAchieved(worldModel))
      .sort((a, b) => b.priority - a.priority);

    return pending.length > 0 ? pending[0] : null;
  }

  /**
   * Обновление статусов целей на основе текущего состояния мира
   * @param {any} worldModel 
   */
  updateGoals(worldModel) {
    for (const goal of this.goals.values()) {
      if (goal.status === 'completed' || goal.status === 'failed') continue;

      if (goal.isAchieved(worldModel)) {
        goal.status = 'completed';
        if (this.logger) {
          this.logger.info(`GoalManager: Goal [${goal.id}] "${goal.name}" completed!`);
        }
      }
    }
  }

  /**
   * Получение дочерних целей
   * @param {string} parentId 
   * @returns {Goal[]}
   */
  getSubGoals(parentId) {
    return Array.from(this.goals.values()).filter(g => g.parentId === parentId);
  }

  /**
   * Все цели
   * @returns {Goal[]}
   */
  getAllGoals() {
    return Array.from(this.goals.values());
  }

  /**
   * Отметить цель как проваленную
   * @param {string} goalId 
   * @param {string} [reason] 
   */
  failGoal(goalId, reason = '') {
    const goal = this.goals.get(goalId);
    if (goal) {
      goal.status = 'failed';
      goal.failedAt = Date.now();
      if (this.logger) {
        this.logger.warn(`GoalManager: Goal [${goalId}] "${goal.name}" failed: ${reason}`);
      }
    }
  }
}
