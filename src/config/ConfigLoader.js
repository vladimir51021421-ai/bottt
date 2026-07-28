/**
 * ConfigLoader - Загрузка и управление конфигурацией
 * @module config/ConfigLoader
 */

const fs = require('fs');
const path = require('path');
const Joi = require('joi');

class ConfigLoader {
  /**
   * Создаёт экземпляр ConfigLoader
   * @param {string} configPath - Путь к файлу конфигурации
   */
  constructor(configPath) {
    this.configPath = configPath || path.join(process.cwd(), 'config', 'settings.json');
    this.config = null;
    this.schema = this._createSchema();
  }

  /**
   * Создаёт схему валидации конфигурации
   * @returns {Joi.ObjectSchema} Схема валидации
   * @private
   */
  _createSchema() {
    return Joi.object({
      bot: Joi.object({
        username: Joi.string().min(3).max(16).required(),
        host: Joi.string().hostname().required(),
        port: Joi.number().port().required(),
        auth: Joi.string().valid('microsoft', 'mojang').optional().default('microsoft'),
        version: Joi.string().optional().default('1.20.4')
      }).required(),
      logger: Joi.object({
        level: Joi.string().valid('debug', 'info', 'warning', 'error', 'fatal').optional().default('info'),
        saveToFile: Joi.boolean().optional().default(true)
      }).optional(),
      memory: Joi.object({
        storagePath: Joi.string().optional().default('./memory'),
        autoSave: Joi.boolean().optional().default(true),
        saveInterval: Joi.number().min(1000).optional().default(60000)
      }).optional(),
      farming: Joi.object({
        enabled: Joi.boolean().optional().default(true),
        cropTypes: Joi.array().items(Joi.string()).optional().default(['wheat', 'carrot', 'potato']),
        replantImmediately: Joi.boolean().optional().default(true)
      }).optional(),
      combat: Joi.object({
        enabled: Joi.boolean().optional().default(true),
        fleeFromHostile: Joi.boolean().optional().default(true),
        attackDistance: Joi.number().min(1).optional().default(4)
      }).optional(),
      humanity: Joi.object({
        enabled: Joi.boolean().optional().default(true),
        randomDelayMin: Joi.number().min(0).optional().default(100),
        randomDelayMax: Joi.number().min(0).optional().default(500),
        lookAroundChance: Joi.number().min(0).max(1).optional().default(0.1)
      }).optional(),
      navigation: Joi.object({
        maxPathLength: Joi.number().min(1).optional().default(100),
        timeout: Joi.number().min(1000).optional().default(30000)
      }).optional()
    });
  }

  /**
   * Загружает конфигурацию из файла
   * @returns {Object} Конфигурационный объект
   * @throws {Error} Если файл не найден или конфигурация невалидна
   */
  load() {
    if (!fs.existsSync(this.configPath)) {
      throw new Error(`Configuration file not found: ${this.configPath}`);
    }

    const rawData = fs.readFileSync(this.configPath, 'utf8');
    const parsedConfig = JSON.parse(rawData);

    // Merge with environment variables
    const mergedConfig = this._mergeWithEnv(parsedConfig);

    // Validate
    const { error, value } = this.schema.validate(mergedConfig, { abortEarly: false });
    if (error) {
      throw new Error(`Configuration validation failed: ${error.details.map(d => d.message).join(', ')}`);
    }

    this.config = value;
    return this.config;
  }

  /**
   * Объединяет конфигурацию с переменными окружения
   * @param {Object} config - Базовая конфигурация
   * @returns {Object} Объединённая конфигурация
   * @private
   */
  _mergeWithEnv(config) {
    const merged = { ...config };

    if (process.env.BOT_USERNAME) {
      merged.bot = { ...merged.bot, username: process.env.BOT_USERNAME };
    }
    if (process.env.BOT_HOST) {
      merged.bot = { ...merged.bot, host: process.env.BOT_HOST };
    }
    if (process.env.BOT_PORT) {
      merged.bot = { ...merged.bot, port: parseInt(process.env.BOT_PORT, 10) };
    }
    if (process.env.BOT_VERSION) {
      merged.bot = { ...merged.bot, version: process.env.BOT_VERSION };
    }

    return merged;
  }

  /**
   * Получает значение по пути
   * @param {string} key - Ключ в формате "section.key"
   * @param {*} [defaultValue] - Значение по умолчанию
   * @returns {*} Значение конфигурации
   */
  get(key, defaultValue) {
    if (!this.config) {
      throw new Error('Configuration not loaded. Call load() first.');
    }

    const keys = key.split('.');
    let value = this.config;

    for (const k of keys) {
      if (value && typeof value === 'object' && k in value) {
        value = value[k];
      } else {
        return defaultValue;
      }
    }

    return value;
  }

  /**
   * Получает всю конфигурацию
   * @returns {Object} Конфигурационный объект
   */
  getAll() {
    if (!this.config) {
      throw new Error('Configuration not loaded. Call load() first.');
    }
    return { ...this.config };
  }

  /**
   * Горячая перезагрузка конфигурации
   * @returns {Object} Новая конфигурация
   */
  reload() {
    this.config = null;
    return this.load();
  }
}

module.exports = ConfigLoader;
