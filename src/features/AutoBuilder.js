/**
 * @file AutoBuilder.js
 * @description Автоматическое строительство — дома, фермы, стены
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class AutoBuilder {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    
    this.isBuilding = false;
    this.currentBlueprint = null;
    this.buildQueue = [];
  }

  /**
   * Строит простой дом 5x5x4
   * @param {Object} [centerPos] — центр дома (по умолчанию позиция бота)
   * @returns {Promise<boolean>}
   */
  async buildSimpleHouse(centerPos = null) {
    if (this.isBuilding) {
      this.logger.warn('[AutoBuilder] Already building');
      return false;
    }
    
    const pos = centerPos || this.bot.entity?.position;
    if (!pos) return false;
    
    this.isBuilding = true;
    this.logger.info('[AutoBuilder] Building simple house...');
    this.eventBus.emitEvent('build:started', { type: 'house', position: pos });
    
    const cx = Math.floor(pos.x);
    const cy = Math.floor(pos.y);
    const cz = Math.floor(pos.z);
    
    // План дома: стены, пол, крыша, дверь, факелы
    const blueprint = this._generateHouseBlueprint(cx, cy, cz);
    
    try {
      await this._executeBlueprint(blueprint);
      this.logger.info('[AutoBuilder] House completed!');
      this.eventBus.emitEvent('build:completed', { type: 'house' });
      this.isBuilding = false;
      return true;
    } catch (err) {
      this.logger.error('[AutoBuilder] Build failed', { error: err.message });
      this.eventBus.emitEvent('build:failed', { error: err.message });
      this.isBuilding = false;
      return false;
    }
  }

  /**
   * Генерирует план дома
   * @param {number} cx 
   * @param {number} cy 
   * @param {number} cz 
   * @returns {Array}
   * @private
   */
  _generateHouseBlueprint(cx, cy, cz) {
    const blueprint = [];
    const size = 5;
    const height = 4;
    
    // Пол
    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) {
        blueprint.push({ x: cx + x - 2, y: cy - 1, z: cz + z - 2, block: 'oak_planks' });
      }
    }
    
    // Стены
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < size; x++) {
        for (let z = 0; z < size; z++) {
          // Только края (стены)
          if (x === 0 || x === size - 1 || z === 0 || z === size - 1) {
            // Дверь снизу спереди
            if (y < 2 && x === 2 && z === 0) continue;
            blueprint.push({ x: cx + x - 2, y: cy + y, z: cz + z - 2, block: 'oak_planks' });
          }
        }
      }
    }
    
    // Крыша
    for (let x = 0; x < size; x++) {
      for (let z = 0; z < size; z++) {
        blueprint.push({ x: cx + x - 2, y: cy + height, z: cz + z - 2, block: 'oak_planks' });
      }
    }
    
    // Факелы внутри
    blueprint.push({ x: cx, y: cy + 1, z: cz, block: 'torch' });
    
    return blueprint;
  }

  /**
   * Выполняет план строительства
   * @param {Array} blueprint 
   * @private
   */
  async _executeBlueprint(blueprint) {
    const pathfinderPkg = await import('mineflayer-pathfinder');
    const { goals } = pathfinderPkg.default || pathfinderPkg;
    
    for (const step of blueprint) {
      // Проверяем, есть ли блок в инвентаре
      const item = this.bot.inventory.items().find(i => i.name === step.block);
      if (!item) {
        this.logger.warn(`[AutoBuilder] Missing block: ${step.block}`);
        continue;
      }
      
      // Подходим к позиции
      const goal = new goals.GoalNear(step.x, step.y, step.z, 3);
      try {
        await this.bot.pathfinder.goto(goal);
      } catch (err) {
        this.logger.warn(`[AutoBuilder] Cannot reach ${step.x},${step.y},${step.z}`);
        continue;
      }
      
      // Экипируем блок
      await this.bot.equip(item, 'hand');
      
      // Находим блок под местом установки
      const referenceBlock = this.bot.blockAt({ x: step.x, y: step.y - 1, z: step.z });
      if (!referenceBlock) continue;
      
      // Ставим блок
      try {
        await this.bot.placeBlock(referenceBlock, { x: 0, y: 1, z: 0 });
        this.logger.info(`[AutoBuilder] Placed ${step.block} at ${step.x},${step.y},${step.z}`);
      } catch (err) {
        this.logger.warn(`[AutoBuilder] Failed to place block`, { error: err.message });
      }
      
      // Небольшая задержка между блоками
      await new Promise(r => setTimeout(r, 200));
    }
  }

  /**
   * Строит стену вокруг территории
   * @param {number} radius 
   * @param {string} blockType 
   * @returns {Promise<boolean>}
   */
  async buildWall(radius = 16, blockType = 'cobblestone') {
    if (this.isBuilding) return false;
    
    const pos = this.bot.entity?.position;
    if (!pos) return false;
    
    this.isBuilding = true;
    this.logger.info(`[AutoBuilder] Building wall (radius: ${radius})...`);
    
    const cx = Math.floor(pos.x);
    const cy = Math.floor(pos.y);
    const cz = Math.floor(pos.z);
    
    const blueprint = [];
    
    // Квадратная стена
    for (let x = -radius; x <= radius; x++) {
      for (let z = -radius; z <= radius; z++) {
        // Только края
        if (Math.abs(x) === radius || Math.abs(z) === radius) {
          // Высота стены — 3 блока
          for (let y = 0; y < 3; y++) {
            blueprint.push({ x: cx + x, y: cy + y, z: cz + z, block: blockType });
          }
        }
      }
    }
    
    try {
      await this._executeBlueprint(blueprint);
      this.logger.info('[AutoBuilder] Wall completed!');
      this.isBuilding = false;
      return true;
    } catch (err) {
      this.logger.error('[AutoBuilder] Wall build failed', { error: err.message });
      this.isBuilding = false;
      return false;
    }
  }

  /**
   * Строит ферму (пашня + вода)
   * @param {number} size 
   * @returns {Promise<boolean>}
   */
  async buildFarm(size = 9) {
    if (this.isBuilding) return false;
    
    const pos = this.bot.entity?.position;
    if (!pos) return false;
    
    this.isBuilding = true;
    this.logger.info(`[AutoBuilder] Building farm (${size}x${size})...`);
    
    const cx = Math.floor(pos.x);
    const cy = Math.floor(pos.y);
    const cz = Math.floor(pos.z);
    
    const halfSize = Math.floor(size / 2);
    
    try {
      // Вода в центре - обязательный блок для полива грядок
      const waterCenter = { x: cx, y: cy - 1, z: cz };
      const waterBlock = this.bot.blockAt(waterCenter);
      
      // Если там не вода, ставим источник воды
      if (!waterBlock || waterBlock.name !== 'water') {
        const waterBucket = this.bot.inventory.items().find(i => i.name === 'water_bucket');
        if (waterBucket) {
          await this.bot.equip(waterBucket, 'hand');
          // Копаем яму под воду если нужно
          if (waterBlock && waterBlock.name !== 'air') {
            await this.bot.dig(waterBlock);
          }
          // Ставим воду (активируем блок под позицией центра)
          const referenceBlock = this.bot.blockAt({ x: cx, y: cy - 2, z: cz });
          if (referenceBlock) {
            await this.bot.activateBlock(referenceBlock);
            this.logger.info('[AutoBuilder] Water source placed at center');
          }
        } else {
          this.logger.warn('[AutoBuilder] No water bucket available for farm center');
        }
      }
      
      // Мотыжим землю вокруг воды
      for (let x = -halfSize; x <= halfSize; x++) {
        for (let z = -halfSize; z <= halfSize; z++) {
          if (x === 0 && z === 0) continue; // Пропускаем центр (вода)
          
          const block = this.bot.blockAt({ x: cx + x, y: cy - 1, z: cz + z });
          if (block && (block.name === 'dirt' || block.name === 'grass_block')) {
            // Мотыжим
            const hoe = this.bot.inventory.items().find(i => i.name.includes('hoe'));
            if (hoe) {
              await this.bot.equip(hoe, 'hand');
              await this.bot.activateBlock(block);
            }
          }
        }
      }
      
      this.logger.info('[AutoBuilder] Farm completed!');
      this.isBuilding = false;
      return true;
    } catch (err) {
      this.logger.error('[AutoBuilder] Farm build failed', { error: err.message });
      this.isBuilding = false;
      return false;
    }
  }

  /**
   * Получает статус строителя
   * @returns {Object}
   */
  getStatus() {
    return {
      isBuilding: this.isBuilding,
      queueLength: this.buildQueue.length
    };
  }
}
