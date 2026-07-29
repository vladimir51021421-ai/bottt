/**
 * @file EntityTracker.js
 * @description Трекер сущностей рядом с агентом (мобы, игроки, выбитые предметы)
 */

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
    this.hostileNames = new Set(['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'enderman', 'phantom', 'drowned', 'husk']);
  }

  /**
   * Возвращает список враждебных мобов в радиусе
   * @param {number} [radius=16] 
   * @returns {Entity[]}
   */
  getHostileEntities(radius = 16) {
    if (!this.bot || !this.bot.entities || !this.bot.entity) return [];

    const myPos = this.bot.entity.position;
    return Object.values(this.bot.entities).filter((entity) => {
      if (!entity || !entity.position || entity === this.bot.entity) return false;
      if (entity.type !== 'mob' && entity.type !== 'hostile') return false;

      const isHostile = entity.name ? this.hostileNames.has(entity.name) : false;
      const distance = myPos.distanceTo(entity.position);
      return isHostile && distance <= radius;
    });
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
