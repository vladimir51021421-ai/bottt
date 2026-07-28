/**
 * MemoryManager - Менеджер памяти (кратковременная + долговременная)
 * @module memory/MemoryManager
 */

class MemoryManager {
  /**
   * Создаёт экземпляр MemoryManager
   * @param {MemoryStorage} storage - Хранилище долговременной памяти
   * @param {Object} logger - Экземпляр Logger
   * @param {EventBus} eventBus - Шина событий
   */
  constructor(storage, logger, eventBus) {
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    
    // Кратковременная память (сбрасывается при перезапуске)
    this.session = {
      worldState: null,
      currentTask: null,
      taskHistory: [],
      lastPositions: [],
      detectedThreats: new Map(),
      inventorySnapshot: null
    };

    this._setupAutoSave();
  }

  /**
   * Настройка автоматического сохранения
   * @private
   */
  _setupAutoSave() {
    this.eventBus.subscribe('memory:save', () => this.save());
  }

  /**
   * Инициализация памяти
   * @returns {Promise<void>}
   */
  async initialize() {
    await this.storage.load();
    this.logger.info('MemoryManager initialized');
  }

  /**
   * Сохранение памяти
   * @returns {Promise<void>}
   */
  async save() {
    await this.storage.save();
    this.logger.debug('Memory saved');
  }

  /**
   * Обновление состояния мира
   * @param {Object} worldState - Состояние мира
   */
  updateWorldState(worldState) {
    this.session.worldState = { ...worldState, updatedAt: Date.now() };
  }

  /**
   * Получение состояния мира
   * @returns {Object|null} Состояние мира
   */
  getWorldState() {
    return this.session.worldState;
  }

  /**
   * Установка текущей задачи
   * @param {Object} task - Задача
   */
  setCurrentTask(task) {
    if (this.session.currentTask) {
      this.session.taskHistory.push({
        ...this.session.currentTask,
        endedAt: Date.now()
      });
      
      // Keep only last 100 tasks in history
      if (this.session.taskHistory.length > 100) {
        this.session.taskHistory = this.session.taskHistory.slice(-100);
      }
    }
    
    this.session.currentTask = task ? { ...task, startedAt: Date.now() } : null;
    this.storage.addToHistory(task ? 'task_started' : 'task_completed', { task });
  }

  /**
   * Получение текущей задачи
   * @returns {Object|null} Текущая задача
   */
  getCurrentTask() {
    return this.session.currentTask;
  }

  /**
   * Добавление позиции в историю перемещений
   * @param {Object} position - Позиция {x, y, z}
   */
  addPosition(position) {
    this.session.lastPositions.push({
      ...position,
      timestamp: Date.now()
    });
    
    // Keep only last 50 positions
    if (this.session.lastPositions.length > 50) {
      this.session.lastPositions = this.session.lastPositions.slice(-50);
    }
  }

  /**
   * Получение последних позиций
   * @param {number} [limit=10] - Количество позиций
   * @returns {Array} Массив позиций
   */
  getLastPositions(limit = 10) {
    return this.session.lastPositions.slice(-limit);
  }

  /**
   * Регистрация обнаруженной угрозы
   * @param {string} entityId - ID сущности
   * @param {Object} threatData - Данные угрозы
   */
  registerThreat(entityId, threatData) {
    this.session.detectedThreats.set(entityId, {
      ...threatData,
      detectedAt: Date.now()
    });
  }

  /**
   * Удаление угрозы из памяти
   * @param {string} entityId - ID сущности
   */
  clearThreat(entityId) {
    this.session.detectedThreats.delete(entityId);
  }

  /**
   * Получение всех активных угроз
   * @returns {Map} Карта угроз
   */
  getActiveThreats() {
    return new Map(this.session.detectedThreats);
  }

  /**
   * Обновление снимка инвентаря
   * @param {Array} inventory - Инвентарь
   */
  updateInventorySnapshot(inventory) {
    this.session.inventorySnapshot = {
      items: [...inventory],
      capturedAt: Date.now()
    };
  }

  /**
   * Получение снимка инвентаря
   * @returns {Object|null} Снимок инвентаря
   */
  getInventorySnapshot() {
    return this.session.inventorySnapshot;
  }

  /**
   * Получение статистики
   * @param {string} key - Ключ
   * @param {number} [defaultValue=0] - Значение по умолчанию
   * @returns {number} Значение статистики
   */
  getStatistic(key, defaultValue = 0) {
    return this.storage.getStatistic(key, defaultValue);
  }

  /**
   * Увеличение счётчика статистики
   * @param {string} key - Ключ
   * @param {number} [amount=1] - На сколько увеличить
   * @returns {number} Новое значение
   */
  incrementStatistic(key, amount = 1) {
    return this.storage.incrementStatistic(key, amount);
  }

  /**
   * Установка значения статистики
   * @param {string} key - Ключ
   * @param {number} value - Значение
   */
  setStatistic(key, value) {
    this.storage.setStatistic(key, value);
  }

  /**
   * Получение всех статистик
   * @returns {Object} Объект статистик
   */
  getAllStatistics() {
    return this.storage.getAllStatistics();
  }

  /**
   * Сохранение маршрута
   * @param {string} name - Название маршрута
   * @param {Array} waypoints - Точки маршрута
   */
  saveRoute(name, waypoints) {
    this.storage.saveRoute(name, waypoints);
  }

  /**
   * Получение маршрута
   * @param {string} name - Название маршрута
   * @returns {Object|null} Маршрут или null
   */
  getRoute(name) {
    return this.storage.getRoute(name);
  }

  /**
   * Получение персистентных данных
   * @param {string} key - Ключ
   * @param {*} [defaultValue] - Значение по умолчанию
   * @returns {*} Значение
   */
  getPersistent(key, defaultValue) {
    return this.storage.getPersistent(key, defaultValue);
  }

  /**
   * Установка персистентных данных
   * @param {string} key - Ключ
   * @param {*} value - Значение
   */
  setPersistent(key, value) {
    this.storage.setPersistent(key, value);
  }

  /**
   * Запись ошибки в память
   * @param {string} error - Сообщение ошибки
   * @param {Object} [context] - Контекст
   */
  recordError(error, context = {}) {
    this.storage.addError(error, context);
  }

  /**
   * Получение истории ошибок
   * @param {number} [limit=10] - Количество записей
   * @returns {Array} Массив ошибок
   */
  getErrors(limit = 10) {
    return this.storage.getErrors(limit);
  }

  /**
   * Получение истории действий
   * @param {number} [limit=50] - Количество записей
   * @returns {Array} Массив записей
   */
  getHistory(limit = 50) {
    return this.storage.getHistory(limit);
  }

  /**
   * Очистка кратковременной памяти
   */
  clearSession() {
    this.session = {
      worldState: null,
      currentTask: null,
      taskHistory: [],
      lastPositions: [],
      detectedThreats: new Map(),
      inventorySnapshot: null
    };
    this.logger.info('Session memory cleared');
  }

  /**
   * Полная очистка памяти
   */
  async clearAll() {
    this.clearSession();
    this.storage.clear();
    await this.save();
    this.logger.info('All memory cleared');
  }
}

module.exports = MemoryManager;
