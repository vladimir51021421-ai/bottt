/**
 * @file ChestIndexer.js
 * @description Индексатор известных сундуков и их содержимого
 */

/**
 * @typedef {import('vec3').Vec3} Vec3
 * @typedef {import('prismarine-item').Item} Item
 * @typedef {Object} ChestRecord
 * @property {Vec3} position
 * @property {Array<{ name: string, count: number }>} items
 * @property {number} lastSeenAt
 */

export class ChestIndexer {
  constructor() {
    /** @type {Map<string, ChestRecord>} */
    this.chests = new Map();
  }

  /**
   * Ключ позиции
   * @param {Vec3} pos 
   * @returns {string}
   */
  _getKey(pos) {
    return `${pos.x}:${pos.y}:${pos.z}`;
  }

  /**
   * Индексирует содержимое сундука
   * @param {Vec3} position 
   * @param {Item[]} items 
   */
  indexChest(position, items) {
    const key = this._getKey(position);
    const summary = items.map(item => ({ name: item.name, count: item.count }));
    this.chests.set(key, {
      position,
      items: summary,
      lastSeenAt: Date.now()
    });
  }

  /**
   * Находит сундук, содержащий предмет
   * @param {string} itemName 
   * @returns {ChestRecord | null}
   */
  findChestWithItem(itemName) {
    for (const record of this.chests.values()) {
      if (record.items.some(i => i.name === itemName && i.count > 0)) {
        return record;
      }
    }
    return null;
  }

  /**
   * Список всех сундуков
   * @returns {ChestRecord[]}
   */
  getAllChests() {
    return Array.from(this.chests.values());
  }
}
