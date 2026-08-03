/**
 * @file WorldModel.js
 * @description Единая динамическая модель состояния мира (WorldModel)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('./CropScanner.js').CropScanner} CropScanner
 * @typedef {import('./EntityTracker.js').EntityTracker} EntityTracker
 * @typedef {import('./ChestIndexer.js').ChestIndexer} ChestIndexer
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class WorldModel {
  /**
   * @param {Bot} bot 
   * @param {EntityTracker} entityTracker 
   * @param {CropScanner} [cropScanner] 
   * @param {ChestIndexer} [chestIndexer] 
   * @param {Logger} [logger] 
   */
  constructor(bot, entityTracker, cropScanner = undefined, chestIndexer = undefined, logger = undefined) {
    this.bot = bot;
    this.entityTracker = entityTracker;
    this.cropScanner = cropScanner;
    this.chestIndexer = chestIndexer;
    this.logger = logger;

    /** @type {Map<string, { name: string, position: { x: number, y: number, z: number } }>} */
    this.blockCache = new Map();
    /** @type {Array<any>} */
    this.knownStructures = [];
    this.dangerLevel = 0;

    if (this.bot && typeof this.bot.on === 'function') {
      this.bot.on('blockUpdate', (oldBlock, newBlock) => this._onBlockUpdate(oldBlock, newBlock));
    }
  }

  /**
   * Обработка обновления блока в мире
   * @private
   * @param {any} oldBlock 
   * @param {any} newBlock 
   */
  _onBlockUpdate(oldBlock, newBlock) {
    if (!newBlock || !newBlock.position) return;
    const key = `${newBlock.position.x},${newBlock.position.y},${newBlock.position.z}`;
    if (newBlock.name === 'air') {
      this.blockCache.delete(key);
    } else {
      this.blockCache.set(key, {
        name: newBlock.name,
        position: { x: newBlock.position.x, y: newBlock.position.y, z: newBlock.position.z }
      });
    }
  }

  /**
   * Формирование списка видимых сущностей
   * @private
   * @param {import('vec3').Vec3} pos 
   */
  _getNearbyEntitiesSummary(pos) {
    const hostile = this.entityTracker ? this.entityTracker.getHostileEntities(16).map(e => ({
      name: e.name,
      id: e.id,
      distance: Math.round(pos.distanceTo(e.position)),
      position: { x: Math.round(e.position.x), y: Math.round(e.position.y), z: Math.round(e.position.z) }
    })) : [];

    const passive = this.entityTracker ? this.entityTracker.getEntitiesByCategory('passive', 16).map(e => ({
      name: e.name,
      id: e.id,
      distance: Math.round(pos.distanceTo(e.position))
    })) : [];

    const player = this.entityTracker ? this.entityTracker.getEntitiesByCategory('player', 32).map(e => ({
      username: e.username || e.name,
      distance: Math.round(pos.distanceTo(e.position))
    })) : [];

    return { hostile, passive, player };
  }

  /**
   * Снимок текущего состояния мира (чистый JSON без циклических ссылок)
   */
  getSnapshot() {
    if (!this.bot || !this.bot.entity) {
      return {
        position: { x: 0, y: 0, z: 0 },
        health: 20,
        food: 20,
        oxygen: 20,
        inventory: [],
        nearbyEntities: { hostile: [], passive: [], player: [] },
        timeOfDay: 0,
        isRaining: false,
        dimension: 'overworld',
        dangerLevel: this.dangerLevel
      };
    }

    const pos = this.bot.entity.position;
    const items = this.bot.inventory.items().map(item => ({
      name: item.name,
      count: item.count
    }));

    const nearbyEntities = this._getNearbyEntitiesSummary(pos);

    return {
      position: { x: Math.round(pos.x), y: Math.round(pos.y), z: Math.round(pos.z) },
      health: this.bot.health ?? 20,
      food: this.bot.food ?? 20,
      oxygen: this.bot.oxygenLevel ?? 20,
      inventory: items,
      nearbyEntities,
      timeOfDay: this.bot.time?.timeOfDay ?? 0,
      isRaining: Boolean(this.bot.isRaining),
      dimension: this.bot.game?.dimension || 'overworld',
      dangerLevel: nearbyEntities.hostile.length > 0 ? Math.min(1, nearbyEntities.hostile.length * 0.2) : 0,
      knownStructures: this.knownStructures
    };
  }
}
