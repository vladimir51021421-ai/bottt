/**
 * ActionExecutor - Исполнитель действий с Humanity Layer
 * @module actions/ActionExecutor
 */

class ActionExecutor {
  /**
   * Создаёт экземпляр ActionExecutor
   * @param {Object} bot - Экземпляр Mineflayer бота
   * @param {MemoryManager} memory - Менеджер памяти
   * @param {Object} logger - Экземпляр Logger
   * @param {EventBus} eventBus - Шина событий
   * @param {Object} humanityLayer - Слой человеческого поведения
   */
  constructor(bot, memory, logger, eventBus, humanityLayer) {
    this.bot = bot;
    this.memory = memory;
    this.logger = logger;
    this.eventBus = eventBus;
    this.humanity = humanityLayer;
    
    this.currentAction = null;
    this.isExecuting = false;
  }

  /**
   * Выполнение задачи
   * @param {Object} task - Задача от Planner
   * @returns {Promise<boolean>} Успех выполнения
   */
  async execute(task) {
    if (!task) {
      return false;
    }

    this.currentAction = task;
    this.isExecuting = true;
    
    this.logger.debug('Executing action', { type: task.type, id: task.id });

    try {
      await this.humanity.applyDelay();

      let result = false;

      switch (task.type) {
        case 'navigate_to':
          result = await this._navigateTo(task.target);
          break;
        case 'navigate_away':
          result = await this._navigateAway(task.target, task.distance);
          break;
        case 'jump_climb':
          result = await this._jumpClimb(task.targetY);
          break;
        case 'equip_weapon':
          result = await this._equipWeapon();
          break;
        case 'attack':
          result = await this._attack(task.targetId);
          break;
        case 'collect_drops':
          result = await this._collectDrops();
          break;
        case 'select_item':
          result = await this._selectItem(task.itemName);
          break;
        case 'eat':
          result = await this._eat();
          break;
        case 'wait':
          result = await this._wait(task.duration);
          break;
        case 'harvest_block':
          result = await this._harvestBlock(task.position, task.blockName);
          break;
        case 'open_chest':
          result = await this._openChest(task.position);
          break;
        case 'close_chest':
          result = await this._closeChest();
          break;
        case 'deposit_items':
          result = await this._depositItems();
          break;
        case 'look_around':
          result = await this._lookAround();
          break;
        case 'scan_environment':
          result = await this._scanEnvironment();
          break;
        default:
          this.logger.warning('Unknown action type', { type: task.type });
          result = false;
      }

      this.isExecuting = false;
      this.currentAction = null;
      
      return result;
    } catch (error) {
      this.logger.error('Action execution failed', { 
        type: task.type, 
        error: error.message 
      });
      this.memory.recordError(error.message, { task });
      this.isExecuting = false;
      this.currentAction = null;
      return false;
    }
  }

  async _navigateTo(target) {
    if (!this.bot.pathfinder) {
      this.logger.warning('Pathfinder not available');
      return false;
    }

    const goal = new this.bot.pathfinder.goals.GoalNear(
      Math.floor(target.x),
      Math.floor(target.y),
      Math.floor(target.z),
      1
    );

    return new Promise((resolve) => {
      this.bot.pathfinder.setGoal(goal, (err) => {
        if (err) {
          this.logger.error('Navigation failed', { error: err.message });
          resolve(false);
        } else {
          this.memory.addPosition(target);
          resolve(true);
        }
      });
    });
  }

  async _navigateAway(fromPoint, distance) {
    const pos = this.bot.entity.position;
    const dx = pos.x - fromPoint.x;
    const dz = pos.z - fromPoint.z;
    const len = Math.sqrt(dx * dx + dz * dz) || 1;
    
    const target = {
      x: pos.x + (dx / len) * distance,
      y: pos.y,
      z: pos.z + (dz / len) * distance
    };

    return this._navigateTo(target);
  }

  async _jumpClimb(targetY) {
    while (this.bot.entity.position.y < targetY) {
      await this.humanity.applyDelay(200);
      this.bot.setControlState('jump', true);
      await new Promise(r => setTimeout(r, 300));
      this.bot.setControlState('jump', false);
      await new Promise(r => setTimeout(r, 500));
    }
    return true;
  }

  async _equipWeapon() {
    const weapons = ['diamond_sword', 'iron_sword', 'stone_sword', 'wooden_sword', 'golden_sword'];
    
    for (const weapon of weapons) {
      const itemId = this.bot.registry.itemsByName[weapon]?.id;
      if (itemId) {
        const item = this.bot.inventory.findInventoryItem(itemId);
        if (item) {
          await this.bot.equip(item, 'hand');
          this.logger.info('Equipped weapon', { weapon });
          return true;
        }
      }
    }
    
    this.logger.warning('No weapon found');
    return false;
  }

  async _attack(targetId) {
    const entity = this.bot.entities[targetId];
    if (!entity) {
      this.logger.warning('Target entity not found', { targetId });
      return false;
    }

    await this.bot.pvp.attack(entity);
    this.memory.incrementStatistic('attacks');
    return true;
  }

  async _collectDrops() {
    if (this.bot.collectBlock) {
      const items = Object.values(this.bot.entities).filter(e => e.name === 'item');
      if (items.length > 0) {
        await this.bot.collectBlock.collect(items[0]);
        return true;
      }
    }
    return false;
  }

  async _selectItem(itemName) {
    const itemId = this.bot.registry.itemsByName[itemName]?.id;
    if (itemId) {
      const item = this.bot.inventory.findInventoryItem(itemId);
      if (item) {
        await this.bot.equip(item, 'hand');
        return true;
      }
    }
    return false;
  }

  async _eat() {
    const item = this.bot.handItem;
    if (item && this._isFood(item.name)) {
      await this.bot.consume();
      this.memory.incrementStatistic('food_eaten');
      return true;
    }
    return false;
  }

  async _wait(duration) {
    await this.humanity.applyDelay(duration);
    return true;
  }

  async _harvestBlock(position, blockName) {
    const block = this.bot.blockAt({
      x: Math.floor(position.x),
      y: Math.floor(position.y),
      z: Math.floor(position.z)
    });

    if (block && block.name === blockName) {
      await this.bot.dig(block);
      this.memory.incrementStatistic('blocks_harvested');
      return true;
    }
    return false;
  }

  async _openChest(position) {
    const block = this.bot.blockAt({
      x: Math.floor(position.x),
      y: Math.floor(position.y),
      z: Math.floor(position.z)
    });

    if (block && (block.name === 'chest' || block.name === 'trapped_chest')) {
      const chest = await this.bot.openChest(block);
      this.currentChest = chest;
      return true;
    }
    return false;
  }

  async _closeChest() {
    if (this.currentChest) {
      this.currentChest.close();
      this.currentChest = null;
      return true;
    }
    return false;
  }

  async _depositItems() {
    if (!this.currentChest) {
      return false;
    }

    for (const item of this.bot.inventory.slots) {
      if (item && item.slot >= 9) {
        await this.currentChest.deposit(item.slot, null, item.count);
      }
    }

    this.memory.incrementStatistic('items_deposited');
    return true;
  }

  async _lookAround() {
    await this.humanity.lookAround();
    return true;
  }

  async _scanEnvironment() {
    this.eventBus.publish('action:scan_requested');
    return true;
  }

  _isFood(name) {
    const foods = ['bread', 'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'golden_carrot', 'potato', 'apple', 'melon_slice', 'carrot'];
    return foods.some(f => name.includes(f));
  }

  isBusy() {
    return this.isExecuting;
  }

  cancel() {
    if (this.bot.pathfinder && this.isExecuting) {
      this.bot.pathfinder.stop();
    }
    this.isExecuting = false;
    this.currentAction = null;
    this.logger.debug('Action cancelled');
  }
}

module.exports = ActionExecutor;
