/**
 * Scanner - Сканирование окружающего мира
 * @module perception/Scanner
 */

const { Vec3 } = require('vec3');

class Scanner {
  /**
   * Создаёт экземпляр Scanner
   * @param {Object} bot - Экземпляр Mineflayer бота
   * @param {Object} logger - Экземпляр Logger
   * @param {EventBus} eventBus - Шина событий
   * @param {number} scanRange - Дальность сканирования
   */
  constructor(bot, logger, eventBus, scanRange = 32) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.scanRange = scanRange;
    this.lastScanTime = 0;
    this.scanInterval = 500; // мс между сканированиями
  }

  /**
   * Полное сканирование окружения
   * @returns {Object} WorldState
   */
  scan() {
    if (!this.bot || !this.bot.world) {
      return this._createEmptyWorldState();
    }

    const now = Date.now();
    if (now - this.lastScanTime < this.scanInterval) {
      return null; // Слишком частое сканирование
    }
    this.lastScanTime = now;

    const position = this.bot.entity.position;
    
    const worldState = {
      timestamp: now,
      position: { x: position.x, y: position.y, z: position.z },
      blocks: this._scanBlocks(position),
      entities: this._scanEntities(position),
      inventory: this._scanInventory(),
      health: this.bot.health,
      food: this.bot.food,
      foodSaturation: this.bot.foodSaturation,
      weather: {
        raining: this.bot.isRaining,
        thundering: this.bot.isThundering
      },
      time: {
        timeOfDay: this.bot.time.timeOfDay,
        isDay: this.bot.time.timeOfDay < 13000
      },
      biome: this._getCurrentBiome(),
      dangers: []
    };

    this._detectDangers(worldState);
    
    return worldState;
  }

  /**
   * Сканирование блоков в радиусе
   * @param {Vec3} position - Позиция бота
   * @returns {Object} Объект с типами блоков
   * @private
   */
  _scanBlocks(position) {
    const blocks = {
      crops: [],
      trees: [],
      ores: [],
      chests: [],
      water: [],
      lava: [],
      farmland: [],
      paths: []
    };

    const range = this.scanRange;
    
    for (let x = -range; x <= range; x++) {
      for (let y = -4; y <= 4; y++) {
        for (let z = -range; z <= range; z++) {
          const blockPos = new Vec3(position.x + x, position.y + y, position.z + z);
          
          try {
            const block = this.bot.blockAt(blockPos);
            if (!block) continue;

            const blockName = block.name;
            
            // Классификация блоков
            if (this._isCrop(blockName)) {
              blocks.crops.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z },
                name: blockName,
                mature: block.mature || false,
                metadata: block.metadata
              });
            } else if (this._isTree(blockName)) {
              blocks.trees.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z },
                name: blockName
              });
            } else if (this._isOre(blockName)) {
              blocks.ores.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z },
                name: blockName
              });
            } else if (blockName === 'chest' || blockName === 'trapped_chest') {
              blocks.chests.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z },
                name: blockName
              });
            } else if (blockName === 'water' || blockName === 'flowing_water') {
              blocks.water.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z }
              });
            } else if (blockName === 'lava' || blockName === 'flowing_lava') {
              blocks.lava.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z }
              });
            } else if (blockName === 'farmland') {
              blocks.farmland.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z },
                moist: block.metadata > 0
              });
            } else if (blockName === 'grass_path' || blockName === 'dirt_path') {
              blocks.paths.push({
                position: { x: blockPos.x, y: blockPos.y, z: blockPos.z }
              });
            }
          } catch (error) {
            // Блок может быть вне загруженной области
          }
        }
      }
    }

    return blocks;
  }

  /**
   * Сканирование сущностей
   * @param {Vec3} position - Позиция бота
   * @returns {Object} Объект с сущностями
   * @private
   */
  _scanEntities(position) {
    const entities = {
      players: [],
      mobs: [],
      animals: [],
      hostile: [],
      items: []
    };

    const rangeSq = this.scanRange * this.scanRange;

    for (const [id, entity] of Object.entries(this.bot.entities)) {
      if (!entity.position) continue;

      const dx = entity.position.x - position.x;
      const dy = entity.position.y - position.y;
      const dz = entity.position.z - position.z;
      const distSq = dx * dx + dy * dy + dz * dz;

      if (distSq > rangeSq) continue;

      const entityData = {
        id: parseInt(id),
        name: entity.name,
        type: entity.type,
        position: { x: entity.position.x, y: entity.position.y, z: entity.position.z },
        velocity: entity.velocity ? { x: entity.velocity.x, y: entity.velocity.y, z: entity.velocity.z } : null,
        health: entity.health,
        equipment: entity.equipment ? entity.equipment.map(e => e?.name || null) : null
      };

      if (entity.type === 'player') {
        entities.players.push(entityData);
      } else if (this._isHostileMob(entity.name)) {
        entities.hostile.push(entityData);
        entities.mobs.push(entityData);
      } else if (this._isAnimal(entity.name)) {
        entities.animals.push(entityData);
        entities.mobs.push(entityData);
      } else if (entity.name === 'item' || entity.type === 'object') {
        entities.items.push(entityData);
      } else {
        entities.mobs.push(entityData);
      }
    }

    return entities;
  }

  /**
   * Сканирование инвентаря
   * @returns {Array} Массив предметов
   * @private
   */
  _scanInventory() {
    const inventory = [];
    
    if (!this.bot.inventory) return inventory;

    for (const slot of this.bot.inventory.slots) {
      if (slot) {
        inventory.push({
          name: slot.name,
          count: slot.count,
          slot: slot.slot,
          durability: slot.durability,
          maxDurability: slot.maxDurability
        });
      }
    }

    return inventory;
  }

  /**
   * Получение текущего биома
   * @returns {string|null} Название биома
   * @private
   */
  _getCurrentBiome() {
    try {
      const pos = new Vec3(
        Math.floor(this.bot.entity.position.x),
        Math.floor(this.bot.entity.position.y),
        Math.floor(this.bot.entity.position.z)
      );
      const biome = this.bot.biomeAt(pos);
      return biome ? biome.name : null;
    } catch {
      return null;
    }
  }

  /**
   * Обнаружение опасностей
   * @param {Object} worldState - Состояние мира
   * @private
   */
  _detectDangers(worldState) {
    const dangers = [];
    const position = worldState.position;

    // Проверка лавы рядом
    for (const lava of worldState.blocks.lava) {
      const dist = Math.sqrt(
        Math.pow(lava.position.x - position.x, 2) +
        Math.pow(lava.position.z - position.z, 2)
      );
      if (dist < 3) {
        dangers.push({ type: 'lava', position: lava.position, distance: dist });
      }
    }

    // Проверка враждебных мобов
    for (const hostile of worldState.entities.hostile) {
      const dist = Math.sqrt(
        Math.pow(hostile.position.x - position.x, 2) +
        Math.pow(hostile.position.z - position.z, 2)
      );
      dangers.push({ 
        type: 'hostile_mob', 
        name: hostile.name,
        position: hostile.position, 
        distance: dist,
        health: hostile.health
      });
    }

    // Проверка высоты
    if (position.y < 10) {
      dangers.push({ type: 'low_altitude', y: position.y });
    }

    worldState.dangers = dangers;
  }

  /**
   * Проверка: является ли блок растением
   * @param {string} blockName - Название блока
   * @returns {boolean}
   * @private
   */
  _isCrop(blockName) {
    const crops = ['wheat', 'carrots', 'potatoes', 'beetroots', 'cocoa', 'nether_wart', 'bamboo', 'sugar_cane', 'cactus'];
    return crops.some(crop => blockName.includes(crop));
  }

  /**
   * Проверка: является ли блок деревом
   * @param {string} blockName - Название блока
   * @returns {boolean}
   * @private
   */
  _isTree(blockName) {
    const treeBlocks = ['oak_log', 'birch_log', 'spruce_log', 'jungle_log', 'acacia_log', 'dark_oak_log', 'mangrove_log', 'cherry_log', 'oak_leaves', 'birch_leaves', 'spruce_leaves', 'jungle_leaves', 'acacia_leaves', 'dark_oak_leaves', 'mangrove_leaves', 'cherry_leaves'];
    return treeBlocks.some(tree => blockName.includes(tree));
  }

  /**
   * Проверка: является ли блок рудой
   * @param {string} blockName - Название блока
   * @returns {boolean}
   * @private
   */
  _isOre(blockName) {
    const ores = ['coal_ore', 'iron_ore', 'gold_ore', 'diamond_ore', 'emerald_ore', 'redstone_ore', 'lapis_ore', 'copper_ore', 'nether_quartz_ore', 'ancient_debris'];
    return ores.some(ore => blockName.includes(ore));
  }

  /**
   * Проверка: является ли сущность враждебным мобом
   * @param {string} name - Название сущности
   * @returns {boolean}
   * @private
   */
  _isHostileMob(name) {
    const hostile = ['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'phantom', 'drowned', 'husk', 'stray', 'slime', 'magma_cube', 'ghast', 'blaze', 'enderman', 'cave_spider', 'silverfish', 'vindicator', 'evoker', 'pillager', 'ravager', 'hoglin', 'zoglin', 'piglin', 'piglin_brute', 'warden'];
    return hostile.some(h => name.includes(h));
  }

  /**
   * Проверка: является ли сущность животным
   * @param {string} name - Название сущности
   * @returns {boolean}
   * @private
   */
  _isAnimal(name) {
    const animals = ['cow', 'pig', 'sheep', 'chicken', 'horse', 'donkey', 'mule', 'llama', 'rabbit', 'cat', 'wolf', 'fox', 'panda', 'turtle', 'dolphins', 'cod', 'salmon', 'tropical_fish', 'pufferfish', 'bee', 'goat', 'axolotl', 'frog', 'sniffer'];
    return animals.some(a => name.includes(a));
  }

  /**
   * Создание пустого состояния мира
   * @returns {Object} Пустое состояние
   * @private
   */
  _createEmptyWorldState() {
    return {
      timestamp: Date.now(),
      position: null,
      blocks: { crops: [], trees: [], ores: [], chests: [], water: [], lava: [], farmland: [], paths: [] },
      entities: { players: [], mobs: [], animals: [], hostile: [], items: [] },
      inventory: [],
      health: 0,
      food: 0,
      foodSaturation: 0,
      weather: { raining: false, thundering: false },
      time: { timeOfDay: 0, isDay: true },
      biome: null,
      dangers: []
    };
  }
}

module.exports = Scanner;
