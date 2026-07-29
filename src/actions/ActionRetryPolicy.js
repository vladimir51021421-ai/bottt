/**
 * @file ActionRetryPolicy.js
 * @description Политика повтора операций при сбоях с экспоненциальной задержкой
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ActionRetryPolicy {
  /**
   * @param {number} [maxAttempts=3] 
   * @param {number} [baseDelayMs=500] 
   * @param {Logger} [logger] 
   */
  constructor(maxAttempts = 3, baseDelayMs = 500, logger = undefined) {
    this.maxAttempts = maxAttempts;
    this.baseDelayMs = baseDelayMs;
    this.logger = logger;
  }

  /**
   * Выполняет действие с повтором при ошибках
   * @template T
   * @param {() => Promise<T>} fn 
   * @param {string} [actionName='action'] 
   * @returns {Promise<T>}
   */
  async execute(fn, actionName = 'action') {
    let attempt = 0;
    while (attempt < this.maxAttempts) {
      attempt++;
      try {
        return await fn();
      } catch (err) {
        const error = /** @type {Error} */ (err);
        if (attempt >= this.maxAttempts) {
          if (this.logger) {
            this.logger.error(`Action [${actionName}] failed permanently after ${attempt} attempts`, { error: error.message });
          }
          throw error;
        }

        const delay = this.baseDelayMs * Math.pow(2, attempt - 1);
        if (this.logger) {
          this.logger.warn(`Action [${actionName}] attempt ${attempt} failed (${error.message}). Retrying in ${delay}ms...`);
        }
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
    throw new Error(`Action [${actionName}] failed`);
  }
}
