/**
 * @file Events.js
 * @description Маппинг внутренних событий Mineflayer на EventBus + авто-авторизация + капчи
 */

import { EVENTS } from '../config/constants.js';
import { CaptchaSolver } from './CaptchaSolver.js';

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
    this.captchaSolver = new CaptchaSolver(bot, logger);
    this._authAttempts = 0;
    this._maxAuthAttempts = 3;
    this._isAuthed = false;
  }

  /**
   * Обработка авто-авторизации и капч
   * @param {string} text 
   * @private
   */
  async _handleServerMessage(text) {
    const password = process.env.BOT_PASSWORD;

    // Если уже авторизованы — только решаем капчи
    if (this._isAuthed) {
      await this.captchaSolver.trySolve(text);
      return;
    }

    // Авто-логин/регистрация с человеческими задержками
    if (password && this._authAttempts < this._maxAuthAttempts) {
      const needsRegister = /(\/register|зарегистрируйтесь|зарегистрируйся|регистрация)/i.test(text);
      const needsLogin = /(\/login|авторизуйтесь|войдите|введите пароль|логин)/i.test(text);
      
      if (needsRegister) {
        this._authAttempts++;
        this.logger.info('[Auth] Server asks for registration');
        setTimeout(() => {
          this.bot.chat(`/register ${password} ${password}`);
          this._isAuthed = true;
          this.logger.info('[Auth] Registration command sent');
        }, 800 + Math.random() * 1200);
        return;
      }
      
      if (needsLogin) {
        this._authAttempts++;
        this.logger.info('[Auth] Server asks for login');
        setTimeout(() => {
          this.bot.chat(`/login ${password}`);
          this._isAuthed = true;
          this.logger.info('[Auth] Login command sent');
        }, 800 + Math.random() * 1200);
        return;
      }
    }

    // Решение капч через умный CaptchaSolver (regex + LLM)
    await this.captchaSolver.trySolve(text);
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

      // Проактивная авторизация при спавне
      const password = process.env.BOT_PASSWORD;
      if (password && !this._isAuthed) {
        setTimeout(() => {
          if (!this._isAuthed) {
            this.logger.info('[Auth] Proactive login attempt');
            this.bot.chat(`/login ${password}`);
            this._isAuthed = true;
          }
        }, 2000);
      }
    });

    this.bot.on('message', (jsonMsg) => {
      this._handleServerMessage(jsonMsg.toString().trim());
    });

    this.bot.on('kicked', (reason) => {
      this.logger.warn('Bot kicked from server', { reason: String(reason) });
      this._isAuthed = false;
      this._authAttempts = 0;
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
      this._isAuthed = false;
      this._authAttempts = 0;
      this.eventBus.emitEvent(EVENTS.BOT_DISCONNECT, { reason });
    });
  }
}
