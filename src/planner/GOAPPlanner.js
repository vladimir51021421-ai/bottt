/**
 * @file GOAPPlanner.js
 * @description GOAP (Goal-Oriented Action Planning) планировщик на основе A* поиска
 */

/**
 * @typedef {import('../skills/SkillAdapter.js').Skill} Skill
 * @typedef {import('../skills/SkillRegistry.js').SkillRegistry} SkillRegistry
 */

/**
 * @typedef {Object} GOAPNode
 * @property {Record<string, any>} state
 * @property {string[]} plan
 * @property {number} cost
 * @property {number} heuristic
 */

export class GOAPPlanner {
  /**
   * @param {SkillRegistry} skillRegistry 
   * @param {number} [maxDepth=50] 
   */
  constructor(skillRegistry, maxDepth = 50) {
    this.skillRegistry = skillRegistry;
    this.maxDepth = maxDepth;
  }

  /**
   * Эвристика: количество неудовлетворённых условий цели
   * @param {Record<string, any>} currentState 
   * @param {Record<string, any>} goalState 
   * @returns {number}
   */
  heuristic(currentState, goalState) {
    let unsatisfied = 0;
    for (const [key, value] of Object.entries(goalState)) {
      if (currentState[key] !== value) {
        unsatisfied++;
      }
    }
    return unsatisfied;
  }

  /**
   * Проверка достигнута ли цель
   * @param {Record<string, any>} state 
   * @param {Record<string, any>} goal 
   * @returns {boolean}
   */
  isGoalSatisfied(state, goal) {
    for (const [key, value] of Object.entries(goal)) {
      if (state[key] !== value) return false;
    }
    return true;
  }

  /**
   * Применение эффектов действия к состоянию (иммутабельно)
   * @param {Record<string, any>} state 
   * @param {Record<string, any>} effects 
   * @returns {Record<string, any>}
   */
  applyEffects(state, effects) {
    return { ...state, ...effects };
  }

  /**
   * Проверка выполнения предусловий
   * @param {Record<string, any>} state 
   * @param {Record<string, any>} preconditions 
   * @returns {boolean}
   */
  arePreconditionsMet(state, preconditions) {
    for (const [key, value] of Object.entries(preconditions)) {
      if (state[key] !== value) return false;
    }
    return true;
  }

  /**
   * A* поиск плана от текущего состояния к целевому
   * @param {Record<string, any>} currentState 
   * @param {Record<string, any>} goalState 
   * @returns {{ plan: string[], cost: number } | null}
   */
  plan(currentState, goalState) {
    if (this.isGoalSatisfied(currentState, goalState)) {
      return { plan: [], cost: 0 };
    }

    const skills = this.skillRegistry.getAll();

    /** @type {GOAPNode[]} */
    const openList = [{
      state: { ...currentState },
      plan: [],
      cost: 0,
      heuristic: this.heuristic(currentState, goalState)
    }];

    const closedSet = new Set();
    let iterations = 0;

    while (openList.length > 0 && iterations < this.maxDepth * 10) {
      iterations++;

      // Сортировка по f = cost + heuristic (A*)
      openList.sort((a, b) => (a.cost + a.heuristic) - (b.cost + b.heuristic));
      const current = /** @type {GOAPNode} */ (openList.shift());

      const stateKey = JSON.stringify(current.state);
      if (closedSet.has(stateKey)) continue;
      closedSet.add(stateKey);

      // Проверка цели
      if (this.isGoalSatisfied(current.state, goalState)) {
        return { plan: current.plan, cost: current.cost };
      }

      // Глубина поиска
      if (current.plan.length >= this.maxDepth) continue;

      // Перебор всех доступных навыков
      for (const skill of skills) {
        const preconditions = skill.getPreconditions();
        if (!this.arePreconditionsMet(current.state, preconditions)) continue;

        const effects = skill.getEffects();
        const newState = this.applyEffects(current.state, effects);
        const newStateKey = JSON.stringify(newState);

        if (closedSet.has(newStateKey)) continue;

        const skillCost = skill.getCost(current.state);
        const newNode = {
          state: newState,
          plan: [...current.plan, skill.name],
          cost: current.cost + skillCost,
          heuristic: this.heuristic(newState, goalState)
        };

        openList.push(newNode);
      }
    }

    return null; // План не найден
  }
}
