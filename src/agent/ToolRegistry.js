/**
 * @file ToolRegistry.js
 * @description Реестр инструментов (Tool Calling) для LLM-агента
 */

/**
 * @typedef {Object} ToolDef
 * @property {string} name
 * @property {string} description
 * @property {Record<string, any>} parameters - JSON Schema
 * @property {(params: any) => Promise<any>} execute
 */

export class ToolRegistry {
  /**
   * @param {import('mineflayer').Bot} bot 
   * @param {any} [actuator] 
   * @param {any} [navigation] 
   * @param {any} [craftingEngine] 
   * @param {any} [combatEngine] 
   */
  constructor(bot, actuator = undefined, navigation = undefined, craftingEngine = undefined, combatEngine = undefined) {
    this.bot = bot;
    this.actuator = actuator;
    this.navigation = navigation;
    this.craftingEngine = craftingEngine;
    this.combatEngine = combatEngine;

    /** @type {Map<string, ToolDef>} */
    this.tools = new Map();
    this._registerBuiltinTools();
  }

  /** @private */
  _registerBuiltinTools() {
    this.register({
      name: 'get_position',
      description: 'Get the bot current position (x, y, z)',
      parameters: { type: 'object', properties: {} },
      execute: async () => {
        const pos = this.bot.entity.position;
        return { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) };
      }
    });

    this.register({
      name: 'check_inventory',
      description: 'List all items in bot inventory',
      parameters: { type: 'object', properties: {} },
      execute: async () => {
        return this.bot.inventory.items().map(i => ({ name: i.name, count: i.count }));
      }
    });

    this.register({
      name: 'check_health',
      description: 'Get bot health, food, and experience',
      parameters: { type: 'object', properties: {} },
      execute: async () => ({
        health: this.bot.health,
        food: this.bot.food,
        experience: this.bot.experience?.level || 0
      })
    });

    this.register({
      name: 'look_around',
      description: 'Get nearby entities and blocks in a radius',
      parameters: {
        type: 'object',
        properties: { radius: { type: 'number', description: 'Search radius (default 16)' } }
      },
      execute: async (params) => {
        const radius = params?.radius || 16;
        const entities = Object.values(this.bot.entities)
          .filter(e => e && e !== this.bot.entity && e.position &&
            this.bot.entity.position.distanceTo(e.position) <= radius)
          .map(e => ({ name: e.name || e.username || 'unknown', type: e.type, distance: Math.round(this.bot.entity.position.distanceTo(e.position)) }));
        return { entities, playerCount: entities.filter(e => e.type === 'player').length };
      }
    });

    this.register({
      name: 'navigate_to',
      description: 'Navigate to coordinates (x, y, z)',
      parameters: {
        type: 'object',
        properties: {
          x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' }
        },
        required: ['x', 'y', 'z']
      },
      execute: async (params) => {
        if (!this.navigation) throw new Error('Navigation not available');
        await this.navigation.goTo({ x: params.x, y: params.y, z: params.z });
        return { success: true, arrived: { x: params.x, y: params.y, z: params.z } };
      }
    });

    this.register({
      name: 'chat_message',
      description: 'Send a chat message in-game',
      parameters: {
        type: 'object',
        properties: { message: { type: 'string' } },
        required: ['message']
      },
      execute: async (params) => {
        this.bot.chat(params.message);
        return { sent: params.message };
      }
    });

    this.register({
      name: 'find_block',
      description: 'Find nearest block of a specific type',
      parameters: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Block name (e.g. diamond_ore)' },
          maxDistance: { type: 'number', description: 'Max search distance (default 64)' }
        },
        required: ['name']
      },
      execute: async (params) => {
        const block = this.bot.findBlock({
          matching: (/** @type {any} */ b) => b.name === params.name,
          maxDistance: params.maxDistance || 64
        });
        if (!block) return { found: false };
        return { found: true, position: { x: block.position.x, y: block.position.y, z: block.position.z } };
      }
    });

    this.register({
      name: 'dig_block',
      description: 'Dig a block at coordinates',
      parameters: {
        type: 'object',
        properties: { x: { type: 'number' }, y: { type: 'number' }, z: { type: 'number' } },
        required: ['x', 'y', 'z']
      },
      execute: async (params) => {
        if (!this.actuator) throw new Error('Actuator not available');
        const block = this.bot.blockAt(/** @type {any} */ ({ x: params.x, y: params.y, z: params.z }));
        if (!block || block.name === 'air') return { error: 'No block at position' };
        await this.actuator.dig(block);
        return { dug: block.name };
      }
    });

    this.register({
      name: 'craft_item',
      description: 'Craft an item by name',
      parameters: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          count: { type: 'number', description: 'Number to craft (default 1)' }
        },
        required: ['item']
      },
      execute: async (params) => {
        if (!this.craftingEngine) throw new Error('CraftingEngine not available');
        await this.craftingEngine.craftWithTable(params.item, params.count || 1);
        return { crafted: params.item, count: params.count || 1 };
      }
    });

    this.register({
      name: 'attack_entity',
      description: 'Attack the nearest entity by name',
      parameters: {
        type: 'object',
        properties: { name: { type: 'string', description: 'Entity name to attack' } },
        required: ['name']
      },
      execute: async (params) => {
        if (!this.combatEngine) throw new Error('CombatEngine not available');
        const target = Object.values(this.bot.entities).find(e =>
          e && e.name === params.name && e !== this.bot.entity);
        if (!target) return { error: `No entity "${params.name}" found nearby` };
        await this.combatEngine.attack(target);
        return { attacked: params.name };
      }
    });

    this.register({
      name: 'equip_item',
      description: 'Equip an item from inventory',
      parameters: {
        type: 'object',
        properties: {
          item: { type: 'string' },
          destination: { type: 'string', description: 'hand, off-hand, head, torso, legs, feet' }
        },
        required: ['item']
      },
      execute: async (params) => {
        if (!this.actuator) throw new Error('Actuator not available');
        const inventoryItem = this.bot.inventory.items().find(i => i.name === params.item);
        if (!inventoryItem) return { error: `Item "${params.item}" not in inventory` };
        await this.actuator.equip(inventoryItem, params.destination || 'hand');
        return { equipped: params.item };
      }
    });

    this.register({
      name: 'eat_food',
      description: 'Eat the best available food item',
      parameters: { type: 'object', properties: {} },
      execute: async () => {
        if (!this.actuator) throw new Error('Actuator not available');
        await this.actuator.consume();
        return { success: true };
      }
    });

    this.register({
      name: 'sleep',
      description: 'Sleep in a nearby bed',
      parameters: { type: 'object', properties: {} },
      execute: async () => {
        const bed = this.bot.findBlock({
          matching: (/** @type {any} */ b) => b.name.includes('bed'),
          maxDistance: 16
        });
        if (!bed) return { error: 'No bed found nearby' };
        await this.bot.sleep(bed);
        return { sleeping: true };
      }
    });
  }

  /**
   * Регистрация произвольного инструмента
   * @param {ToolDef} tool 
   */
  register(tool) {
    this.tools.set(tool.name, tool);
  }

  /**
   * Получить JSON-схемы всех инструментов для LLM function calling
   * @returns {Array<{ type: 'function', function: { name: string, description: string, parameters: any } }>}
   */
  getToolSchemas() {
    return Array.from(this.tools.values()).map(t => ({
      type: 'function',
      function: {
        name: t.name,
        description: t.description,
        parameters: t.parameters
      }
    }));
  }

  /**
   * Выполнение инструмента
   * @param {string} name 
   * @param {any} params 
   */
  async executeTool(name, params) {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`Unknown tool: ${name}`);
    return await tool.execute(params);
  }
}
