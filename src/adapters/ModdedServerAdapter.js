/**
 * @file ModdedServerAdapter.js
 * @description Адаптер для серверов с плагинами (Essentials, WorldGuard, Economy) и модами
 */

import { ServerAdapter } from './ServerAdapter.js';

export class ModdedServerAdapter extends ServerAdapter {
  /**
   * @param {import('mineflayer').Bot} bot 
   */
  constructor(bot) {
    super(bot);
    this.balance = 0;
    this.hasWorldGuard = false;
  }

  /** @override */
  getServerType() {
    return 'spigot/paper/modded';
  }

  /**
   * Запрос баланса через /balance
   */
  checkBalance() {
    if (this.bot) {
      this.bot.chat('/balance');
    }
  }

  /** 
   * @override 
   * @param {string} message
   */
  handleServerMessage(message) {

    // Парсинг баланса из плагина Essentials (например: "Balance: $1,250.00")
    const balMatch = message.match(/Balance:\s*\$?([\d,]+(\.\d+)?)/i);
    if (balMatch) {
      this.balance = parseFloat(balMatch[1].replace(/,/g, ''));
      return true;
    }

    // Детекция защиты региона WorldGuard ("You cannot break blocks here")
    if (message.includes('cannot break blocks here') || message.includes('Hey! Sorry, but you can\'t')) {
      this.hasWorldGuard = true;
      return true;
    }

    return false;
  }
}
