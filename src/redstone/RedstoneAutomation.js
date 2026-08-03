/**
 * @file RedstoneAutomation.js
 * @description Строительство редстоун-механизмов и автоматических ферм
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('vec3').Vec3} Vec3
 */

/**
 * Шаблоны редстоун-механизмов
 */
const MECHANISM_TEMPLATES = Object.freeze({
  // Простая автоматическая ферма тростника
  sugarcane_farm: {
    name: 'Sugarcane Farm',
    materials: {
      dirt: 8, sugar_cane: 4, piston: 4, observer: 4,
      redstone: 8, hopper: 2, chest: 1, water_bucket: 1
    },
    size: { x: 5, y: 3, z: 5 },
    layers: [
      // Y=0: Основание
      [
        'DDDDD',
        'DWWWD',
        'DWWWD',
        'DWWWD',
        'DDDDD'
      ],
      // Y=1: Поршни и наблюдатели
      [
        'OOOOO',
        'OP PO',
        'O P O',
        'OP PO',
        'OOOOO'
      ],
      // Y=2: Редстоун
      [
        'RRRRR',
        'R   R',
        'R   R',
        'R   R',
        'RRRRR'
      ]
    ]
  },

  // Автоматическая печка
  auto_furnace: {
    name: 'Auto Furnace',
    materials: {
      furnace: 1, hopper: 3, chest: 2, comparator: 1, redstone_torch: 1
    },
    size: { x: 3, y: 3, z: 3 },
    layers: [
      ['CCC', 'CFC', 'CCC'],
      [' H ', 'H H', ' H '],
      [' C ', ' C ', ' C ']
    ]
  },

  // Простая дверь с кнопкой
  piston_door: {
    name: 'Piston Door 2x2',
    materials: {
      sticky_piston: 4, redstone: 6, redstone_torch: 2,
      stone: 8, stone_button: 2
    },
    size: { x: 4, y: 4, z: 2 },
    layers: [
      ['SSSS', 'SPPS', 'SPPS', 'SSSS'],
      ['RTTR', 'R  R', 'R  R', 'RTTR']
    ]
  }
});

export class RedstoneAutomation {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   */
  constructor(bot, logger = undefined, eventBus = undefined) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this._isBuilding = false;
  }

  /**
   * Построить механизм по шаблону
   * @param {string} templateName
   * @param {Vec3} [position]
   * @returns {Promise<boolean>}
   */
  async buildMechanism(templateName, position = undefined) {
    const template = MECHANISM_TEMPLATES[templateName];
    if (!template) {
      this.logger?.warn(`[Redstone] Unknown template: ${templateName}`);
      return false;
    }

    if (this._isBuilding) {
      this.logger?.warn('[Redstone] Already building');
      return false;
    }

    this._isBuilding = true;
    const startPos = position || this.bot.entity?.position?.floored();

    if (!startPos) {
      this._isBuilding = false;
      return false;
    }

    this.logger?.info(`[Redstone] Building ${template.name} at ${startPos}`);
    this.eventBus?.emitEvent('redstone:build_started', { template: templateName, position: startPos });

    try {
      // Проверяем материалы
      const hasMaterials = this._checkMaterials(template.materials);
      if (!hasMaterials) {
        this.logger?.warn('[Redstone] Insufficient materials');
        return false;
      }

      // Строим по слоям
      for (let y = 0; y < template.layers.length; y++) {
        const layer = template.layers[y];
        await this._buildLayer(layer, startPos.offset(0, y, 0));
      }

      this.logger?.info(`[Redstone] ${template.name} completed`);
      this.eventBus?.emitEvent('redstone:build_completed', { template: templateName });
      return true;

    } catch (err) {
      this.logger?.error('[Redstone] Build failed', { error: err.message });
      this.eventBus?.emitEvent('redstone:build_failed', { template: templateName, error: err.message });
      return false;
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
      'D': 'dirt', 'W': 'water', 'O': 'observer', 'P': 'piston',
      'R': 'redstone_wire', 'C': 'cobblestone', 'F': 'furnace',
      'H': 'hopper', 'S': 'stone', 'T': 'redstone_torch', ' ': null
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
      // Находим блок в инвентаре
      const item = this.bot.inventory.items().find(i => i.name === blockName);
      if (!item) {
        this.logger?.debug(`[Redstone] No ${blockName} in inventory`);
        return;
      }

      // Экипируем
      await this.bot.equip(item, 'hand');

      // Находим опорный блок
      const refBlock = this.bot.blockAt(position.offset(0, -1, 0));
      if (!refBlock || refBlock.name === 'air') {
        // Ставим временный блок
        await this._placeBlock('dirt', position.offset(0, -1, 0));
      }

      // Ставим блок
      const face = { x: 0, y: 1, z: 0 };
      await this.bot.placeBlock(this.bot.blockAt(position.offset(0, -1, 0)), face);

    } catch (err) {
      this.logger?.debug(`[Redstone] Failed to place ${blockName}`, { error: err.message });
    }
  }

  /**
   * Проверка наличия материалов
   * @param {Object} materials
   * @returns {boolean}
   * @private
   */
  _checkMaterials(materials) {
    for (const [item, count] of Object.entries(materials)) {
      const invItem = this.bot.inventory.items().find(i => i.name === item);
      if (!invItem || invItem.count < count) {
        this.logger?.debug(`[Redstone] Missing ${count}x ${item}`);
        return false;
      }
    }
    return true;
  }

  /**
   * Список доступных шаблонов
   * @returns {string[]}
   */
  getAvailableTemplates() {
    return Object.keys(MECHANISM_TEMPLATES);
  }

  /**
   * Информация о шаблоне
   * @param {string} name
   * @returns {Object|null}
   */
  getTemplateInfo(name) {
    return MECHANISM_TEMPLATES[name] || null;
  }
}