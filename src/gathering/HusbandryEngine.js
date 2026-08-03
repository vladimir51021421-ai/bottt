/**
 * @file HusbandryEngine.js
 * @description Движок животноводства (разведение, стрижка, доение, сбор яиц, рыбалка)
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../actions/ActuatorManager.js').ActuatorManager} ActuatorManager
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class HusbandryEngine {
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
   * Разведение пары животных
   * @param {string} animalType 
   * @param {string} foodName 
   */
  async breedAnimals(animalType, foodName) {
    if (!this.bot) return;

    const animals = Object.values(this.bot.entities).filter(e => {
      if (!e || !e.position) return false;
      return e.name === animalType && this.bot.entity.position.distanceTo(e.position) <= 16;
    });

    if (animals.length < 2) return;

    const foodItem = this.bot.inventory.items().find(i => i.name === foodName);
    if (!foodItem) return;

    await this.actuator.equip(foodItem, 'hand');

    for (let i = 0; i < 2; i++) {
      await this.navigation.goTo(animals[i].position);
      await this.bot.activateEntity(animals[i]);
    }
  }

  /**
   * Стрижка овцы
   * @param {import('prismarine-entity').Entity} sheep 
   */
  async shearSheep(sheep) {
    if (!this.bot || !sheep) return;
    const shears = this.bot.inventory.items().find(i => i.name === 'shears');
    if (!shears) return;

    await this.navigation.goTo(sheep.position);
    await this.actuator.equip(shears, 'hand');
    await this.bot.activateEntity(sheep);
  }

  /**
   * Рыбалка
   */
  async fish() {
    if (!this.bot) return;
    const rod = this.bot.inventory.items().find(i => i.name === 'fishing_rod');
    if (!rod) return;

    await this.actuator.equip(rod, 'hand');
    await this.bot.activateItem();
  }
}
