/**
 * @file ChatCommandHandler.js
 * @description Обработчик команд из чата и личных сообщений (whisper) с фильтром владельца
 */

import { LMStudioClient } from '../llm/LMStudioClient.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../core/Lifecycle.js').Lifecycle} Lifecycle
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ChatCommandHandler {
  /**
   * @param {Bot} bot 
   * @param {Lifecycle} lifecycle 
   * @param {Logger} [logger] 
   * @param {string} [masterUser] 
   */
  constructor(bot, lifecycle, logger = undefined, masterUser = process.env.BOT_MASTER_USER) {
    this.bot = bot;
    this.lifecycle = lifecycle;
    this.logger = logger;
    this.masterUser = masterUser || null;
    this.lmStudio = new LMStudioClient({}, logger);
  }

  /**
   * Проверяет, имеет ли игрок право управлять ботом
   * @param {string} username 
   * @returns {boolean}
   */
  isAuthorized(username) {
    if (!this.masterUser) return true; // Если хозяин не задан, доступно всем
    return username.toLowerCase() === this.masterUser.toLowerCase();
  }

  /**
   * Разделяет длинный ответ на фрагменты по 240 символов для чата
   * @param {string} text 
   * @param {string} [targetUser] Если указан, отправляет личным сообщением
   */
  sendChatChunks(text, targetUser = undefined) {
    if (!this.bot) return;
    const maxLength = 240;
    for (let i = 0; i < text.length; i += maxLength) {
      const chunk = text.slice(i, i + maxLength);
      if (targetUser) {
        this.bot.chat(`/msg ${targetUser} ${chunk}`);
      } else {
        this.bot.chat(chunk);
      }
    }
  }

  /**
   * Обработка текста команды
   * @param {string} username 
   * @param {string} message 
   * @param {boolean} [isPrivate=false] 
   */
  async handleCommand(username, message, isPrivate = false) {
    if (username === this.bot.username) return;
    if (!this.isAuthorized(username)) return;

    const trimmed = message.trim();
    const isBotPrompt = trimmed.toLowerCase().startsWith('!bot ') || trimmed.toLowerCase().startsWith('/bot ');

    if (isBotPrompt) {
      const prompt = trimmed.slice(5).trim();
      if (!prompt) {
        this.sendChatChunks('[DigitalFarmer] Укажите промпт после команды !bot', isPrivate ? username : undefined);
        return;
      }

      this.sendChatChunks(`[LM Studio]: Думаю над вопросом...`, isPrivate ? username : undefined);
      const response = await this.lmStudio.ask(prompt);
      this.sendChatChunks(`[AI]: ${response}`, isPrivate ? username : undefined);
      return;
    }

    if (!trimmed.startsWith('!')) return;

    const args = trimmed.slice(1).split(/ +/);
    const command = args.shift()?.toLowerCase();

    switch (command) {
      case 'status':
        this.sendChatChunks(`[DigitalFarmer] Состояние: ${this.lifecycle.getState()}`, isPrivate ? username : undefined);
        break;
      case 'stop':
        this.sendChatChunks('[DigitalFarmer] Приостанавливаю фермерство...', isPrivate ? username : undefined);
        this.lifecycle.transitionTo('PAUSED');
        break;
      case 'farm':
        this.sendChatChunks('[DigitalFarmer] Возобновляю фермерство...', isPrivate ? username : undefined);
        this.lifecycle.transitionTo('RUNNING');
        break;
      default:
        break;
    }
  }

  /**
   * Привязывает обработчик публичного и личного чата
   */
  bind() {
    if (!this.bot) return;

    this.bot.on('chat', (username, message) => {
      this.handleCommand(username, message, false);
    });

    this.bot.on('whisper', (username, message) => {
      this.handleCommand(username, message, true);
    });
  }
}


