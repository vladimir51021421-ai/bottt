/**
 * @file EndPortalFinder.js
 * @description Поиск крепости (Stronghold) по Окам Края и активация портала
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class EndPortalFinder {
  /**
   * @param {Bot} bot 
   * @param {ActuatorManager} actuator 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, actuator, navigation, logger = undefined) {
    this.bot = bot;
    this.actuator = actuator;
    this.navigation = navigation;
    this.logger = logger;
  }

  /**
   * Триангуляция позиции крепости по брошенным Окам Края
   * @param {{ pos: { x: number, z: number }, angle: number }} throw1 
   * @param {{ pos: { x: number, z: number }, angle: number }} throw2 
   * @returns {{ x: number, z: number } | null}
   */
  triangulateStronghold(throw1, throw2) {
    const r1 = (throw1.angle * Math.PI) / 180;
    const r2 = (throw2.angle * Math.PI) / 180;

    const m1 = Math.tan(r1);
    const m2 = Math.tan(r2);

    if (Math.abs(m1 - m2) < 0.0001) return null; // Линии параллельны

    const x = (m1 * throw1.pos.x - m2 * throw2.pos.x + throw2.pos.z - throw1.pos.z) / (m1 - m2);
    const z = m1 * (x - throw1.pos.x) + throw1.pos.z;

    return { x: Math.round(x), z: Math.round(z) };
  }

  /**
   * Активация портала в Край (вставить Ока Края в рамки)
   */
  async activatePortal() {
    if (!this.bot) return;

    const emptyFrames = this.bot.findBlocks({
      matching: (/** @type {any} */ b) => b.name === 'end_portal_frame',
      maxDistance: 16,
      count: 12
    });

    if (emptyFrames.length === 0) return;

    const eyeItem = this.bot.inventory.items().find(i => i.name === 'ender_eye');
    if (!eyeItem) throw new Error('No ender_eye items in inventory');

    await this.actuator.equip(eyeItem, 'hand');

    for (const framePos of emptyFrames) {
      const block = this.bot.blockAt(framePos);
      if (block) {
        await this.actuator.placeBlock(block, /** @type {any} */ ({ x: 0, y: 1, z: 0 }));
      }
    }

    if (this.logger) {
      this.logger.info('EndPortalFinder: Activated End Portal!');
    }
  }
}
