/**
 * MemoryStorage - Хранилище долговременной памяти
 * @module memory/MemoryStorage
 */

const fs = require('fs');
const path = require('path');

class MemoryStorage {
  /**
   * Создаёт экземпляр MemoryStorage
   * @param {string} storagePath - Путь к хранилищу
   * @param {Object} logger - Экземпляр Logger
   */
  constructor(storagePath, logger) {
    this.storagePath = storagePath || path.join(process.cwd(), 'memory');
    this.logger = logger;
    this.data = {
      persistent: {},
      statistics: {},
      routes: {},
      errors: [],
      history: []
    };
    this._ensureStorageDir();
  }

  /**
   * Создание директории хранилища если не существует
   * @private
   */
  _ensureStorageDir() {
    if (!fs.existsSync(this.storagePath)) {
      fs.mkdirSync(this.storagePath, { recursive: true });
      this.logger.info('Created memory storage directory', { path: this.storagePath });
    }
  }

  /**
   * Загрузка данных из файлов
   * @returns {Promise<void>}
   */
  async load() {
    try {
      const files = ['persistent.json', 'statistics.json', 'routes.json', 'errors.json', 'history.json'];
      
      for (const file of files) {
        const filePath = path.join(this.storagePath, file);
        const key = file.replace('.json', '');
        
        if (fs.existsSync(filePath)) {
          const content = fs.readFileSync(filePath, 'utf8');
          this.data[key] = JSON.parse(content);
          this.logger.debug(`Loaded ${file}`);
        } else {
          this.logger.debug(`File ${file} not found, using empty data`);
        }
      }
      
      this.logger.info('Memory storage loaded', { 
        persistentKeys: Object.keys(this.data.persistent).length,
        statisticsKeys: Object.keys(this.data.statistics).length,
        routesCount: Object.keys(this.data.routes).length,
        errorsCount: this.data.errors.length,
        historyCount: this.data.history.length
      });
    } catch (error) {
      this.logger.error('Failed to load memory storage', { error: error.message });
      throw error;
    }
  }

  /**
   * Сохранение данных в файлы
   * @returns {Promise<void>}
   */
  async save() {
    try {
      const files = [
        { key: 'persistent', name: 'persistent.json' },
        { key: 'statistics', name: 'statistics.json' },
        { key: 'routes', name: 'routes.json' },
        { key: 'errors', name: 'errors.json' },
        { key: 'history', name: 'history.json' }
      ];
      
      for (const { key, name } of files) {
        const filePath = path.join(this.storagePath, name);
        const content = JSON.stringify(this.data[key], null, 2);
        fs.writeFileSync(filePath, content, 'utf8');
      }
      
      this.logger.debug('Memory storage saved');
    } catch (error) {
      this.logger.error('Failed to save memory storage', { error: error.message });
      throw error;
    }
  }

  /**
   * Получение данных из постоянного хранилища
   * @param {string} key - Ключ
   * @param {*} [defaultValue] - Значение по умолчанию
   * @returns {*} Значение
   */
  getPersistent(key, defaultValue) {
    if (key in this.data.persistent) {
      return this.data.persistent[key];
    }
    return defaultValue;
  }

  /**
   * Установка значения в постоянное хранилище
   * @param {string} key - Ключ
   * @param {*} value - Значение
   */
  setPersistent(key, value) {
    this.data.persistent[key] = value;
    this.logger.debug(`Persistent memory set: ${key}`);
  }

  /**
   * Получение статистики
   * @param {string} key - Ключ
   * @param {number} [defaultValue=0] - Значение по умолчанию
   * @returns {number} Значение
   */
  getStatistic(key, defaultValue = 0) {
    return this.data.statistics[key] ?? defaultValue;
  }

  /**
   * Увеличение счётчика статистики
   * @param {string} key - Ключ
   * @param {number} [amount=1] - На сколько увеличить
   * @returns {number} Новое значение
   */
  incrementStatistic(key, amount = 1) {
    if (!this.data.statistics[key]) {
      this.data.statistics[key] = 0;
    }
    this.data.statistics[key] += amount;
    return this.data.statistics[key];
  }

  /**
   * Установка значения статистики
   * @param {string} key - Ключ
   * @param {number} value - Значение
   */
  setStatistic(key, value) {
    this.data.statistics[key] = value;
  }

  /**
   * Получение всех статистик
   * @returns {Object} Объект статистик
   */
  getAllStatistics() {
    return { ...this.data.statistics };
  }

  /**
   * Сохранение маршрута
   * @param {string} name - Название маршрута
   * @param {Array} waypoints - Точки маршрута
   */
  saveRoute(name, waypoints) {
    this.data.routes[name] = {
      waypoints,
      createdAt: Date.now(),
      usedCount: 0
    };
    this.logger.debug(`Route saved: ${name}`, { waypointsCount: waypoints.length });
  }

  /**
   * Получение маршрута
   * @param {string} name - Название маршрута
   * @returns {Object|null} Маршрут или null
   */
  getRoute(name) {
    const route = this.data.routes[name];
    if (route) {
      route.usedCount = (route.usedCount || 0) + 1;
    }
    return route || null;
  }

  /**
   * Добавление записи об ошибке
   * @param {string} error - Сообщение ошибки
   * @param {Object} [context] - Контекст ошибки
   */
  addError(error, context = {}) {
    const errorRecord = {
      timestamp: Date.now(),
      error,
      context
    };
    
    this.data.errors.push(errorRecord);
    
    // Keep only last 100 errors
    if (this.data.errors.length > 100) {
      this.data.errors = this.data.errors.slice(-100);
    }
    
    this.logger.warning('Error recorded in memory', { error });
  }

  /**
   * Получение последних ошибок
   * @param {number} [limit=10] - Количество ошибок
   * @returns {Array} Массив ошибок
   */
  getErrors(limit = 10) {
    return this.data.errors.slice(-limit);
  }

  /**
   * Добавление записи в историю действий
   * @param {string} action - Действие
   * @param {Object} [data] - Данные действия
   */
  addToHistory(action, data = {}) {
    const record = {
      timestamp: Date.now(),
      action,
      data
    };
    
    this.data.history.push(record);
    
    // Keep only last 500 records
    if (this.data.history.length > 500) {
      this.data.history = this.data.history.slice(-500);
    }
  }

  /**
   * Получение истории действий
   * @param {number} [limit=50] - Количество записей
   * @returns {Array} Массив записей истории
   */
  getHistory(limit = 50) {
    return this.data.history.slice(-limit);
  }

  /**
   * Очистка всей памяти
   */
  clear() {
    this.data = {
      persistent: {},
      statistics: {},
      routes: {},
      errors: [],
      history: []
    };
    this.logger.info('Memory storage cleared');
  }
}

module.exports = MemoryStorage;
