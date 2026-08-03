/**
 * @file StatisticsAPI.js
 * @description REST API для внешней статистики
 */

import express from 'express';
import http from 'http';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 */

export class StatisticsAPI {
  /**
   * @param {SQLiteMemoryStorage} storage
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.port]
   */
  constructor(storage, logger = undefined, eventBus = undefined, options = {}) {
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    this.port = options.port || 3003;

    this.app = express();
    this.server = http.createServer(this.app);
    this._isRunning = false;

    // Счётчики
    this._counters = {
      blocksMined: 0,
      itemsCollected: 0,
      mobsKilled: 0,
      distanceTraveled: 0,
      deaths: 0,
      tradesCompleted: 0
    };

    this._startTime = Date.now();

    this._setupRoutes();
    this._bindEvents();
  }

  /** @private */
  _setupRoutes() {
    this.app.use(express.json());

    // CORS
    this.app.use((req, res, next) => {
      res.header('Access-Control-Allow-Origin', '*');
      res.header('Access-Control-Allow-Headers', 'Content-Type');
      next();
    });

    // Общая статистика
    this.app.get('/api/stats', (req, res) => {
      res.json(this._getFullStats());
    });

    // Счётчики
    this.app.get('/api/stats/counters', (req, res) => {
      res.json(this._counters);
    });

    // История событий
    this.app.get('/api/stats/events', (req, res) => {
      const limit = Math.min(parseInt(req.query.limit) || 100, 500);
      const type = req.query.type;
      
      try {
        const events = type 
          ? this.storage.getEvents(type, limit)
          : [];
        res.json(events);
      } catch {
        res.json([]);
      }
    });

    // Локации
    this.app.get('/api/stats/locations', (req, res) => {
      try {
        const locations = this.storage.getLocations(100);
        res.json(locations);
      } catch {
        res.json([]);
      }
    });

    // Uptime
    this.app.get('/api/stats/uptime', (req, res) => {
      const uptimeMs = Date.now() - this._startTime;
      res.json({
        startTime: this._startTime,
        uptimeMs,
        uptimeFormatted: this._formatUptime(uptimeMs)
      });
    });

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ status: 'ok', timestamp: Date.now() });
    });
  }

  /** @private */
  _bindEvents() {
    if (!this.eventBus) return;

    this.eventBus.onEvent('mining:block_mined', () => {
      this._counters.blocksMined++;
    });

    this.eventBus.onEvent('inventory:item_collected', () => {
      this._counters.itemsCollected++;
    });

    this.eventBus.onEvent('combat:mob_killed', () => {
      this._counters.mobsKilled++;
    });

    this.eventBus.onEvent('bot.death', () => {
      this._counters.deaths++;
    });

    this.eventBus.onEvent('trading:deal', () => {
      this._counters.tradesCompleted++;
    });

    this.eventBus.onEvent('navigation:distance', (data) => {
      this._counters.distanceTraveled += data.distance || 0;
    });
  }

  /**
   * Полная статистика
   * @returns {Object}
   * @private
   */
  _getFullStats() {
    return {
      counters: this._counters,
      uptime: {
        startTime: this._startTime,
        uptimeMs: Date.now() - this._startTime,
        uptimeFormatted: this._formatUptime(Date.now() - this._startTime)
      },
      memory: process.memoryUsage(),
      timestamp: Date.now()
    };
  }

  /**
   * Форматирование uptime
   * @param {number} ms
   * @returns {string}
   * @private
   */
  _formatUptime(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const days = Math.floor(hours / 24);

    if (days > 0) return `${days}d ${hours % 24}h ${minutes % 60}m`;
    if (hours > 0) return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  }

  /**
   * Инкремент счётчика
   * @param {string} counter
   * @param {number} [amount=1]
   */
  increment(counter, amount = 1) {
    if (this._counters[counter] !== undefined) {
      this._counters[counter] += amount;
    }
  }

  /**
   * Запуск сервера
   * @returns {Promise<boolean>}
   */
  start() {
    return new Promise((resolve, reject) => {
      if (this._isRunning) {
        resolve(true);
        return;
      }

      this.server.on('error', reject);

      this.server.listen(this.port, () => {
        this._isRunning = true;
        this.logger?.info(`[StatsAPI] Running at http://localhost:${this.port}/api/stats`);
        resolve(true);
      });
    });
  }

  /**
   * Остановка
   * @returns {Promise<void>}
   */
  stop() {
    return new Promise((resolve) => {
      if (!this._isRunning) {
        resolve();
        return;
      }

      this.server.close(() => {
        this._isRunning = false;
        resolve();
      });
    });
  }
}