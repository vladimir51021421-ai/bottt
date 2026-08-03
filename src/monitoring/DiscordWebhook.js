/**
 * @file DiscordWebhook.js
 * @description Логи и алерты в Discord через Webhook
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Уровни важности
 */
const SEVERITY = Object.freeze({
  INFO: { color: 0x3498db, emoji: 'ℹ️' },
  SUCCESS: { color: 0x2ecc71, emoji: '✅' },
  WARNING: { color: 0xf39c12, emoji: '⚠️' },
  ERROR: { color: 0xe74c3c, emoji: '❌' },
  CRITICAL: { color: 0x9b59b6, emoji: '🚨' }
});

export class DiscordWebhook {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {string} [options.webhookUrl]
   * @param {boolean} [options.enabled]
   * @param {string[]} [options.logEvents]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;
    this.webhookUrl = options.webhookUrl || process.env.DISCORD_WEBHOOK_URL || '';
    this.enabled = options.enabled ?? true;
    this.logEvents = options.logEvents || [
      'bot.death',
      'bot.kicked',
      'endraid:completed',
      'trap:detected',
      'protection:block_destroyed'
    ];

    this._queue = [];
    this._isProcessing = false;
    this._rateLimitMs = 1000; // 1 сообщение в секунду
  }

  /**
   * Запуск
   */
  start() {
    if (!this.enabled || !this.webhookUrl) {
      this.logger?.warn('[Discord] Webhook not configured');
      return;
    }

    this.logger?.info('[Discord] Webhook started');
    this._bindEvents();
  }

  /**
   * Привязка к событиям
   * @private
   */
  _bindEvents() {
    if (!this.eventBus) return;

    for (const event of this.logEvents) {
      this.eventBus.onEvent(event, (data) => {
        const severity = this._getSeverityForEvent(event);
        this.send(severity, event, JSON.stringify(data, null, 2).slice(0, 500));
      });
    }
  }

  /**
   * Определение важности события
   * @param {string} event
   * @returns {string}
   * @private
   */
  _getSeverityForEvent(event) {
    if (event.includes('death') || event.includes('kicked')) return 'ERROR';
    if (event.includes('completed') || event.includes('found')) return 'SUCCESS';
    if (event.includes('trap') || event.includes('grief')) return 'WARNING';
    return 'INFO';
  }

  /**
   * Отправка сообщения
   * @param {string} severity
   * @param {string} title
   * @param {string} description
   */
  async send(severity, title, description) {
    if (!this.enabled || !this.webhookUrl) return;

    const sev = SEVERITY[severity] || SEVERITY.INFO;
    
    const embed = {
      title: `${sev.emoji} ${title}`,
      description: description.slice(0, 2000),
      color: sev.color,
      timestamp: new Date().toISOString(),
      footer: { text: 'Digital Farmer Bot' }
    };

    this._queue.push(embed);
    this._processQueue();
  }

  /**
   * Обработка очереди
   * @private
   */
  async _processQueue() {
    if (this._isProcessing || this._queue.length === 0) return;
    this._isProcessing = true;

    while (this._queue.length > 0) {
      const embed = this._queue.shift();
      
      try {
        await fetch(this.webhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ embeds: [embed] })
        });
      } catch (err) {
        this.logger?.debug('[Discord] Send failed', { error: err.message });
      }

      // Rate limiting
      await new Promise(r => setTimeout(r, this._rateLimitMs));
    }

    this._isProcessing = false;
  }

  /**
   * Отправка статуса
   * @param {Object} status
   */
  async sendStatus(status) {
    const fields = [];
    
    if (status.health !== undefined) {
      fields.push({ name: '❤️ Health', value: `${status.health}/20`, inline: true });
    }
    if (status.food !== undefined) {
      fields.push({ name: '🍖 Food', value: `${status.food}/20`, inline: true });
    }
    if (status.position) {
      fields.push({ 
        name: '📍 Position', 
        value: `X:${status.position.x} Y:${status.position.y} Z:${status.position.z}`, 
        inline: true 
      });
    }

    const embed = {
      title: '🤖 Bot Status',
      color: SEVERITY.INFO.color,
      fields,
      timestamp: new Date().toISOString()
    };

    this._queue.push(embed);
    this._processQueue();
  }
}