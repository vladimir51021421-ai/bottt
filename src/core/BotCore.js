/**
 * BotCore - Ядро бота, координирует все подсистемы
 * @module core/BotCore
 */

class BotCore {
  /**
   * Создаёт экземпляр BotCore
   * @param {Object} dependencies - Внедрённые зависимости
   */
  constructor(dependencies) {
    this.logger = dependencies.logger;
    this.config = dependencies.config;
    this.eventBus = dependencies.eventBus;
    this.botClient = dependencies.botClient;
    this.memory = dependencies.memory;
    this.scanner = dependencies.scanner;
    this.decisionEngine = dependencies.decisionEngine;
    this.planner = dependencies.planner;
    this.actionExecutor = dependencies.actionExecutor;
    this.humanityLayer = dependencies.humanityLayer;

    this.isRunning = false;
    this.mainLoopInterval = null;
    this.scanInterval = 2000; // мс между сканированиями
  }

  /**
   * Запуск бота
   * @returns {Promise<void>}
   */
  async start() {
    try {
      this.logger.info('Starting Digital Farmer bot...');

      // Инициализация памяти
      await this.memory.initialize();
      
      // Подключение к серверу
      const bot = await this.botClient.connect();
      
      // Настройка зависимостей после подключения
      this._setupDependencies(bot);
      
      // Подписка на события
      this._setupEventListeners();
      
      // Запуск основного цикла
      this.isRunning = true;
      this._startMainLoop();
      
      this.logger.info('Digital Farmer bot started successfully');
      this.memory.incrementStatistic('sessions_started');
      
    } catch (error) {
      this.logger.fatal('Failed to start bot', { error: error.message });
      throw error;
    }
  }

  /**
   * Остановка бота
   * @returns {Promise<void>}
   */
  async stop() {
    this.logger.info('Stopping Digital Farmer bot...');
    
    this.isRunning = false;
    
    if (this.mainLoopInterval) {
      clearInterval(this.mainLoopInterval);
      this.mainLoopInterval = null;
    }
    
    // Сохранение памяти
    await this.memory.save();
    
    // Отключение от сервера
    this.botClient.disconnect();
    
    this.logger.info('Digital Farmer bot stopped');
    this.memory.incrementStatistic('sessions_ended');
  }

  /**
   * Настройка зависимостей после получения экземпляра бота
   * @param {Object} bot - Экземпляр Mineflayer бота
   * @private
   */
  _setupDependencies(bot) {
    // Пересоздание scanner с ботом
    this.scanner.bot = bot;
    
    // Пересоздание actionExecutor с ботом
    this.actionExecutor.bot = bot;
    
    // Пересоздание humanityLayer с ботом
    this.humanityLayer.bot = bot;
  }

  /**
   * Настройка обработчиков событий
   * @private
   */
  _setupEventListeners() {
    // Обработка решения от DecisionEngine
    this.eventBus.subscribe('decision:made', (decision) => {
      if (decision && decision.type !== 'IDLE') {
        const tasks = this.planner.plan(decision);
        this.planner.enqueue(tasks);
      }
    });

    // Запрос на сканирование
    this.eventBus.subscribe('action:scan_requested', () => {
      this._performScan();
    });

    // Завершение задачи
    this.eventBus.subscribe('task:completed', () => {
      this._processNextTask();
    });

    // События бота
    this.eventBus.subscribe('bot:death', () => {
      this.logger.warning('Bot died, respawning...');
      this.planner.clearQueue();
    });

    this.eventBus.subscribe('bot:kicked', (data) => {
      this.logger.warning('Bot kicked', { reason: data?.reason });
      this.stop();
    });
  }

  /**
   * Запуск основного цикла
   * @private
   */
  _startMainLoop() {
    this.mainLoopInterval = setInterval(() => {
      if (!this.isRunning) {
        return;
      }

      this._mainLoopIteration();
    }, this.scanInterval);
  }

  /**
   * Одна итерация основного цикла
   * @private
   */
  async _mainLoopIteration() {
    try {
      // Сканирование окружения
      const worldState = this._performScan();
      
      if (!worldState) {
        return;
      }

      // Обновление памяти
      this.memory.updateWorldState(worldState);
      this.memory.updateInventorySnapshot(worldState.inventory);

      // Принятие решения если нет текущей задачи
      if (!this.planner.hasTasks() && !this.actionExecutor.isBusy()) {
        const decision = this.decisionEngine.decide(worldState);
        
        if (decision) {
          this.memory.setCurrentTask({ type: decision.type, reason: decision.reason });
        }
      }

      // Выполнение следующей задачи если есть
      this._processNextTask();
      
    } catch (error) {
      this.logger.error('Main loop error', { error: error.message });
    }
  }

  /**
   * Выполнение сканирования
   * @returns {Object|null} WorldState
   * @private
   */
  _performScan() {
    const worldState = this.scanner.scan();
    
    if (worldState) {
      this.logger.debug('World scanned', {
        crops: worldState.blocks.crops.length,
        entities: Object.values(worldState.entities).flat().length,
        dangers: worldState.dangers.length
      });
    }
    
    return worldState;
  }

  /**
   * Обработка следующей задачи из очереди
   * @private
   */
  async _processNextTask() {
    if (this.actionExecutor.isBusy()) {
      return;
    }

    const task = this.planner.dequeue();
    
    if (task) {
      const success = await this.actionExecutor.execute(task);
      this.planner.completeTask(task, success);
    }
  }

  /**
   * Получение статуса бота
   * @returns {Object} Статус
   */
  getStatus() {
    return {
      isRunning: this.isRunning,
      isConnected: this.botClient.isOnline(),
      hasTasks: this.planner.hasTasks(),
      queueSize: this.planner.getQueueSize(),
      currentTask: this.planner.getCurrentTask()?.type || null,
      statistics: this.memory.getAllStatistics()
    };
  }
}

module.exports = BotCore;
