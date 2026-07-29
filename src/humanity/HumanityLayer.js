/**
 * @file HumanityLayer.js
 * @description Модуль имитации человеческого поведения (микрозадержки, плавный поворот головы)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('vec3').Vec3} Vec3
 * @typedef {Object} HumanityConfig
 * @property {boolean} [enabled=true]
 * @property {number} [minDelayMs=50]
 * @property {number} [maxDelayMs=300]
 */

export class HumanityLayer {
  /**
   * @param {Bot} bot 
   * @param {HumanityConfig} [config] 
   */
  constructor(bot, config = {}) {
    this.bot = bot;
    this.enabled = config.enabled ?? true;
    this.minDelayMs = config.minDelayMs ?? 50;
    this.maxDelayMs = config.maxDelayMs ?? 300;
  }

  /**
   * Применяет случайную имитационную задержку
   */
  async applyHumanDelay() {
    if (!this.enabled) return;
    const delay = Math.floor(Math.random() * (this.maxDelayMs - this.minDelayMs + 1)) + this.minDelayMs;
    await new Promise(resolve => setTimeout(resolve, delay));
  }

  /**
   * Плавный поворот взгляда
   * @param {Vec3} target 
   */
  async lookAtSmoothly(target) {
    if (!this.bot) return;
    await this.bot.lookAt(target, true);
  }
}
