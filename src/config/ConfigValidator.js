/**
 * @file ConfigValidator.js
 * @description Валидатор конфигурации на базе Joi
 */

import Joi from 'joi';
import { MINECRAFT_VERSION, CROP_CONFIG } from './constants.js';

export class ConfigValidator {
  constructor() {
    this.schema = Joi.object({
      bot: Joi.object({
        username: Joi.string().min(3).max(16).default('DigitalFarmer'),
        host: Joi.string().default('localhost'),
        port: Joi.number().port().default(25565),
        auth: Joi.string().valid('microsoft', 'mojang', 'offline').default('offline'),
        version: Joi.alternatives().try(Joi.string(), Joi.boolean()).default(false)
      }).required(),
      logger: Joi.object({
        level: Joi.string().valid('debug', 'info', 'warn', 'error', 'fatal').default('info'),
        saveToFile: Joi.boolean().default(true)
      }).default(),
      memory: Joi.object({
        dataPath: Joi.string().default('./data'),
        storagePath: Joi.string().default('./memory'),
        autoSave: Joi.boolean().default(true),
        saveInterval: Joi.number().min(1000).default(60000),
        autoSaveIntervalMs: Joi.number().min(1000).default(60000)
      }).default(),
      farming: Joi.object({
        searchRadius: Joi.number().default(CROP_CONFIG.SEARCH_RADIUS)
      }).default(),
      humanity: Joi.object({
        enabled: Joi.boolean().default(true),
        minDelayMs: Joi.number().min(0).default(50),
        maxDelayMs: Joi.number().min(0).default(300),
        randomDelayMin: Joi.number().min(0).default(100),
        randomDelayMax: Joi.number().min(0).default(500),
        lookAroundChance: Joi.number().min(0).max(1).default(0.1)
      }).default()
    }).unknown(true);
  }

  /**
   * Валидирует и возвращает нормализованную конфигурацию
   * @param {Record<string, any>} config 
   * @returns {Record<string, any>}
   */
  validate(config) {
    const { error, value } = this.schema.validate(config, { abortEarly: false });
    if (error) {
      throw new Error(`Config validation error: ${error.details.map(d => d.message).join(', ')}`);
    }
    return value;
  }
}


