/**
 * @file TelegramBot.js
 * @description Уведомления и управление через Telegram
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class TelegramBot {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {string} [options.botToken]
   * @param {string} [options.chatId]
   * @param {boolean} [options.enabled]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;
    this.botToken = options.botToken || process.env.TELEGRAM_BOT_TOKEN || '';
    this.chatId = options.chatId || process.env.TELEGRAM_CHAT_ID || '';
    this.enabled = options.enabled ?? true;

    this._isRunning = false;
    this._pollInterval = null;
    this._lastUpdateId = 0;
    this._apiBase = `https://api.telegram.org/bot${this.botToken}`;
  }

  /**
   * Запуск бота
   */
  start() {
    if (!this.enabled || !this.botToken || !this.chatId) {
      this.logger?.warn('[Telegram] Not configured');
      return;
    }

    this._isRunning = true;
    this.logger?.info('[Telegram] Bot started');

    // Подписка на события
    this._bindEvents();

    // Polling для команд
    this._pollInterval = setInterval(() => this._pollUpdates(), 3000);
    if (typeof this._pollInterval.unref === 'function') this._pollInterval.unref();
  }

  /**
   * Остановка
   */
  stop() {
    this._isRunning = false;
    if (this._pollInterval) {
      clearInterval(this._pollInterval);
      this._pollInterval = null;
    }
    this.logger?.info('[Telegram] Stopped');
  }

  /**
   * Привязка к событиям
   * @private
   */
  _bindEvents() {
    if (!this.eventBus) return;

    // Важные события для уведомлений
    const notifyEvents = [
      { event: 'bot.death', message: '💀 Бот умер!' },
      { event: 'bot.kicked', message: '⚠️ Бот был кикнут' },
      { event: 'endraid:completed', message: '🎉 Эндер-дракон убит!' },
      { event: 'mansionraid:totem_found', message: '🛡️ Найден тотем!' },
      { event: 'trap:detected', message: '⚠️ Обнаружена ловушка!' },
      { event: 'protection:block_destroyed', message: '🚨 Гриферство обнаружено!' }
    ];

    for (const { event, message } of notifyEvents) {
      this.eventBus.onEvent(event, (data) => {
        this.sendMessage(`${message}\n${JSON.stringify(data).slice(0, 100)}`);
      });
    }
  }

  /**
   * Отправка сообщения
   * @param {string} text
   * @returns {Promise<boolean>}
   */
  async sendMessage(text) {
    if (!this._isRunning || !this.botToken || !this.chatId) return false;

    try {
      const response = await fetch(`${this._apiBase}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: this.chatId,
          text: text.slice(0, 4096), // Telegram limit
          parse_mode: 'HTML'
        })
      });

      return response.ok;
    } catch (err) {
      this.logger?.debug('[Telegram] Send failed', { error: err.message });
      return false;
    }
  }

  /**
   * Polling обновлений
   * @private
   */
  async _pollUpdates() {
    if (!this._isRunning) return;

    try {
      const response = await fetch(
        `${this._apiBase}/getUpdates?offset=${this._lastUpdateId + 1}&limit=10`
      );
      
      if (!response.ok) return;

      const data = await response.json();
      
      for (const update of data.result || []) {
        this._lastUpdateId = update.update_id;
        
        if (update.message?.text) {
          this._handleCommand(update.message.text, update.message.from?.username);
        }
      }
    } catch (err) {
      this.logger?.debug('[Telegram] Poll error', { error: err.message });
    }
  }

  /**
   * Обработка команды
   * @param {string} text
   * @param {string} [username]
   * @private
   */
  _handleCommand(text, username = 'unknown') {
    const command = text.toLowerCase().trim();
    
    this.logger?.info(`[Telegram] Command from @${username}: ${command}`);

    // Маппинг команд
    const commands = {
      '/status': () => this.eventBus?.emitEvent('telegram:status_request', {}),
      '/stop': () => this.eventBus?.emitEvent('reflex:interrupt', { reason: 'telegram_stop' }),
      '/home': () => this.eventBus?.emitEvent('home:go_request', {}),
      '/farm': () => this.eventBus?.emitEvent('agent:goal_selected', { goal: 'farm' }),
      '/mine': () => this.eventBus?.emitEvent('agent:goal_selected', { goal: 'mine' }),
      '/sleep': () => this.eventBus?.emitEvent('sleep:request', {}),
      '/help': () => this.sendMessage(this._getHelpText())
    };

    const handler = commands[command];
    if (handler) {
      handler();
      this.sendMessage(`✅ Выполняю: ${command}`);
    }
  }

  /**
   * Текст помощи
   * @returns {string}
   * @private
   */
  _getHelpText() {
    return `🤖 <b>Digital Farmer Bot</b>

<b>Команды:</b>
/status — Статус бота
/stop — Остановить текущее действие
/home — Идти домой
/farm — Начать фермерство
/mine — Начать добычу
/sleep — Лечь спать
/help — Эта справка`;
  }
}