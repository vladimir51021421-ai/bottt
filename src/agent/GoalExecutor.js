// src/agent/GoalExecutor.js
import { Mutex } from 'async-mutex';

export class GoalExecutor {
  constructor(bot, deps) {
    this.bot = bot;
    this.eventBus = deps.eventBus;
    this.logger = deps.logger;
    this.farming = deps.farming;
    this.navigation = deps.navigation;
    this.mining = deps.mining;
    this.lumberjack = deps.lumberjack;
    this.inventory = deps.inventory;
    this.homeSystem = deps.homeSystem;
    this.entityTracker = deps.entityTracker;
    this.agentLoop = deps.agentLoop;
    
    this._busy = false;
    this._mutex = new Mutex();
    this._followInterval = null;
    this._currentGoal = null;
  }

  bind() {
    this.eventBus.onEvent('agent:goal_selected', (params) => this._exec(params));
    this.eventBus.onEvent('nlp:command', (params) => {
      this._exec({ goal: params.action, target: params.params });
    });
    this.logger.info('[GoalExecutor] Bound to event bus');
  }

  async _exec(params) {
    const { goal, target } = params;
    
    if (!goal) return;

    if (this._busy) {
      this.logger.warn(`[GoalExecutor] Busy executing ${this._currentGoal}, ignoring new goal: ${goal}`);
      return;
    }

    const release = await this._mutex.acquire();
    try {
      this._busy = true;
      this._currentGoal = goal;
      this.logger.info(`[GoalExecutor] Executing goal: ${goal}${target ? ` -> ${JSON.stringify(target)}` : ''}`);

      switch (goal) {
        case 'farm':
          await this.farming.processCycle(32);
          break;

        case 'follow':
        case 'come':
          await this._executeFollow(target);
          break;

        case 'goto':
          if (target) {
            await this.navigation.goTo(target);
          } else {
            this.logger.warn('[GoalExecutor] goto requires target coordinates');
          }
          break;

        case 'mine':
          await this._executeMine(target);
          break;

        case 'chop':
          await this._executeChop(target);
          break;

        case 'collect':
          await this._executeCollect();
          break;

        case 'deposit':
          await this._executeDeposit();
          break;

        case 'guard':
          if (this.homeSystem) {
            this.homeSystem.enableGuard();
          }
          break;

        case 'idle':
        case 'stop':
          await this._executeIdle();
          break;

        default:
          this.logger.warn(`[GoalExecutor] Unknown goal: ${goal}`);
      }
    } catch (error) {
      this.logger.error(`[GoalExecutor] Error executing ${goal}: ${error.message}`);
    } finally {
      this._busy = false;
      this._currentGoal = null;
      if (this._followInterval) {
        clearInterval(this._followInterval);
        this._followInterval = null;
      }
      release();
    }
  }

  async _executeFollow(targetPlayerName) {
    const getPlayerPos = () => {
      const player = targetPlayerName 
        ? this.bot.players[targetPlayerName]?.entity 
        : this.bot.nearestEntity(e => e.type === 'player' && e.uuid !== this.bot.uuid);
      return player ? player.position : null;
    };

    return new Promise((resolve) => {
      const checkFollow = async () => {
        if (this._currentGoal !== 'follow' && this._currentGoal !== 'come') {
          resolve();
          return;
        }
        if (this.agentLoop.isPaused()) {
          return;
        }

        const pos = getPlayerPos();
        if (!pos) return;

        const dist = this.bot.entity.position.distanceTo(pos);
        if (dist > 3) {
          try {
            await this.navigation.goTo(pos);
          } catch (e) {
            // Pathfinding failed, retry next tick
          }
        }
      };

      checkFollow();
      this._followInterval = setInterval(checkFollow, 2000);
    });
  }

  async _executeMine(blockNameOrPos) {
    let block = null;
    if (typeof blockNameOrPos === 'string') {
      const blockId = this.bot.registry.blocksByName[blockNameOrPos]?.id;
      if (blockId) {
        block = this.bot.findBlock({
          matching: blockId,
          maxDistance: 32
        });
      }
    } else if (blockNameOrPos) {
      block = this.bot.blockAt(blockNameOrPos);
    }

    if (block) {
      await this.mining.digVein(block);
    } else {
      this.logger.warn(`[GoalExecutor] Block ${blockNameOrPos} not found nearby`);
    }
  }

  async _executeChop(logNameOrPos) {
    let block = null;
    const logIds = ['oak_log', 'birch_log', 'spruce_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log']
      .map(name => this.bot.registry.blocksByName[name]?.id)
      .filter(id => id !== undefined);

    if (!logNameOrPos || typeof logNameOrPos === 'string') {
      block = this.bot.findBlock({
        matching: logIds,
        maxDistance: 32
      });
    } else {
      block = this.bot.blockAt(logNameOrPos);
    }

    if (block) {
      await this.lumberjack.chopTree(block);
    } else {
      this.logger.warn('[GoalExecutor] No logs found nearby');
    }
  }

  async _executeCollect() {
    const items = this.entityTracker.getDroppedItems(16);
    if (items.length === 0) {
      this.logger.info('[GoalExecutor] No items to collect nearby');
      return;
    }
    
    for (const item of items) {
      if (this._currentGoal !== 'collect') break;
      try {
        await this.navigation.goTo(item.position);
      } catch (e) {
        this.logger.warn(`[GoalExecutor] Could not reach item: ${e.message}`);
      }
    }
  }

  async _executeDeposit() {
    if (!this.homeSystem) {
      this.logger.warn('[GoalExecutor] HomeSystem not available for deposit');
      return;
    }
    const chest = this.homeSystem.getNearestChest();
    if (chest) {
      await this.inventory.depositHarvestToChest(chest);
    } else {
      this.logger.warn('[GoalExecutor] No chest found at home base');
    }
  }

  async _executeIdle() {
    this.agentLoop.pause();
    this.bot.pathfinder.setGoal(null);
    if (this._followInterval) {
      clearInterval(this._followInterval);
      this._followInterval = null;
    }
    this.logger.info('[GoalExecutor] Entered IDLE state');
  }
}
