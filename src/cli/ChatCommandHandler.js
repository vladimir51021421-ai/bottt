/**
 * @file ChatCommandHandler.js
 * @description Обработчик команд с Deny-by-Default security и rate limiting
 */

import { LMStudioClient } from '../llm/LMStudioClient.js';
import { NaturalCommandProcessor } from '../llm/NaturalCommandProcessor.js';
import { SECURITY } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../core/Lifecycle.js').Lifecycle} Lifecycle
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class ChatCommandHandler {
  /**
   * @param {Bot} bot
   * @param {Lifecycle} lifecycle
   * @param {Logger} [logger]
   * @param {string} [masterUser]
   * @param {EventBus} [eventBus]
   * @param {Object} [securityConfig]
   */
  constructor(bot, lifecycle, logger = undefined, masterUser = process.env.BOT_MASTER_USER, eventBus = null, securityConfig = {}) {
    this.bot = bot;
    this.lifecycle = lifecycle;
    this.logger = logger;
    this.masterUser = masterUser || null;
    this.eventBus = eventBus;
    
    // Security: Deny-by-Default
    this._denyByDefault = securityConfig.denyByDefault ?? true;
    this._commandCooldownMs = securityConfig.commandCooldownMs ?? SECURITY.COMMAND_COOLDOWN_MS;
    this._maxCommandsPerMinute = securityConfig.maxCommandsPerMinute ?? SECURITY.MAX_COMMANDS_PER_MINUTE;
    
    this.lmStudio = new LMStudioClient({}, logger);
    this.nlp = eventBus ? new NaturalCommandProcessor(bot, logger, eventBus) : null;
    
    // Rate limiting
    this._userLastCommandAt = new Map();
    this._userCommandCounts = new Map(); // { username: { count, windowStart } }
    this._rateLimitWindowMs = SECURITY.RATE_LIMIT_WINDOW_MS;
    
    this._lastBotMessageAt = 0;
    this._botMessageCooldownMs = 600;
    this._autonomousMode = false;
    
    // Cleanup timer для Maps
    this._cleanupTimer = setInterval(() => this._cleanupRateLimits(), 60000);
    this._cleanupTimer.unref?.();
  }

  /**
   * Проверяет, имеет ли игрок право управлять ботом
   * Deny-by-Default: если masterUser не задан — доступ ЗАПРЕЩЁН
   * @param {string} username
   * @returns {boolean}
   */
  isAuthorized(username) {
    // Deny-by-Default: без masterUser никто не имеет доступа
    if (!this.masterUser) {
      if (this._denyByDefault) {
        this.logger?.warn(`[Security] Access denied for '${username}' — no masterUser configured`);
        return false;
      }
      // Если denyByDefault выключен — разрешаем всем (не рекомендуется)
      return true;
    }
    
    const authorized = username.toLowerCase() === this.masterUser.toLowerCase();
    if (!authorized) {
      this.logger?.warn(`[Security] Access denied for '${username}' — not master user`);
    }
    return authorized;
  }

  /**
   * Проверка rate limit
   * @param {string} username
   * @returns {boolean} true если лимит не превышен
   */
  _checkRateLimit(username) {
    const now = Date.now();
    
    // Cooldown между командами
    const lastCommand = this._userLastCommandAt.get(username) || 0;
    if (now - lastCommand < this._commandCooldownMs) {
      return false;
    }
    
    // Лимит команд в минуту
    let userData = this._userCommandCounts.get(username);
    if (!userData || now - userData.windowStart > this._rateLimitWindowMs) {
      userData = { count: 0, windowStart: now };
    }
    
    if (userData.count >= this._maxCommandsPerMinute) {
      this.logger?.warn(`[Security] Rate limit exceeded for '${username}'`);
      return false;
    }
    
    userData.count++;
    this._userCommandCounts.set(username, userData);
    this._userLastCommandAt.set(username, now);
    
    return true;
  }

  /**
   * Очистка устаревших rate limit записей
   * @private
   */
  _cleanupRateLimits() {
    const now = Date.now();
    const maxAge = this._rateLimitWindowMs * 2;
    
    for (const [username, timestamp] of this._userLastCommandAt) {
      if (now - timestamp > maxAge) {
        this._userLastCommandAt.delete(username);
      }
    }
    
    for (const [username, data] of this._userCommandCounts) {
      if (now - data.windowStart > maxAge) {
        this._userCommandCounts.delete(username);
      }
    }
  }

  /**
   * Валидация входящего сообщения
   * @param {string} message
   * @returns {boolean}
   * @private
   */
  _validateMessage(message) {
    if (!message || typeof message !== 'string') return false;
    if (message.length > SECURITY.CHAT_MESSAGE_MAX_LENGTH) return false;
    // Проверка на потенциально опасные паттерны
    if (/[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(message)) return false;
    return true;
  }

  /**
   * Разделяет длинный ответ на фрагменты для чата
   * @param {string} text 
   * @param {string} [targetUser]
   */
  sendChatChunks(text, targetUser = undefined) {
    if (!this.bot) return;
    
    // Санитизация
    const sanitized = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
    const maxLength = 240;
    const chunks = [];
    
    for (let i = 0; i < sanitized.length; i += maxLength) {
      chunks.push(sanitized.slice(i, i + maxLength));
    }

    let delay = 0;
    for (const chunk of chunks) {
      setTimeout(() => {
        if (!this.bot) return;
        try {
          if (targetUser) {
            this.bot.chat(`/msg ${targetUser} ${chunk}`);
          } else {
            this.bot.chat(chunk);
          }
          this._lastBotMessageAt = Date.now();
        } catch (err) {
          this.logger?.error('[Chat] Failed to send message', { error: err.message });
        }
      }, delay);
      delay += this._botMessageCooldownMs;
    }
  }

  /**
   * Проверяет, похоже ли сообщение на команду на естественном языке
   * @param {string} message 
   * @returns {boolean}
   * @private
   */
  _looksLikeNaturalCommand(message) {
    const actionWords = [
      'сходи', 'иди', 'подойди', 'принеси', 'собери', 'наруби', 'выкопай', 'добудь',
      'построй', 'сделай', 'посади', 'собирай', 'ферми', 'стой', 'остановись',
      'следуй', 'пошли', 'пойдём', 'защити', 'охраняй', 'атакуй', 'убей',
      'go', 'come', 'follow', 'collect', 'gather', 'chop', 'mine', 'dig',
      'build', 'make', 'plant', 'harvest', 'farm', 'stop', 'stay', 'guard', 'attack', 'kill'
    ];
    
    const lower = message.toLowerCase();
    return actionWords.some(word => lower.includes(word));
  }

  /**
   * Обработка текста команды
   * @param {string} username
   * @param {string} message
   * @param {boolean} [isPrivate=false]
   */
  async handleCommand(username, message, isPrivate = false) {
    // Игнорируем свои сообщения
    if (username === this.bot.username) return;
    
    // Валидация входных данных
    if (!this._validateMessage(message)) {
      this.logger?.warn('[Security] Invalid message rejected', { username });
      return;
    }
    
    // Deny-by-Default авторизация
    if (!this.isAuthorized(username)) return;
    
    // Rate limiting
    if (!this._checkRateLimit(username)) {
      return;
    }

    const trimmed = message.trim();
    const replyTo = isPrivate ? username : undefined;

    // === Команда !bot / /bot — вопрос к LLM ===
    const isBotPrompt = trimmed.toLowerCase().startsWith('!bot ') || trimmed.toLowerCase().startsWith('/bot ');
    if (isBotPrompt) {
      const prompt = trimmed.slice(5).trim();
      if (!prompt) {
        this.sendChatChunks('[Bot] Укажите вопрос после !bot', replyTo);
        return;
      }
      this.sendChatChunks('[AI] Думаю...', replyTo);
      try {
        const response = await this.lmStudio.ask(prompt);
        this.sendChatChunks(`[AI]: ${response}`, replyTo);
      } catch (err) {
        this.sendChatChunks('[AI] Ошибка обработки запроса', replyTo);
      }
      return;
    }

    // === Команда !auto — переключение автономного режима ===
    if (trimmed.toLowerCase() === '!auto') {
      this._autonomousMode = !this._autonomousMode;
      const status = this._autonomousMode ? 'ВКЛ' : 'ВЫКЛ';
      this.sendChatChunks(`[Bot] Автономный режим: ${status}`, replyTo);
      this.eventBus?.emitEvent('autonomous:toggle', { enabled: this._autonomousMode });
      return;
    }

    // === Стандартные команды с ! ===
    if (trimmed.startsWith('!')) {
      await this._handlePrefixedCommand(username, trimmed, replyTo);
      return;
    }

    // === Естественный язык ===
    const botName = this.bot.username.toLowerCase();
    const isAddressedToBot = trimmed.toLowerCase().startsWith(botName) || isPrivate;
    
    if (isAddressedToBot && this.nlp && this._looksLikeNaturalCommand(trimmed)) {
      let cleanMessage = trimmed;
      if (trimmed.toLowerCase().startsWith(botName)) {
        cleanMessage = trimmed.slice(botName.length).replace(/^[,:\s]+/, '');
      }
      await this._processNaturalCommand(username, cleanMessage, replyTo);
    }
  }

  /**
   * Обработка команд с префиксом !
   * @param {string} username
   * @param {string} trimmed
   * @param {string} [replyTo]
   * @private
   */
  async _handlePrefixedCommand(username, trimmed, replyTo) {
    const args = trimmed.slice(1).split(/ +/);
    const command = args.shift()?.toLowerCase();

    switch (command) {
      case 'status': {
        const pos = this.bot.entity?.position;
        const status = `HP:${this.bot.health} Food:${this.bot.food} Pos:${pos ? `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}` : '?'} Auto:${this._autonomousMode ? 'ON' : 'OFF'}`;
        this.sendChatChunks(`[Bot] ${status}`, replyTo);
        break;
      }
      case 'stop':
        this.sendChatChunks('[Bot] Останавливаюсь...', replyTo);
        this.lifecycle.transitionTo('PAUSED');
        this.bot.pathfinder?.setGoal(null);
        break;
      case 'farm':
        this.sendChatChunks('[Bot] Начинаю фермерство...', replyTo);
        this.lifecycle.transitionTo('RUNNING');
        this.eventBus?.emitEvent('agent:goal_selected', { goal: 'farm' });
        break;
      case 'come': {
        const player = this.bot.players[username];
        if (player?.entity) {
          this.sendChatChunks('[Bot] Иду к тебе!', replyTo);
          this.eventBus?.emitEvent('agent:goal_selected', { goal: 'follow', target: player.entity.position });
        }
        break;
      }
      case 'help':
        this.sendChatChunks('[Bot] Команды: !status, !stop, !farm, !come, !auto, !home, !guard, !trade, !sleep, !build, !craft, !pvp, !bot <вопрос>', replyTo);
        break;
      case 'home': {
        const subCmd = args[0]?.toLowerCase();
        if (subCmd === 'set') {
          this.sendChatChunks('[Bot] Дом установлен!', replyTo);
          this.eventBus?.emitEvent('home:set_request', {});
        } else if (subCmd === 'go') {
          this.sendChatChunks('[Bot] Иду домой...', replyTo);
          this.eventBus?.emitEvent('home:go_request', {});
        } else {
          this.sendChatChunks('[Bot] !home set / !home go', replyTo);
        }
        break;
      }
      case 'guard':
        this.sendChatChunks('[Bot] Режим охраны переключён', replyTo);
        this.eventBus?.emitEvent('guard:toggle', {});
        break;
      case 'trade':
        this.sendChatChunks('[Bot] Автоторговля переключена', replyTo);
        this.eventBus?.emitEvent('trade:toggle', {});
        break;
      case 'sleep':
        this.sendChatChunks('[Bot] Иду спать...', replyTo);
        this.eventBus?.emitEvent('sleep:request', {});
        break;
      case 'build': {
        const buildType = args[0]?.toLowerCase() || 'house';
        this.sendChatChunks(`[Bot] Строю: ${buildType}...`, replyTo);
        this.eventBus?.emitEvent('build:request', { type: buildType });
        break;
      }
      case 'craft': {
        const itemName = args.join(' ') || 'wooden_pickaxe';
        this.sendChatChunks(`[Bot] Крафчу: ${itemName}...`, replyTo);
        this.eventBus?.emitEvent('craft:request', { item: itemName });
        break;
      }
      case 'pvp':
        this.sendChatChunks('[Bot] PvP режим переключён', replyTo);
        this.eventBus?.emitEvent('pvp:toggle', {});
        break;
      default:
        if (this.nlp) {
          await this._processNaturalCommand(username, trimmed.slice(1), replyTo);
        }
        break;
    }
  }

  /**
   * Обрабатывает команду на естественном языке
   * @param {string} username
   * @param {string} message
   * @param {string} [replyTo]
   * @private
   */
  async _processNaturalCommand(username, message, replyTo) {
    this.sendChatChunks('[Bot] Понял, выполняю...', replyTo);
    
    try {
      const result = await this.nlp.processCommand(username, message, !!replyTo);
      if (!result.success) {
        this.sendChatChunks('[Bot] Не понял команду. Попробуй иначе или !help', replyTo);
      }
    } catch (err) {
      this.logger?.error('[NLP] Command processing failed', { error: err.message });
      this.sendChatChunks('[Bot] Ошибка обработки команды', replyTo);
    }
  }

  /**
   * Привязывает обработчик публичного и личного чата
   */
  bind() {
    if (!this.bot) return;

    this.bot.on('chat', (username, message) => {
      this.handleCommand(username, message, false).catch(err => {
        this.logger?.error('[Chat] Command handler error', { error: err.message });
      });
    });

    this.bot.on('whisper', (username, message) => {
      this.handleCommand(username, message, true).catch(err => {
        this.logger?.error('[Chat] Whisper handler error', { error: err.message });
      });
    });
  }

  /**
   * Отписка от событий
   */
  unbind() {
    if (this.bot) {
      this.bot.removeAllListeners('chat');
      this.bot.removeAllListeners('whisper');
    }
    
    if (this._cleanupTimer) {
      clearInterval(this._cleanupTimer);
      this._cleanupTimer = null;
    }
  }

  /**
   * Возвращает статус автономного режима
   * @returns {boolean}
   */
  isAutonomous() {
    return this._autonomousMode;
  }
}
