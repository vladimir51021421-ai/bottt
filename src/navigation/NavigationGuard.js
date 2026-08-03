/**
 * @file NavigationGuard.js
 * @description Обёртка навигации с retry, fallback-копкой и защитой от застревания
 */

/**
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('vec3').Vec3} Vec3
 */

export class NavigationGuard {
  /**
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  /**
   * @param {PathfinderAdapter} navigation
   * @param {Logger} [logger]
   * @param {ActuatorManager} [actuator]
   * @param {EventBus} [eventBus]
   */
  constructor(navigation, logger = undefined, actuator = undefined, eventBus = undefined) {
    this.navigation = navigation;
    this.logger = logger;
    /** @type {ActuatorManager|undefined} */
    this.actuator = actuator;
    /** @type {EventBus|undefined} */
    this.eventBus = eventBus;
    this.maxRetries = 3;
    this.retryDelayMs = 2000;

    if (this.eventBus) {
      this.eventBus.onEvent('navigation.stuck', /** @param {any} payload */ async (payload) => {
        try {
          if (this.logger) this.logger.warn('NavigationGuard: received navigation.stuck, attempting local recovery');
          const pos = payload && payload.position;
          if (pos) {
            await this._attemptUnstuck(pos);
          }
        } catch (e) {
          const err = /** @type {any} */ (e);
          if (this.logger) this.logger.error(`NavigationGuard: unstuck handler failed: ${err?.message || err}`);
        }
      });
    }
  }

  /**
   * Навигация с retry и обработкой ошибок
   * @param {{ x: number, y: number, z: number }} pos 
   * @param {number} [range=1] 
   * @returns {Promise<boolean>}
   */
  async safeGoTo(pos, range = 1) {
    for (let attempt = 1; attempt <= this.maxRetries; attempt++) {
      try {
        await this.navigation.goTo(pos, range);
        return true;
        } catch (err) {
          const error = /** @type {any} */ (err);
          if (this.logger) {
            this.logger.warn(`NavigationGuard: Attempt ${attempt}/${this.maxRetries} failed to reach (${pos.x}, ${pos.y}, ${pos.z}): ${error?.message || error}`);
          }

        if (attempt < this.maxRetries) {
          // Сброс навигатора перед повторной попыткой
          this.navigation.stop();
          // Попытаться расчистить путь у цели
          try {
            await this._attemptClearAtTarget(pos);
          } catch (e) {
            const err = /** @type {any} */ (e);
            if (this.logger) this.logger.debug(`NavigationGuard: clear attempt failed: ${err?.message || err}`);
          }
          await new Promise(r => setTimeout(r, this.retryDelayMs));
        }
      }
    }

    if (this.logger) {
      this.logger.error(`NavigationGuard: All ${this.maxRetries} attempts failed for (${pos.x}, ${pos.y}, ${pos.z})`);
    }
    return false;
  }

  /**
   * Навигация с откатом на XZ-навигацию если 3D-путь не найден
   * @param {{ x: number, y: number, z: number }} pos 
   * @param {number} [range=1] 
   * @returns {Promise<boolean>}
   */
  async goToWithFallback(pos, range = 1) {
    const success = await this.safeGoTo(pos, range);
    if (success) return true;

    // Fallback: попробовать только XZ без привязки к Y
    try {
      if (this.logger) {
        this.logger.info(`NavigationGuard: Falling back to XZ navigation for (${pos.x}, ${pos.z})`);
      }
      await this.navigation.gotoXZ(pos.x, pos.z, range);
      return true;
    } catch {
      // final attempt: try to clear and retry safeGoTo once more
      try {
        await this._attemptClearAtTarget(pos);
        return await this.safeGoTo(pos, range);
      } catch {
        return false;
      }
    }
  }

  /** @private */
  /** @private */
  /** @private */
  /** @param {{x:number,y:number,z:number}} pos */
  async _attemptClearAtTarget(pos) {
    if (!this.actuator || !this.navigation || !this.navigation.bot) return;
    const bot = this.navigation.bot;
    const Vec3 = (await import('vec3')).default;
    // Ищем ближайший непустой блок в маленьком радиусе вокруг цели
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          const checkVec = /** @type {any} */ ({ x: pos.x + dx, y: pos.y + dy, z: pos.z + dz });
          const block = bot.blockAt(checkVec);
          if (block && block.name !== 'air') {
            if (this.logger) this.logger.info(`NavigationGuard: attempting to dig blocking block ${block.name} at ${JSON.stringify(checkVec)}`);
            await this.actuator.dig(block);
            return;
          }
        }
      }
    }
  }

  /** @private */
  /** @private */
  /** @private */
  /** @param {{x:number,y:number,z:number}|undefined} pos */
  async _attemptUnstuck(pos) {
    // Простая тактика: посмотреть в разные стороны и попробовать выкопать блок под ботом
    if (!this.actuator || !this.navigation || !this.navigation.bot) return;
    const bot = this.navigation.bot;
    try {
      // Попробовать выкопать блок под ботом
      const below = bot.blockAt(bot.entity.position.offset(0, -1, 0));
      if (below && below.name !== 'air') {
        if (this.logger) this.logger.info('NavigationGuard: digging block under bot to free it');
        await this.actuator.dig(below);
        return;
      }

      // Попробовать выкопать блок перед ботом
      const forward = bot.blockAt(bot.entity.position.offset(1, 0, 0));
      if (forward && forward.name !== 'air') {
        if (this.logger) this.logger.info('NavigationGuard: digging block in front of bot to free it');
        await this.actuator.dig(forward);
      }
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (this.logger) this.logger.warn(`NavigationGuard: unstuck attempt failed: ${err?.message || err}`);
    }
  }
}
