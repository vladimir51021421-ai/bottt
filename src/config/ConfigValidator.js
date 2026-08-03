/**
 * @file ConfigValidator.js
 * @description Валидатор конфигурации на базе Joi с расширенными схемами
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
        saveToFile: Joi.boolean().default(true),
        logDir: Joi.string().default('./logs')
      }).default(),
      
      memory: Joi.object({
        dataPath: Joi.string().default('./data'),
        storagePath: Joi.string().default('./memory'),
        autoSave: Joi.boolean().default(true),
        saveInterval: Joi.number().min(1000).default(60000),
        autoSaveIntervalMs: Joi.number().min(1000).default(60000)
      }).default(),
      
      farming: Joi.object({
        enabled: Joi.boolean().default(true),
        searchRadius: Joi.number().min(8).max(64).default(CROP_CONFIG.SEARCH_RADIUS),
        maxCropsPerBatch: Joi.number().min(1).max(100).default(20),
        autoReplant: Joi.boolean().default(true),
        autoBoneMeal: Joi.boolean().default(false),
        cropTypes: Joi.array().items(Joi.string()).default(['wheat', 'carrots', 'potatoes', 'beetroots']),
        replantImmediately: Joi.boolean().default(true)
      }).default(),
      
      humanity: Joi.object({
        enabled: Joi.boolean().default(true),
        minDelayMs: Joi.number().min(0).default(50),
        maxDelayMs: Joi.number().min(0).default(300),
        randomDelayMin: Joi.number().min(0).default(100),
        randomDelayMax: Joi.number().min(0).default(500),
        lookAroundChance: Joi.number().min(0).max(1).default(0.1)
      }).default(),
      
      survival: Joi.object({
        foodThreshold: Joi.number().min(1).max(20).default(14),
        sleepAtNight: Joi.boolean().default(true),
        activeAtNight: Joi.boolean().default(false),
        autoEat: Joi.boolean().default(true),
        autoFlee: Joi.boolean().default(true)
      }).default(),
      
      combat: Joi.object({
        enabled: Joi.boolean().default(true),
        allowPvP: Joi.boolean().default(false),
        autoFlee: Joi.boolean().default(true),
        fleeHealthThreshold: Joi.number().min(1).max(20).default(6),
        attackRange: Joi.number().min(1).max(10).default(4),
        fleeFromHostile: Joi.boolean().default(true),
        attackDistance: Joi.number().min(1).max(10).default(4)
      }).default(),
      
      dashboard: Joi.object({
        enabled: Joi.boolean().default(true),
        port: Joi.number().port().default(3001),
        host: Joi.string().default('localhost')
      }).default(),
      
      llm: Joi.object({
        provider: Joi.string().valid('openai', 'anthropic', 'lmstudio', 'ollama').default('lmstudio'),
        baseUrl: Joi.string().uri().optional(),
        model: Joi.string().optional(),
        apiKey: Joi.string().optional(),
        timeoutMs: Joi.number().min(1000).default(30000),
        maxTokens: Joi.number().min(10).max(4096).default(500),
        temperature: Joi.number().min(0).max(2).default(0.7)
      }).default(),
      
      health: Joi.object({
        maxInactivityMs: Joi.number().min(30000).default(120000),
        checkIntervalMs: Joi.number().min(1000).default(10000),
        idleThresholdMs: Joi.number().min(10000).default(60000)
      }).default(),
      
      security: Joi.object({
        masterUser: Joi.string().optional(),
        denyByDefault: Joi.boolean().default(true),
        commandCooldownMs: Joi.number().min(500).default(3000),
        maxCommandsPerMinute: Joi.number().min(1).default(20)
      }).default()
      
    }).unknown(true);
  }

  /**
   * Валидирует и возвращает нормализованную конфигурацию
   * @param {Record<string, any>} config 
   * @returns {Record<string, any>}
   */
  validate(config) {
    const { error, value } = this.schema.validate(config, { 
      abortEarly: false,
      stripUnknown: false
    });
    
    if (error) {
      const details = error.details.map(d => `${d.path.join('.')}: ${d.message}`).join('; ');
      throw new Error(`Config validation error: ${details}`);
    }
    
    return value;
  }
}
