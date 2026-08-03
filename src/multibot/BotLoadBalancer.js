/**
 * @file BotLoadBalancer.js
 * @description Балансировщик нагрузки для Multi-bot системы.
 * Распределяет задачи между ботами на основе:
 *  - текущей загрузки CPU и памяти каждого бота
 *  - расстояния от бота до целевой позиции задачи
 *  - текущей занятости (есть ли активная задача)
 *  - приоритета роли бота для данного типа задачи
 *
 * Стратегии балансировки:
 *  - 'weighted'  — взвешенный выбор (CPU + память + расстояние)
 *  - 'round-robin' — циклический перебор
 *  - 'least-loaded' — наименее загруженный бот
 *  - 'nearest' — ближайший к цели бот
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('./SwarmCoordinator.js').SwarmCoordinator} SwarmCoordinator
 */

/**
 * @typedef {Object} BotMetrics
 * @property {number} cpuUsage - загрузка CPU (0.0 - 1.0)
 * @property {number} memoryUsage - использование памяти (0.0 - 1.0)
 * @property {number} activeTasks - количество активных задач
 * @property {{ x: number, y: number, z: number }|null} position - позиция бота
 * @property {number} lastUpdated - timestamp последнего обновления метрик
 */

/**
 * @typedef {Object} TaskRequest
 * @property {string} taskId - уникальный ID задачи
 * @property {string} type - тип задачи (mining, building, farming, combat, scout)
 * @property {{ x: number, y: number, z: number }} [targetPosition] - целевая позиция
 * @property {number} [priority] - приоритет (1-10, выше = важнее)
 * @property {string} [preferredRole] - предпочтительная роль бота
 * @property {number} [estimatedDuration] - ожидаемая длительность в мс
 */

/**
 * @typedef {Object} AssignmentResult
 * @property {boolean} success
 * @property {string|null} botId
 * @property {string|null} username
 * @property {number} score
 * @property {string} reason
 */

/** Веса для взвешенной стратегии */
const DEFAULT_WEIGHTS = Object.freeze({
  cpu: 0.25,
  memory: 0.15,
  distance: 0.30,
  taskLoad: 0.20,
  roleMatch: 0.10
});

/** Максимальное расстояние для нормализации (блоки) */
const MAX_DISTANCE = 500;

/** Время жизни метрик (мс) — если метрики старше, считаем бота недоступным */
const METRICS_TTL = 30000;

/** Максимальное количество одновременных задач на бота */
const MAX_TASKS_PER_BOT = 3;

/** Маппинг типов задач на предпочтительные роли */
const TASK_ROLE_MAP = Object.freeze({
  mining: 'miner',
  building: 'builder',
  farming: 'farmer',
  combat: 'fighter',
  scout: 'scout',
  exploration: 'scout',
  guard: 'fighter',
  trade: 'farmer',
  craft: 'builder'
});

export class BotLoadBalancer {
  /**
   * @param {SwarmCoordinator} swarmCoordinator
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {'weighted' | 'round-robin' | 'least-loaded' | 'nearest'} [options.strategy]
   * @param {Object} [options.weights]
   * @param {number} [options.maxTasksPerBot]
   */
  constructor(swarmCoordinator, logger = undefined, eventBus = undefined, options = {}) {
    if (!swarmCoordinator) {
      throw new Error('BotLoadBalancer requires a SwarmCoordinator instance');
    }

    this.swarm = swarmCoordinator;
    this.logger = logger;
    this.eventBus = eventBus;

    this.strategy = options.strategy || 'weighted';
    this.weights = Object.assign({}, DEFAULT_WEIGHTS, options.weights);
    this.maxTasksPerBot = options.maxTasksPerBot || MAX_TASKS_PER_BOT;

    /** @type {Map<string, BotMetrics>} botId -> метрики */
    this.metrics = new Map();

    /** @type {Map<string, string[]>} botId -> массив активных taskId */
    this.activeTasks = new Map();

    /** @type {Map<string, TaskRequest>} taskId -> задача (для отслеживания) */
    this.taskRegistry = new Map();

    /** Round-robin счётчик */
    this._roundRobinIndex = 0;

    /** Статистика балансировки */
    this._stats = {
      totalAssignments: 0,
      successfulAssignments: 0,
      failedAssignments: 0,
      rebalances: 0
    };
  }

  // ─── МЕТРИКИ ─────────────────────────────────────────────

  /**
   * Обновление метрик бота (вызывается периодически или по событию)
   * @param {string} botId
   * @param {Partial<BotMetrics>} metrics
   */
  updateMetrics(botId, metrics) {
    const existing = this.metrics.get(botId) || {
      cpuUsage: 0,
      memoryUsage: 0,
      activeTasks: 0,
      position: null,
      lastUpdated: 0
    };

    this.metrics.set(botId, {
      ...existing,
      ...metrics,
      lastUpdated: Date.now()
    });
  }

  /**
   * Автоматический сбор метрик из bot-инстансов
   */
  collectMetrics() {
    const members = this.swarm.members;
    if (!members) return;

    for (const [botId, member] of members.entries()) {
      const bot = member.botInstance;
      if (!bot) continue;

      /** @type {Partial<BotMetrics>} */
      const metrics = {};

      // Позиция
      if (bot.entity?.position) {
        metrics.position = {
          x: bot.entity.position.x,
          y: bot.entity.position.y,
          z: bot.entity.position.z
        };
      }

      // CPU/память — если бот предоставляет метрики
      if (typeof bot.getMetrics === 'function') {
        try {
          const botMetrics = bot.getMetrics();
          if (botMetrics) {
            metrics.cpuUsage = botMetrics.cpu ?? 0;
            metrics.memoryUsage = botMetrics.memory ?? 0;
          }
        } catch {
          // Игнорируем ошибки сбора метрик
        }
      }

      // Активные задачи
      metrics.activeTasks = (this.activeTasks.get(botId) || []).length;

      this.updateMetrics(botId, metrics);
    }
  }

  // ─── БАЛАНСИРОВКА ────────────────────────────────────────

  /**
   * Назначение задачи оптимальному боту
   * @param {TaskRequest} task
   * @returns {AssignmentResult}
   */
  assignTask(task) {
    this._stats.totalAssignments++;

    if (!task || !task.taskId) {
      this._stats.failedAssignments++;
      return { success: false, botId: null, username: null, score: 0, reason: 'Invalid task: missing taskId' };
    }

    // Получаем доступных ботов
    const candidates = this._getEligibleBots(task);

    if (candidates.length === 0) {
      this._stats.failedAssignments++;
      const reason = 'No eligible bots available';
      if (this.logger) this.logger.warn(`[LoadBalancer] ${reason} for task "${task.taskId}"`);
      if (this.eventBus) {
        this.eventBus.emitEvent('loadbalancer.assignment_failed', { taskId: task.taskId, reason });
      }
      return { success: false, botId: null, username: null, score: 0, reason };
    }

    // Выбираем бота по стратегии
    let selected;
    switch (this.strategy) {
      case 'round-robin':
        selected = this._selectRoundRobin(candidates);
        break;
      case 'least-loaded':
        selected = this._selectLeastLoaded(candidates);
        break;
      case 'nearest':
        selected = this._selectNearest(candidates, task.targetPosition);
        break;
      case 'weighted':
      default:
        selected = this._selectWeighted(candidates, task);
        break;
    }

    if (!selected) {
      this._stats.failedAssignments++;
      return { success: false, botId: null, username: null, score: 0, reason: 'Selection strategy returned null' };
    }

    // Регистрируем задачу
    this._registerTask(selected.botId, task);

    // Назначаем через SwarmCoordinator
    this.swarm.assignTask(selected.botId, task.taskId);

    this._stats.successfulAssignments++;

    if (this.logger) {
      this.logger.info(
        `[LoadBalancer] Task "${task.taskId}" assigned to ${selected.username} ` +
        `(score: ${selected.score.toFixed(3)}, strategy: ${this.strategy})`
      );
    }

    if (this.eventBus) {
      this.eventBus.emitEvent('loadbalancer.task_assigned', {
        taskId: task.taskId,
        botId: selected.botId,
        username: selected.username,
        score: selected.score,
        strategy: this.strategy
      });
    }

    return {
      success: true,
      botId: selected.botId,
      username: selected.username,
      score: selected.score,
      reason: 'OK'
    };
  }

  /**
   * Назначение нескольких задач (batch)
   * @param {TaskRequest[]} tasks
   * @returns {AssignmentResult[]}
   */
  assignBatch(tasks) {
    if (!Array.isArray(tasks)) return [];

    // Сортируем по приоритету (высокий приоритет — первым)
    const sorted = [...tasks].sort((a, b) => (b.priority || 5) - (a.priority || 5));

    return sorted.map(task => this.assignTask(task));
  }

  /**
   * Завершение задачи (освобождение слота)
   * @param {string} botId
   * @param {string} taskId
   */
  completeTask(botId, taskId) {
    const tasks = this.activeTasks.get(botId);
    if (tasks) {
      const index = tasks.indexOf(taskId);
      if (index !== -1) {
        tasks.splice(index, 1);
      }
    }

    this.taskRegistry.delete(taskId);
    this.swarm.completeTask(botId);

    if (this.eventBus) {
      this.eventBus.emitEvent('loadbalancer.task_completed', { botId, taskId });
    }
  }

  /**
   * Перебалансировка: переназначение задач от перегруженных ботов
   * @returns {number} количество переназначенных задач
   */
  rebalance() {
    this._stats.rebalances++;
    let reassigned = 0;

    const members = this.swarm.members;
    if (!members) return 0;

    // Находим перегруженных и недогруженных
    const overloaded = [];
    const underloaded = [];

    for (const [botId] of members.entries()) {
      const taskCount = (this.activeTasks.get(botId) || []).length;
      const metrics = this.metrics.get(botId);

      if (taskCount >= this.maxTasksPerBot || (metrics && metrics.cpuUsage > 0.9)) {
        overloaded.push(botId);
      } else if (taskCount === 0) {
        underloaded.push(botId);
      }
    }

    // Переназначаем задачи от перегруженных к недогруженным
    for (const overloadedId of overloaded) {
      const tasks = this.activeTasks.get(overloadedId) || [];
      if (tasks.length <= 1) continue;

      // Берём последнюю задачу (наименее приоритетную)
      const taskId = tasks[tasks.length - 1];
      const task = this.taskRegistry.get(taskId);

      if (!task || underloaded.length === 0) continue;

      // Убираем у перегруженного
      this.completeTask(overloadedId, taskId);

      // Назначаем недогруженному
      const targetId = underloaded[0];
      this._registerTask(targetId, task);
      this.swarm.assignTask(targetId, taskId);

      reassigned++;

      if (this.logger) {
        this.logger.info(`[LoadBalancer] Rebalanced task "${taskId}" from ${overloadedId} to ${targetId}`);
      }

      // Обновляем списки
      const targetTasks = (this.activeTasks.get(targetId) || []).length;
      if (targetTasks >= this.maxTasksPerBot) {
        underloaded.shift();
      }
    }

    if (reassigned > 0 && this.eventBus) {
      this.eventBus.emitEvent('loadbalancer.rebalanced', { reassigned });
    }

    return reassigned;
  }

  // ─── СТРАТЕГИИ ВЫБОРА ───────────────────────────────────

  /**
   * Взвешенный выбор: учитывает CPU, память, расстояние, загрузку, роль
   * @private
   * @param {Array<{ botId: string, username: string, role: string }>} candidates
   * @param {TaskRequest} task
   * @returns {{ botId: string, username: string, score: number }|null}
   */
  _selectWeighted(candidates, task) {
    let best = null;
    let bestScore = -1;

    for (const candidate of candidates) {
      const score = this._calculateScore(candidate.botId, candidate.role, task);

      if (score > bestScore) {
        bestScore = score;
        best = { ...candidate, score };
      }
    }

    return best;
  }

  /**
   * Round-robin: циклический перебор
   * @private
   * @param {Array<{ botId: string, username: string }>} candidates
   * @returns {{ botId: string, username: string, score: number }|null}
   */
  _selectRoundRobin(candidates) {
    if (candidates.length === 0) return null;

    const selected = candidates[this._roundRobinIndex % candidates.length];
    this._roundRobinIndex++;

    return { ...selected, score: 1.0 };
  }

  /**
   * Least-loaded: наименее загруженный
   * @private
   * @param {Array<{ botId: string, username: string }>} candidates
   * @returns {{ botId: string, username: string, score: number }|null}
   */
  _selectLeastLoaded(candidates) {
    let best = null;
    let lowestLoad = Infinity;

    for (const candidate of candidates) {
      const taskCount = (this.activeTasks.get(candidate.botId) || []).length;
      const metrics = this.metrics.get(candidate.botId);
      const cpuLoad = metrics ? metrics.cpuUsage : 0;

      // Комбинированная нагрузка: задачи + CPU
      const load = taskCount * 0.6 + cpuLoad * 0.4;

      if (load < lowestLoad) {
        lowestLoad = load;
        best = { ...candidate, score: 1.0 - Math.min(load, 1.0) };
      }
    }

    return best;
  }

  /**
   * Nearest: ближайший к цели
   * @private
   * @param {Array<{ botId: string, username: string }>} candidates
   * @param {{ x: number, y: number, z: number }|undefined} targetPosition
   * @returns {{ botId: string, username: string, score: number }|null}
   */
  _selectNearest(candidates, targetPosition) {
    if (!targetPosition) {
      // Без целевой позиции — fallback на least-loaded
      return this._selectLeastLoaded(candidates);
    }

    let best = null;
    let shortestDistance = Infinity;

    for (const candidate of candidates) {
      const metrics = this.metrics.get(candidate.botId);
      if (!metrics?.position) continue;

      const dist = this._calculateDistance(metrics.position, targetPosition);

      if (dist < shortestDistance) {
        shortestDistance = dist;
        best = { ...candidate, score: 1.0 - Math.min(dist / MAX_DISTANCE, 1.0) };
      }
    }

    // Если ни у кого нет позиции — fallback
    if (!best) {
      return this._selectLeastLoaded(candidates);
    }

    return best;
  }

  // ─── ВСПОМОГАТЕЛЬНЫЕ МЕТОДЫ ─────────────────────────────

  /**
   * Получение списка ботов, подходящих для задачи
   * @private
   * @param {TaskRequest} task
   * @returns {Array<{ botId: string, username: string, role: string }>}
   */
  _getEligibleBots(task) {
    const members = this.swarm.members;
    if (!members) return [];

    const now = Date.now();
    const eligible = [];

    for (const [botId, member] of members.entries()) {
      // Проверяем, что бот жив
      const heartbeat = this.swarm.heartbeats.get(botId);
      if (!heartbeat || (now - heartbeat) > this.swarm.options.heartbeatTimeout) continue;

      // Проверяем лимит задач
      const taskCount = (this.activeTasks.get(botId) || []).length;
      if (taskCount >= this.maxTasksPerBot) continue;

      // Проверяем свежесть метрик
      const metrics = this.metrics.get(botId);
      if (metrics && (now - metrics.lastUpdated) > METRICS_TTL) {
        // Метрики устарели — всё равно включаем, но с пониженным приоритетом
      }

      // Проверяем роль, если указана
      if (task.preferredRole && member.role !== task.preferredRole) {
        // Не исключаем, но снижаем score позже
      }

      eligible.push({
        botId,
        username: member.username,
        role: member.role
      });
    }

    return eligible;
  }

  /**
   * Расчёт взвешенного score для бота
   * @private
   * @param {string} botId
   * @param {string} botRole
   * @param {TaskRequest} task
   * @returns {number} score от 0.0 до 1.0 (выше = лучше)
   */
  _calculateScore(botId, botRole, task) {
    const metrics = this.metrics.get(botId);
    const w = this.weights;

    // CPU score (инвертированный: меньше загрузка = выше score)
    const cpuScore = metrics ? (1.0 - Math.min(metrics.cpuUsage, 1.0)) : 0.5;

    // Memory score (инвертированный)
    const memScore = metrics ? (1.0 - Math.min(metrics.memoryUsage, 1.0)) : 0.5;

    // Distance score
    let distScore = 0.5; // нейтральный, если нет данных
    if (task.targetPosition && metrics?.position) {
      const dist = this._calculateDistance(metrics.position, task.targetPosition);
      distScore = 1.0 - Math.min(dist / MAX_DISTANCE, 1.0);
    }

    // Task load score (инвертированный)
    const taskCount = (this.activeTasks.get(botId) || []).length;
    const loadScore = 1.0 - Math.min(taskCount / this.maxTasksPerBot, 1.0);

    // Role match score
    let roleScore = 0.5; // нейтральный
    const preferredRole = task.preferredRole || TASK_ROLE_MAP[task.type];
    if (preferredRole) {
      roleScore = botRole === preferredRole ? 1.0 : 0.2;
    }

    // Взвешенная сумма
    const totalScore =
      cpuScore * w.cpu +
      memScore * w.memory +
      distScore * w.distance +
      loadScore * w.taskLoad +
      roleScore * w.roleMatch;

    return totalScore;
  }

  /**
   * Евклидово расстояние между двумя точками
   * @private
   * @param {{ x: number, y: number, z: number }} a
   * @param {{ x: number, y: number, z: number }} b
   * @returns {number}
   */
  _calculateDistance(a, b) {
    const dx = a.x - b.x;
    const dy = a.y - b.y;
    const dz = a.z - b.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
  }

  /**
   * Регистрация задачи за ботом
   * @private
   * @param {string} botId
   * @param {TaskRequest} task
   */
  _registerTask(botId, task) {
    if (!this.activeTasks.has(botId)) {
      this.activeTasks.set(botId, []);
    }
    this.activeTasks.get(botId).push(task.taskId);
    this.taskRegistry.set(task.taskId, task);
  }

  // ─── СТАТУС И СТАТИСТИКА ────────────────────────────────

  /**
   * Получение текущего состояния балансировщика
   * @returns {Object}
   */
  getStatus() {
    const botStatuses = [];

    for (const [botId, metrics] of this.metrics.entries()) {
      const member = this.swarm.members.get(botId);
      botStatuses.push({
        botId,
        username: member?.username || 'unknown',
        role: member?.role || 'unknown',
        cpuUsage: metrics.cpuUsage,
        memoryUsage: metrics.memoryUsage,
        activeTasks: (this.activeTasks.get(botId) || []).length,
        position: metrics.position,
        metricsAge: Date.now() - metrics.lastUpdated
      });
    }

    return {
      strategy: this.strategy,
      weights: this.weights,
      maxTasksPerBot: this.maxTasksPerBot,
      totalBots: this.swarm.members.size,
      activeTasks: this.taskRegistry.size,
      stats: { ...this._stats },
      bots: botStatuses
    };
  }

  /**
   * Сброс статистики
   */
  resetStats() {
    this._stats = {
      totalAssignments: 0,
      successfulAssignments: 0,
      failedAssignments: 0,
      rebalances: 0
    };
  }

  /**
   * Очистка всех данных (для shutdown)
   */
  destroy() {
    this.metrics.clear();
    this.activeTasks.clear();
    this.taskRegistry.clear();
    this._roundRobinIndex = 0;
    this.resetStats();
  }
}
