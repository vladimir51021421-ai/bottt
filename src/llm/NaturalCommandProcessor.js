/**
 * @file NaturalCommandProcessor.js
 * @description Обработчик команд на естественном языке через LLM
 * Пишешь "сходи за деревом" → бот понимает и выполняет
 */

import { UniversalLLMClient } from './UniversalLLMClient.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

const COMMAND_SYSTEM_PROMPT = `Ты — интерпретатор команд для Minecraft-бота. Преобразуй команду пользователя в JSON-действие.

ФОРМАТ ОТВЕТА (строго JSON):
{
  "action": "название_действия",
  "params": { ... },
  "response": "что ответить пользователю"
}

ДОСТУПНЫЕ ДЕЙСТВИЯ:
- "farm" — начать фермерство
- "stop" — остановиться
- "follow" — следовать за игроком (params: { player: "ник" })
- "goto" — идти к координатам (params: { x, y, z })
- "collect" — собрать предмет (params: { item: "название" })
- "mine" — добыть блок (params: { block: "название", count: число })
- "chop" — рубить дерево (params: { count: число })
- "deposit" — сложить в сундук
- "eat" — поесть
- "status" — показать статус
- "come" — подойти к игроку
- "guard" — охранять позицию
- "chat" — просто ответить (params: { message: "текст" })

ПРИМЕРЫ:
"сходи за деревом" → {"action": "chop", "params": {"count": 10}, "response": "Иду рубить дерево"}
"подойди ко мне" → {"action": "come", "params": {}, "response": "Иду к тебе"}
"собери пшеницу" → {"action": "farm", "params": {}, "response": "Начинаю сбор пшеницы"}
"стой на месте" → {"action": "stop", "params": {}, "response": "Останавливаюсь"}

Отвечай ТОЛЬКО JSON.`;

export class NaturalCommandProcessor {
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
    this.processingQueue = [];
    this.isProcessing = false;
  }

  /**
   * Обрабатывает команду на естественном языке
   * @param {string} username — кто отправил
   * @param {string} message — текст команды
   * @param {boolean} isPrivate — личное сообщение?
   * @returns {Promise<Object>} — результат обработки
   */
  async processCommand(username, message, isPrivate = false) {
    this.logger.info(`[NLP] Processing command from ${username}: "${message}"`);

    // Добавляем контекст о текущем состоянии бота
    const context = this._getBotContext();
    
    const prompt = `КОНТЕКСТ БОТА:
${JSON.stringify(context, null, 2)}

КОМАНДА ОТ ИГРОКА "${username}":
"${message}"

Преобразуй в JSON-действие:`;

    try {
      const response = await this.llm.ask(prompt, COMMAND_SYSTEM_PROMPT);
      const command = this._parseCommand(response);
      
      if (command) {
        // Выполняем действие
        await this._executeCommand(command, username);
        return { success: true, command };
      } else {
        return { success: false, error: 'Failed to parse command' };
      }
    } catch (err) {
      this.logger.error('[NLP] Command processing failed', { error: err.message });
      return { success: false, error: err.message };
    }
  }

  /**
   * Получает текущий контекст бота для LLM
   * @returns {Object}
   * @private
   */
  _getBotContext() {
    const pos = this.bot.entity?.position;
    return {
      position: pos ? { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) } : null,
      health: this.bot.health,
      food: this.bot.food,
      inventory: this.bot.inventory.items().map(i => i.name).slice(0, 10),
      nearbyPlayers: Object.keys(this.bot.players).filter(p => p !== this.bot.username).slice(0, 5)
    };
  }

  /**
   * Парсит JSON из ответа LLM
   * @param {string} response 
   * @returns {Object|null}
   * @private
   */
  _parseCommand(response) {
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch (err) {
      this.logger.warn('[NLP] Failed to parse LLM response', { response });
    }
    return null;
  }

  /**
   * Выполняет распознанную команду
   * @param {Object} command 
   * @param {string} username 
   * @private
   */
  async _executeCommand(command, username) {
    const { action, params = {}, response } = command;
    
    this.logger.info(`[NLP] Executing: ${action}`, params);
    
    // Отправляем ответ пользователю
    if (response) {
      this.bot.chat(`/msg ${username} ${response}`);
    }

    // Эмитим событие для других модулей
    this.eventBus.emitEvent('nlp:command', { action, params, username });

    switch (action) {
      case 'farm':
        this.eventBus.emitEvent('agent:goal_selected', { goal: 'farm' });
        break;
        
      case 'stop':
        this.eventBus.emitEvent('agent:goal_selected', { goal: 'idle' });
        this.bot.pathfinder?.setGoal(null);
        break;
        
      case 'follow':
      case 'come':
        const targetPlayer = params.player || username;
        const player = this.bot.players[targetPlayer];
        if (player?.entity) {
          this.eventBus.emitEvent('agent:goal_selected', { 
            goal: 'follow', 
            target: player.entity.position,
            player: targetPlayer
          });
        }
        break;
        
      case 'goto':
        if (params.x !== undefined && params.y !== undefined && params.z !== undefined) {
          this.eventBus.emitEvent('agent:goal_selected', {
            goal: 'goto',
            target: { x: params.x, y: params.y, z: params.z }
          });
        }
        break;
        
      case 'collect':
        this.eventBus.emitEvent('agent:goal_selected', {
          goal: 'collect',
          item: params.item
        });
        break;
        
      case 'mine':
        this.eventBus.emitEvent('agent:goal_selected', {
          goal: 'mine',
          block: params.block,
          count: params.count || 1
        });
        break;
        
      case 'chop':
        this.eventBus.emitEvent('agent:goal_selected', {
          goal: 'chop',
          count: params.count || 5
        });
        break;
        
      case 'deposit':
        this.eventBus.emitEvent('agent:goal_selected', { goal: 'deposit' });
        break;
        
      case 'eat':
        await this._eatFood();
        break;
        
      case 'status':
        const status = this._getStatusText();
        this.bot.chat(`/msg ${username} ${status}`);
        break;
        
      case 'guard':
        this.eventBus.emitEvent('agent:goal_selected', {
          goal: 'guard',
          position: this.bot.entity?.position?.clone()
        });
        break;
        
      case 'chat':
        // Просто ответ, уже отправлен выше
        break;
        
      default:
        this.logger.warn(`[NLP] Unknown action: ${action}`);
    }
  }

  /**
   * Ест еду из инвентаря
   * @private
   */
  async _eatFood() {
    const foodItems = ['bread', 'apple', 'cooked_beef', 'cooked_porkchop', 'carrot', 'potato', 'beetroot', 'cookie'];
    const food = this.bot.inventory.items().find(item => 
      foodItems.some(f => item.name.includes(f))
    );
    
    if (food) {
      try {
        await this.bot.equip(food, 'hand');
        await this.bot.consume();
        this.logger.info(`[NLP] Ate ${food.name}`);
      } catch (err) {
        this.logger.warn('[NLP] Failed to eat', { error: err.message });
      }
    }
  }

  /**
   * Формирует текст статуса
   * @returns {string}
   * @private
   */
  _getStatusText() {
    const pos = this.bot.entity?.position;
    return `[Status] HP:${this.bot.health}/20 Food:${this.bot.food}/20 Pos:${pos ? `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}` : 'unknown'}`;
  }
}
