/**
 * @file DependencyContainer.js
 * @description Контейнер внедрения зависимостей (Dependency Injection Container)
 */

export class DependencyContainer {
  constructor() {
    this.services = new Map();
  }

  /**
   * Регистрирует сервис
   * @param {string} name 
   * @param {*} instance 
   */
  register(name, instance) {
    if (this.services.has(name)) {
      throw new Error(`Service '${name}' is already registered in DependencyContainer.`);
    }
    this.services.set(name, instance);
  }

  /**
   * Извлекает сервис
   * @param {string} name 
   * @returns {*}
   */
  get(name) {
    const service = this.services.get(name);
    if (!service) {
      throw new Error(`Service '${name}' not found in DependencyContainer.`);
    }
    return service;
  }

  /**
   * Проверяет наличие сервиса
   * @param {string} name 
   * @returns {boolean}
   */
  has(name) {
    return this.services.has(name);
  }
}
