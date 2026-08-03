/**
 * @file BuildingEngine.js
 * @description Blueprint-based строительный движок
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

/**
 * @typedef {Object} Blueprint
 * @property {string} name
 * @property {number} width
 * @property {number} height
 * @property {number} depth
 * @property {string[][][]} layers - [y][z][x] массив имен блоков ('air' = пропуск)
 */

export class BuildingEngine {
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
    this.progress = 0;
    this.totalBlocks = 0;
    this.placedBlocks = 0;
  }

  /**
   * Построить строение по чертежу
   * @param {Blueprint} blueprint 
   * @param {{ x: number, y: number, z: number }} startPos 
   * @returns {Promise<{ success: boolean, placed: number, total: number }>}
   */
  async buildFromBlueprint(blueprint, startPos) {
    if (this.logger) {
      this.logger.info(`BuildingEngine: Starting build "${blueprint.name}" at (${startPos.x}, ${startPos.y}, ${startPos.z})`);
    }

    this.totalBlocks = 0;
    this.placedBlocks = 0;

    // Подсчет нужных блоков
    for (let y = 0; y < blueprint.layers.length; y++) {
      for (let z = 0; z < blueprint.layers[y].length; z++) {
        for (let x = 0; x < blueprint.layers[y][z].length; x++) {
          if (blueprint.layers[y][z][x] && blueprint.layers[y][z][x] !== 'air') {
            this.totalBlocks++;
          }
        }
      }
    }

    // Постройка слой за слоем (снизу вверх)
    for (let y = 0; y < blueprint.layers.length; y++) {
      const layer = blueprint.layers[y];
      for (let z = 0; z < layer.length; z++) {
        for (let x = 0; x < layer[z].length; x++) {
          const blockName = layer[z][x];
          if (!blockName || blockName === 'air') continue;

          const targetPos = {
            x: startPos.x + x,
            y: startPos.y + y,
            z: startPos.z + z
          };

          try {
            await this._placeBlockAt(blockName, targetPos);
            this.placedBlocks++;
            this.progress = Math.round((this.placedBlocks / this.totalBlocks) * 100);
          } catch (err) {
            if (this.logger) {
              this.logger.warn(`BuildingEngine: Failed to place ${blockName} at (${targetPos.x}, ${targetPos.y}, ${targetPos.z})`);
            }
          }
        }
      }
    }

    if (this.logger) {
      this.logger.info(`BuildingEngine: Build complete. ${this.placedBlocks}/${this.totalBlocks} blocks placed.`);
    }

    return { success: this.placedBlocks === this.totalBlocks, placed: this.placedBlocks, total: this.totalBlocks };
  }

  /**
   * Размещение блока по координатам
   * @private
   * @param {string} blockName 
   * @param {{ x: number, y: number, z: number }} pos 
   */
  async _placeBlockAt(blockName, pos) {
    if (!this.bot) return;

    // Найти блок в инвентаре
    const item = this.bot.inventory.items().find(i => i.name === blockName);
    if (!item) throw new Error(`No ${blockName} in inventory`);

    await this.navigation.goTo(pos);
    await this.actuator.equip(item, 'hand');

    const below = this.bot.blockAt(/** @type {any} */ ({ x: pos.x, y: pos.y - 1, z: pos.z }));
    if (below && below.name !== 'air') {
      await this.actuator.placeBlock(below, /** @type {any} */ ({ x: 0, y: 1, z: 0 }));
    }
  }

  /**
   * Получить текущий прогресс
   * @returns {{ progress: number, placed: number, total: number }}
   */
  getProgress() {
    return { progress: this.progress, placed: this.placedBlocks, total: this.totalBlocks };
  }

  /**
   * Сохранение чертежа в JSON
   * @param {Blueprint} blueprint 
   * @returns {string}
   */
  static serializeBlueprint(blueprint) {
    return JSON.stringify(blueprint, null, 2);
  }

  /**
   * Загрузка чертежа из JSON
   * @param {string} json 
   * @returns {Blueprint}
   */
  static deserializeBlueprint(json) {
    return JSON.parse(json);
  }
}
