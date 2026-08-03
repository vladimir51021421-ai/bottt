import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';

/**
 * @file ConfigHotReloader.js
 * @description Hot-reload конфигурации без перезапуска бота
 * Мониторит файлы конфигурации и автоматически перечитывает их при изменениях
 */

export class ConfigHotReloader extends EventEmitter {
  /**
   * @param {Object} options
   * @param {string[]} options.files - Массив путей к файлам для мониторинга
   * @param {Function} options.onReload - Callback при успешной перезагрузке
   * @param {Function} options.onError - Callback при ошибке
   */
  constructor(options = {}) {
    super();
    this.files = options.files || [];
    this.onReload = options.onReload || (() => {});
    this.onError = options.onError || (() => {});
    this.watchers = new Map();
    this.configCache = new Map();
    this.debounceTimers = new Map();
    this.enabled = true;
  }

  /**
   * Запуск мониторинга файлов конфигурации
   */
  start() {
    if (!this.enabled) return;
    
    for (const filePath of this.files) {
      this.watchFile(filePath);
    }
    
    console.log('[ConfigHotReloader] Started watching', this.files.length, 'files');
    this.emit('started', { files: this.files });
  }

  /**
   * Остановка мониторинга
   */
  stop() {
    for (const [filePath, watcher] of this.watchers.entries()) {
      try {
        watcher.close();
      } catch (err) {
        // Ignore close errors
      }
    }
    this.watchers.clear();
    
    for (const timer of Object.values(this.debounceTimers)) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
    
    console.log('[ConfigHotReloader] Stopped watching');
    this.emit('stopped');
  }

  /**
   * Настройка_watchera для файла
   * @param {string} filePath
   * @private
   */
  watchFile(filePath) {
    const absolutePath = path.resolve(filePath);
    
    if (!fs.existsSync(absolutePath)) {
      console.warn('[ConfigHotReloader] File does not exist:', absolutePath);
      return;
    }

    // Читаем начальное состояние
    this.loadConfig(absolutePath);

    try {
      const watcher = fs.watch(absolutePath, (eventType) => {
        if (eventType === 'change') {
          this.debouncedReload(absolutePath);
        }
      });

      this.watchers.set(absolutePath, watcher);
    } catch (err) {
      console.error('[ConfigHotReloader] Failed to watch file:', absolutePath, err.message);
      this.onError(err, filePath);
      this.emit('error', { error: err, file: filePath });
    }
  }

  /**
   * Debounced перезагрузка конфига
   * @param {string} filePath
   * @private
   */
  debouncedReload(filePath) {
    if (this.debounceTimers.has(filePath)) {
      clearTimeout(this.debounceTimers.get(filePath));
    }

    const timer = setTimeout(() => {
      this.loadConfig(filePath);
      this.debounceTimers.delete(filePath);
    }, 500); // 500ms debounce

    this.debounceTimers.set(filePath, timer);
  }

  /**
   * Загрузка конфигурации из файла
   * @param {string} filePath
   * @returns {Object|null}
   */
  loadConfig(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf8');
      let config;

      if (filePath.endsWith('.json')) {
        config = JSON.parse(content);
      } else if (filePath.endsWith('.js')) {
        // Для JS файлов требуется dynamic import (осторожно с безопасностью)
        delete require.cache[require.resolve(filePath)];
        config = require(filePath);
      } else {
        console.warn('[ConfigHotReloader] Unknown config format:', filePath);
        return null;
      }

      const oldConfig = this.configCache.get(filePath);
      this.configCache.set(filePath, config);

      console.log('[ConfigHotReloader] Reloaded config:', filePath);
      
      this.emit('reloaded', {
        file: filePath,
        oldConfig,
        newConfig: config,
        timestamp: Date.now()
      });

      this.onReload(filePath, config, oldConfig);

      return config;
    } catch (err) {
      console.error('[ConfigHotReloader] Failed to load config:', filePath, err.message);
      this.onError(err, filePath);
      this.emit('error', { error: err, file: filePath });
      return null;
    }
  }

  /**
   * Получить закэшированную конфигурацию
   * @param {string} filePath
   * @returns {Object|undefined}
   */
  getConfig(filePath) {
    return this.configCache.get(path.resolve(filePath));
  }

  /**
   * Получить все закэшированные конфигурации
   * @returns {Map<string, Object>}
   */
  getAllConfigs() {
    return new Map(this.configCache);
  }

  /**
   * Добавить файл для мониторинга на лету
   * @param {string} filePath
   */
  addFile(filePath) {
    if (!this.files.includes(filePath)) {
      this.files.push(filePath);
      this.watchFile(filePath);
    }
  }

  /**
   * Удалить файл из мониторинга
   * @param {string} filePath
   */
  removeFile(filePath) {
    const absolutePath = path.resolve(filePath);
    const index = this.files.indexOf(absolutePath);
    if (index !== -1) {
      this.files.splice(index, 1);
    }

    const watcher = this.watchers.get(absolutePath);
    if (watcher) {
      watcher.close();
      this.watchers.delete(absolutePath);
    }

    this.configCache.delete(absolutePath);
  }
}

export default ConfigHotReloader;
