/**
 * @file AutoUpdater.js
 * @description Автоматическое обновление бота при новых версиях
 */

import fs from 'fs';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';

const execAsync = promisify(exec);

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class AutoUpdater {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {boolean} [options.enabled]
   * @param {number} [options.checkIntervalMs]
   * @param {string} [options.repoUrl]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;
    this.enabled = options.enabled ?? false;
    this.checkIntervalMs = options.checkIntervalMs ?? 3600000; // 1 час
    this.repoUrl = options.repoUrl || '';
    
    this._timer = null;
    this._isUpdating = false;
    this._lastCheck = 0;
  }

  /**
   * Запуск периодической проверки обновлений
   */
  start() {
    if (!this.enabled || this._timer) return;
    
    this.logger?.info('[AutoUpdater] Started, checking every', this.checkIntervalMs / 1000, 'seconds');
    
    this._timer = setInterval(() => this._checkForUpdates(), this.checkIntervalMs);
    this._timer.unref?.();
    
    // Первая проверка через 10 секунд после старта
    setTimeout(() => this._checkForUpdates(), 10000);
  }

  /**
   * Остановка
   */
  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this.logger?.info('[AutoUpdater] Stopped');
  }

  /**
   * Проверка наличия обновлений
   * @private
   */
  async _checkForUpdates() {
    if (this._isUpdating) return;
    
    const now = Date.now();
    if (now - this._lastCheck < this.checkIntervalMs) return;
    this._lastCheck = now;
    
    try {
      // Проверяем git remote
      const { stdout } = await execAsync('git fetch origin && git status -uno');
      
      if (stdout.includes('behind')) {
        this.logger?.info('[AutoUpdater] New version available!');
        this.eventBus?.emitEvent('updater:available', {});
        
        // Автоматическое обновление если включено
        if (this.enabled) {
          await this._performUpdate();
        }
      }
    } catch (err) {
      // Git не настроен или нет remote — игнорируем
      this.logger?.debug('[AutoUpdater] Update check skipped:', err.message);
    }
  }

  /**
   * Выполнение обновления
   * @private
   */
  async _performUpdate() {
    if (this._isUpdating) return;
    this._isUpdating = true;
    
    this.logger?.info('[AutoUpdater] Starting update...');
    this.eventBus?.emitEvent('updater:started', {});
    
    try {
      // Pull изменений
      await execAsync('git pull origin main');
      
      // Установка зависимостей
      await execAsync('npm install');
      
      this.logger?.info('[AutoUpdater] Update completed, restarting...');
      this.eventBus?.emitEvent('updater:completed', {});
      
      // Перезапуск через PM2 или прямой exit
      if (process.env.PM2_HOME) {
        await execAsync('pm2 restart digital-farmer');
      } else {
        process.exit(0); // PM2 или внешний watchdog перезапустит
      }
    } catch (err) {
      this.logger?.error('[AutoUpdater] Update failed:', err.message);
      this.eventBus?.emitEvent('updater:failed', { error: err.message });
    } finally {
      this._isUpdating = false;
    }
  }

  /**
   * Ручная проверка обновлений
   * @returns {Promise<boolean>}
   */
  async checkNow() {
    await this._checkForUpdates();
    return this._isUpdating;
  }
}
