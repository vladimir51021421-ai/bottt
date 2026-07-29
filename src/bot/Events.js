/**
 * @file Events.js
 * @description Маппинг внутренних событий Mineflayer на EventBus
 */

import { EVENTS } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class BotEvents {
  /**
   * @param {Bot} bot 
   * @param {EventBus} eventBus 
   * @param {Logger} logger 
   */
  constructor(bot, eventBus, logger) {
    this.bot = bot;
    this.eventBus = eventBus;
    this.logger = logger;
  }

  /**
   * Обработка авто-авторизации и капч
   * @param {string} text 
   * @private
   */
  _handleServerMessage(text) {
    const password = process.env.BOT_PASSWORD;

    if (password && /(\/login|\/register|авторизуйтесь|зарегистрируйтесь|пароль)/i.test(text)) {
      this.bot.chat(`/login ${password}`);
      this.bot.chat(`/register ${password} ${password}`);
    }

    const codeMatch = text.match(/(?:code|код|введите|type|напишите|капча|captcha)\D*([a-zA-Z0-9]{3,8})/i);
    if (codeMatch && codeMatch[1]) {
      const captchaCode = codeMatch[1];
      this.logger.info(`Auto-detected chat captcha code: ${captchaCode}`);
      setTimeout(() => this.bot.chat(captchaCode), 1000);
      return;
    }

    const mathMatch = text.match(/(?:solve|решите|сколько будет)\D*(\d+)\s*([\+\-\*])\s*(\d+)/i);
    if (mathMatch) {
      const a = parseInt(mathMatch[1], 10);
      const op = mathMatch[2];
      const b = parseInt(mathMatch[3], 10);
      let ans = 0;
      if (op === '+') ans = a + b;
      if (op === '-') ans = a - b;
      if (op === '*') ans = a * b;

      this.logger.info(`Auto-solved math captcha: ${a} ${op} ${b} = ${ans}`);
      setTimeout(() => this.bot.chat(String(ans)), 1000);
    }
  }

  /**
   * Регистрирует слушатели событий Mineflayer
   */
  bind() {
    this.bot.on('login', () => {
      this.logger.info('Bot logged in');
      this.eventBus.emitEvent(EVENTS.BOT_LOGIN);
    });

    this.bot.on('spawn', () => {
      this.logger.info('Bot spawned');
      this.eventBus.emitEvent(EVENTS.BOT_SPAWN, { position: this.bot.entity.position });

      const password = process.env.BOT_PASSWORD;
      if (password) {
        setTimeout(() => {
          this.bot.chat(`/login ${password}`);
          this.bot.chat(`/register ${password} ${password}`);
        }, 1500);
      }
    });

    this.bot.on('message', (jsonMsg) => {
      this._handleServerMessage(jsonMsg.toString().trim());
    });

    this.bot.on('kicked', (reason) => {
      this.logger.warn('Bot kicked from server', { reason: String(reason) });
      this.eventBus.emitEvent(EVENTS.BOT_KICKED, { reason: String(reason) });
    });

    this.bot.on('death', () => {
      this.logger.warn('Bot died');
      this.eventBus.emitEvent(EVENTS.BOT_DEATH);
    });

    this.bot.on('respawn', () => {
      this.logger.info('Bot respawned');
      this.eventBus.emitEvent(EVENTS.BOT_RESPAWN);
    });

    this.bot.on('end', (reason) => {
      this.logger.warn('Bot connection ended', { reason });
      this.eventBus.emitEvent(EVENTS.BOT_DISCONNECT, { reason });
    });
  }
}

