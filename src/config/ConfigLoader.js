/**
 * @file ConfigLoader.js
 * @description Загрузчик конфигурации с Deep Merge и Joi-валидацией
 * Гарантирует, что секции конфигурации не теряются при слиянии
 */

import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { ConfigValidator } from './ConfigValidator.js';

dotenv.config();

/**
 * Глубокое слияние объектов (Deep Merge)
 * @param {Object} target
 * @param {Object} source
 * @returns {Object}
 */
function deepMerge(target, source) {
  const result = { ...target };
  
  for (const key of Object.keys(source)) {
    const sourceValue = source[key];
    const targetValue = result[key];
    
    if (sourceValue !== null && typeof sourceValue === 'object' && !Array.isArray(sourceValue)) {
      if (targetValue !== null && typeof targetValue === 'object' && !Array.isArray(targetValue)) {
        result[key] = deepMerge(targetValue, sourceValue);
      } else {
        result[key] = { ...sourceValue };
      }
    } else if (sourceValue !== undefined) {
      result[key] = sourceValue;
    }
  }
  
  return result;
}

/**
 * Конфигурация по умолчанию
 */
const DEFAULT_CONFIG = Object.freeze({
  bot: {
    username: 'DigitalFarmer',
    host: 'localhost',
    port: 25565,
    auth: 'offline',
    version: false
  },
  logger: {
    level: 'info',
    saveToFile: true
  },
  memory: {
    dataPath: './data',
    autoSave: true,
    saveInterval: 60000
  },
  farming: {
    searchRadius: 32,
    maxCropsPerBatch: 20
  },
  humanity: {
    enabled: true,
    minDelayMs: 50,
    maxDelayMs: 300,
    randomDelayMin: 100,
    randomDelayMax: 500,
    lookAroundChance: 0.1
  },
  survival: {
    foodThreshold: 14,
    sleepAtNight: true,
    activeAtNight: false
  },
  combat: {
    allowPvP: false,
    autoFlee: true,
    fleeHealthThreshold: 6
  },
  dashboard: {
    enabled: true,
    port: 3001
  },
  llm: {
    provider: 'lmstudio',
    timeoutMs: 30000,
    maxTokens: 500,
    temperature: 0.7
  },
  health: {
    maxInactivityMs: 120000,
    checkIntervalMs: 10000,
    idleThresholdMs: 60000
  },
  security: {
    denyByDefault: true,
    commandCooldownMs: 3000,
    maxCommandsPerMinute: 20
  }
});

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
    // 1. Загружаем файл конфигурации
    const fileConfig = this._loadFileConfig();
    
    // 2. Загружаем env-конфигурацию
    const envConfig = this._loadEnvConfig();
    
    // 3. Deep Merge: DEFAULT <- FILE <- ENV
    let merged = deepMerge(DEFAULT_CONFIG, fileConfig);
    merged = deepMerge(merged, envConfig);
    
    // 4. Валидация
    this.config = this.validator.validate(merged);
    
    return this.config;
  }

  /**
   * Загрузка из файла
   * @returns {Record<string, any>}
   * @private
   */
  _loadFileConfig() {
    if (!fs.existsSync(this.configPath)) {
      return {};
    }

    try {
      const rawData = fs.readFileSync(this.configPath, 'utf8');
      return JSON.parse(rawData);
    } catch (err) {
      console.warn(`[ConfigLoader] Failed to parse config file: ${err.message}`);
      return {};
    }
  }

  /**
   * Загрузка из переменных окружения
   * @returns {Record<string, any>}
   * @private
   */
  _loadEnvConfig() {
    const env = {};

    // Bot settings
    if (process.env.BOT_USERNAME || process.env.BOT_HOST || process.env.BOT_PORT) {
      env.bot = {};
      if (process.env.BOT_USERNAME) env.bot.username = process.env.BOT_USERNAME;
      if (process.env.BOT_HOST) env.bot.host = process.env.BOT_HOST;
      if (process.env.BOT_PORT) env.bot.port = parseInt(process.env.BOT_PORT, 10);
      if (process.env.BOT_AUTH) env.bot.auth = process.env.BOT_AUTH;
      if (process.env.BOT_VERSION) env.bot.version = process.env.BOT_VERSION;
    }

    // Logger settings
    if (process.env.LOG_LEVEL) {
      env.logger = { level: process.env.LOG_LEVEL };
    }

    // Dashboard settings
    if (process.env.DASHBOARD_PORT) {
      env.dashboard = { port: parseInt(process.env.DASHBOARD_PORT, 10) };
    }

    // LLM settings
    if (process.env.LM_STUDIO_URL || process.env.OPENAI_API_KEY) {
      env.llm = {};
      if (process.env.LM_STUDIO_URL) env.llm.baseUrl = process.env.LM_STUDIO_URL;
      if (process.env.LLM_PROVIDER) env.llm.provider = process.env.LLM_PROVIDER;
    }

    // Security settings
    if (process.env.BOT_MASTER_USER) {
      env.security = { masterUser: process.env.BOT_MASTER_USER };
    }

    return env;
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

  /**
   * Получает секцию конфигурации
   * @param {string} section
   * @returns {Record<string, any> | undefined}
   */
  getSection(section) {
    return this.getAll()[section];
  }
}
