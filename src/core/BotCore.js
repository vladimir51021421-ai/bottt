/**
 * @file BotCore.js
 * @description Интеграционный модуль связывания всех подсистем агента
 */

import { ActuatorManager } from '../actions/ActuatorManager.js';
import { PathfinderAdapter } from '../navigation/PathfinderAdapter.js';
import { StuckDetector } from '../navigation/StuckDetector.js';
import { PerceptionManager } from '../perception/PerceptionManager.js';
import { FarmingService } from '../farming/FarmingService.js';
import { MemoryManager } from '../memory/MemoryManager.js';
import { DecisionEngine } from '../decision/DecisionEngine.js';
import { Planner } from '../planner/Planner.js';
import { DangerDetector } from '../combat/DangerDetector.js';
import { FleeManager } from '../combat/FleeManager.js';
import { HumanityLayer } from '../humanity/HumanityLayer.js';
import { InventoryManager } from '../inventory/InventoryManager.js';
import { ChatCommandHandler } from '../cli/ChatCommandHandler.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('./DependencyContainer.js').DependencyContainer} DependencyContainer
 */

export class BotCore {
  /**
   * @param {Bot} bot 
   * @param {DependencyContainer} container 
   */
  constructor(bot, container) {
    this.bot = bot;
    this.container = container;

    const logger = container.get('logger');
    const eventBus = container.get('eventBus');
    const lifecycle = container.get('lifecycle');

    this.actuator = new ActuatorManager(bot, logger.child('ActuatorManager'));
    this.navigation = new PathfinderAdapter(bot, logger.child('Navigation'), eventBus);
    this.stuckDetector = new StuckDetector(bot, this.navigation, eventBus, logger.child('StuckDetector'));

    this.perception = new PerceptionManager(bot, eventBus, logger.child('Perception'));
    this.farming = new FarmingService(bot, this.actuator, this.navigation, logger.child('Farming'));
    this.memory = new MemoryManager(undefined, eventBus, logger.child('Memory'));

    this.decisionEngine = new DecisionEngine(logger.child('DecisionEngine'));
    this.planner = new Planner(this.decisionEngine, eventBus, logger.child('Planner'));

    this.dangerDetector = new DangerDetector(bot, logger.child('DangerDetector'));
    this.fleeManager = new FleeManager(bot, this.navigation, logger.child('FleeManager'));

    this.humanity = new HumanityLayer(bot);
    this.inventory = new InventoryManager(bot, this.actuator, this.navigation);

    this.chatCommands = new ChatCommandHandler(bot, lifecycle, logger.child('ChatCommand'));
  }

  /**
   * Запуск всех фоновых процессов и слушателей бота
   */
  start() {
    this.stuckDetector.start();
    this.chatCommands.bind();
  }

  /**
   * Остановка фоновых процессов
   */
  stop() {
    this.stuckDetector.stop();
  }
}
