/**
 * @file MobFarmMode.js
 * @description Режим авто-фермы мобов на фиксированной позиции
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('./CombatEngine.js').CombatEngine} CombatEngine
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class MobFarmMode {
  /**
   * @param {Bot} bot 
   * @param {CombatEngine} combatEngine 
   * @param {PathfinderAdapter} navigation 
   * @param {Logger} [logger] 
   */
  constructor(bot, combatEngine, navigation, logger = undefined) {
    this.bot = bot;
    this.combatEngine = combatEngine;
    this.navigation = navigation;
    this.logger = logger;
    this.active = false;
    this.targetPos = null;
    this.targetItem = null;
    this.targetCount = 0;
  }

  /**
   * Запуск режима фарма мобов на точке
   * @param {{ x: number, y: number, z: number }} pos 
   * @param {string} [item] 
   * @param {number} [count=0] 
   */
  async start(pos, item = undefined, count = 0) {
    this.targetPos = pos;
    this.targetItem = item || null;
    this.targetCount = count;
    this.active = true;

    if (this.logger) {
      this.logger.info(`Started MobFarmMode at pos (${pos.x}, ${pos.y}, ${pos.z})`);
    }

    await this.navigation.goTo(pos);
    this._runLoop();
  }

  /**
   * Остановка режима
   */
  stop() {
    this.active = false;
    if (this.logger) {
      this.logger.info('Stopped MobFarmMode.');
    }
  }

  /**
   * Цикл фарма
   * @private
   */
  async _runLoop() {
    while (this.active && this.bot) {
      try {
        // Проверка условия остановки по количеству лута
        if (this.targetItem && this.targetCount > 0) {
          const currentCount = this.bot.inventory.items()
            .filter(i => i.name === this.targetItem)
            .reduce((acc, i) => acc + i.count, 0);

          if (currentCount >= this.targetCount) {
            if (this.logger) {
              this.logger.info(`MobFarmMode reached target limit: ${currentCount}/${this.targetCount} ${this.targetItem}`);
            }
            this.stop();
            break;
          }
        }

        // Найти моба в радиусе 3.5 блоков
        const myPos = this.bot.entity.position;
        const target = Object.values(this.bot.entities).find(e => {
          if (!e || e === this.bot.entity || !e.position) return false;
          if (e.type !== 'mob' && e.type !== 'hostile') return false;
          return myPos.distanceTo(e.position) <= 3.8;
        });

        if (target) {
          await this.combatEngine.attack(target);
        } else {
          await new Promise(r => setTimeout(r, 500));
        }
      } catch (err) {
        await new Promise(r => setTimeout(r, 1000));
      }
    }
  }
}
