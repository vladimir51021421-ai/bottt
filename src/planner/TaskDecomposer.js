/**
 * @file TaskDecomposer.js
 * @description Автоматическая разбивка сложных задач на подзадачи
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../llm/MultiAgentLLM.js').MultiAgentLLM} MultiAgentLLM
 */

/**
 * @typedef {Object} SubTask
 * @property {string} id
 * @property {string} description
 * @property {string} type
 * @property {Object} params
 * @property {string[]} dependencies
 * @property {'pending' | 'in_progress' | 'completed' | 'failed'} status
 * @property {number} priority
 */

/**
 * @typedef {Object} DecomposedTask
 * @property {string} id
 * @property {string} originalGoal
 * @property {SubTask[]} subtasks
 * @property {number} estimatedDuration
 * @property {'pending' | 'in_progress' | 'completed' | 'failed'} status
 */

/**
 * Шаблоны декомпозиции для известных задач
 */
const TASK_TEMPLATES = Object.freeze({
  'build_house': {
    subtasks: [
      { type: 'gather', params: { item: 'oak_planks', count: 64 } },
      { type: 'gather', params: { item: 'cobblestone', count: 32 } },
      { type: 'gather', params: { item: 'glass', count: 8 } },
      { type: 'find_location', params: { flat: true, size: 10 } },
      { type: 'build', params: { structure: 'house' } }
    ]
  },
  'mine_diamonds': {
    subtasks: [
      { type: 'craft', params: { item: 'iron_pickaxe' } },
      { type: 'gather', params: { item: 'torch', count: 32 } },
      { type: 'gather', params: { item: 'food', count: 10 } },
      { type: 'navigate', params: { y: 12 } },
      { type: 'mine', params: { target: 'diamond_ore', count: 3 } }
    ]
  },
  'kill_dragon': {
    subtasks: [
      { type: 'gather', params: { item: 'ender_pearl', count: 12 } },
      { type: 'gather', params: { item: 'blaze_powder', count: 6 } },
      { type: 'craft', params: { item: 'eye_of_ender', count: 12 } },
      { type: 'find_stronghold', params: {} },
      { type: 'activate_portal', params: {} },
      { type: 'destroy_crystals', params: {} },
      { type: 'kill_ender_dragon', params: {} }
    ]
  },
  'start_farm': {
    subtasks: [
      { type: 'gather', params: { item: 'seeds', count: 16 } },
      { type: 'gather', params: { item: 'hoe' } },
      { type: 'find_location', params: { nearWater: true } },
      { type: 'till_soil', params: { area: 9 } },
      { type: 'plant', params: { crop: 'wheat' } }
    ]
  }
});

export class TaskDecomposer {
  /**
   * @param {MultiAgentLLM} llm
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   */
  constructor(llm, logger = undefined, eventBus = undefined) {
    this.llm = llm;
    this.logger = logger;
    this.eventBus = eventBus;

    /** @type {Map<string, DecomposedTask>} */
    this._tasks = new Map();
    this._taskCounter = 0;
  }

  /**
   * Декомпозиция задачи
   * @param {string} goal
   * @param {Object} [context]
   * @returns {Promise<DecomposedTask>}
   */
  async decompose(goal, context = {}) {
    const taskId = `task_${++this._taskCounter}_${Date.now()}`;
    
    this.logger?.info(`[TaskDecomposer] Decomposing: "${goal}"`);
    this.eventBus?.emitEvent('decomposer:started', { taskId, goal });

    // Проверяем шаблоны
    const template = this._matchTemplate(goal);
    if (template) {
      const task = this._createFromTemplate(taskId, goal, template);
      this._tasks.set(taskId, task);
      return task;
    }

    // Используем LLM для декомпозиции
    try {
      const plan = await this.llm.planTask(goal, context);
      const task = this._createFromLLMPlan(taskId, goal, plan);
      this._tasks.set(taskId, task);
      
      this.eventBus?.emitEvent('decomposer:completed', { taskId, subtaskCount: task.subtasks.length });
      return task;
      
    } catch (err) {
      this.logger?.warn('[TaskDecomposer] LLM decomposition failed', { error: err.message });
      
      // Fallback — простая задача
      const task = this._createSimpleTask(taskId, goal);
      this._tasks.set(taskId, task);
      return task;
    }
  }

  /**
   * Поиск подходящего шаблона
   * @param {string} goal
   * @returns {Object|null}
   * @private
   */
  _matchTemplate(goal) {
    const normalized = goal.toLowerCase().replace(/\s+/g, '_');
    
    for (const [key, template] of Object.entries(TASK_TEMPLATES)) {
      if (normalized.includes(key) || key.includes(normalized)) {
        return template;
      }
    }
    
    // Частичное совпадение
    if (normalized.includes('build') || normalized.includes('house')) {
      return TASK_TEMPLATES.build_house;
    }
    if (normalized.includes('mine') || normalized.includes('diamond')) {
      return TASK_TEMPLATES.mine_diamonds;
    }
    if (normalized.includes('dragon') || normalized.includes('end')) {
      return TASK_TEMPLATES.kill_dragon;
    }
    if (normalized.includes('farm') || normalized.includes('grow')) {
      return TASK_TEMPLATES.start_farm;
    }
    
    return null;
  }

  /**
   * Создание задачи из шаблона
   * @param {string} taskId
   * @param {string} goal
   * @param {Object} template
   * @returns {DecomposedTask}
   * @private
   */
  _createFromTemplate(taskId, goal, template) {
    const subtasks = template.subtasks.map((st, index) => ({
      id: `${taskId}_sub_${index}`,
      description: this._describeSubtask(st),
      type: st.type,
      params: st.params,
      dependencies: index > 0 ? [`${taskId}_sub_${index - 1}`] : [],
      status: 'pending',
      priority: template.subtasks.length - index
    }));

    return {
      id: taskId,
      originalGoal: goal,
      subtasks,
      estimatedDuration: subtasks.length * 60000, // ~1 минута на подзадачу
      status: 'pending'
    };
  }

  /**
   * Создание задачи из LLM плана
   * @param {string} taskId
   * @param {string} goal
   * @param {Object} plan
   * @returns {DecomposedTask}
   * @private
   */
  _createFromLLMPlan(taskId, goal, plan) {
    const steps = plan.steps || [];
    
    const subtasks = steps.map((step, index) => ({
      id: `${taskId}_sub_${index}`,
      description: step.description || step.action || `Step ${index + 1}`,
      type: step.action || 'generic',
      params: step.params || {},
      dependencies: index > 0 ? [`${taskId}_sub_${index - 1}`] : [],
      status: 'pending',
      priority: steps.length - index
    }));

    return {
      id: taskId,
      originalGoal: goal,
      subtasks,
      estimatedDuration: subtasks.length * 60000,
      status: 'pending'
    };
  }

  /**
   * Создание простой задачи (fallback)
   * @param {string} taskId
   * @param {string} goal
   * @returns {DecomposedTask}
   * @private
   */
  _createSimpleTask(taskId, goal) {
    return {
      id: taskId,
      originalGoal: goal,
      subtasks: [{
        id: `${taskId}_sub_0`,
        description: goal,
        type: 'generic',
        params: {},
        dependencies: [],
        status: 'pending',
        priority: 1
      }],
      estimatedDuration: 60000,
      status: 'pending'
    };
  }

  /**
   * Описание подзадачи
   * @param {Object} subtask
   * @returns {string}
   * @private
   */
  _describeSubtask(subtask) {
    const { type, params } = subtask;
    
    switch (type) {
      case 'gather':
        return `Собрать ${params.count || 1}x ${params.item}`;
      case 'craft':
        return `Скрафтить ${params.item}`;
      case 'mine':
        return `Добыть ${params.count || 1}x ${params.target}`;
      case 'build':
        return `Построить ${params.structure}`;
      case 'navigate':
        return `Перейти на Y=${params.y}`;
      case 'find_location':
        return `Найти подходящее место`;
      case 'plant':
        return `Посадить ${params.crop}`;
      case 'till_soil':
        return `Вспахать землю (${params.area} блоков)`;
      case 'find_stronghold':
        return `Найти крепость`;
      case 'activate_portal':
        return `Активировать портал`;
      case 'destroy_crystals':
        return `Уничтожить кристаллы`;
      case 'kill_ender_dragon':
        return `Убить Эндер-дракона`;
      default:
        return type;
    }
  }

  /**
   * Получение следующей подзадачи для выполнения
   * @param {string} taskId
   * @returns {SubTask|null}
   */
  getNextSubtask(taskId) {
    const task = this._tasks.get(taskId);
    if (!task) return null;

    // Ищем первую pending подзадачу без незавершённых зависимостей
    for (const subtask of task.subtasks) {
      if (subtask.status !== 'pending') continue;
      
      const depsCompleted = subtask.dependencies.every(depId => {
        const dep = task.subtasks.find(st => st.id === depId);
        return dep && dep.status === 'completed';
      });
      
      if (depsCompleted) {
        return subtask;
      }
    }
    
    return null;
  }

  /**
   * Отметка подзадачи как выполненной
   * @param {string} taskId
   * @param {string} subtaskId
   * @param {boolean} [success=true]
   */
  completeSubtask(taskId, subtaskId, success = true) {
    const task = this._tasks.get(taskId);
    if (!task) return;

    const subtask = task.subtasks.find(st => st.id === subtaskId);
    if (subtask) {
      subtask.status = success ? 'completed' : 'failed';
      
      // Проверяем, завершена ли вся задача
      const allCompleted = task.subtasks.every(st => st.status === 'completed');
      const anyFailed = task.subtasks.some(st => st.status === 'failed');
      
      if (allCompleted) {
        task.status = 'completed';
        this.eventBus?.emitEvent('decomposer:task_completed', { taskId });
      } else if (anyFailed) {
        task.status = 'failed';
        this.eventBus?.emitEvent('decomposer:task_failed', { taskId });
      }
    }
  }

  /**
   * Получение задачи по ID
   * @param {string} taskId
   * @returns {DecomposedTask|null}
   */
  getTask(taskId) {
    return this._tasks.get(taskId) || null;
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    const tasks = Array.from(this._tasks.values());
    return {
      totalTasks: tasks.length,
      completedTasks: tasks.filter(t => t.status === 'completed').length,
      failedTasks: tasks.filter(t => t.status === 'failed').length,
      pendingTasks: tasks.filter(t => t.status === 'pending').length
    };
  }
}