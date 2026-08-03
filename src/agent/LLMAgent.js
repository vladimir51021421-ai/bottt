/**
 * @file LLMAgent.js
 * @description Автономный агент на базе LLM — бот сам принимает решения
 */

import { UniversalLLMClient } from '../llm/UniversalLLMClient.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Системный промпт для LLM-агента
 */
const SYSTEM_PROMPT = `Ты — автономный Minecraft-бот. Твоя задача — анализировать состояние и выбирать действие.

ФОРМАТ ОТВЕТА (строго JSON):
{
  "action": "название_действия",
  "target": "цель (если нужно)",
  "reason": "краткое объяснение"
}

ДОСТУПНЫЕ ДЕЙСТВИЯ:
- "farm" — фермерство (сбор урожая, посадка)
- "follow" — следовать за игроком (target = ник игрока)
- "goto" — идти к координатам (target = "x y z")
- "collect" — собрать предмет (target = название предмета)
- "deposit" — сложить в сундук
- "eat" — поесть
- "flee" — убежать от опасности
- "idle" — ничего не делать
- "chat" — написать в чат (target = сообщение)

ПРАВИЛА:
1. Если здоровье < 10 — flee или eat
2. Если голод < 10 — eat
3. Если инвентарь полон — deposit
4. Если рядом созревший урожай — farm
5. Если хозяин рядом и зовёт — follow
6. Иначе — farm или idle

Отвечай ТОЛЬКО JSON, без пояснений.`;

export class LLMAgent {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   * @param {EventBus} eventBus 
   */
  constructor(bot, logger, eventBus) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.llm = new UniversalLLMClient({}, logger);
    
    this.enabled = false;
    this.tickInterval = null;
    this.tickRateMs = 3000; // Решение каждые 3 секунды
    this.lastAction = null;
    this.actionHistory = [];
    this.maxHistorySize = 10;
  }

  /**
   * Включает автономный режим LLM
   */
  enable() {
    if (this.enabled) return;
    this.enabled = true;
    this.logger.info('LLM Agent enabled — bot is now autonomous');
    this._startTicking();
  }

  /**
   * Выключает автономный режим
   */
  disable() {
    this.enabled = false;
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    this.logger.info('LLM Agent disabled');
  }

  /**
   * Запускает цикл принятия решений
   * @private
   */
  _startTicking() {
    this.tickInterval = setInterval(async () => {
      if (!this.enabled || !this.bot?.entity) return;
      
      try {
        const state = this._gatherState();
        const decision = await this._getDecision(state);
        await this._executeDecision(decision);
      } catch (err) {
        this.logger.error('LLM Agent tick error', { error: err.message });
      }
    }, this.tickRateMs);
  }

  /**
   * Собирает текущее состояние мира для LLM
   * @returns {Object}
   * @private
   */
  _gatherState() {
    const bot = this.bot;
    const pos = bot.entity?.position;
    
    // Ближайшие игроки
    const nearbyPlayers = Object.values(bot.players)
      .filter(p => p.entity && p.username !== bot.username)
      .map(p => ({
        name: p.username,
        distance: p.entity.position.distanceTo(pos)?.toFixed(1)
      }))
      .slice(0, 5);

    // Ближайшие враждебные мобы
    const hostileMobs = Object.values(bot.entities)
      .filter(e => e.type === 'hostile' && e.position?.distanceTo(pos) < 16)
      .map(e => ({ type: e.name, distance: e.position.distanceTo(pos)?.toFixed(1) }))
      .slice(0, 3);

    // Инвентарь
    const inventory = bot.inventory.items().map(i => `${i.name}x${i.count}`).join(', ');
    const inventoryFull = bot.inventory.emptySlotCount() === 0;

    // Созревшие культуры рядом (упрощённо)
    const matureCropsNearby = this._countMatureCrops();

    return {
      health: bot.health,
      food: bot.food,
      position: pos ? `${pos.x.toFixed(0)}, ${pos.y.toFixed(0)}, ${pos.z.toFixed(0)}` : 'unknown',
      inventory: inventory || 'empty',
      inventoryFull,
      nearbyPlayers,
      hostileMobs,
      matureCropsNearby,
      time: bot.time?.timeOfDay > 13000 ? 'night' : 'day',
      lastAction: this.lastAction
    };
  }

  /**
   * Считает созревшие культуры в радиусе 16 блоков
   * @returns {number}
   * @private
   */
  _countMatureCrops() {
    try {
      // mcData не нужен — используем block.name напрямую
      const cropNames = ['wheat', 'carrots', 'potatoes', 'beetroots'];
      let count = 0;
      
      const pos = this.bot.entity.position;
      for (let dx = -8; dx <= 8; dx += 2) {
        for (let dz = -8; dz <= 8; dz += 2) {
          const block = this.bot.blockAt(pos.offset(dx, 0, dz));
          if (block && cropNames.some(c => block.name.includes(c))) {
            if (block.metadata === 7) count++;
          }
        }
      }
      return count;
    } catch {
      return 0;
    }
  }

  /**
   * Получает решение от LLM
   * @param {Object} state 
   * @returns {Promise<Object>}
   * @private
   */
  async _getDecision(state) {
    const prompt = `ТЕКУЩЕЕ СОСТОЯНИЕ:
${JSON.stringify(state, null, 2)}

Выбери действие (JSON):`;

    const response = await this.llm.ask(prompt, SYSTEM_PROMPT);
    
    try {
      // Извлекаем JSON из ответа
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (err) {
      this.logger.warn('Failed to parse LLM decision', { response });
    }
    
    // Fallback — фермерство по умолчанию
    return { action: 'farm', reason: 'fallback' };
  }

  /**
   * Выполняет решение LLM
   * @param {Object} decision 
   * @private
   */
  async _executeDecision(decision) {
    const { action, target, reason } = decision;
    
    this.logger.info(`LLM Decision: ${action}${target ? ` -> ${target}` : ''} (${reason})`);
    this.lastAction = action;
    this.actionHistory.push({ action, target, timestamp: Date.now() });
    if (this.actionHistory.length > this.maxHistorySize) {
      this.actionHistory.shift();
    }

    // Эмитим событие для других модулей
    this.eventBus.emitEvent('llm:decision', { action, target, reason });

    switch (action) {
      case 'farm':
        this.eventBus.emitEvent('agent:goal_selected', { goal: 'farm' });
        break;
        
      case 'follow':
        if (target) {
          const player = this.bot.players[target];
          if (player?.entity) {
            this.eventBus.emitEvent('agent:goal_selected', { goal: 'follow', target: player.entity.position });
          }
        }
        break;
        
      case 'goto':
        if (target) {
          const [x, y, z] = target.split(' ').map(Number);
          if (!isNaN(x) && !isNaN(y) && !isNaN(z)) {
            this.eventBus.emitEvent('agent:goal_selected', { goal: 'goto', target: { x, y, z } });
          }
        }
        break;
        
      case 'eat':
        await this._eatFood();
        break;
        
      case 'flee':
        this.eventBus.emitEvent('reflex:interrupt', { reason: 'llm_flee' });
        break;
        
      case 'chat':
        if (target) {
          this.bot.chat(target);
        }
        break;
        
      case 'deposit':
        this.eventBus.emitEvent('agent:goal_selected', { goal: 'deposit' });
        break;
        
      case 'idle':
      default:
        // Ничего не делаем
        break;
    }
  }

  /**
   * Ест еду из инвентаря
   * @private
   */
  async _eatFood() {
    const food = this.bot.inventory.items().find(item => 
      ['bread', 'apple', 'cooked_beef', 'cooked_porkchop', 'carrot', 'potato', 'beetroot'].some(f => item.name.includes(f))
    );
    
    if (food) {
      try {
        await this.bot.equip(food, 'hand');
        await this.bot.consume();
        this.logger.info(`Ate ${food.name}`);
      } catch (err) {
        this.logger.warn('Failed to eat', { error: err.message });
      }
    }
  }

  /**
   * Получает статус агента
   * @returns {Object}
   */
  getStatus() {
    return {
      enabled: this.enabled,
      lastAction: this.lastAction,
      historySize: this.actionHistory.length,
      tickRateMs: this.tickRateMs
    };
  }
}