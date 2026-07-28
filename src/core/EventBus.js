/**
 * EventBus - Центральная шина событий для взаимодействия модулей
 * @module core/EventBus
 */

const EventEmitter = require('events');

class EventBus extends EventEmitter {
  /**
   * Создаёт экземпляр EventBus
   * @param {Object} logger - Экземпляр Logger
   */
  constructor(logger) {
    super();
    this.logger = logger;
    this.setMaxListeners(100);
  }

  /**
   * Подписка на событие
   * @param {string} event - Имя события
   * @param {Function} listener - Обработчик события
   */
  subscribe(event, listener) {
    this.on(event, listener);
    this.logger.debug(`Subscribed to event: ${event}`);
  }

  /**
   * Одноразовая подписка на событие
   * @param {string} event - Имя события
   * @param {Function} listener - Обработчик события
   */
  subscribeOnce(event, listener) {
    this.once(event, listener);
    this.logger.debug(`Subscribed once to event: ${event}`);
  }

  /**
   * Отписка от события
   * @param {string} event - Имя события
   * @param {Function} listener - Обработчик события
   */
  unsubscribe(event, listener) {
    this.off(event, listener);
    this.logger.debug(`Unsubscribed from event: ${event}`);
  }

  /**
   * Публикация события
   * @param {string} event - Имя события
   * @param {*} [data] - Данные события
   */
  publish(event, data) {
    this.logger.debug(`Publishing event: ${event}`, data ? { data: JSON.stringify(data) } : {});
    this.emit(event, data);
  }

  /**
   * Асинхронная публикация события
   * @param {string} event - Имя события
   * @param {*} [data] - Данные события
   * @returns {Promise<Array>} Результаты всех обработчиков
   */
  async publishAsync(event, data) {
    this.logger.debug(`Publishing async event: ${event}`, data ? { data: JSON.stringify(data) } : {});
    
    const listeners = this.listeners(event);
    const results = [];

    for (const listener of listeners) {
      try {
        const result = await Promise.resolve(listener(data));
        results.push(result);
      } catch (error) {
        this.logger.error(`Error in event listener for ${event}`, { error: error.message });
        results.push(null);
      }
    }

    return results;
  }

  /**
   * Проверка наличия подписчиков на событие
   * @param {string} event - Имя события
   * @returns {boolean} Есть ли подписчики
   */
  hasListeners(event) {
    return this.listenerCount(event) > 0;
  }

  /**
   * Получение количества подписчиков на событие
   * @param {string} event - Имя события
   * @returns {number} Количество подписчиков
   */
  getListenerCount(event) {
    return this.listenerCount(event);
  }

  /**
   * Очистка всех подписчиков
   */
  clear() {
    this.removeAllListeners();
    this.logger.info('EventBus cleared all listeners');
  }
}

module.exports = EventBus;
