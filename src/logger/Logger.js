/**
 * @file Logger.js
 * @description Логгер на базе Winston с 5 уровнями: DEBUG, INFO, WARN, ERROR, FATAL
 * Исправлена утечка памяти при создании child-логгеров
 */

import winston from 'winston';
import path from 'path';
import fs from 'fs';

/**
 * @typedef {Object} LoggerConfig
 * @property {string} [level]
 * @property {string} [logDir]
 * @property {boolean} [saveToFile]
 */

const customLevels = {
  levels: {
    fatal: 0,
    error: 1,
    warn: 2,
    info: 3,
    debug: 4
  },
  colors: {
    fatal: 'red bold',
    error: 'red',
    warn: 'yellow',
    info: 'green',
    debug: 'blue'
  }
};

winston.addColors(customLevels.colors);

/**
 * Безопасная сериализация мета-данных
 * @param {any} obj
 * @returns {string}
 */
function safeStringify(obj) {
  try {
    const seen = new WeakSet();
    return JSON.stringify(obj, (key, value) => {
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[Circular]';
        seen.add(value);
      }
      if (typeof value === 'bigint') return value.toString();
      return value;
    });
  } catch {
    return '[Unserializable meta]';
  }
}

export class Logger {
  /**
   * @param {LoggerConfig} [config]
   */
  constructor(config = {}) {
    const logLevel = config.level || 'info';
    const logDir = config.logDir || path.join(process.cwd(), 'logs');
    const saveToFile = config.saveToFile !== false;

    // Создаём директорию логов
    if (saveToFile && !fs.existsSync(logDir)) {
      fs.mkdirSync(logDir, { recursive: true });
    }

    /** @type {winston.transport[]} */
    const transports = [
      new winston.transports.Console({
        format: winston.format.combine(
          winston.format.colorize(),
          winston.format.printf(({ timestamp, level, message, module }) => {
            const mod = module ? `[${module}] ` : '';
            return `${timestamp} ${level}: ${mod}${message}`;
          })
        )
      })
    ];

    if (saveToFile) {
      transports.push(
        new winston.transports.File({
          filename: path.join(logDir, 'error.log'),
          level: 'error',
          maxsize: 5242880,
          maxFiles: 5
        }),
        new winston.transports.File({
          filename: path.join(logDir, 'combined.log'),
          maxsize: 5242880,
          maxFiles: 5
        })
      );
    }

    this._winston = winston.createLogger({
      levels: customLevels.levels,
      level: logLevel,
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        winston.format.printf(({ timestamp, level, message, stack, module, ...meta }) => {
          const mod = module ? `[${module}] ` : '';
          let msg = `${timestamp} [${level.toUpperCase()}] ${mod}${message}`;
          if (Object.keys(meta).length > 0) {
            msg += ` ${safeStringify(meta)}`;
          }
          if (stack) {
            msg += `\n${stack}`;
          }
          return msg;
        })
      ),
      transports
    });

    this._moduleName = null;
  }

  /**
   * @param {string} message
   * @param {Record<string, any>} [meta]
   */
  debug(message, meta) {
    this._winston.debug(message, meta);
  }

  /**
   * @param {string} message
   * @param {Record<string, any>} [meta]
   */
  info(message, meta) {
    this._winston.info(message, meta);
  }

  /**
   * @param {string} message
   * @param {Record<string, any>} [meta]
   */
  warn(message, meta) {
    this._winston.warn(message, meta);
  }

  /**
   * @param {string} message
   * @param {Record<string, any>} [meta]
   */
  error(message, meta) {
    this._winston.error(message, meta);
  }

  /**
   * @param {string} message
   * @param {Record<string, any>} [meta]
   */
  fatal(message, meta) {
    this._winston.log('fatal', message, meta);
  }

  /**
   * Создаёт child-логгер БЕЗ утечки памяти
   * Использует shared winston instance с добавлением module label
   * @param {string} moduleName
   * @returns {Logger}
   */
  child(moduleName) {
    // Создаём лёгкий wrapper без нового winston instance
    const childLogger = Object.create(Logger.prototype);
    childLogger._winston = this._winston.child({ module: moduleName });
    childLogger._moduleName = moduleName;
    return childLogger;
  }

  /**
   * Закрытие логгера (flush всех транспортов)
   * @returns {Promise<void>}
   */
  async close() {
    return new Promise((resolve) => {
      this._winston.end(() => resolve());
    });
  }
}
