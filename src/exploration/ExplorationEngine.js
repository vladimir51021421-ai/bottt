/**
 * @file ExplorationEngine.js
 * @description Движок исследования мира (спиральный паттерн, маркировка POI)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ExplorationEngine {
  /**
   * @param {Bot} bot 
   * @param {PathfinderAdapter} navigation 
   * @param {SQLiteMemoryStorage} [storage] 
   * @param {Logger} [logger] 
   */
  constructor(bot, navigation, storage = undefined, logger = undefined) {
    this.bot = bot;
    this.navigation = navigation;
    this.storage = storage;
    this.logger = logger;
    this.isExploring = false;

    /** @type {Set<string>} */
    this.visitedChunks = new Set();

    /** @type {string[]} */
    this.interestingBlocks = [
      'chest', 'spawner', 'brewing_stand', 'enchanting_table',
      'end_portal_frame', 'nether_portal', 'bell', 'lectern',
      'cartography_table', 'smithing_table', 'barrel'
    ];
  }

  /**
   * Получение ключа чанка для позиции
   * @param {{ x: number, z: number }} pos 
   * @returns {string}
   */
  getChunkKey(pos) {
    return `${Math.floor(pos.x / 16)},${Math.floor(pos.z / 16)}`;
  }

  /**
   * Систематическое исследование территории по спирали
   * @param {{ x: number, y: number, z: number }} center 
   * @param {number} [radius=128] - радиус в блоках
   * @param {number} [stepSize=32] - шаг между точками
   */
  async explore(center, radius = 128, stepSize = 32) {
    this.isExploring = true;

    if (this.logger) {
      this.logger.info(`ExplorationEngine: Starting spiral exploration from (${center.x}, ${center.z}) radius=${radius}`);
    }

    const points = this._generateSpiralPoints(center, radius, stepSize);

    for (const point of points) {
      if (!this.isExploring) break;

      const chunkKey = this.getChunkKey(point);
      if (this.visitedChunks.has(chunkKey)) continue;

      try {
        await this.navigation.goTo(point);
        this.visitedChunks.add(chunkKey);

        // Сканирование интересных объектов в радиусе видимости
        await this._scanForPOI(point);

        if (this.storage) {
          this.storage.saveLocation({
            id: `explored_${chunkKey}`,
            name: `Explored chunk ${chunkKey}`,
            x: point.x, y: point.y, z: point.z,
            category: 'explored'
          });
        }
      } catch (err) {
        if (this.logger) {
          this.logger.warn(`ExplorationEngine: Failed to reach point (${point.x}, ${point.z})`);
        }
      }
    }

    this.isExploring = false;
  }

  /**
   * Поиск конкретного биома
   * @param {string} biomeName 
   * @param {number} [maxRadius=500] 
   */
  async findBiome(biomeName, maxRadius = 500) {
    if (this.logger) {
      this.logger.info(`ExplorationEngine: Searching for biome "${biomeName}"...`);
    }

    const center = this.bot.entity.position;
    const points = this._generateSpiralPoints(center, maxRadius, 64);

    for (const point of points) {
      if (!this.isExploring) break;

      try {
        await this.navigation.goTo(point);
        const block = this.bot.blockAt(/** @type {any} */ (point));
        if (block && /** @type {any} */ (block).biome?.name === biomeName) {
          if (this.storage) {
            this.storage.saveLocation({
              id: `biome_${biomeName}_${point.x}_${point.z}`,
              name: `Biome: ${biomeName}`,
              x: point.x, y: point.y, z: point.z,
              category: 'biome',
              notes: biomeName
            });
          }
          return { found: true, position: point };
        }
      } catch {
        continue;
      }
    }

    return { found: false };
  }

  /**
   * Поиск структуры (деревни, храм и т.д.)
   * @param {string} structureName 
   */
  async findStructure(structureName) {
    // Поиск характерных блоков структур
    const structureMarkers = {
      village: ['bell', 'lectern', 'cartography_table'],
      temple: ['mossy_cobblestone', 'chiseled_sandstone'],
      dungeon: ['spawner', 'chest'],
      fortress: ['nether_bricks'],
      stronghold: ['end_portal_frame', 'stone_bricks']
    };

    const markers = (/** @type {Record<string, string[]>} */ (structureMarkers))[structureName] || [structureName];


    for (const marker of markers) {
      const block = this.bot.findBlock({
        matching: (/** @type {any} */ b) => b.name === marker,
        maxDistance: 128
      });

      if (block) {
        if (this.storage) {
          this.storage.saveLocation({
            id: `structure_${structureName}_${block.position.x}_${block.position.z}`,
            name: `Structure: ${structureName}`,
            x: block.position.x, y: block.position.y, z: block.position.z,
            category: 'structure',
            notes: `Found via marker: ${marker}`
          });
        }
        return { found: true, position: block.position };
      }
    }

    return { found: false };
  }

  /**
   * Остановка исследования
   */
  stop() {
    this.isExploring = false;
  }

  /**
   * Генерация точек по спирали
   * @private
   * @param {{ x: number, y: number, z: number }} center 
   * @param {number} radius 
   * @param {number} stepSize 
   * @returns {Array<{ x: number, y: number, z: number }>}
   */
  _generateSpiralPoints(center, radius, stepSize) {
    const points = [];
    let x = 0, z = 0;
    let dx = stepSize, dz = 0;
    let segLen = 1, segPassed = 0, turns = 0;

    const maxSteps = Math.ceil((radius * 2) / stepSize) ** 2;

    for (let i = 0; i < maxSteps; i++) {
      const px = center.x + x;
      const pz = center.z + z;

      if (Math.abs(x) <= radius && Math.abs(z) <= radius) {
        points.push({ x: px, y: center.y, z: pz });
      }

      x += dx;
      z += dz;
      segPassed++;

      if (segPassed >= segLen) {
        segPassed = 0;
        // Поворот на 90 градусов
        const tmp = dx;
        dx = -dz;
        dz = tmp;
        turns++;
        if (turns % 2 === 0) segLen++;
      }
    }

    return points;
  }

  /**
   * Сканирование POI в текущей позиции
   * @private
   * @param {{ x: number, y: number, z: number }} pos 
   */
  async _scanForPOI(pos) {
    for (const blockName of this.interestingBlocks) {
      const block = this.bot.findBlock({
        matching: (/** @type {any} */ b) => b.name === blockName,
        maxDistance: 32
      });

      if (block && this.storage) {
        this.storage.saveLocation({
          id: `poi_${blockName}_${block.position.x}_${block.position.y}_${block.position.z}`,
          name: `POI: ${blockName}`,
          x: block.position.x, y: block.position.y, z: block.position.z,
          category: 'poi',
          notes: blockName
        });

        if (this.logger) {
          this.logger.info(`ExplorationEngine: Found POI "${blockName}" at (${block.position.x}, ${block.position.y}, ${block.position.z})`);
        }
      }
    }
  }
}
