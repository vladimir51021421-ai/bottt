/**
 * @file ServiceRegistry.js
 * @description Enterprise-grade Service Registry с lifecycle management
 * Реализует паттерн Dependency Injection с прозрачным жизненным циклом
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

/**
 * @typedef {Object} ServiceDefinition
 * @property {string} name
 * @property {*} instance
 * @property {string[]} dependencies
 * @property {number} priority — порядок остановки (меньше = раньше)
 * @property {boolean} initialized
 * @property {boolean} started
 */

export class ServiceRegistry {
  /**
   * @param {Logger} [logger]
   */
  constructor(logger = undefined) {
    this.logger = logger;
    /** @type {Map<string, ServiceDefinition>} */
    this._services = new Map();
    /** @type {string[]} */
    this._startOrder = [];
    this._isShuttingDown = false;
  }

  /**
   * Регистрация сервиса с метаданными
   * @param {string} name
   * @param {*} instance
   * @param {{ dependencies?: string[], priority?: number }} [options]
   */
  register(name, instance, options = {}) {
    if (this._services.has(name)) {
      throw new Error(`Service '${name}' is already registered`);
    }

    this._services.set(name, {
      name,
      instance,
      dependencies: options.dependencies || [],
      priority: options.priority ?? 100,
      initialized: false,
      started: false
    });
  }

  /**
   * Получение сервиса
   * @param {string} name
   * @returns {*}
   */
  get(name) {
    const service = this._services.get(name);
    if (!service) {
      throw new Error(`Service '${name}' not found in ServiceRegistry`);
    }
    return service.instance;
  }

  /**
   * Проверка наличия
   * @param {string} name
   * @returns {boolean}
   */
  has(name) {
    return this._services.has(name);
  }

  /**
   * Безопасное получение (возвращает null если нет)
   * @param {string} name
   * @returns {*|null}
   */
  getOrNull(name) {
    return this._services.get(name)?.instance ?? null;
  }

  /**
   * Инициализация всех сервисов (вызов init() если есть)
   */
  async initAll() {
    const sorted = this._getSortedByPriority();
    
    for (const service of sorted) {
      if (service.initialized) continue;
      
      try {
        if (typeof service.instance.init === 'function') {
          await service.instance.init();
        }
        service.initialized = true;
        this.logger?.debug(`Service '${service.name}' initialized`);
      } catch (err) {
        this.logger?.error(`Failed to initialize service '${service.name}'`, { 
          error: err.message 
        });
        throw err;
      }
    }
  }

  /**
   * Запуск всех сервисов (вызов start() если есть)
   */
  async startAll() {
    const sorted = this._getSortedByPriority();
    
    for (const service of sorted) {
      if (service.started) continue;
      
      try {
        if (typeof service.instance.start === 'function') {
          await service.instance.start();
        }
        service.started = true;
        this._startOrder.push(service.name);
        this.logger?.debug(`Service '${service.name}' started`);
      } catch (err) {
        this.logger?.error(`Failed to start service '${service.name}'`, { 
          error: err.message 
        });
        // Не прерываем запуск остальных
      }
    }
  }

  /**
   * Graceful stop всех сервисов в обратном порядке
   */
  async stopAll() {
    if (this._isShuttingDown) return;
    this._isShuttingDown = true;

    // Останавливаем в обратном порядке запуска
    const toStop = [...this._startOrder].reverse();
    
    for (const name of toStop) {
      const service = this._services.get(name);
      if (!service) continue;

      try {
        if (typeof service.instance.stop === 'function') {
          await Promise.race([
            service.instance.stop(),
            this._timeout(5000, `Stop timeout for '${name}'`)
          ]);
        }
        this.logger?.debug(`Service '${name}' stopped`);
      } catch (err) {
        this.logger?.warn(`Error stopping service '${name}'`, { 
          error: err.message 
        });
      }
    }

    this._startOrder = [];
  }

  /**
   * Получение сервисов отсортированных по приоритету
   * @returns {ServiceDefinition[]}
   * @private
   */
  _getSortedByPriority() {
    return [...this._services.values()].sort((a, b) => a.priority - b.priority);
  }

  /**
   * @param {number} ms
   * @param {string} message
   * @returns {Promise<never>}
   * @private
   */
  _timeout(ms, message) {
    return new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms));
  }

  /**
   * Список всех зарегистрированных сервисов
   * @returns {string[]}
   */
  listServices() {
    return [...this._services.keys()];
  }
}