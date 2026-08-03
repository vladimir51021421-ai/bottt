/**
 * @file AutoCrafter.js
 * @description Автоматический крафт предметов
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class AutoCrafter {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    
    this.autoCraftEnabled = false;
    this.craftQueue = [];
    this.isCrafting = false;
  }

  /**
   * Крафтит предмет по названию
   * @param {string} itemName — название предмета (например, 'wooden_pickaxe')
   * @param {number} [count=1] — количество
   * @returns {Promise<boolean>}
   */
  async craftItem(itemName, count = 1) {
    if (this.isCrafting) {
      this.craftQueue.push({ itemName, count });
      this.logger.info(`[AutoCrafter] Queued: ${itemName} x${count}`);
      return true;
    }
    
    this.isCrafting = true;
    this.logger.info(`[AutoCrafter] Crafting ${itemName} x${count}...`);
    
    try {
      // Получаем рецепт
      const mcData = await import('minecraft-data');
      const data = mcData.default(this.bot.version);
      const item = data.itemsByName[itemName];
      
      if (!item) {
        this.logger.warn(`[AutoCrafter] Unknown item: ${itemName}`);
        this.isCrafting = false;
        return false;
      }
      
      // Ищем рецепт
      const recipes = this.bot.recipesFor(item.id, null, count, null);
      if (recipes.length === 0) {
        this.logger.warn(`[AutoCrafter] No recipe for ${itemName} or missing ingredients`);
        this.isCrafting = false;
        return false;
      }
      
      const recipe = recipes[0];
      
      // Проверяем, нужен ли верстак
      if (recipe.requiresTable) {
        const craftingTable = this._findCraftingTable();
        if (!craftingTable) {
          this.logger.warn('[AutoCrafter] Need crafting table');
          // Пробуем скрафтить верстак
          if (itemName !== 'crafting_table') {
            await this.craftItem('crafting_table', 1);
          }
          this.isCrafting = false;
          return false;
        }
        
        // Подходим к верстаку
        const pathfinderPkg = await import('mineflayer-pathfinder');
        const { goals } = pathfinderPkg.default || pathfinderPkg;
        await this.bot.pathfinder.goto(new goals.GoalNear(
          craftingTable.position.x,
          craftingTable.position.y,
          craftingTable.position.z,
          2
        ));
        
        // Крафтим с верстаком
        await this.bot.craft(recipe, count, craftingTable);
      } else {
        // Крафтим без верстака (2x2)
        await this.bot.craft(recipe, count, null);
      }
      
      this.logger.info(`[AutoCrafter] Crafted ${itemName} x${count}`);
      this.eventBus.emitEvent('craft:completed', { item: itemName, count });
      
      this.isCrafting = false;
      this._processQueue();
      return true;
      
    } catch (err) {
      this.logger.error(`[AutoCrafter] Craft failed: ${itemName}`, { error: err.message });
      this.eventBus.emitEvent('craft:failed', { item: itemName, error: err.message });
      this.isCrafting = false;
      this._processQueue();
      return false;
    }
  }

  /**
   * Обрабатывает очередь крафта
   * @private
   */
  _processQueue() {
    if (this.craftQueue.length === 0) return;
    
    const next = this.craftQueue.shift();
    setTimeout(() => this.craftItem(next.itemName, next.count), 500);
  }

  /**
   * Находит верстак рядом
   * @returns {Object|null}
   * @private
   */
  _findCraftingTable() {
    const pos = this.bot.entity.position;
    
    for (let dx = -8; dx <= 8; dx++) {
      for (let dy = -3; dy <= 3; dy++) {
        for (let dz = -8; dz <= 8; dz++) {
          const block = this.bot.blockAt(pos.offset(dx, dy, dz));
          if (block && block.name === 'crafting_table') {
            return block;
          }
        }
      }
    }
    
    return null;
  }

  /**
   * Крафтит базовый набор инструментов
   * @returns {Promise<boolean>}
   */
  async craftBasicTools() {
    this.logger.info('[AutoCrafter] Crafting basic tools...');
    
    // Порядок крафта: planks → sticks → tools
    await this.craftItem('oak_planks', 8);
    await this.craftItem('stick', 8);
    await this.craftItem('crafting_table', 1);
    await this.craftItem('wooden_pickaxe', 1);
    await this.craftItem('wooden_axe', 1);
    await this.craftItem('wooden_sword', 1);
    
    return true;
  }

  /**
   * Крафтит каменные инструменты (если есть булыжник)
   * @returns {Promise<boolean>}
   */
  async craftStoneTools() {
    const cobblestone = this.bot.inventory.items().find(i => i.name === 'cobblestone');
    if (!cobblestone || cobblestone.count < 9) {
      this.logger.warn('[AutoCrafter] Not enough cobblestone');
      return false;
    }
    
    await this.craftItem('stone_pickaxe', 1);
    await this.craftItem('stone_axe', 1);
    await this.craftItem('stone_sword', 1);
    
    return true;
  }

  /**
   * Автоматически улучшает инструменты
   * @returns {Promise<void>}
   */
  async autoUpgradeTools() {
    const inventory = this.bot.inventory.items();
    
    // Проверяем материалы
    const hasIron = inventory.some(i => i.name === 'iron_ingot' && i.count >= 3);
    const hasDiamond = inventory.some(i => i.name === 'diamond' && i.count >= 3);
    const hasCobble = inventory.some(i => i.name === 'cobblestone' && i.count >= 9);
    
    // Улучшаем до алмазных
    if (hasDiamond) {
      await this.craftItem('diamond_pickaxe', 1);
      await this.craftItem('diamond_sword', 1);
      return;
    }
    
    // Улучшаем до железных
    if (hasIron) {
      await this.craftItem('iron_pickaxe', 1);
      await this.craftItem('iron_sword', 1);
      return;
    }
    
    // Улучшаем до каменных
    if (hasCobble) {
      await this.craftStoneTools();
    }
  }

  /**
   * Получает статус крафтера
   * @returns {Object}
   */
  getStatus() {
    return {
      isCrafting: this.isCrafting,
      queueLength: this.craftQueue.length,
      autoCraftEnabled: this.autoCraftEnabled
    };
  }
}
