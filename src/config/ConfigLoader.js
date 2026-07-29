/**
 * @file ConfigLoader.js
 * @description Загрузчик конфигурации с интеграцией Joi-валидатора и dotenv
 */

import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { ConfigValidator } from './ConfigValidator.js';

dotenv.config();

export class ConfigLoader {
  /**
   * @param {string} [configPath]
   */
  constructor(configPath = './config/settings.json') {
    this.configPath = path.resolve(process.cwd(), configPath);
    this.validator = new ConfigValidator();
    /** @type {any} */
    this.config = null;
  }

  /**
   * Загружает конфигурацию из файла и переменных окружения
   * @returns {Record<string, any>}
   */
  load() {
    /** @type {Record<string, any>} */
    let fileConfig = {};

    if (fs.existsSync(this.configPath)) {
      try {
        const rawData = fs.readFileSync(this.configPath, 'utf8');
        fileConfig = JSON.parse(rawData);
      } catch (err) {
        // Ошибка чтения игнорируется в пользу значений по умолчанию/env
      }
    }

    const envConfig = {
      bot: {
        username: process.env.BOT_USERNAME || fileConfig.bot?.username || 'DigitalFarmer',
        host: process.env.BOT_HOST || fileConfig.bot?.host || 'localhost',
        port: process.env.BOT_PORT ? parseInt(process.env.BOT_PORT, 10) : (fileConfig.bot?.port || 25565),
        auth: process.env.BOT_AUTH || fileConfig.bot?.auth || 'offline',
        version: process.env.BOT_VERSION || fileConfig.bot?.version || false
      },
      logger: fileConfig.logger || {},
      memory: fileConfig.memory || {},
      humanity: fileConfig.humanity || {}
    };

    this.config = this.validator.validate(envConfig);
    return this.config;
  }

  /**
   * Получает всю загруженную конфигурацию
   * @returns {Record<string, any>}
   */
  getAll() {
    if (!this.config) {
      return this.load();
    }
    return this.config;
  }
}



