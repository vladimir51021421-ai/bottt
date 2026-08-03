/**
 * @file SkillRegistry.js
 * @description Централизованный реестр всех навыков агента для GOAP-планировщика
 */

/**
 * @typedef {import('./SkillAdapter.js').Skill} Skill
 */

export class SkillRegistry {
  constructor() {
    /** @type {Map<string, Skill>} */
    this.skills = new Map();
  }

  /**
   * Регистрация навыка
   * @param {Skill} skill 
   */
  register(skill) {
    if (!skill || !skill.name) {
      throw new Error('SkillRegistry: Invalid skill object');
    }
    this.skills.set(skill.name, skill);
  }

  /**
   * Извлечение навыка по имени
   * @param {string} name 
   * @returns {Skill | undefined}
   */
  get(name) {
    return this.skills.get(name);
  }

  /**
   * Получение всех зарегистрированных навыков
   * @returns {Skill[]}
   */
  getAll() {
    return Array.from(this.skills.values());
  }

  /**
   * Фильтрация доступных для выполнения навыков
   * @param {any} worldModel 
   * @returns {Skill[]}
   */
  getExecutableSkills(worldModel) {
    return this.getAll().filter(skill => skill.canExecute(worldModel));
  }
}
