/**
 * @file AgentLoop.js
 * @description Главный автономный цикл с setTimeout-цепочкой (без наложения тиков)
 */

/**
 * @typedef {import('../planner/GoalManager.js').GoalManager} GoalManager
 * @typedef {import('../planner/GOAPPlanner.js').GOAPPlanner} GOAPPlanner
 * @typedef {import('../planner/PlanExecutor.js').PlanExecutor} PlanExecutor
 * @typedef {import('../planner/WorldStateMapper.js').WorldStateMapper} WorldStateMapper
 * @typedef {import('../inventory/ArmorManager.js').ArmorManager} ArmorManager
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class AgentLoop {
  /**
   * @param {{
   *   goalManager: GoalManager,
   *   planner: GOAPPlanner,
   *   executor: PlanExecutor,
   *   stateMapper: WorldStateMapper,
   *   armorManager?: ArmorManager,
   *   eventBus: EventBus,
   *   logger?: Logger,
   *   tickIntervalMs?: number
   * }} options 
   */
  constructor(options) {
    this.goalManager = options.goalManager;
    this.planner = options.planner;
    this.executor = options.executor;
    this.stateMapper = options.stateMapper;
    this.armorManager = options.armorManager;
    this.eventBus = options.eventBus;
    this.logger = options.logger;
    this.tickIntervalMs = options.tickIntervalMs ?? 5000;

    this.running = false;
    /** @type {string|null} */
    this.currentGoalId = null;
    this.tickCount = 0;
    this._isExecuting = false;
    this._paused = false;

    /** @type {ReturnType<typeof setTimeout> | null} */
    this._timer = null;
  }

  /**
   * Запуск автономного цикла
   */
  start() {
    if (this.running) return;
    this.running = true;

    this.logger?.info('[AgentLoop] Starting autonomous agent loop...');
    this._scheduleNextTick(0); // Первый тик сразу
  }

  /**
   * Остановка цикла
   */
  stop() {
    this.running = false;
    
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    
    // Отменяем текущее выполнение
    if (this.executor && typeof this.executor.cancel === 'function') {
      this.executor.cancel();
    }

    this.logger?.info('[AgentLoop] Stopped.');
  }

  /**
   * Пауза цикла
   */
  pause() {
    this._paused = true;
    if (this.executor && typeof this.executor.cancel === 'function') {
      this.executor.cancel();
    }
    this.logger?.info('[AgentLoop] Paused.');
  }

  /**
   * Возобновление цикла
   */
  resume() {
    this._paused = false;
    this.logger?.info('[AgentLoop] Resumed.');
  }

  /**
   * Проверка состояния паузы
   * @returns {boolean}
   */
  isPaused() {
    return this._paused;
  }

  /**
   * Планирование следующего тика
   * @param {number} [delay]
   * @private
   */
  _scheduleNextTick(delay = this.tickIntervalMs) {
    if (!this.running) return;
    
    // Очищаем предыдущий таймер
    if (this._timer) {
      clearTimeout(this._timer);
    }
    
    this._timer = setTimeout(() => {
      this._tick().catch(err => {
        this.logger?.error('[AgentLoop] Tick error', { error: err.message });
      }).finally(() => {
        // Планируем следующий тик ТОЛЬКО после завершения текущего
        this._scheduleNextTick();
      });
    }, delay);
  }

  /**
   * Основной тик
   * @private
   */
  async _tick() {
    if (!this.running || this._paused || this._isExecuting) return;
    
    this._isExecuting = true;
    this.tickCount++;

    try {
      // 1. Снимок состояния мира
      const worldState = this.stateMapper.getState();

      // 2. Авто-экипировка каждые 5 тиков
      if (this.armorManager && this.tickCount % 5 === 0) {
        try {
          await this.armorManager.equipBestArmor();
        } catch (err) {
          this.logger?.warn('[AgentLoop] Armor equip failed', { error: err.message });
        }
      }

      // 3. Обновление целей
      this.goalManager.updateGoals(worldState);

      // 4. Выбор активной цели
      const activeGoal = this.goalManager.getActiveGoal(worldState);

      if (!activeGoal) {
        if (this.tickCount % 10 === 0) {
          this.logger?.debug('[AgentLoop] No actionable goals, idling...');
        }
        return;
      }

      // 5. Если цель изменилась — перепланировать
      if (activeGoal.id !== this.currentGoalId) {
        this.currentGoalId = activeGoal.id;
        
        this.logger?.info(`[AgentLoop] New goal: [${activeGoal.id}] "${activeGoal.name}" (priority: ${activeGoal.priority})`);

        // 6. GOAP-планирование
        const plan = this.planner.plan(worldState, activeGoal.targetState);

        if (!plan || plan.plan.length === 0) {
          this.logger?.warn(`[AgentLoop] No plan for goal "${activeGoal.name}"`);
          this.goalManager.failGoal(activeGoal.id, 'No plan found');
          return;
        }

        this.logger?.info(`[AgentLoop] Plan: [${plan.plan.join(' → ')}] (cost: ${plan.cost})`);
        this.eventBus.emitEvent('agent:goal_selected', { goal: activeGoal.name, plan: plan.plan });

        // 7. Исполнение плана
        const result = await this.executor.execute(plan.plan, activeGoal.targetState, worldState);

        if (result.success) {
          this.logger?.info(`[AgentLoop] Goal "${activeGoal.name}" completed!`);
        } else {
          this.logger?.warn(`[AgentLoop] Plan failed at step ${result.completedSteps}: ${result.error}`);
        }

        this.currentGoalId = null;
      }
    } catch (err) {
      this.logger?.error('[AgentLoop] Tick error', { error: err.message });
    } finally {
      this._isExecuting = false;
    }
  }

  /**
   * Статус
   * @returns {Object}
   */
  getStatus() {
    return {
      running: this.running,
      tickCount: this.tickCount,
      currentGoalId: this.currentGoalId,
      isExecuting: this._isExecuting
    };
  }
}
