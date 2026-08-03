/**
 * @file VoiceCommandProcessor.js
 * @description Голосовое управление через Discord (текстовая эмуляция + webhook)
 * Поддерживает команды через Discord Bot API
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Маппинг голосовых команд на события бота
 */
const VOICE_COMMANDS = Object.freeze({
  // Движение
  'come': { event: 'agent:goal_selected', data: { goal: 'follow' } },
  'follow me': { event: 'agent:goal_selected', data: { goal: 'follow' } },
  'go home': { event: 'home:go_request', data: {} },
  'stop': { event: 'reflex:interrupt', data: { reason: 'voice_stop' } },
  
  // Действия
  'farm': { event: 'agent:goal_selected', data: { goal: 'farm' } },
  'mine': { event: 'agent:goal_selected', data: { goal: 'mine' } },
  'build': { event: 'build:request', data: { type: 'house' } },
  'sleep': { event: 'sleep:request', data: {} },
  'eat': { event: 'survival:eat_request', data: {} },
  
  // Бой
  'attack': { event: 'combat:attack_nearest', data: {} },
  'defend': { event: 'guard:toggle', data: {} },
  'run': { event: 'reflex:interrupt', data: { reason: 'voice_flee' } },
  'flee': { event: 'reflex:interrupt', data: { reason: 'voice_flee' } },
  
  // Инвентарь
  'deposit': { event: 'agent:goal_selected', data: { goal: 'deposit' } },
  'drop': { event: 'inventory:drop_all', data: {} },
  
  // Информация
  'status': { event: 'voice:status_request', data: {} },
  'help': { event: 'voice:help_request', data: {} }
});

export class VoiceCommandProcessor {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {string} [options.discordToken]
   * @param {string} [options.channelId]
   * @param {string[]} [options.allowedUsers]
   * @param {string} [options.prefix]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;
    this.discordToken = options.discordToken || process.env.DISCORD_BOT_TOKEN || '';
    this.channelId = options.channelId || process.env.DISCORD_CHANNEL_ID || '';
    this.allowedUsers = options.allowedUsers || [];
    this.prefix = options.prefix || '!';

    this._enabled = false;
    this._pollInterval = null;
    this._lastMessageId = null;
  }

  /**
   * Запуск обработки голосовых команд
   */
  start() {
    if (!this.discordToken || !this.channelId) {
      this.logger?.warn('[Voice] Discord token or channel ID not configured');
      return;
    }

    this._enabled = true;
    this.logger?.info('[Voice] Voice command processor started');

    // Polling для новых сообщений (в реальном проекте — WebSocket)
    this._pollInterval = setInterval(() => this._pollMessages(), 3000);
    if (typeof this._pollInterval.unref === 'function') this._pollInterval.unref();
  }

  /**
   * Остановка
   */
  stop() {
    this._enabled = false;
    if (this._pollInterval) {
      clearInterval(this._pollInterval);
      this._pollInterval = null;
    }
    this.logger?.info('[Voice] Stopped');
  }

  /**
   * Polling новых сообщений из Discord
   * @private
   */
  async _pollMessages() {
    if (!this._enabled) return;

    try {
      const url = `https://discord.com/api/v10/channels/${this.channelId}/messages?limit=5`;
      const response = await fetch(url, {
        headers: {
          'Authorization': `Bot ${this.discordToken}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) return;

      const messages = await response.json();
      
      for (const msg of messages.reverse()) {
        // Пропускаем уже обработанные
        if (this._lastMessageId && msg.id <= this._lastMessageId) continue;
        this._lastMessageId = msg.id;

        // Пропускаем ботов
        if (msg.author?.bot) continue;

        // Проверка разрешённых пользователей
        if (this.allowedUsers.length > 0 && !this.allowedUsers.includes(msg.author?.username)) {
          continue;
        }

        // Обработка команды
        if (msg.content?.startsWith(this.prefix)) {
          this._processCommand(msg.content.slice(this.prefix.length), msg.author?.username);
        }
      }
    } catch (err) {
      this.logger?.debug('[Voice] Poll error', { error: err.message });
    }
  }

  /**
   * Обработка текстовой команды (эмуляция голосовой)
   * @param {string} text
   * @param {string} [username]
   * @private
   */
  _processCommand(text, username = 'unknown') {
    const normalized = text.toLowerCase().trim();
    
    this.logger?.info(`[Voice] Command from ${username}: "${normalized}"`);

    // Прямое совпадение
    if (VOICE_COMMANDS[normalized]) {
      const cmd = VOICE_COMMANDS[normalized];
      this.eventBus?.emitEvent(cmd.event, { ...cmd.data, source: 'voice', user: username });
      this._sendConfirmation(username, normalized);
      return;
    }

    // Частичное совпадение
    for (const [phrase, cmd] of Object.entries(VOICE_COMMANDS)) {
      if (normalized.includes(phrase)) {
        this.eventBus?.emitEvent(cmd.event, { ...cmd.data, source: 'voice', user: username });
        this._sendConfirmation(username, phrase);
        return;
      }
    }

    // Команда с параметром (например, "goto 100 64 200")
    const gotoMatch = normalized.match(/^goto\s+(-?\d+)\s+(-?\d+)\s+(-?\d+)$/);
    if (gotoMatch) {
      const [, x, y, z] = gotoMatch;
      this.eventBus?.emitEvent('agent:goal_selected', {
        goal: 'goto',
        target: { x: parseInt(x), y: parseInt(y), z: parseInt(z) },
        source: 'voice',
        user: username
      });
      this._sendConfirmation(username, `goto ${x} ${y} ${z}`);
      return;
    }

    this.logger?.debug(`[Voice] Unknown command: "${normalized}"`);
  }

  /**
   * Отправка подтверждения в Discord
   * @param {string} username
   * @param {string} command
   * @private
   */
  async _sendConfirmation(username, command) {
    if (!this.discordToken || !this.channelId) return;

    try {
      const url = `https://discord.com/api/v10/channels/${this.channelId}/messages`;
      await fetch(url, {
        method: 'POST',
        headers: {
          'Authorization': `Bot ${this.discordToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          content: `✅ @${username} Executing: **${command}**`
        })
      });
    } catch (err) {
      this.logger?.debug('[Voice] Confirmation failed', { error: err.message });
    }
  }

  /**
   * Ручная обработка команды (для тестирования)
   * @param {string} text
   * @param {string} [username]
   */
  processText(text, username = 'test') {
    this._processCommand(text, username);
  }

  /**
   * Список доступных команд
   * @returns {string[]}
   */
  getAvailableCommands() {
    return Object.keys(VOICE_COMMANDS);
  }
}