/**
 * @file SafeHouseBuilder.js
 * @description Автостроительство защищённой базы с ловушками
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('vec3').Vec3} Vec3
 */

/**
 * Шаблон защищённого дома
 */
const SAFE_HOUSE_TEMPLATE = Object.freeze({
  name: 'Safe House',
  size: { x: 7, y: 5, z: 7 },
  materials: {
    cobblestone: 98,  // Стены
    oak_planks: 24,   // Пол и потолок
    oak_door: 1,      // Дверь
    torch: 8,         // Освещение
    chest: 2,         // Хранение
    crafting_table: 1,
    furnace: 1,
    bed: 1
  },
  // Слои постройки (снизу вверх)
  layers: [
    // Y=0: Фундамент
    [
      'CCCCCCC',
      'CCCCCCC',
      'CCCCCCC',
      'CCCCCCC',
      'CCCCCCC',
      'CCCCCCC',
      'CCCCCCC'
    ],
    // Y=1: Стены первого этажа
    [
      'CCCCCCC',
      'C     C',
      'C     C',
      'C  D  C',
      'C     C',
      'C     C',
      'CCCCCCC'
    ],
    // Y=2: Стены с окнами
    [
      'CCCCCCC',
      'C     C',
      'C     C',
      'C     C',
      'C     C',
      'C     C',
      'CCCCCCC'
    ],
    // Y=3: Стены
    [
      'CCCCCCC',
      'C     C',
      'C     C',
      'C     C',
      'C     C',
      'C     C',
      'CCCCCCC'
    ],
    // Y=4: Крыша
    [
      'PPPPPPP',
      'PPPPPPP',
      'PPPPPPP',
      'PPPPPPP',
      'PPPPPPP',
      'PPPPPPP',
      'PPPPPPP'
    ]
  ]
});

/**
 * Ловушки для защиты
 */
const TRAP_TYPES = Object.freeze({
  PITFALL: 'pitfall',
  ARROW_TRAP: 'arrow_trap',
  LAVA_MOAT: 'lava_moat',
  CACTUS_WALL: 'cactus_wall'
});

export class SafeHouseBuilder {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.options = options;

    this._isBuilding = false;
    this._buildProgress = 0;
  }

  /**
   * Построить защищённый дом
   * @param {Vec3} [position]
   * @returns {Promise<Object>}
   */
  async buildSafeHouse(position = undefined) {
    if (this._isBuilding) {
      return { status: 'already_building' };
    }

    this._isBuilding = true;
    this._buildProgress = 0;

    const startPos = position || this.bot.entity?.position?.floored();
    if (!startPos) {
      this._isBuilding = false;
      return { status: 'no_position' };
    }

    this.logger?.info(`[SafeHouse] Building at ${startPos.x}, ${startPos.y}, ${startPos.z}`);
    this.eventBus?.emitEvent('safehouse:build_started', { position: startPos });

    try {
      // Проверяем материалы
      const hasMaterials = this._checkMaterials(SAFE_HOUSE_TEMPLATE.materials);
      if (!hasMaterials) {
        return { status: 'insufficient_materials' };
      }

      // Строим по слоям
      for (let y = 0; y < SAFE_HOUSE_TEMPLATE.layers.length; y++) {
        const layer = SAFE_HOUSE_TEMPLATE.layers[y];
        await this._buildLayer(layer, startPos.offset(0, y, 0));
        this._buildProgress = ((y + 1) / SAFE_HOUSE_TEMPLATE.layers.length) * 100;
        
        this.eventBus?.emitEvent('safehouse:progress', { progress: this._buildProgress });
      }

      // Добавляем дверь
      await this._placeDoor(startPos.offset(3, 1, 0));

      // Добавляем освещение
      await this._placeTorches(startPos);

      // Добавляем мебель
      await this._placeFurniture(startPos);

      // Строим ловушки вокруг
      await this._buildTraps(startPos);

      this.logger?.info('[SafeHouse] Build completed!');
      this.eventBus?.emitEvent('safehouse:build_completed', { position: startPos });

      return { status: 'completed', position: startPos };

    } catch (err) {
      this.logger?.error('[SafeHouse] Build failed', { error: err.message });
      return { status: 'error', error: err.message };
    } finally {
      this._isBuilding = false;
    }
  }

  /**
   * Построить один слой
   * @param {string[]} layer
   * @param {Vec3} origin
   * @private
   */
  async _buildLayer(layer, origin) {
    const blockMap = {
      'C': 'cobblestone',
      'P': 'oak_planks',
      'D': 'oak_door',
      ' ': null
    };

    for (let z = 0; z < layer.length; z++) {
      const row = layer[z];
      for (let x = 0; x < row.length; x++) {
        const char = row[x];
        const blockName = blockMap[char];
        
        if (!blockName) continue;

        const pos = origin.offset(x, 0, z);
        await this._placeBlock(blockName, pos);
      }
    }
  }

  /**
   * Разместить блок
   * @param {string} blockName
   * @param {Vec3} position
   * @private
   */
  async _placeBlock(blockName, position) {
    try {
      const item = this.bot.inventory.items().find(i => i.name === blockName);
      if (!item) return;

      await this.bot.equip(item, 'hand');

      // Находим опорный блок
      const below = this.bot.blockAt(position.offset(0, -1, 0));
      if (below && below.name !== 'air') {
        await this.bot.placeBlock(below, { x: 0, y: 1, z: 0 });
      }
    } catch (err) {
      this.logger?.debug(`[SafeHouse] Failed to place ${blockName}`, { error: err.message });
    }
  }

  /**
   * Разместить дверь
   * @param {Vec3} position
   * @private
   */
  async _placeDoor(position) {
    try {
      const door = this.bot.inventory.items().find(i => i.name === 'oak_door');
      if (!door) return;

      await this.bot.equip(door, 'hand');
      const below = this.bot.blockAt(position.offset(0, -1, 0));
      if (below) {
        await this.bot.placeBlock(below, { x: 0, y: 1, z: 0 });
      }
    } catch (err) {
      this.logger?.debug('[SafeHouse] Door placement failed', { error: err.message });
    }
  }

  /**
   * Разместить факелы
   * @param {Vec3} origin
   * @private
   */
  async _placeTorches(origin) {
    const torchPositions = [
      origin.offset(1, 2, 1),
      origin.offset(5, 2, 1),
      origin.offset(1, 2, 5),
      origin.offset(5, 2, 5)
    ];

    for (const pos of torchPositions) {
      await this._placeBlock('torch', pos);
    }
  }

  /**
   * Разместить мебель
   * @param {Vec3} origin
   * @private
   */
  async _placeFurniture(origin) {
    const furniture = [
      { item: 'chest', pos: origin.offset(1, 1, 1) },
      { item: 'chest', pos: origin.offset(1, 1, 2) },
      { item: 'crafting_table', pos: origin.offset(5, 1, 1) },
      { item: 'furnace', pos: origin.offset(5, 1, 2) },
      { item: 'bed', pos: origin.offset(3, 1, 5) }
    ];

    for (const { item, pos } of furniture) {
      await this._placeBlock(item, pos);
    }
  }

  /**
   * Построить ловушки вокруг дома
   * @param {Vec3} origin
   * @private
   */
  async _buildTraps(origin) {
    // Кактусовая стена вокруг дома
    const cactusPositions = [];
    const radius = 10;

    for (let angle = 0; angle < 360; angle += 30) {
      const rad = angle * Math.PI / 180;
      const x = Math.floor(origin.x + radius * Math.cos(rad));
      const z = Math.floor(origin.z + radius * Math.sin(rad));
      cactusPositions.push({ x, y: origin.y, z });
    }

    for (const pos of cactusPositions) {
      await this._placeBlock('cactus', pos);
    }

    this.logger?.info('[SafeHouse] Traps placed');
  }

  /**
   * Проверка материалов
   * @param {Object} materials
   * @returns {boolean}
   * @private
   */
  _checkMaterials(materials) {
    for (const [item, count] of Object.entries(materials)) {
      const invItem = this.bot.inventory.items().find(i => i.name === item);
      if (!invItem || invItem.count < count) {
        this.logger?.debug(`[SafeHouse] Missing ${count}x ${item}`);
        return false;
      }
    }
    return true;
  }

  /**
   * Прогресс строительства
   * @returns {number}
   */
  getProgress() {
    return this._buildProgress;
  }

  /**
   * Статус
   * @returns {Object}
   */
  getStatus() {
    return {
      isBuilding: this._isBuilding,
      progress: this._buildProgress
    };
  }
}