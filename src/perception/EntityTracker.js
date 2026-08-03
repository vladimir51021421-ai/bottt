/**
 * @file EntityTracker.js
 * @description Трекер сущностей рядом с агентом (мобы, игроки, выбитые предметы)
 */

import mcDataFactory from 'minecraft-data';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('prismarine-entity').Entity} Entity
 */

export class EntityTracker {
  /**
   * @param {Bot} bot 
   */
  constructor(bot) {
    this.bot = bot;
    this.hostileNames = new Set(['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'enderman', 'phantom', 'drowned', 'husk', 'pillager', 'vindicator', 'evoker', 'ravager', 'blaze', 'ghast', 'slime', 'magma_cube']);
    this.neutralNames = new Set(['wolf', 'zombie_villager', 'zombified_piglin', 'piglin', 'iron_golem', 'bee', 'cave_spider', 'polar_bear', 'llama', 'panda']);
    this.passiveNames = new Set(['cow', 'sheep', 'pig', 'chicken', 'rabbit', 'horse', 'donkey', 'mule', 'squid', 'glow_squid', 'turtle', 'strider', 'cat', 'ocelot', 'fox', 'frog', 'armadillo', 'camel', 'sniffer', 'axolotl', 'goat', 'parrot']);
    this.bossNames = new Set(['ender_dragon', 'wither', 'elder_guardian', 'warden']);

    /** @type {Map<number, Array<import('vec3').Vec3>>} */
    this.positionHistory = new Map();

    if (this.bot && typeof this.bot.on === 'function') {
      this.bot.on('physicsTick', () => this._updatePositionHistory());
    }

  }

  /**
   * Классифицирует сущность по категориям
   * @param {Entity} entity 
   * @returns {'hostile' | 'neutral' | 'passive' | 'player' | 'villager' | 'boss' | 'other'}
   */
  classifyEntity(entity) {
    if (!entity) return 'other';
    if (entity.type === 'player') return 'player';
    if (entity.name === 'villager') return 'villager';

    const name = entity.name ? entity.name.toLowerCase() : '';
    const entityType = /** @type {string} */ (entity.type);
    if (this.bossNames.has(name)) return 'boss';
    if (this.hostileNames.has(name) || entityType === 'hostile') return 'hostile';
    if (this.neutralNames.has(name)) return 'neutral';
    if (this.passiveNames.has(name) || entityType === 'passive' || entityType === 'animal') return 'passive';


    // fallback через minecraft-data
    if (this.bot?.version) {
      try {
        const mcData = mcDataFactory(this.bot.version);
        const mcEntity = mcData.entitiesByName[name];
        if (mcEntity) {
          if (mcEntity.category === 'Hostile' || mcEntity.type === 'hostile') return 'hostile';
          if (mcEntity.category === 'Passive' || mcEntity.type === 'passive') return 'passive';
        }
      } catch (err) {
        // ignore
      }
    }

    return 'other';
  }

  /**
   * Обновление истории позиций видимых сущностей
   * @private
   */
  _updatePositionHistory() {
    if (!this.bot || !this.bot.entities) return;

    for (const entity of Object.values(this.bot.entities)) {
      if (!entity || !entity.position) continue;
      const history = this.positionHistory.get(entity.id) || [];
      history.push(entity.position.clone());
      if (history.length > 3) {
        history.shift();
      }
      this.positionHistory.set(entity.id, history);
    }
  }

  /**
   * Получение вектора движения сущности на основе последних 3 позиций
   * @param {number} entityId 
   */
  getMovementVector(entityId) {
    const history = this.positionHistory.get(entityId);
    if (!history || history.length < 2) {
      return { x: 0, y: 0, z: 0 };
    }
    const last = history[history.length - 1];
    const prev = history[history.length - 2];
    return {
      x: last.x - prev.x,
      y: last.y - prev.y,
      z: last.z - prev.z
    };
  }

  /**
   * Возвращает сущности по указанной категории
   * @param {'hostile' | 'neutral' | 'passive' | 'player' | 'villager' | 'boss'} category 
   * @param {number} [radius=16] 
   * @returns {Entity[]}
   */
  getEntitiesByCategory(category, radius = 16) {
    if (!this.bot || !this.bot.entities || !this.bot.entity) return [];

    const myPos = this.bot.entity.position;
    return Object.values(this.bot.entities).filter((entity) => {
      if (!entity || !entity.position || entity === this.bot.entity) return false;
      if (myPos.distanceTo(entity.position) > radius) return false;
      return this.classifyEntity(entity) === category;
    });
  }

  /**
   * Возвращает список враждебных мобов в радиусе
   * @param {number} [radius=16] 
   * @returns {Entity[]}
   */
  getHostileEntities(radius = 16) {
    return this.getEntitiesByCategory('hostile', radius);
  }

  /**
   * Возвращает выбитые предметы
   * @param {number} [radius=16] 
   * @returns {Entity[]}
   */
  getDroppedItems(radius = 16) {
    if (!this.bot || !this.bot.entities || !this.bot.entity) return [];

    const myPos = this.bot.entity.position;
    return Object.values(this.bot.entities).filter((entity) => {
      if (!entity || !entity.position) return false;
      const isItem = entity.name === 'item' || entity.type === 'object';
      const distance = myPos.distanceTo(entity.position);
      return isItem && distance <= radius;
    });
  }
}

