/**
 * Bootstrap - Точка входа, создание и внедрение зависимостей
 * @module core/Bootstrap
 */

const Logger = require('../logger/Logger');
const ConfigLoader = require('../config/ConfigLoader');
const EventBus = require('./EventBus');
const BotClient = require('../bot/Client');
const MemoryStorage = require('../memory/MemoryStorage');
const MemoryManager = require('../memory/MemoryManager');
const Scanner = require('../perception/Scanner');
const DecisionEngine = require('../decision/DecisionEngine');
const Planner = require('../planner/Planner');
const ActionExecutor = require('../actions/ActionExecutor');
const HumanityLayer = require('../humanity/HumanityLayer');
const BotCore = require('./BotCore');

class Bootstrap {
  /**
   * Создаёт экземпляр Bootstrap
   */
  constructor() {
    this.dependencies = {};
  }

  /**
   * Инициализация всех зависимостей
   * @returns {Promise<Object>} Объект с зависимостями
   */
  async initialize() {
    console.log('Initializing Digital Farmer...');

    // 1. Logger (первый, так как нужен всем)
    this.dependencies.logger = new Logger({ level: 'debug' });
    this.dependencies.logger.info('Logger initialized');

    // 2. ConfigLoader
    const configPath = process.env.CONFIG_PATH || './config/settings.json';
    const configLoader = new ConfigLoader(configPath);
    
    try {
      this.dependencies.config = configLoader.load();
      this.dependencies.logger.info('Configuration loaded', { 
        bot: this.dependencies.config.bot.username,
        host: this.dependencies.config.bot.host
      });
    } catch (error) {
      this.dependencies.logger.error('Failed to load configuration', { error: error.message });
      // Создаём конфигурацию по умолчанию для тестов
      this.dependencies.config = this._createDefaultConfig();
    }

    // 3. EventBus
    this.dependencies.eventBus = new EventBus(this.dependencies.logger);
    this.dependencies.logger.info('EventBus initialized');

    // 4. BotClient
    this.dependencies.botClient = new BotClient(
      this.dependencies.config.bot,
      this.dependencies.logger.child('BotClient'),
      this.dependencies.eventBus
    );

    // 5. MemoryStorage & MemoryManager
    const storagePath = this.dependencies.config.memory?.storagePath || './memory';
    const memoryStorage = new MemoryStorage(storagePath, this.dependencies.logger.child('MemoryStorage'));
    this.dependencies.memory = new MemoryManager(
      memoryStorage,
      this.dependencies.logger.child('MemoryManager'),
      this.dependencies.eventBus
    );

    // 6. HumanityLayer (нужен до ActionExecutor)
    this.dependencies.humanityLayer = new HumanityLayer(
      null, // Бот будет установлен позже
      this.dependencies.logger.child('HumanityLayer'),
      this.dependencies.config.humanity
    );

    // 7. Scanner (бот будет установлен позже)
    this.dependencies.scanner = new Scanner(
      null,
      this.dependencies.logger.child('Scanner'),
      this.dependencies.eventBus,
      32
    );

    // 8. Planner
    this.dependencies.planner = new Planner(
      this.dependencies.memory,
      this.dependencies.logger.child('Planner'),
      this.dependencies.eventBus
    );

    // 9. DecisionEngine
    this.dependencies.decisionEngine = new DecisionEngine(
      this.dependencies.memory,
      this.dependencies.planner,
      this.dependencies.logger.child('DecisionEngine'),
      this.dependencies.eventBus,
      this.dependencies.config
    );

    // 10. ActionExecutor (бот будет установлен позже)
    this.dependencies.actionExecutor = new ActionExecutor(
      null,
      this.dependencies.memory,
      this.dependencies.logger.child('ActionExecutor'),
      this.dependencies.eventBus,
      this.dependencies.humanityLayer
    );

    this.dependencies.logger.info('All dependencies initialized');

    return this.dependencies;
  }

  /**
   * Создание и запуск бота
   * @returns {Promise<BotCore>} Экземпляр бота
   */
  async createBot() {
    await this.initialize();

    const botCore = new BotCore(this.dependencies);
    
    // Обработка сигналов завершения
    this._setupProcessHandlers(botCore);

    return botCore;
  }

  /**
   * Настройка обработчиков сигналов процесса
   * @param {BotCore} botCore - Экземпляр бота
   * @private
   */
  _setupProcessHandlers(botCore) {
    const shutdown = async (signal) => {
      this.dependencies.logger.info(`Received ${signal}, shutting down...`);
      await botCore.stop();
      process.exit(0);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
    
    process.on('uncaughtException', (error) => {
      this.dependencies.logger.fatal('Uncaught exception', { error: error.message, stack: error.stack });
      botCore.stop();
      process.exit(1);
    });

    process.on('unhandledRejection', (reason, promise) => {
      this.dependencies.logger.fatal('Unhandled rejection', { reason: reason?.message || reason });
      botCore.stop();
      process.exit(1);
    });
  }

  /**
   * Создание конфигурации по умолчанию
   * @returns {Object} Конфигурация
   * @private
   */
  _createDefaultConfig() {
    return {
      bot: {
        username: process.env.BOT_USERNAME || 'DigitalFarmer',
        host: process.env.BOT_HOST || 'localhost',
        port: parseInt(process.env.BOT_PORT || '25565', 10),
        auth: process.env.BOT_AUTH || 'microsoft',
        version: process.env.BOT_VERSION || '1.20.4'
      },
      logger: {
        level: 'info',
        saveToFile: true
      },
      memory: {
        storagePath: './memory',
        autoSave: true,
        saveInterval: 60000
      },
      farming: {
        enabled: true,
        cropTypes: ['wheat', 'carrot', 'potato'],
        replantImmediately: true
      },
      combat: {
        enabled: true,
        fleeFromHostile: true,
        attackDistance: 4
      },
      humanity: {
        enabled: true,
        randomDelayMin: 100,
        randomDelayMax: 500,
        lookAroundChance: 0.1
      },
      navigation: {
        maxPathLength: 100,
        timeout: 30000
      }
    };
  }
}

module.exports = Bootstrap;
