/**
 * @file SkillAdapter.js
 * @description Адаптер для оборачивания подсистем и движков агента в единый интерфейс Skill
 */

/**
 * @typedef {Object} Skill
 * @property {string} name
 * @property {(worldModel: any) => boolean} canExecute
 * @property {(params?: any) => Promise<any>} execute
 * @property {(worldModel: any) => number} getCost
 * @property {() => Record<string, any>} getEffects
 * @property {() => Record<string, any>} getPreconditions
 */

export class SkillAdapter {
  /**
   * @param {{
   *   name: string,
   *   canExecute?: (worldModel: any) => boolean,
   *   execute: (params?: any) => Promise<any>,
   *   getCost?: (worldModel: any) => number,
   *   preconditions?: Record<string, any>,
   *   effects?: Record<string, any>
   * }} options
   * @returns {Skill}
   */
  static createSkill(options) {
    return {
      name: options.name,
      canExecute: options.canExecute || (() => true),
      execute: options.execute,
      getCost: options.getCost || (() => 1),
      getEffects: () => options.effects || {},
      getPreconditions: () => options.preconditions || {}
    };
  }
}
