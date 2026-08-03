/**
 * @file SmartTaskPlanner.js
 * @description Умный планировщик задач с приоритетами, очередями и LLM-оптимизацией
 */

import { UniversalLLMClient } from '../llm/UniversalLLMClient.js';
import { CropScanner } from '../perception/CropScanner.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Приоритеты задач
 */
export const TaskPriority = Object.freeze({
  CRITICAL: 0,   // Выживание (едa, убегание от мобов)
  HIGH: 1,       // Команды хозяина
  MEDIUM: 2,     // Текущие задачи (фермерство)
  LOW: 3,        // Фоновые задачи (исследование)
  IDLE: 4        // Бездействие
});

/**
 * Типы задач
 */
export const TaskType = Object.freeze({
  SURVIVE: 'survive',
  FOLLOW: 'follow',
  FARM: 'farm',
  MINE: 'mine',
  CHOP: 'chop',
  BUILD: 'build',
  CRAFT: 'craft',
  EXPLORE: 'explore',
  DEPOSIT: 'deposit',
  COMBAT: 'combat',
  IDLE: 'idle'
});

export class SmartTaskPlanner {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.llm = new UniversalLLMClient({}, logger);
    this.cropScanner = new CropScanner(bot);
    
    /** @type {Array<{id: string, type: string, priority: number, params: Object, createdAt: number}>} */
    this.taskQueue = [];
    this.currentTask = null;
    this.completedTasks = [];
    this.maxQueueSize = 20;
    this.maxHistorySize = 50;
    
    this._taskIdCounter = 0;
    this._isProcessing = false;
  }

  /**
   * Добавляет задачу в очередь
   * @param {string} type — тип задачи из TaskType
   * @param {Object} params — параметры задачи
   * @param {number} [priority] — приоритет (по умолчанию MEDIUM)
   * @returns {string} — ID задачи
   */
  addTask(type, params = {}, priority = TaskPriority.MEDIUM) {
    const task = {
      id: `task_${++this._taskIdCounter}`,
      type,
      priority,
      params,
      createdAt: Date.now()
    };

    // Проверяем лимит очереди
    if (this.taskQueue.length >= this.maxQueueSize) {
      // Удаляем задачу с наименьшим приоритетом
      this.taskQueue.sort((a, b) => b.priority - a.priority);
      this.taskQueue.pop();
    }

    this.taskQueue.push(task);
    this._sortQueue();
    
    this.logger.info(`[TaskPlanner] Added task: ${type} (priority: ${priority})`);
    this.eventBus.emitEvent('task:added', task);
    
    return task.id;
  }

  /**
   * Добавляет задачу от хозяина (высокий приоритет)
   * @param {string} type 
   * @param {Object} params 
   * @returns {string}
   */
  addOwnerTask(type, params = {}) {
    return this.addTask(type, params, TaskPriority.HIGH);
  }

  /**
   * Добавляет критическую задачу (выживание)
   * @param {string} type 
   * @param {Object} params 
   * @returns {string}
   */
  addCriticalTask(type, params = {}) {
    return this.addTask(type, params, TaskPriority.CRITICAL);
  }

  /**
   * Сортирует очередь по приоритету
   * @private
   */
  _sortQueue() {
    this.taskQueue.sort((a, b) => a.priority - b.priority);
  }

  /**
   * Получает следующую задачу из очереди
   * @returns {Object|null}
   */
  getNextTask() {
    if (this.taskQueue.length === 0) return null;
    
    this._sortQueue();
    const task = this.taskQueue.shift();
    this.currentTask = task;
    
    this.logger.info(`[TaskPlanner] Starting task: ${task.type}`);
    this.eventBus.emitEvent('task:started', task);
    
    return task;
  }

  /**
   * Завершает текущую задачу
   * @param {boolean} success 
   */
  completeCurrentTask(success = true) {
    if (!this.currentTask) return;
    
    const task = this.currentTask;
    task.completedAt = Date.now();
    task.success = success;
    
    this.completedTasks.push(task);
    if (this.completedTasks.length > this.maxHistorySize) {
      this.completedTasks.shift();
    }
    
    this.logger.info(`[TaskPlanner] Completed task: ${task.type} (success: ${success})`);
    this.eventBus.emitEvent('task:completed', task);
    
    this.currentTask = null;
  }

  /**
   * Отменяет текущую задачу
   * @param {string} reason 
   */
  cancelCurrentTask(reason = 'cancelled') {
    if (!this.currentTask) return;
    
    this.logger.info(`[TaskPlanner] Cancelled task: ${this.currentTask.type} (${reason})`);
    this.eventBus.emitEvent('task:cancelled', { task: this.currentTask, reason });
    
    this.currentTask = null;
  }

  /**
   * Очищает очередь задач
   */
  clearQueue() {
    this.taskQueue = [];
    this.logger.info('[TaskPlanner] Queue cleared');
  }

  /**
   * Автоматически генерирует задачи на основе состояния бота
   * @returns {Object|null} — рекомендуемая задача
   */
  async suggestNextTask() {
    const state = this._gatherState();
    
    // Критические проверки (без LLM — мгновенно)
    if (state.health < 6) {
      return { type: TaskType.SURVIVE, priority: TaskPriority.CRITICAL, params: { reason: 'low_health' } };
    }
    
    if (state.food < 6) {
      return { type: TaskType.SURVIVE, priority: TaskPriority.CRITICAL, params: { reason: 'hunger' } };
    }
    
    if (state.hostileMobsNearby > 0) {
      return { type: TaskType.SURVIVE, priority: TaskPriority.CRITICAL, params: { reason: 'danger' } };
    }
    
    // Если инвентарь полон — разгрузка
    if (state.inventoryFull) {
      return { type: TaskType.DEPOSIT, priority: TaskPriority.HIGH, params: {} };
    }
    
    // Если есть созревший урожай — фермерство
    if (state.matureCropsNearby > 0) {
      return { type: TaskType.FARM, priority: TaskPriority.MEDIUM, params: {} };
    }
    
    // Иначе — idle
    return { type: TaskType.IDLE, priority: TaskPriority.IDLE, params: {} };
  }

  /**
   * Собирает состояние бота для анализа
   * @returns {Object}
   * @private
   */
  _gatherState() {
    const pos = this.bot.entity?.position;
    
    // Подсчёт враждебных мобов рядом
    let hostileMobsNearby = 0;
    if (pos) {
      for (const entity of Object.values(this.bot.entities)) {
        if (entity.type === 'hostile' && entity.position?.distanceTo(pos) < 16) {
          hostileMobsNearby++;
        }
      }
    }
    
    // Интеграция с CropScanner для получения реального количества созревших культур
    let matureCropsNearby = 0;
    try {
      const cropScan = this.cropScanner.scan(32);
      matureCropsNearby = cropScan.mature?.length || 0;
    } catch (err) {
      this.logger?.warn('[SmartTaskPlanner] Crop scan failed', { error: err.message });
    }
    
    return {
      health: this.bot.health || 20,
      food: this.bot.food || 20,
      inventoryFull: this.bot.inventory?.emptySlotCount() === 0,
      hostileMobsNearby,
      matureCropsNearby,
      queueLength: this.taskQueue.length,
      currentTask: this.currentTask?.type || null
    };
  }

  /**
   * Получает статус планировщика
   * @returns {Object}
   */
  getStatus() {
    return {
      queueLength: this.taskQueue.length,
      currentTask: this.currentTask,
      completedCount: this.completedTasks.length,
      queue: this.taskQueue.map(t => ({ type: t.type, priority: t.priority }))
    };
  }
}
