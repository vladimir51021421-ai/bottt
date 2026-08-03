/**
 * @file CraftingEngine.js
 * @description Движок крафта и плавки (рекурсивное разрешение рецептов, крафт на верстаке, печь)
 */

import mcDataFactory from 'minecraft-data';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class CraftingEngine {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, actuator, navigation, logger = undefined) {
    this.bot = bot;
    this.actuator = actuator;
    this.navigation = navigation;
    this.logger = logger;
  }

  /**
   * Рекурсивное разрешение дерева рецептов для предмета
   * @param {string} itemName 
   * @param {number} [count=1] 
   * @returns {Array<{ action: 'craft' | 'gather', item: string, count: number }>}
   */
  resolveRecipe(itemName, count = 1) {
    if (!this.bot) return [];
    const mcData = mcDataFactory(this.bot.version || '1.20.4');
    const itemData = mcData.itemsByName[itemName];
    if (!itemData) return [{ action: 'gather', item: itemName, count }];

    // Проверяем наличие в инвентаре
    const currentCount = this.bot.inventory.items()
      .filter(i => i.name === itemName)
      .reduce((acc, i) => acc + i.count, 0);

    const needed = count - currentCount;
    if (needed <= 0) return [];

    const recipes = this.bot.recipesFor(itemData.id, null, 1, null);
    if (!recipes || recipes.length === 0) {
      return [{ action: 'gather', item: itemName, count: needed }];
    }

    const recipe = recipes[0];
    /** @type {Array<{ action: 'craft' | 'gather', item: string, count: number }>} */
    const steps = [];


    // Рекурсивный обход ингредиентов
    if (recipe.delta) {
      for (const ingredient of recipe.delta) {
        if (ingredient.count < 0) {
          const ingId = Math.abs(ingredient.id);
          const ingItem = mcData.items[ingId];
          if (ingItem) {
            const subSteps = this.resolveRecipe(ingItem.name, Math.abs(ingredient.count) * needed);
            steps.push(...subSteps);
          }
        }
      }
    }

    steps.push({ action: 'craft', item: itemName, count: needed });
    return steps;
  }

  /**
   * Крафт предмета (с учётом поиска/установки верстака)
   * @param {string} itemName 
   * @param {number} [count=1] 
   */
  async craftWithTable(itemName, count = 1) {
    if (!this.bot) return;
    const mcData = mcDataFactory(this.bot.version || '1.20.4');
    const itemData = mcData.itemsByName[itemName];
    if (!itemData) throw new Error(`Unknown item name: ${itemName}`);

    const recipes = this.bot.recipesFor(itemData.id, null, 1, null);
    if (!recipes || recipes.length === 0) {
      throw new Error(`No recipe found for: ${itemName}`);
    }

    const recipe = recipes[0];
    let table = null;

    if (recipe.requiresTable) {
      table = this.bot.findBlock({
        matching: block => block.name === 'crafting_table',
        maxDistance: 8
      });

      if (!table) {
        // Крафтим и ставим верстак если его нет поблизости
        if (this.logger) {
          this.logger.info('Crafting table required. Crafting and placing new table...');
        }
        await this.craftWithTable('crafting_table', 1);
        const dirt = this.bot.findBlock({ matching: b => b.name === 'dirt' || b.name === 'stone', maxDistance: 4 });
        if (dirt) {
          const tableItem = this.bot.inventory.items().find(i => i.name === 'crafting_table');
          if (tableItem) {
            await this.actuator.equip(tableItem, 'hand');
            await this.actuator.placeBlock(dirt, /** @type {any} */ ({ x: 0, y: 1, z: 0 }));
            table = this.bot.findBlock({ matching: b => b.name === 'crafting_table', maxDistance: 8 });
          }
        }
      }
    }

    if (table) {
      await this.navigation.goTo(table.position);
    }

    if (this.logger) {
      this.logger.info(`Crafting ${count} x ${itemName}...`);
    }

    await this.bot.craft(recipe, count, table || undefined);
  }

  /**
   * Асинхронная плавка предмета в печи
   * @param {string} itemName 
   * @param {number} count 
   * @param {string} [fuelName='coal'] 
   */
  async smeltItem(itemName, count, fuelName = 'coal') {
    if (!this.bot) return;

    const furnaceBlock = this.bot.findBlock({
      matching: b => b.name === 'furnace',
      maxDistance: 16
    });

    if (!furnaceBlock) {
      throw new Error('No furnace found nearby for smelting.');
    }

    await this.navigation.goTo(furnaceBlock.position);
    const furnace = await this.bot.openFurnace(furnaceBlock);

    const inputItem = this.bot.inventory.items().find(i => i.name === itemName);
    const fuelItem = this.bot.inventory.items().find(i => i.name === fuelName || i.name.includes('wood') || i.name.includes('log'));

    if (!inputItem || !fuelItem) {
      furnace.close();
      throw new Error(`Smelting requirements missing: input (${itemName}) or fuel (${fuelName})`);
    }

    await furnace.putFuel(fuelItem.type, null, Math.ceil(count / 8));
    await furnace.putInput(inputItem.type, null, count);

    if (this.logger) {
      this.logger.info(`Smelting ${count} x ${itemName} in furnace...`);
    }

    furnace.close();
  }
  // Зачарование предмета через стол зачарований
  async enchantItem(itemName, options = {}) {
    if (!this.bot) throw new Error('No bot instance');
    const tableBlock = this.bot.findBlock({ matching: b => b.name === 'enchanting_table', maxDistance: 16 });
    if (!tableBlock) {
      throw new Error('No enchanting table nearby');
    }

    await this.navigation.goTo(tableBlock.position);

    // Попытка открыть стол через доступные API (варианты имён)
    const openFns = ['openEnchantingTable', 'openEnchantmentTable', 'openEnchant'];
    let table = null;
    for (const fn of openFns) {
      if (typeof this.bot[fn] === 'function') {
        try {
          table = await this.bot[fn](tableBlock);
          break;
        } catch (e) {
          this.logger?.debug(`[Crafting] Failed to open enchanting table via ${fn}`, { error: e.message });
        }
      }
    }

    if (!table) {
      throw new Error('Enchant API not available on this bot version');
    }

    // Простая логика: экипировать предмет в руку и попытаться применить первый доступный вариант
    const item = this.bot.inventory.items().find(i => i.name === itemName);
    if (!item) {
      throw new Error(`Item ${itemName} not found in inventory`);
    }

    await this.actuator.equip(item, 'hand');

    // Если объект таблицы содержит метод `enchant` или `enchantItem`, вызываем его
    const enchantFns = ['enchant', 'enchantItem', 'applyEnchant'];
    for (const fn of enchantFns) {
      if (typeof table[fn] === 'function') {
        try {
          await table[fn](0); // индекс предложения 0 по умолчанию
          if (this.logger) this.logger.info(`Enchanted ${itemName} using ${fn}`);
          table.close && table.close();
          return true;
        } catch (e) {
          this.logger?.debug(`[Crafting] Enchant via ${fn} failed`, { error: e.message });
        }
      }
    }

    table.close && table.close();
    throw new Error('Enchanting operation not supported on this server/bot API');
  }

  // Варка зелья через варочный стенд
  async brewPotion(recipe = { ingredient: 'nether_wart', output: 'awkward' }, count = 1) {
    if (!this.bot) throw new Error('No bot instance');
    const standBlock = this.bot.findBlock({ matching: b => b.name === 'brewing_stand', maxDistance: 16 });
    if (!standBlock) throw new Error('No brewing stand nearby');

    await this.navigation.goTo(standBlock.position);

    // Открываем стенд (варианты API)
    const openFns = ['openBrewingStand', 'openBrewing'];
    let stand = null;
    for (const fn of openFns) {
      if (typeof this.bot[fn] === 'function') {
        try { 
          stand = await this.bot[fn](standBlock); 
          break; 
        } catch (e) {
          this.logger?.debug(`[Crafting] Failed to open brewing stand via ${fn}`, { error: e.message });
        }
      }
    }
    if (!stand) throw new Error('Brewing API not available on this bot version');

    // Проверяем ингредиенты в инвентаре
    const ingredientItem = this.bot.inventory.items().find(i => i.name && i.name.includes(recipe.ingredient));
    if (!ingredientItem) {
      stand.close && stand.close();
      throw new Error(`Missing ingredient: ${recipe.ingredient}`);
    }

    // Пытаемся положить ингредиент и запустить варку
    if (typeof stand.putIngredient === 'function') {
      await stand.putIngredient(ingredientItem.type, null, count);
    } else if (typeof stand.addIngredient === 'function') {
      await stand.addIngredient(ingredientItem.type, count);
    } else {
      stand.close && stand.close();
      throw new Error('Brewing API (putIngredient) not found');
    }

    if (this.logger) this.logger.info(`Started brewing ${count}x ${recipe.output}`);
    stand.close && stand.close();
    return true;
  }

  // Работа с наковальней: починка, объединение и переименование
  async smithItem(leftItemName, rightItemName, action = 'repair') {
    if (!this.bot) throw new Error('No bot instance');
    const anvilBlock = this.bot.findBlock({ matching: b => b.name === 'anvil', maxDistance: 16 });
    if (!anvilBlock) throw new Error('No anvil nearby');

    await this.navigation.goTo(anvilBlock.position);

    const openFns = ['openAnvil', 'openSmithing', 'openSmith'];
    let anvil = null;
    for (const fn of openFns) {
      if (typeof this.bot[fn] === 'function') {
        try { 
          anvil = await this.bot[fn](anvilBlock); 
          break; 
        } catch (e) {
          this.logger?.debug(`[Crafting] Failed to open anvil via ${fn}`, { error: e.message });
        }
      }
    }
    if (!anvil) throw new Error('Anvil API not available on this bot version');

    // Найти предметы в инвентаре
    const left = this.bot.inventory.items().find(i => i.name === leftItemName);
    const right = this.bot.inventory.items().find(i => i.name === rightItemName);
    if (!left || !right) { anvil.close && anvil.close(); throw new Error('Required items not found for smithing'); }

    // Попытка положить предметы в слоты (если API есть)
    try {
      if (typeof anvil.putInput === 'function') {
        await anvil.putInput(left.type, null, 1);
        await anvil.putInput(right.type, null, 1, 1);
      }
    } catch (e) {
      this.logger?.debug('[Crafting] Anvil putInput failed (API mismatch)', { error: e.message });
    }

    anvil.close && anvil.close();
    if (this.logger) this.logger.info(`Smithing attempted: ${leftItemName} + ${rightItemName} (${action})`);
    return true;
  }
}
