/**
 * @file FarmFieldManager.js
 * @description Менеджер границ фермерских полей и увлажненности грядок
 */

/**
 * @typedef {import('vec3').Vec3} Vec3
 * @typedef {Object} FieldBounds
 * @property {string} id
 * @property {Vec3} min
 * @property {Vec3} max
 */

export class FarmFieldManager {
  constructor() {
    /** @type {Map<string, FieldBounds>} */
    this.fields = new Map();
  }

  /**
   * Регистрирует поле
   * @param {string} id 
   * @param {Vec3} min 
   * @param {Vec3} max 
   */
  registerField(id, min, max) {
    this.fields.set(id, { id, min, max });
  }

  /**
   * Проверяет, находится ли точка внутри любого зарегистрированного поля
   * @param {Vec3} pos 
   * @returns {boolean}
   */
  isWithinField(pos) {
    for (const field of this.fields.values()) {
      if (
        pos.x >= field.min.x && pos.x <= field.max.x &&
        pos.y >= field.min.y && pos.y <= field.max.y &&
        pos.z >= field.min.z && pos.z <= field.max.z
      ) {
        return true;
      }
    }
    return false;
  }
}
