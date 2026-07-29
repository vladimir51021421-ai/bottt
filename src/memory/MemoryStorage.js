/**
 * @file MemoryStorage.js
 * @description Слой долгосрочного хранения данных состояния бота в формате JSON
 */

import fs from 'fs';
import path from 'path';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class MemoryStorage {
  /**
   * @param {string} [storageDir='./data'] 
   * @param {Logger} [logger] 
   */
  constructor(storageDir = './data', logger = undefined) {
    this.storageDir = path.resolve(process.cwd(), storageDir);
    this.logger = logger;
    this._ensureDir();
  }

  /**
   * @private
   */
  _ensureDir() {
    if (!fs.existsSync(this.storageDir)) {
      fs.mkdirSync(this.storageDir, { recursive: true });
    }
  }

  /**
   * Сохранить объект по ключу в файл JSON
   * @param {string} key 
   * @param {any} data 
   */
  save(key, data) {
    const filePath = path.join(this.storageDir, `${key}.json`);
    try {
      fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
      if (this.logger) {
        this.logger.debug(`MemoryStorage: Saved [${key}]`);
      }
    } catch (err) {
      const error = /** @type {Error} */ (err);
      if (this.logger) {
        this.logger.error(`MemoryStorage: Failed to save [${key}]`, { error: error.message });
      }
    }
  }

  /**
   * Загрузить объект по ключу
   * @param {string} key 
   * @param {any} [defaultValue=null] 
   * @returns {any}
   */
  load(key, defaultValue = null) {
    const filePath = path.join(this.storageDir, `${key}.json`);
    if (!fs.existsSync(filePath)) return defaultValue;

    try {
      const raw = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(raw);
    } catch (err) {
      const error = /** @type {Error} */ (err);
      if (this.logger) {
        this.logger.error(`MemoryStorage: Failed to load [${key}]`, { error: error.message });
      }
      return defaultValue;
    }
  }
}
