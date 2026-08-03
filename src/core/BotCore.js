/**
 * @file BotCore.js
 * @description Интеграционный модуль с ServiceRegistry и без глухих catch
 */

import { ActuatorManager } from '../actions/ActuatorManager.js';
import { PathfinderAdapter } from '../navigation/PathfinderAdapter.js';
import { StuckDetector } from '../navigation/StuckDetector.js';
import { PerceptionManager } from '../perception/PerceptionManager.js';
import { WorldModel } from '../perception/WorldModel.js';
import { EntityTracker } from '../perception/EntityTracker.js';
import { FarmingService } from '../farming/FarmingService.js';
import { MemoryManager } from '../memory/MemoryManager.js';
import { SQLiteMemoryStorage } from '../memory/SQLiteMemoryStorage.js';
import { DecisionEngine } from '../decision/DecisionEngine.js';
import { Planner } from '../planner/Planner.js';
import { DangerDetector } from '../combat/DangerDetector.js';
import { FleeManager } from '../combat/FleeManager.js';
import { ReflexManager } from '../reflexes/ReflexManager.js';
import { SurvivalManager } from '../survival/SurvivalManager.js';
import { HumanityLayer } from '../humanity/HumanityLayer.js';
import { InventoryManager } from '../inventory/InventoryManager.js';
import { ChatCommandHandler } from '../cli/ChatCommandHandler.js';

import { CombatEngine } from '../combat/CombatEngine.js';
import { BossFightEngine } from '../bossfight/BossFightEngine.js';
import { MobFarmMode } from '../combat/MobFarmMode.js';
import { LumberjackEngine } from '../gathering/LumberjackEngine.js';
import { MiningEngine } from '../gathering/MiningEngine.js';
import { HusbandryEngine } from '../gathering/HusbandryEngine.js';
import { CraftingEngine } from '../crafting/CraftingEngine.js';
import { BuildingEngine } from '../building/BuildingEngine.js';
import { ExplorationEngine } from '../exploration/ExplorationEngine.js';
import { TradingEngine } from '../economy/TradingEngine.js';
import { SocialEngine } from '../social/SocialEngine.js';
import { DashboardServer } from '../dashboard/DashboardServer.js';

import { ArmorManager } from '../inventory/ArmorManager.js';
import { AutoEquip } from '../inventory/AutoEquip.js';
import { NavigationGuard } from '../navigation/NavigationGuard.js';
import { SkillRegistry } from '../skills/SkillRegistry.js';
import { registerAllSkills } from '../skills/SkillFactory.js';
import { GOAPPlanner } from '../planner/GOAPPlanner.js';
import { GoalManager } from '../planner/GoalManager.js';
import { PlanExecutor } from '../planner/PlanExecutor.js';
import { WorldStateMapper } from '../planner/WorldStateMapper.js';
import { registerStrategicGoals } from '../planner/StrategicGoals.js';
import { AgentLoop } from '../agent/AgentLoop.js';
import { LLMAgent } from '../agent/LLMAgent.js';
import { GoalExecutor } from '../agent/GoalExecutor.js';

import { HomeSystem } from '../features/HomeSystem.js';
import { AutoTrader } from '../features/AutoTrader.js';
import { AutoDefense } from '../features/AutoDefense.js';
import { AutoBuilder } from '../features/AutoBuilder.js';
import { AutoCrafter } from '../features/AutoCrafter.js';
import { AutoSleep } from '../features/AutoSleep.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('./ServiceRegistry.js').ServiceRegistry} ServiceRegistry
 */

export class BotCore {
  /**
   * @param {Bot} bot
   * @param {ServiceRegistry} registry
   */
  constructor(bot, registry) {
    this.bot = bot;
    this.registry = registry;

    const logger = registry.get('logger');
    const eventBus = registry.get('eventBus');
    const lifecycle = registry.get('lifecycle');
    const config = registry.get('config');

    this.logger = logger.child('BotCore');
    this.eventBus = eventBus;
    this.config = config;

    // === Core Services ===
    this._registerCoreServices(bot, registry, logger, eventBus, config);
    
    // === Combat & Survival ===
    this._registerCombatServices(bot, registry, logger, eventBus, config);
    
    // === Gathering & Crafting ===
    this._registerGatheringServices(bot, registry, logger);
    
    // === High-level Engines ===
    this._registerHighLevelEngines(bot, registry, logger, eventBus, config);
    
    // === Features ===
    this._registerFeatures(bot, registry, logger, eventBus);
    
    // === Planning & AI ===
    this._registerPlanningServices(bot, registry, logger, eventBus);
    
    // === Event Handlers ===
    this._bindEventHandlers(registry, logger, eventBus, lifecycle, config);
  }

  /**
   * Регистрация core-сервисов
   * @private
   */
  _registerCoreServices(bot, registry, logger, eventBus, config) {
    // Actuator
    this.actuator = new ActuatorManager(bot, logger.child('ActuatorManager'));
    registry.register('actuator', this.actuator, { priority: 50 });

    // Navigation
    this.navigation = new PathfinderAdapter(bot, logger.child('Navigation'), eventBus);
    registry.register('navigation', this.navigation, { priority: 51 });

    this.stuckDetector = new StuckDetector(bot, this.navigation, eventBus, logger.child('StuckDetector'));
    registry.register('stuckDetector', this.stuckDetector, { priority: 52 });

    // Perception
    this.entityTracker = new EntityTracker(bot);
    registry.register('entityTracker', this.entityTracker, { priority: 53 });

    this.perception = new PerceptionManager(bot, eventBus, logger.child('Perception'));
    registry.register('perception', this.perception, { priority: 54 });

    this.worldModel = new WorldModel(bot, this.entityTracker, this.perception.cropScanner, this.perception.chestIndexer, logger.child('WorldModel'));
    registry.register('worldModel', this.worldModel, { priority: 55 });

    // Reflexes
    this.reflexes = new ReflexManager(bot, eventBus, logger.child('ReflexManager'));
    registry.register('reflexes', this.reflexes, { priority: 56 });
    this.reflexes.bind();

    // Survival
    this.survival = new SurvivalManager(bot, this.actuator, eventBus, logger.child('SurvivalManager'), config.survival);
    registry.register('survival', this.survival, { priority: 57 });
    this.survival.bind();

    // Memory
    this.sqliteStorage = new SQLiteMemoryStorage(config.memory?.dataPath || './data', logger.child('SQLiteStorage'));
    registry.register('sqliteStorage', this.sqliteStorage, { priority: 58 });

    this.memory = new MemoryManager(this.sqliteStorage, eventBus, logger.child('Memory'));
    registry.register('memory', this.memory, { priority: 59 });

    // Inventory helpers
    this.armorManager = new ArmorManager(bot, logger.child('ArmorManager'));
    registry.register('armorManager', this.armorManager, { priority: 60 });

    this.navigationGuard = new NavigationGuard(this.navigation, logger.child('NavigationGuard'), this.actuator, eventBus);
    registry.register('navigationGuard', this.navigationGuard, { priority: 61 });

    // AutoEquip (опционально)
    try {
      this.autoEquip = new AutoEquip(bot, this.inventory, this.armorManager, eventBus, logger.child('AutoEquip'));
      registry.register('autoEquip', this.autoEquip, { priority: 62 });
    } catch (err) {
      this.logger.warn('AutoEquip initialization failed', { error: err.message });
      this.autoEquip = null;
    }
  }

  /**
   * Регистрация боевых сервисов
   * @private
   */
  _registerCombatServices(bot, registry, logger, eventBus, config) {
    const combatConfig = config.combat || { allowPvP: false };
    
    this.combat = new CombatEngine(bot, this.actuator, this.navigation, this.worldModel, logger.child('Combat'), combatConfig);
    registry.register('combat', this.combat, { priority: 70 });

    this.mobFarm = new MobFarmMode(bot, this.combat, this.navigation, logger.child('MobFarm'));
    registry.register('mobFarm', this.mobFarm, { priority: 71 });

    try {
      this.combat.bind(bot);
    } catch (err) {
      this.logger.warn('Combat bind failed', { error: err.message });
    }

    try {
      this.bossFight = new BossFightEngine(bot, this.combat, this.navigation, logger.child('BossFight'), eventBus);
      registry.register('bossFight', this.bossFight, { priority: 72 });
    } catch (err) {
      this.logger.warn('BossFight initialization failed', { error: err.message });
      this.bossFight = null;
    }

    this.dangerDetector = new DangerDetector(bot, logger.child('DangerDetector'));
    registry.register('dangerDetector', this.dangerDetector, { priority: 73 });

    this.fleeManager = new FleeManager(bot, this.navigation, logger.child('FleeManager'));
    registry.register('fleeManager', this.fleeManager, { priority: 74 });
  }

  /**
   * Регистрация сервисов сбора
   * @private
   */
  _registerGatheringServices(bot, registry, logger) {
    this.lumberjack = new LumberjackEngine(bot, this.actuator, this.navigation, logger.child('Lumberjack'));
    registry.register('lumberjack', this.lumberjack, { priority: 80 });

    this.mining = new MiningEngine(bot, this.actuator, this.navigation, logger.child('Mining'));
    registry.register('mining', this.mining, { priority: 81 });

    this.husbandry = new HusbandryEngine(bot, this.actuator, this.navigation, logger.child('Husbandry'));
    registry.register('husbandry', this.husbandry, { priority: 82 });

    this.crafting = new CraftingEngine(bot, this.actuator, this.navigation, logger.child('Crafting'));
    registry.register('crafting', this.crafting, { priority: 83 });
  }

  /**
   * Регистрация высокоуровневых движков
   * @private
   */
  _registerHighLevelEngines(bot, registry, logger, eventBus, config) {
    this.building = new BuildingEngine(bot, this.actuator, this.navigation, logger.child('Building'));
    registry.register('building', this.building, { priority: 90 });

    this.exploration = new ExplorationEngine(bot, this.navigation, this.sqliteStorage, logger.child('Exploration'));
    registry.register('exploration', this.exploration, { priority: 91 });

    this.trading = new TradingEngine(bot, this.navigation, this.sqliteStorage, logger.child('Trading'));
    registry.register('trading', this.trading, { priority: 92 });

    this.social = new SocialEngine(bot, this.navigation, undefined, logger.child('Social'));
    registry.register('social', this.social, { priority: 93 });

    // Dashboard
    const dashboardPort = config.dashboard?.port || 3001;
    this.dashboard = new DashboardServer(bot, this.sqliteStorage, logger.child('Dashboard'), eventBus, dashboardPort);
    registry.register('dashboard', this.dashboard, { priority: 94 });

    // Legacy services
    this.farming = new FarmingService(bot, this.actuator, this.navigation, logger.child('Farming'));
    registry.register('farming', this.farming, { priority: 95 });

    this.decisionEngine = new DecisionEngine(logger.child('DecisionEngine'));
    registry.register('decisionEngine', this.decisionEngine, { priority: 96 });

    this.planner = new Planner(this.decisionEngine, eventBus, logger.child('Planner'));
    registry.register('planner', this.planner, { priority: 97 });

    this.humanity = new HumanityLayer(bot);
    registry.register('humanity', this.humanity, { priority: 98 });

    this.inventory = new InventoryManager(bot, this.actuator, this.navigation);
    registry.register('inventory', this.inventory, { priority: 99 });
  }

  /**
   * Регистрация Features
   * @private
   */
  _registerFeatures(bot, registry, logger, eventBus) {
    this.homeSystem = new HomeSystem(bot, logger.child('HomeSystem'), eventBus);
    registry.register('homeSystem', this.homeSystem, { priority: 100 });

    this.autoTrader = new AutoTrader(bot, logger.child('AutoTrader'), eventBus);
    registry.register('autoTrader', this.autoTrader, { priority: 101 });

    this.autoDefense = new AutoDefense(bot, logger.child('AutoDefense'), eventBus);
    registry.register('autoDefense', this.autoDefense, { priority: 102 });
    this.autoDefense.enable();

    this.autoBuilder = new AutoBuilder(bot, logger.child('AutoBuilder'), eventBus);
    registry.register('autoBuilder', this.autoBuilder, { priority: 103 });

    this.autoCrafter = new AutoCrafter(bot, logger.child('AutoCrafter'), eventBus);
    registry.register('autoCrafter', this.autoCrafter, { priority: 104 });

    this.autoSleep = new AutoSleep(bot, logger.child('AutoSleep'), eventBus);
    registry.register('autoSleep', this.autoSleep, { priority: 105 });
    this.autoSleep.enable();
  }

  /**
   * Регистрация Planning & AI сервисов
   * @private
   */
  _registerPlanningServices(bot, registry, logger, eventBus) {
    // Skills
    this.skillRegistry = new SkillRegistry();
    registry.register('skillRegistry', this.skillRegistry, { priority: 110 });

    registerAllSkills({
      bot,
      combatEngine: this.combat,
      lumberjackEngine: this.lumberjack,
      miningEngine: this.mining,
      husbandryEngine: this.husbandry,
      craftingEngine: this.crafting,
      farmingService: this.farming,
      explorationEngine: this.exploration,
      buildingEngine: this.building,
      armorManager: this.armorManager,
      survivalManager: this.survival
    }, this.skillRegistry);

    // GOAP
    this.goapPlanner = new GOAPPlanner(this.skillRegistry);
    registry.register('goapPlanner', this.goapPlanner, { priority: 111 });

    this.goalManager = new GoalManager(logger.child('GoalManager'));
    registry.register('goalManager', this.goalManager, { priority: 112 });
    registerStrategicGoals(this.goalManager);

    this.planExecutor = new PlanExecutor(this.skillRegistry, this.goapPlanner, eventBus, logger.child('PlanExecutor'));
    registry.register('planExecutor', this.planExecutor, { priority: 113 });

    this.stateMapper = new WorldStateMapper(bot);
    registry.register('stateMapper', this.stateMapper, { priority: 114 });

    // Agent Loop
    this.agentLoop = new AgentLoop({
      goalManager: this.goalManager,
      planner: this.goapPlanner,
      executor: this.planExecutor,
      stateMapper: this.stateMapper,
      armorManager: this.armorManager,
      eventBus,
      logger: logger.child('AgentLoop')
    });
    registry.register('agentLoop', this.agentLoop, { priority: 115 });

    // LLM Agent
    this.llmAgent = new LLMAgent(bot, logger.child('LLMAgent'), eventBus);
    registry.register('llmAgent', this.llmAgent, { priority: 116 });
  }

  /**
   * Привязка обработчиков событий
   * @private
   */
  _bindEventHandlers(registry, logger, eventBus, lifecycle, config) {
    const securityConfig = config.security || {};
    
    // Chat Commands
    this.chatCommands = new ChatCommandHandler(
      this.bot, 
      lifecycle, 
      logger.child('ChatCommand'), 
      process.env.BOT_MASTER_USER, 
      eventBus,
      securityConfig
    );
    registry.register('chatCommands', this.chatCommands, { priority: 120 });

    // Goal Executor - connects goal_selected events to actual actions
    this.goalExecutor = new GoalExecutor(this.bot, {
      eventBus,
      logger: logger.child('GoalExecutor'),
      farming: this.farming,
      navigation: this.navigation,
      mining: this.mining,
      lumberjack: this.lumberjack,
      inventory: this.inventory,
      homeSystem: this.homeSystem,
      entityTracker: this.entityTracker,
      agentLoop: this.agentLoop
    });
    this.goalExecutor.bind();
    registry.register('goalExecutor', this.goalExecutor, { priority: 121 });

    // Sync AgentLoop pause/resume with FSM lifecycle
    eventBus.onEvent('fsm.changed', ({ to }) => {
      if (to === 'PAUSED') {
        this.agentLoop.pause();
      } else if (to === 'RUNNING') {
        this.agentLoop.resume();
      }
    });

    // Autonomous toggle
    eventBus.onEvent('autonomous:toggle', (data) => {
      if (data.enabled) {
        this.llmAgent.enable();
        logger.info('[BotCore] Autonomous LLM mode enabled');
      } else {
        this.llmAgent.disable();
        logger.info('[BotCore] Autonomous LLM mode disabled');
      }
    });

    // Feature toggles
    let guardOn = false;
    eventBus.onEvent('guard:toggle', () => {
      guardOn = !guardOn;
      if (guardOn) this.homeSystem.enableGuard();
      else this.homeSystem.disableGuard();
    });

    let tradeOn = false;
    eventBus.onEvent('trade:toggle', () => {
      tradeOn = !tradeOn;
      if (tradeOn) this.autoTrader.enable();
      else this.autoTrader.disable();
    });

    let pvpOn = false;
    eventBus.onEvent('pvp:toggle', () => {
      pvpOn = !pvpOn;
      if (pvpOn) this.autoDefense.enablePvP();
      else this.autoDefense.disablePvP();
    });

    // Feature requests
    eventBus.onEvent('home:set_request', () => this.homeSystem.setHome());
    eventBus.onEvent('home:go_request', () => this.homeSystem.goHome().catch(err => {
      logger.warn('[BotCore] goHome failed', { error: err.message });
    }));
    eventBus.onEvent('sleep:request', () => this.autoSleep.goToSleep().catch(err => {
      logger.warn('[BotCore] goToSleep failed', { error: err.message });
    }));
    eventBus.onEvent('build:request', (data) => {
      const type = data?.type || 'house';
      const buildPromise = type === 'house' ? this.autoBuilder.buildSimpleHouse() :
                          type === 'wall' ? this.autoBuilder.buildWall() :
                          type === 'farm' ? this.autoBuilder.buildFarm() : null;
      if (buildPromise) {
        buildPromise.catch(err => logger.warn('[BotCore] Build failed', { error: err.message }));
      }
    });
    eventBus.onEvent('craft:request', (data) => {
      const item = (data?.item || 'wooden_pickaxe').replace(/ /g, '_');
      this.autoCrafter.craftItem(item, 1).catch(err => {
        logger.warn('[BotCore] Craft failed', { error: err.message });
      });
    });
  }

  /**
   * Запуск всех фоновых процессов
   */
  start() {
    this.stuckDetector.start();
    this.chatCommands.bind();
    
    this.dashboard.start().catch(err => {
      this.logger.warn('[BotCore] Dashboard start failed', { error: err.message });
    });
    
    this.agentLoop.start();
    
    if (this.autoEquip && typeof this.autoEquip.start === 'function') {
      this.autoEquip.start();
    }

    this.logger.info('[BotCore] All services started');
  }

  /**
   * Остановка фоновых процессов
   */
  stop() {
    this.logger.info('[BotCore] Stopping services...');
    
    this.stuckDetector.stop();
    this.chatCommands.unbind();
    
    this.dashboard.stop().catch(err => {
      this.logger.warn('[BotCore] Dashboard stop failed', { error: err.message });
    });
    
    this.agentLoop.stop();
    this.llmAgent.disable();
    
    if (this.autoEquip && typeof this.autoEquip.stop === 'function') {
      this.autoEquip.stop();
    }

    // Закрытие SQLite
    if (this.sqliteStorage && typeof this.sqliteStorage.close === 'function') {
      this.sqliteStorage.close();
    }

    this.logger.info('[BotCore] All services stopped');
  }
}
