/**
 * @file BackupManager.js
 * @description Автоматический бэкап SQLite и конфигов с ротацией
 */

import fs from 'fs';
import path from 'path';
import { createGzip } from 'zlib';
import { pipeline } from 'stream/promises';
import { createReadStream, createWriteStream } from 'fs';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class BackupManager {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {boolean} [options.enabled]
   * @param {number} [options.intervalMs]
   * @param {string} [options.backupDir]
   * @param {number} [options.maxBackups]
   * @param {string[]} [options.includePaths]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;
    this.enabled = options.enabled ?? true;
    this.intervalMs = options.intervalMs ?? 3600000; // 1 час
    this.backupDir = path.resolve(process.cwd(), options.backupDir || './backups');
    this.maxBackups = options.maxBackups ?? 10;
    this.includePaths = options.includePaths || [
      './data',
      './config/settings.json'
    ];

    this._timer = null;
    this._isBackingUp = false;
  }

  /**
   * Запуск периодического бэкапа
   */
  start() {
    if (!this.enabled || this._timer) return;

    this._ensureBackupDir();
    this.logger?.info(`[Backup] Started, interval: ${this.intervalMs / 1000}s`);

    this._timer = setInterval(() => this._performBackup(), this.intervalMs);
    if (typeof this._timer.unref === 'function') this._timer.unref();

    // Первый бэкап через 30 секунд
    setTimeout(() => this._performBackup(), 30000);
  }

  /**
   * Остановка
   */
  stop() {
    if (this._timer) {
      clearInterval(this._timer);
      this._timer = null;
    }
    this.logger?.info('[Backup] Stopped');
  }

  /**
   * Выполнение бэкапа
   * @returns {Promise<string|null>} Путь к бэкапу или null
   */
  async _performBackup() {
    if (this._isBackingUp) return null;
    this._isBackingUp = true;

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const backupName = `backup_${timestamp}`;
    const backupPath = path.join(this.backupDir, backupName);

    try {
      this._ensureBackupDir();
      fs.mkdirSync(backupPath, { recursive: true });

      let backedUp = 0;

      for (const includePath of this.includePaths) {
        const resolved = path.resolve(process.cwd(), includePath);
        
        if (!fs.existsSync(resolved)) continue;

        const stat = fs.statSync(resolved);
        const destName = path.basename(resolved);
        const destPath = path.join(backupPath, destName);

        if (stat.isDirectory()) {
          await this._copyDirCompressed(resolved, destPath);
        } else {
          fs.copyFileSync(resolved, destPath);
        }
        backedUp++;
      }

      // Ротация старых бэкапов
      this._rotateBackups();

      this.logger?.info(`[Backup] Created: ${backupName} (${backedUp} items)`);
      this.eventBus?.emitEvent('backup:completed', { path: backupPath, items: backedUp });

      return backupPath;

    } catch (err) {
      this.logger?.error('[Backup] Failed', { error: err.message });
      this.eventBus?.emitEvent('backup:failed', { error: err.message });
      
      // Очистка неудачного бэкапа
      try {
        if (fs.existsSync(backupPath)) {
          fs.rmSync(backupPath, { recursive: true, force: true });
        }
      } catch { /* ignore */ }
      
      return null;
    } finally {
      this._isBackingUp = false;
    }
  }

  /**
   * Копирование директории со сжатием SQLite файлов
   * @param {string} src
   * @param {string} dest
   * @private
   */
  async _copyDirCompressed(src, dest) {
    fs.mkdirSync(dest, { recursive: true });
    
    const entries = fs.readdirSync(src, { withFileTypes: true });
    
    for (const entry of entries) {
      const srcPath = path.join(src, entry.name);
      const destPath = path.join(dest, entry.name);

      if (entry.isDirectory()) {
        await this._copyDirCompressed(srcPath, destPath);
      } else if (entry.name.endsWith('.db') || entry.name.endsWith('.sqlite')) {
        // Сжимаем базы данных
        await this._compressFile(srcPath, destPath + '.gz');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
  }

  /**
   * Сжатие файла через gzip
   * @param {string} src
   * @param {string} dest
   * @private
   */
  async _compressFile(src, dest) {
    const gzip = createGzip({ level: 6 });
    const source = createReadStream(src);
    const destination = createWriteStream(dest);
    await pipeline(source, gzip, destination);
  }

  /**
   * Ротация старых бэкапов
   * @private
   */
  _rotateBackups() {
    try {
      const backups = fs.readdirSync(this.backupDir)
        .filter(name => name.startsWith('backup_'))
        .map(name => ({
          name,
          path: path.join(this.backupDir, name),
          time: fs.statSync(path.join(this.backupDir, name)).mtimeMs
        }))
        .sort((a, b) => b.time - a.time);

      // Удаляем лишние
      for (let i = this.maxBackups; i < backups.length; i++) {
        fs.rmSync(backups[i].path, { recursive: true, force: true });
        this.logger?.debug(`[Backup] Rotated out: ${backups[i].name}`);
      }
    } catch (err) {
      this.logger?.warn('[Backup] Rotation failed', { error: err.message });
    }
  }

  /**
   * @private
   */
  _ensureBackupDir() {
    if (!fs.existsSync(this.backupDir)) {
      fs.mkdirSync(this.backupDir, { recursive: true });
    }
  }

  /**
   * Ручной бэкап
   * @returns {Promise<string|null>}
   */
  async backupNow() {
    return this._performBackup();
  }

  /**
   * Список доступных бэкапов
   * @returns {Array<{ name: string, path: string, size: number, created: Date }>}
   */
  listBackups() {
    try {
      if (!fs.existsSync(this.backupDir)) return [];
      
      return fs.readdirSync(this.backupDir)
        .filter(name => name.startsWith('backup_'))
        .map(name => {
          const backupPath = path.join(this.backupDir, name);
          const stat = fs.statSync(backupPath);
          return {
            name,
            path: backupPath,
            size: this._getDirSize(backupPath),
            created: stat.mtime
          };
        })
        .sort((a, b) => b.created.getTime() - a.created.getTime());
    } catch {
      return [];
    }
  }

  /**
   * @param {string} dirPath
   * @returns {number}
   * @private
   */
  _getDirSize(dirPath) {
    let size = 0;
    try {
      const entries = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          size += this._getDirSize(fullPath);
        } else {
          size += fs.statSync(fullPath).size;
        }
      }
    } catch { /* ignore */ }
    return size;
  }
}