/**
 * @file DashboardServer.js
 * @description Express HTTP-сервер с proper error handling и graceful shutdown
 */

import express from 'express';
import http from 'http';
import path from 'path';
import { LIMITS } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class DashboardServer {
  /**
   * @param {Bot} bot
   * @param {SQLiteMemoryStorage} [storage]
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {number} [port=3001]
   */
  constructor(bot, storage = undefined, logger = undefined, eventBus = undefined, port = 3001) {
    this.bot = bot;
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    this.port = port;

    this.app = express();
    this.server = http.createServer(this.app);
    this._isRunning = false;

    // SSE clients с лимитом
    this._sseClients = new Set();
    this._maxSseClients = LIMITS.MAX_SSE_CLIENTS || 50;

    this._setupRoutes();
    this._bindEventBus();
  }

  /** @private */
  _setupRoutes() {
    this.app.use(express.json({ limit: '10kb' }));

    // Статика
    const publicPath = path.resolve(process.cwd(), 'src/dashboard/public');
    this.app.use(express.static(publicPath));

    // API: Статус бота
    this.app.get('/api/status', (req, res) => {
      try {
        if (!this.bot || !this.bot.entity) {
          return res.json({ online: false });
        }

        res.json({
          online: true,
          username: this.bot.username,
          health: this.bot.health,
          food: this.bot.food,
          position: {
            x: Math.floor(this.bot.entity.position.x),
            y: Math.floor(this.bot.entity.position.y),
            z: Math.floor(this.bot.entity.position.z)
          },
          gameTime: this.bot.time?.timeOfDay || 0
        });
      } catch (err) {
        this.logger?.error('[Dashboard] /api/status error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // API: Инвентарь
    this.app.get('/api/inventory', (req, res) => {
      try {
        if (!this.bot) return res.json([]);
        const items = this.bot.inventory.items().map(i => ({
          name: i.name,
          count: i.count,
          slot: i.slot
        }));
        res.json(items);
      } catch (err) {
        this.logger?.error('[Dashboard] /api/inventory error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // API: Локации
    this.app.get('/api/locations', (req, res) => {
      try {
        if (!this.storage) return res.json([]);
        const locations = this.storage.getLocations(100);
        res.json(locations);
      } catch (err) {
        this.logger?.error('[Dashboard] /api/locations error', { error: err.message });
        res.json([]);
      }
    });

    // API: Отправка команды
    this.app.post('/api/command', (req, res) => {
      try {
        const { command } = req.body;
        
        // Валидация
        if (!command || typeof command !== 'string' || command.length > 256) {
          return res.status(400).json({ error: 'Invalid command' });
        }
        
        if (!this.bot) {
          return res.status(503).json({ error: 'Bot not connected' });
        }

        this.bot.chat(command);
        res.json({ success: true, command });
      } catch (err) {
        this.logger?.error('[Dashboard] /api/command error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // SSE: live events
    this.app.get('/events', (req, res) => {
      // Лимит клиентов
      if (this._sseClients.size >= this._maxSseClients) {
        return res.status(503).json({ error: 'Too many SSE clients' });
      }

      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
      });
      res.write('\n');

      const client = res;
      this._sseClients.add(client);

      req.on('close', () => {
        this._sseClients.delete(client);
      });

      req.on('error', (err) => {
        this.logger?.debug('[Dashboard] SSE client error', { error: err.message });
        this._sseClients.delete(client);
      });
    });

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ 
        status: 'ok', 
        timestamp: Date.now(),
        sseClients: this._sseClients.size
      });
    });
  }

  /**
   * Отправка SSE события
   * @private
   */
  _sendEvent(type, payload) {
    if (this._sseClients.size === 0) return;
    
    const data = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
    
    for (const res of this._sseClients) {
      try {
        res.write(data);
      } catch (err) {
        this.logger?.debug('[Dashboard] SSE write failed', { error: err.message });
        this._sseClients.delete(res);
      }
    }
  }

  /** @private */
  _bindEventBus() {
    if (!this.eventBus) return;

    const eventsToRelay = [
      'plan:start', 'plan:step', 'plan:complete', 'agent:goal_selected',
      'navigation.started', 'navigation.finished', 'combat.started', 'combat.finished'
    ];

    for (const ev of eventsToRelay) {
      this.eventBus.onEvent(ev, (payload) => {
        try {
          this._sendEvent(ev, payload || {});
        } catch (err) {
          this.logger?.debug('[Dashboard] Event relay failed', { event: ev, error: err.message });
        }
      });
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

      this.server.on('error', (err) => {
        this.logger?.error('[Dashboard] Server error', { error: err.message });
        reject(err);
      });

      this.server.listen(this.port, () => {
        this._isRunning = true;
        this.logger?.info(`[Dashboard] Running at http://localhost:${this.port}`);
        resolve(true);
      });
    });
  }

  /**
   * Остановка сервера
   * @returns {Promise<boolean>}
   */
  stop() {
    return new Promise((resolve) => {
      if (!this._isRunning) {
        resolve(true);
        return;
      }

      // Закрываем все SSE соединения
      for (const client of this._sseClients) {
        try {
          client.end();
        } catch (err) {
          // Игнорируем
        }
      }
      this._sseClients.clear();

      this.server.close(() => {
        this._isRunning = false;
        this.logger?.info('[Dashboard] Stopped');
        resolve(true);
      });

      // Таймаут на случай зависания
      setTimeout(() => {
        if (this._isRunning) {
          this._isRunning = false;
          resolve(true);
        }
      }, 5000);
    });
  }
}
