/**
 * @file SpatialGrid.js
 * @description Сетка пространственной разбивки для быстрого поиска ближайших объектов и блоков
 */

/**
 * @typedef {import('vec3').Vec3} Vec3
 */

export class SpatialGrid {
  /**
   * @param {number} [cellSize=16] 
   */
  constructor(cellSize = 16) {
    this.cellSize = cellSize;
    /** @type {Map<string, Set<any>>} */
    this.cells = new Map();
  }

  /**
   * Ключ ячейки по координатам
   * @param {number} x 
   * @param {number} y 
   * @param {number} z 
   * @returns {string}
   */
  _getKey(x, y, z) {
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const cz = Math.floor(z / this.cellSize);
    return `${cx}:${cy}:${cz}`;
  }

  /**
   * Добавить объект
   * @param {Vec3} position 
   * @param {any} item 
   */
  insert(position, item) {
    const key = this._getKey(position.x, position.y, position.z);
    if (!this.cells.has(key)) {
      this.cells.set(key, new Set());
    }
    const set = this.cells.get(key);
    if (set) {
      set.add(item);
    }
  }

  /**
   * Очистить сетку
   */
  clear() {
    this.cells.clear();
  }

  /**
   * Найти все объекты в радиусе
   * @param {Vec3} center 
   * @param {number} radius 
   * @returns {any[]}
   */
  queryRadius(center, radius) {
    const results = [];
    const minCx = Math.floor((center.x - radius) / this.cellSize);
    const maxCx = Math.floor((center.x + radius) / this.cellSize);
    const minCy = Math.floor((center.y - radius) / this.cellSize);
    const maxCy = Math.floor((center.y + radius) / this.cellSize);
    const minCz = Math.floor((center.z - radius) / this.cellSize);
    const maxCz = Math.floor((center.z + radius) / this.cellSize);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        for (let cz = minCz; cz <= maxCz; cz++) {
          const key = `${cx}:${cy}:${cz}`;
          const cell = this.cells.get(key);
          if (cell) {
            for (const item of cell) {
              results.push(item);
            }
          }
        }
      }
    }
    return results;
  }
}
