/**
 * Planner - Планировщик задач, разбивает решения на действия
 * @module planner/Planner
 */

class Planner {
  /**
   * Создаёт экземпляр Planner
   * @param {MemoryManager} memory - Менеджер памяти
   * @param {Object} logger - Экземпляр Logger
   * @param {EventBus} eventBus - Шина событий
   */
  constructor(memory, logger, eventBus) {
    this.memory = memory;
    this.logger = logger;
    this.eventBus = eventBus;
    
    this.taskQueue = [];
    this.currentTask = null;
    this.isExecuting = false;
  }

  /**
   * Планирование задачи на основе решения
   * @param {Object} decision - Решение от DecisionEngine
   * @returns {Array} Массив подзадач
   */
  plan(decision) {
    if (!decision) {
      return [];
    }

    this.logger.info('Planning task', { type: decision.type, reason: decision.reason });

    let subtasks = [];

    switch (decision.type) {
      case 'MOVE_AWAY':
        subtasks = this._planMoveAway(decision.data);
        break;
      case 'MOVE_UP':
        subtasks = this._planMoveUp(decision.data);
        break;
      case 'FIGHT':
        subtasks = this._planFight(decision.data);
        break;
      case 'FLEE':
        subtasks = this._planFlee(decision.data);
        break;
      case 'EAT':
        subtasks = this._planEat(decision.data);
        break;
      case 'FIND_FOOD':
        subtasks = this._planFindFood();
        break;
      case 'REST':
        subtasks = this._planRest(decision.data);
        break;
      case 'HARVEST':
        subtasks = this._planHarvest(decision.data);
        break;
      case 'DEPOSIT':
        subtasks = this._planDeposit(decision.data);
        break;
      case 'FIND_STORAGE':
        subtasks = this._planFindStorage();
        break;
      case 'IDLE':
        subtasks = this._planIdle();
        break;
      default:
        this.logger.warning('Unknown decision type', { type: decision.type });
        subtasks = [];
    }

    // Добавляем метаданные к подзадачам
    const tasksWithMeta = subtasks.map((task, index) => ({
      ...task,
      id: `${decision.type}_${Date.now()}_${index}`,
      parentDecision: decision.type,
      createdAt: Date.now(),
      status: 'pending'
    }));

    return tasksWithMeta;
  }

  /**
   * Добавление задач в очередь
   * @param {Array} tasks - Массив задач
   */
  enqueue(tasks) {
    for (const task of tasks) {
      this.taskQueue.push(task);
    }
    this.logger.debug(`Enqueued ${tasks.length} tasks`, { queueSize: this.taskQueue.length });
  }

  /**
   * Получение следующей задачи из очереди
   * @returns {Object|null} Следующая задача
   */
  dequeue() {
    if (this.taskQueue.length === 0) {
      return null;
    }
    
    const task = this.taskQueue.shift();
    this.currentTask = task;
    this.isExecuting = true;
    
    this.logger.debug('Dequeued task', { 
      taskId: task.id, 
      type: task.type,
      remainingQueue: this.taskQueue.length 
    });
    
    return task;
  }

  /**
   * Отметка задачи как выполненной
   * @param {Object} task - Задача
   * @param {boolean} success - Успешно ли выполнено
   */
  completeTask(task, success = true) {
    if (task) {
      task.status = success ? 'completed' : 'failed';
      task.completedAt = Date.now();
      
      this.memory.incrementStatistic(`tasks_${task.type}`, 1);
      if (!success) {
        this.memory.incrementStatistic('tasks_failed', 1);
      }
      
      this.logger.info(`Task ${success ? 'completed' : 'failed'}`, { 
        taskId: task.id, 
        type: task.type 
      });
    }
    
    this.currentTask = null;
    this.isExecuting = false;
    
    this.eventBus.publish('task:completed', { task, success });
  }

  /**
   * Отмена всех задач в очереди
   */
  clearQueue() {
    const clearedCount = this.taskQueue.length;
    this.taskQueue = [];
    this.currentTask = null;
    this.isExecuting = false;
    this.logger.info('Task queue cleared', { clearedCount });
  }

  /**
   * Получение текущей задачи
   * @returns {Object|null} Текущая задача
   */
  getCurrentTask() {
    return this.currentTask;
  }

  /**
   * Проверка: есть ли задачи в очереди
   * @returns {boolean}
   */
  hasTasks() {
    return this.taskQueue.length > 0;
  }

  /**
   * Получение размера очереди
   * @returns {number} Количество задач
   */
  getQueueSize() {
    return this.taskQueue.length;
  }

  /**
   * Планирование: уйти от опасности
   * @param {Object} data - Данные опасности
   * @returns {Array} Подзадачи
   * @private
   */
  _planMoveAway(data) {
    return [
      { type: 'navigate_away', target: data.danger.position, distance: 5 },
      { type: 'scan_environment' }
    ];
  }

  /**
   * Планирование: подняться вверх
   * @param {Object} data - Данные
   * @returns {Array} Подзадачи
   * @private
   */
  _planMoveUp(data) {
    return [
      { type: 'jump_climb', targetY: data.y + 5 },
      { type: 'scan_environment' }
    ];
  }

  /**
   * Планирование: бой
   * @param {Object} data - Данные цели
   * @returns {Array} Подзадачи
   * @private
   */
  _planFight(data) {
    return [
      { type: 'equip_weapon' },
      { type: 'navigate_to', target: data.target.position },
      { type: 'attack', targetId: data.target.id },
      { type: 'collect_drops' }
    ];
  }

  /**
   * Планирование: бегство
   * @param {Object} data - Данные угрозы
   * @returns {Array} Подзадачи
   * @private
   */
  _planFlee(data) {
    return [
      { type: 'navigate_away', target: data.target.position, distance: 20 },
      { type: 'scan_environment' }
    ];
  }

  /**
   * Планирование: еда
   * @param {Object} data - Данные о еде
   * @returns {Array} Подзадачи
   * @private
   */
  _planEat(data) {
    return [
      { type: 'select_item', itemName: data.food.name },
      { type: 'eat' },
      { type: 'scan_environment' }
    ];
  }

  /**
   * Планирование: поиск еды
   * @returns {Array} Подзадачи
   * @private
   */
  _planFindFood() {
    return [
      { type: 'search_food' },
      { type: 'navigate_to_food' },
      { type: 'collect_food' }
    ];
  }

  /**
   * Планирование: отдых
   * @param {Object} data - Данные
   * @returns {Array} Подзадачи
   * @private
   */
  _planRest(data) {
    return [
      { type: 'find_safe_spot' },
      { type: 'wait', duration: 5000 },
      { type: 'scan_environment' }
    ];
  }

  /**
   * Планирование: сбор урожая
   * @param {Object} data - Данные о растениях
   * @returns {Array} Подзадачи
   * @private
   */
  _planHarvest(data) {
    const tasks = [];
    
    for (const crop of data.crops.slice(0, 20)) {
      tasks.push(
        { type: 'navigate_to', target: crop.position },
        { type: 'harvest_block', position: crop.position, blockName: crop.name },
        { type: 'replant', position: crop.position }
      );
    }
    
    tasks.push({ type: 'scan_environment' });
    
    return tasks;
  }

  /**
   * Планирование: разгрузка в сундук
   * @param {Object} data - Данные о сундуках
   * @returns {Array} Подзадачи
   * @private
   */
  _planDeposit(data) {
    if (!data.chests || data.chests.length === 0) {
      return [{ type: 'find_storage' }];
    }

    return [
      { type: 'navigate_to', target: data.chests[0].position },
      { type: 'open_chest', position: data.chests[0].position },
      { type: 'deposit_items' },
      { type: 'close_chest' },
      { type: 'scan_environment' }
    ];
  }

  /**
   * Планирование: поиск хранилища
   * @returns {Array} Подзадачи
   * @private
   */
  _planFindStorage() {
    return [
      { type: 'search_chest' },
      { type: 'navigate_to_chest' }
    ];
  }

  /**
   * Планирование: бездействие
   * @returns {Array} Подзадачи
   * @private
   */
  _planIdle() {
    return [
      { type: 'look_around' },
      { type: 'wait', duration: 3000 },
      { type: 'scan_environment' }
    ];
  }
}

module.exports = Planner;
