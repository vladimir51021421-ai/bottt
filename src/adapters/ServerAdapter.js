/**
 * @file ServerAdapter.js
 * @description Базовый адаптер для совместимости с различными версиями и правилами серверов
 */

export class ServerAdapter {
  /**
   * @param {import('mineflayer').Bot} bot 
   */
  constructor(bot) {
    this.bot = bot;
  }

  /**
   * Получение типа сервера
   * @returns {string}
   */
  getServerType() {
    return 'vanilla';
  }

  /**
   * Применение правил сервера к конфигурации бота
   * @param {Record<string, any>} config 
   * @returns {Record<string, any>}
   */
  applyServerRules(config) {
    return { ...config };
  }

  /**
   * Обработка кастомных сообщений сервера
   * @param {string} message 
   * @returns {boolean} - true если сообщение обработано адаптером
   */
  handleServerMessage(message) {
    return false;
  }
}
