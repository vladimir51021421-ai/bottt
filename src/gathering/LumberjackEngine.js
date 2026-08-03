/**
 * @file LumberjackEngine.js
 * @description Движок лесозаготовки (flood fill детекция кроны/ствола, вырубка, авто-посадка саженцев)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class LumberjackEngine {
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
   * Поиск всех связанных бревен дерева от начального блока (Flood Fill BFS)
   * @param {import('prismarine-block').Block} startLog 
   * @returns {Array<import('prismarine-block').Block>}
   */
  findTree(startLog) {
    if (!this.bot || !startLog || !startLog.name.includes('_log')) return [];

    const queue = [startLog];
    const visited = new Set();
    const result = [];
    visited.add(`${startLog.position.x},${startLog.position.y},${startLog.position.z}`);

    while (queue.length > 0) {
      const current = queue.shift();
      if (!current) break;
      result.push(current);

      // Проверка 26 соседних блоков (3D)
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dz = -1; dz <= 1; dz++) {
            if (dx === 0 && dy === 0 && dz === 0) continue;
            const neighborPos = current.position.offset(dx, dy, dz);
            const key = `${neighborPos.x},${neighborPos.y},${neighborPos.z}`;

            if (!visited.has(key)) {
              visited.add(key);
              const neighbor = this.bot.blockAt(neighborPos);
              if (neighbor && neighbor.name && (neighbor.name.includes('_log') || neighbor.name.includes('_wood'))) {
                queue.push(neighbor);
              }
            }
          }
        }
      }
    }

    // Сортировка бревен снизу вверх (чтобы срубать снизу вверх или сверху вниз)
    return result.sort((a, b) => a.position.y - b.position.y);
  }

  /**
   * Полная вырубка дерева
   * @param {import('prismarine-block').Block} startLog 
   */
  async chopTree(startLog) {
    const logs = this.findTree(startLog);
    if (logs.length === 0) return;

    if (this.logger) {
      this.logger.info(`Chopping tree of ${logs.length} logs...`);
    }

    const groundPos = logs[0].position.clone();

    for (const log of logs) {
      if (!this.bot.blockAt(log.position) || this.bot.blockAt(log.position)?.name === 'air') continue;
      await this.navigation.goTo(log.position);
      await this.actuator.dig(log);
    }

    // Посадка саженца на месте вырубленного ствола
    await this.replantSapling(groundPos);
  }

  /**
   * Посадка саженца
   * @param {import('vec3').Vec3} position 
   */
  async replantSapling(position) {
    if (!this.bot) return;
    const saplingItem = this.bot.inventory.items().find(i => i.name.includes('_sapling'));
    if (!saplingItem) return;

    const dirtBelow = this.bot.blockAt(position.offset(0, -1, 0));
    if (dirtBelow && (dirtBelow.name === 'dirt' || dirtBelow.name === 'grass_block')) {
      await this.actuator.equip(saplingItem, 'hand');
      await this.actuator.placeBlock(dirtBelow, /** @type {any} */ ({ x: 0, y: 1, z: 0 }));
      if (this.logger) {
        this.logger.info(`Replanted sapling ${saplingItem.name} at ${position}`);
      }
    }
  }
}
