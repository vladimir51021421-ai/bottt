/**
 * Logger - Единая система логирования для Digital Farmer
 * @module logger/Logger
 */

const winston = require('winston');
const path = require('path');

class Logger {
  /**
   * Создаёт экземпляр Logger
   * @param {Object} config - Конфигурация логгера
   */
  constructor(config = {}) {
    const logLevel = config.level || 'info';
    const logDir = config.logDir || path.join(process.cwd(), 'logs');

    this.logger = winston.createLogger({
      level: logLevel,
      format: winston.format.combine(
        winston.format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        winston.format.errors({ stack: true }),
        winston.format.printf(({ timestamp, level, message, stack, ...meta }) => {
          let msg = `${timestamp} [${level.toUpperCase()}] ${message}`;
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
            winston.format.simple()
          )
        }),
        new winston.transports.File({
          filename: path.join(logDir, 'error.log'),
          level: 'error',
          maxsize: 5242880, // 5MB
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
   * Логирование уровня DEBUG
   * @param {string} message - Сообщение
   * @param {Object} [meta] - Дополнительные данные
   */
  debug(message, meta) {
    this.logger.debug(message, meta);
  }

  /**
   * Логирование уровня INFO
   * @param {string} message - Сообщение
   * @param {Object} [meta] - Дополнительные данные
   */
  info(message, meta) {
    this.logger.info(message, meta);
  }

  /**
   * Логирование уровня WARNING
   * @param {string} message - Сообщение
   * @param {Object} [meta] - Дополнительные данные
   */
  warning(message, meta) {
    this.logger.warn(message, meta);
  }

  /**
   * Логирование уровня ERROR
   * @param {string} message - Сообщение
   * @param {Object} [meta] - Дополнительные данные
   */
  error(message, meta) {
    this.logger.error(message, meta);
  }

  /**
   * Логирование уровня FATAL
   * @param {string} message - Сообщение
   * @param {Object} [meta] - Дополнительные данные
   */
  fatal(message, meta) {
    this.logger.log('fatal', message, meta);
  }

  /**
   * Создает дочерний логгер с меткой
   * @param {string} label - Метка для логгера
   * @returns {Logger} Новый экземпляр Logger
   */
  child(label) {
    const childLogger = this.logger.child({ label });
    const newLogger = new Logger({ level: this.logger.level });
    newLogger.logger = childLogger;
    return newLogger;
  }
}

module.exports = Logger;
