import { EventEmitter } from 'events';

/**
 * @file NotificationService.js
 * @description Сервис уведомлений для Telegram, Discord и других каналов
 * Отправляет уведомления при критических событиях: смерть, атака, ошибки, дисконнект, капча
 */

export class NotificationService extends EventEmitter {
  /**
   * @param {Object} options
   * @param {string} [options.discordWebhookUrl] - Discord webhook URL
   * @param {string} [options.telegramBotToken] - Telegram bot token
   * @param {string} [options.telegramChatId] - Telegram chat ID
   * @param {Object} [logger] - Logger instance
   */
  constructor(options = {}, logger) {
    super();
    this.discordWebhookUrl = options.discordWebhookUrl;
    this.telegramBotToken = options.telegramBotToken;
    this.telegramChatId = options.telegramChatId;
    this.logger = logger;
    this.enabled = true;
    this.notificationQueue = [];
    this.maxQueueSize = 100;
    this.rateLimitDelay = 1000; // 1 second between notifications
    this.lastNotificationTime = 0;
  }

  /**
   * Отправка уведомления о смерти бота
   * @param {Object} data
   * @param {string} data.username - Имя бота
   * @param {string} [data.cause] - Причина смерти
   * @param {Object} [data.position] - Позиция смерти
   */
  async onDeath(data) {
    const message = `💀 **BOT DEATH**\n` +
      `**Bot:** ${data.username}\n` +
      `**Cause:** ${data.cause || 'Unknown'}\n` +
      `**Position:** ${data.position ? `X:${data.position.x} Y:${data.position.y} Z:${data.position.z}` : 'Unknown'}`;
    
    await this.send(message, 'death');
  }

  /**
   * Отправка уведомления об атаке игроком или мобом
   * @param {Object} data
   * @param {string} data.attacker - Атакующий
   * @param {string} data.type - Тип атаки (player/mob)
   * @param {number} [data.damage] - Полученный урон
   */
  async onAttack(data) {
    const emoji = data.type === 'player' ? '⚔️' : '👾';
    const message = `${emoji} **UNDER ATTACK**\n` +
      `**Attacker:** ${data.attacker}\n` +
      `**Type:** ${data.type}\n` +
      `**Damage:** ${data.damage || 'N/A'}`;
    
    await this.send(message, 'attack');
  }

  /**
   * Отправка уведомления о фатальной ошибке
   * @param {Object} data
   * @param {string} data.error - Сообщение об ошибке
   * @param {string} [data.module] - Модуль где произошла ошибка
   */
  async onError(data) {
    const message = `🚨 **FATAL ERROR**\n` +
      `**Module:** ${data.module || 'Unknown'}\n` +
      `**Error:** ${data.error}`;
    
    await this.send(message, 'error', true);
  }

  /**
   * Отправка уведомления о дисконнекте
   * @param {Object} data
   * @param {string} data.reason - Причина дисконнекта
   */
  async onDisconnect(data) {
    const message = `🔌 **DISCONNECTED**\n` +
      `**Reason:** ${data.reason || 'Unknown'}`;
    
    await this.send(message, 'disconnect', true);
  }

  /**
   * Отправка уведомления об успешном решении капчи
   * @param {Object} data
   * @param {string} data.captchaType - Тип капчи
   * @param {number} [data.solveTime] - Время решения в мс
   */
  async onCaptchaSolved(data) {
    const message = `✅ **CAPTCHA SOLVED**\n` +
      `**Type:** ${data.captchaType || 'Image'}\n` +
      `**Time:** ${data.solveTime ? data.solveTime + 'ms' : 'N/A'}`;
    
    await this.send(message, 'captcha');
  }

  /**
   * Отправка уведомления о начале рейда
   * @param {Object} data
   * @param {string} data.raidType - Тип рейда
   * @param {string} data.location - Локация
   */
  async onRaidStart(data) {
    const message = `🎯 **RAID STARTED**\n` +
      `**Type:** ${data.raidType}\n` +
      `**Location:** ${data.location}`;
    
    await this.send(message, 'raid');
  }

  /**
   * Отправка уведомления о заполнении инвентаря
   * @param {Object} data
   * @param {number} data.fillPercent - Процент заполнения
   * @param {Array} [data.valuableItems] - Ценные предметы
   */
  async onInventoryFull(data) {
    const message = `📦 **INVENTORY FULL**\n` +
      `**Fill:** ${data.fillPercent}%\n` +
      `**Valuables:** ${data.valuableItems?.join(', ') || 'None'}`;
    
    await this.send(message, 'inventory');
  }

  /**
   * Основная метода отправки уведомления
   * @param {string} message - Текст сообщения
   * @param {string} type - Тип уведомления
   * @param {boolean} [highPriority=false] - Высокий приоритет (без rate limit)
   */
  async send(message, type, highPriority = false) {
    if (!this.enabled) {
      this.logger?.warn('[NotificationService] Service disabled, skipping:', message);
      return;
    }

    // Rate limiting для не-priority уведомлений
    if (!highPriority) {
      const now = Date.now();
      const timeSinceLast = now - this.lastNotificationTime;
      if (timeSinceLast < this.rateLimitDelay) {
        this.logger?.debug('[NotificationService] Rate limited, queuing...');
        if (this.notificationQueue.length < this.maxQueueSize) {
          this.notificationQueue.push({ message, type, timestamp: now });
        }
        return;
      }
      this.lastNotificationTime = now;
    }

    this.emit('sending', { message, type });

    const promises = [];

    // Discord
    if (this.discordWebhookUrl) {
      promises.push(this._sendDiscord(message, type));
    }

    // Telegram
    if (this.telegramBotToken && this.telegramChatId) {
      promises.push(this._sendTelegram(message, type));
    }

    try {
      await Promise.all(promises);
      this.logger?.info(`[NotificationService] Sent ${type} notification`);
      this.emit('sent', { message, type });
    } catch (err) {
      this.logger?.error('[NotificationService] Failed to send notification', { error: err.message });
      this.emit('error', { error: err, type });
    }
  }

  /**
   * Отправка в Discord через webhook
   * @param {string} message
   * @param {string} type
   * @private
   */
  async _sendDiscord(message, type) {
    const colors = {
      death: 0xe74c3c,
      attack: 0xe67e22,
      error: 0xc0392b,
      disconnect: 0x95a5a6,
      captcha: 0x2ecc71,
      raid: 0x9b59b6,
      inventory: 0xf39c12
    };

    const payload = {
      embeds: [{
        title: `🤖 Digital Farmer Alert`,
        description: message,
        color: colors[type] || 0x3498db,
        timestamp: new Date().toISOString(),
        footer: { text: 'Digital Farmer Bot v2.0' }
      }]
    };

    const response = await fetch(this.discordWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Discord API returned ${response.status}`);
    }
  }

  /**
   * Отправка в Telegram через Bot API
   * @param {string} message
   * @param {string} type
   * @private
   */
  async _sendTelegram(message, type) {
    const url = `https://api.telegram.org/bot${this.telegramBotToken}/sendMessage`;
    
    const parseMode = 'Markdown';
    
    const payload = {
      chat_id: this.telegramChatId,
      text: message,
      parse_mode: parseMode
    };

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      throw new Error(`Telegram API returned ${response.status}`);
    }
  }

  /**
   * Обработка очереди уведомлений
   */
  async processQueue() {
    while (this.notificationQueue.length > 0) {
      const now = Date.now();
      const timeSinceLast = now - this.lastNotificationTime;
      
      if (timeSinceLast >= this.rateLimitDelay) {
        const item = this.notificationQueue.shift();
        await this.send(item.message, item.type, false);
      } else {
        break;
      }
    }
  }

  /**
   * Запуск периодической обработки очереди
   * @returns {NodeJS.Timeout}
   */
  startQueueProcessor() {
    return setInterval(() => this.processQueue(), this.rateLimitDelay);
  }

  /**
   * Включить сервис
   */
  enable() {
    this.enabled = true;
    this.logger?.info('[NotificationService] Enabled');
  }

  /**
   * Выключить сервис
   */
  disable() {
    this.enabled = false;
    this.logger?.info('[NotificationService] Disabled');
  }

  /**
   * Получить статистику
   * @returns {Object}
   */
  getStats() {
    return {
      enabled: this.enabled,
      queueLength: this.notificationQueue.length,
      discordConfigured: !!this.discordWebhookUrl,
      telegramConfigured: !!(this.telegramBotToken && this.telegramChatId)
    };
  }
}

export default NotificationService;
