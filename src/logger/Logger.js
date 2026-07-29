/**
 * @file Logger.js
 * @description Логгер на базе Winston с 5 уровнями: DEBUG, INFO, WARN, ERROR, FATAL
 */

import winston from 'winston';
import path from 'path';

/**
 * @typedef {Object} LoggerConfig
 * @property {string} [level]
 * @property {string} [logDir]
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

export class Logger {
  /**
   * @param {LoggerConfig} [config]
   */
  constructor(config = {}) {
    const logLevel = config.level || 'info';
    const logDir = config.logDir || path.join(process.cwd(), 'logs');

    this.logger = winston.createLogger({
      levels: customLevels.levels,
      level: logLevel,
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        winston.format.printf(({ timestamp, level, message, stack, module, ...meta }) => {
          const mod = module ? `[${module}] ` : '';
          let msg = `${timestamp} [${level.toUpperCase()}] ${mod}${message}`;
          if (Object.keys(meta).length > 0) {
            msg += ` ${JSON.stringify(meta)}`;
          }
          if (stack) {
            msg += `\n${stack}`;
          }
          return msg;
        })
      ),
      transports: [
        new winston.transports.Console({
          format: winston.format.combine(
            winston.format.colorize(),
            winston.format.printf(({ timestamp, level, message, module }) => {
              const mod = module ? `[${module}] ` : '';
              return `${timestamp} ${level}: ${mod}${message}`;
            })
          )
        }),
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
      ]
    });
  }

  /**
   * @param {string} message 
   * @param {Record<string, any>} [meta] 
   */
  debug(message, meta) {
    this.logger.debug(message, meta);
  }

  /**
   * @param {string} message 
   * @param {Record<string, any>} [meta] 
   */
  info(message, meta) {
    this.logger.info(message, meta);
  }

  /**
   * @param {string} message 
   * @param {Record<string, any>} [meta] 
   */
  warn(message, meta) {
    this.logger.warn(message, meta);
  }

  /**
   * @param {string} message 
   * @param {Record<string, any>} [meta] 
   */
  error(message, meta) {
    this.logger.error(message, meta);
  }

  /**
   * @param {string} message 
   * @param {Record<string, any>} [meta] 
   */
  fatal(message, meta) {
    this.logger.log('fatal', message, meta);
  }

  /**
   * @param {string} moduleName
   * @returns {Logger}
   */
  child(moduleName) {
    const childLogger = this.logger.child({ module: moduleName });
    const instance = new Logger();
    instance.logger = childLogger;
    return instance;
  }
}


