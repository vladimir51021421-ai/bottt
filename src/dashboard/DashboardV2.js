/**
 * @file DashboardV2.js
 * @description Web Dashboard v2 — SPA с real-time картой мира
 * Использует WebSocket для real-time обновлений и Canvas для карты
 */

import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { LIMITS } from '../config/constants.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

export class DashboardV2 {
  /**
   * @param {Bot} bot
   * @param {SQLiteMemoryStorage} [storage]
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.port]
   * @param {boolean} [options.enabled]
   */
  constructor(bot, storage = undefined, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    this.port = options.port || 3002;
    this.enabled = options.enabled ?? true;

    this.app = express();
    this.server = http.createServer(this.app);
    this._isRunning = false;

    // WebSocket clients
    this._wsClients = new Set();
    this._maxWsClients = LIMITS.MAX_SSE_CLIENTS || 50;

    // World map data cache
    this._mapCache = new Map();
    this._mapCacheMaxSize = 10000;

    this._setupRoutes();
    this._bindEventBus();
  }

  /** @private */
  _setupRoutes() {
    this.app.use(express.json({ limit: '10kb' }));

    // Статика SPA
    const publicPath = path.resolve(process.cwd(), 'src/dashboard/public/v2');
    this._ensurePublicDir(publicPath);
    this.app.use(express.static(publicPath));

    // SPA fallback — все неизвестные роуты на index.html
    this.app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/') || req.path.startsWith('/ws')) {
        return next();
      }
      res.sendFile(path.join(publicPath, 'index.html'));
    });

    // === API Routes ===

    // Полный статус бота
    this.app.get('/api/v2/status', (req, res) => {
      try {
        res.json(this._getFullStatus());
      } catch (err) {
        this.logger?.error('[DashboardV2] /api/v2/status error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // Карта мира (чанки вокруг бота)
    this.app.get('/api/v2/map', (req, res) => {
      try {
        const radius = Math.min(parseInt(req.query.radius) || 32, 128);
        res.json(this._getWorldMap(radius));
      } catch (err) {
        this.logger?.error('[DashboardV2] /api/v2/map error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // Сущности рядом
    this.app.get('/api/v2/entities', (req, res) => {
      try {
        res.json(this._getNearbyEntities());
      } catch (err) {
        this.logger?.error('[DashboardV2] /api/v2/entities error', { error: err.message });
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // История событий
    this.app.get('/api/v2/events', (req, res) => {
      try {
        const limit = Math.min(parseInt(req.query.limit) || 50, 200);
        const type = req.query.type;
        if (this.storage) {
          const events = type 
            ? this.storage.getEvents(type, limit)
            : this.storage.getEvents('agent:goal_selected', limit);
          res.json(events);
        } else {
          res.json([]);
        }
      } catch (err) {
        res.json([]);
      }
    });

    // Команда боту
    this.app.post('/api/v2/command', (req, res) => {
      try {
        const { command, type } = req.body;
        
        if (!command || typeof command !== 'string' || command.length > 256) {
          return res.status(400).json({ error: 'Invalid command' });
        }

        if (type === 'chat' && this.bot) {
          this.bot.chat(command);
        } else if (type === 'event' && this.eventBus) {
          this.eventBus.emitEvent(command, req.body.payload || {});
        }

        res.json({ success: true });
      } catch (err) {
        res.status(500).json({ error: 'Internal error' });
      }
    });

    // Health check
    this.app.get('/health', (req, res) => {
      res.json({ status: 'ok', timestamp: Date.now(), version: '2.0' });
    });
  }

  /**
   * Полный статус бота
   * @returns {Object}
   * @private
   */
  _getFullStatus() {
    if (!this.bot || !this.bot.entity) {
      return { online: false };
    }

    const pos = this.bot.entity.position;
    const inv = this.bot.inventory.items();

    return {
      online: true,
      username: this.bot.username,
      health: this.bot.health,
      food: this.bot.food,
      saturation: this.bot.foodSaturation,
      oxygen: this.bot.oxygenLevel,
      position: {
        x: Math.floor(pos.x),
        y: Math.floor(pos.y),
        z: Math.floor(pos.z)
      },
      dimension: this.bot.game?.dimension || 'overworld',
      gameMode: this.bot.game?.gameMode || 'survival',
      time: {
        day: this.bot.time?.day || 0,
        timeOfDay: this.bot.time?.timeOfDay || 0,
        isDay: (this.bot.time?.timeOfDay || 0) < 13000
      },
      experience: {
        level: this.bot.experience?.level || 0,
        points: this.bot.experience?.points || 0
      },
      inventory: {
        items: inv.map(i => ({ name: i.name, count: i.count, slot: i.slot })),
        totalSlots: inv.length,
        emptySlots: this.bot.inventory.emptySlotCount()
      },
      players: Object.values(this.bot.players)
        .filter(p => p.username !== this.bot.username)
        .map(p => ({
          username: p.username,
          ping: p.ping,
          distance: p.entity?.position?.distanceTo(pos)?.toFixed(1)
        }))
    };
  }

  /**
   * Карта мира вокруг бота
   * @param {number} radius
   * @returns {Object}
   * @private
   */
  _getWorldMap(radius) {
    if (!this.bot?.entity) return { blocks: [], center: null };

    const pos = this.bot.entity.position;
    const blocks = [];
    const step = Math.max(1, Math.floor(radius / 32)); // Адаптивный шаг

    for (let dx = -radius; dx <= radius; dx += step) {
      for (let dz = -radius; dz <= radius; dz += step) {
        const x = Math.floor(pos.x) + dx;
        const z = Math.floor(pos.z) + dz;
        const key = `${x},${z}`;

        // Проверяем кэш
        if (this._mapCache.has(key)) {
          blocks.push(this._mapCache.get(key));
          continue;
        }

        // Сканируем столбец
        const column = this._scanColumn(x, z);
        if (column) {
          blocks.push(column);
          
          // Кэшируем
          if (this._mapCache.size < this._mapCacheMaxSize) {
            this._mapCache.set(key, column);
          }
        }
      }
    }

    return {
      center: { x: Math.floor(pos.x), y: Math.floor(pos.y), z: Math.floor(pos.z) },
      radius,
      blocks
    };
  }

  /**
   * Сканирование столбца блоков
   * @param {number} x
   * @param {number} z
   * @returns {Object|null}
   * @private
   */
  _scanColumn(x, z) {
    try {
      // Находим поверхность (сверху вниз)
      for (let y = 320; y >= -64; y--) {
        const block = this.bot.blockAt({ x, y, z });
        if (block && block.name !== 'air' && block.name !== 'cave_air') {
          return {
            x, z,
            y,
            name: block.name,
            biome: block.biome?.name || 'unknown'
          };
        }
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Ближайшие сущности
   * @returns {Array}
   * @private
   */
  _getNearbyEntities() {
    if (!this.bot?.entity) return [];

    const pos = this.bot.entity.position;
    const entities = [];

    for (const entity of Object.values(this.bot.entities)) {
      if (!entity.position) continue;
      
      const dist = entity.position.distanceTo(pos);
      if (dist > 64) continue;

      entities.push({
        id: entity.id,
        name: entity.name,
        type: entity.type,
        position: {
          x: Math.floor(entity.position.x),
          y: Math.floor(entity.position.y),
          z: Math.floor(entity.position.z)
        },
        distance: dist.toFixed(1),
        health: entity.health
      });
    }

    return entities.sort((a, b) => parseFloat(a.distance) - parseFloat(b.distance));
  }

  /**
   * Создание директории для SPA
   * @param {string} publicPath
   * @private
   */
  _ensurePublicDir(publicPath) {
    if (!fs.existsSync(publicPath)) {
      fs.mkdirSync(publicPath, { recursive: true });
    }

    // Создаём index.html если не существует
    const indexPath = path.join(publicPath, 'index.html');
    if (!fs.existsSync(indexPath)) {
      fs.writeFileSync(indexPath, this._getDefaultHtml());
    }
  }

  /**
   * HTML по умолчанию для SPA
   * @returns {string}
   * @private
   */
  _getDefaultHtml() {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Digital Farmer Dashboard v2</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: 'Segoe UI', sans-serif; background: #1a1a2e; color: #eee; }
    .container { display: flex; height: 100vh; }
    .sidebar { width: 300px; background: #16213e; padding: 20px; overflow-y: auto; }
    .main { flex: 1; display: flex; flex-direction: column; }
    .map-container { flex: 1; position: relative; background: #0f0f23; }
    #mapCanvas { width: 100%; height: 100%; }
    .status-bar { background: #16213e; padding: 10px 20px; display: flex; gap: 20px; }
    .status-item { display: flex; align-items: center; gap: 5px; }
    .status-value { font-weight: bold; color: #4ecca3; }
    h2 { color: #4ecca3; margin-bottom: 15px; font-size: 14px; text-transform: uppercase; }
    .panel { background: #1a1a2e; border-radius: 8px; padding: 15px; margin-bottom: 15px; }
    .entity-list { max-height: 200px; overflow-y: auto; }
    .entity-item { padding: 5px; border-bottom: 1px solid #333; font-size: 12px; }
    .health-bar { width: 100%; height: 8px; background: #333; border-radius: 4px; overflow: hidden; }
    .health-fill { height: 100%; background: linear-gradient(90deg, #e74c3c, #2ecc71); transition: width 0.3s; }
    .command-input { display: flex; gap: 10px; margin-top: 15px; }
    .command-input input { flex: 1; padding: 10px; border: none; border-radius: 5px; background: #0f0f23; color: #fff; }
    .command-input button { padding: 10px 20px; border: none; border-radius: 5px; background: #4ecca3; color: #1a1a2e; cursor: pointer; font-weight: bold; }
    .online-indicator { width: 10px; height: 10px; border-radius: 50%; background: #2ecc71; animation: pulse 2s infinite; }
    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
  </style>
</head>
<body>
  <div class="container">
    <div class="sidebar">
      <div class="panel">
        <h2>🤖 Bot Status</h2>
        <div id="botStatus">Loading...</div>
      </div>
      <div class="panel">
        <h2>❤️ Health</h2>
        <div class="health-bar"><div class="health-fill" id="healthBar" style="width: 100%"></div></div>
        <div id="healthText" style="margin-top: 5px; font-size: 12px;">20/20</div>
      </div>
      <div class="panel">
        <h2>📍 Position</h2>
        <div id="position">X: 0, Y: 0, Z: 0</div>
      </div>
      <div class="panel">
        <h2>👥 Nearby Entities</h2>
        <div class="entity-list" id="entityList">Loading...</div>
      </div>
      <div class="panel">
        <h2>💬 Command</h2>
        <div class="command-input">
          <input type="text" id="cmdInput" placeholder="Type command (e.g., /help, farm, mine)...">
          <button onclick="sendCommand()">Send</button>
        </div>
      </div>
    </div>
    <div class="main">
      <div class="status-bar">
        <div class="status-item">
          <div class="online-indicator"></div>
          <span id="onlineStatus">Online</span>
        </div>
        <div class="status-item">🍖 <span class="status-value" id="foodValue">20</span></div>
        <div class="status-item">⏰ <span class="status-value" id="timeValue">Day</span></div>
        <div class="status-item">🌍 <span class="status-value" id="dimValue">Overworld</span></div>
      </div>
      <div class="map-container">
        <canvas id="mapCanvas"></canvas>
      </div>
    </div>
  </div>

  <script>
    const canvas = document.getElementById('mapCanvas');
    const ctx = canvas.getContext('2d');
    let botPos = { x: 0, y: 0, z: 0 };
    let mapData = [];

    function resize() {
      canvas.width = canvas.parentElement.clientWidth;
      canvas.height = canvas.parentElement.clientHeight;
      drawMap();
    }
    window.addEventListener('resize', resize);

    async function fetchStatus() {
      try {
        const res = await fetch('/api/v2/status');
        const data = await res.json();
        updateUI(data);
      } catch (e) { console.error(e); }
    }

    async function fetchMap() {
      try {
        const res = await fetch('/api/v2/map?radius=32');
        const data = await res.json();
        mapData = data.blocks || [];
        if (data.center) botPos = data.center;
        drawMap();
      } catch (e) { console.error(e); }
    }

    async function fetchEntities() {
      try {
        const res = await fetch('/api/v2/entities');
        const data = await res.json();
        updateEntities(data);
      } catch (e) { console.error(e); }
    }

    function updateUI(data) {
      if (!data.online) {
        document.getElementById('onlineStatus').textContent = 'Offline';
        return;
      }
      document.getElementById('botStatus').innerHTML = 
        '<strong>' + data.username + '</strong><br>Level: ' + data.experience.level;
      document.getElementById('healthBar').style.width = (data.health / 20 * 100) + '%';
      document.getElementById('healthText').textContent = data.health + '/20';
      document.getElementById('position').textContent = 
        'X: ' + data.position.x + ', Y: ' + data.position.y + ', Z: ' + data.position.z;
      document.getElementById('foodValue').textContent = data.food;
      document.getElementById('timeValue').textContent = data.time.isDay ? 'Day' : 'Night';
      document.getElementById('dimValue').textContent = data.dimension;
      botPos = data.position;
    }

    function updateEntities(entities) {
      const list = document.getElementById('entityList');
      list.innerHTML = entities.slice(0, 10).map(e => 
        '<div class="entity-item">' + e.name + ' (' + e.distance + 'm)</div>'
      ).join('') || 'No entities nearby';
    }

    function drawMap() {
      if (!ctx || mapData.length === 0) return;
      const w = canvas.width, h = canvas.height;
      const scale = Math.min(w, h) / 80;
      ctx.fillStyle = '#0f0f23';
      ctx.fillRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2;
      const colors = {
        grass_block: '#2ecc71', dirt: '#8b4513', stone: '#7f8c8d',
        water: '#3498db', sand: '#f4d03f', oak_log: '#5d4037',
        oak_leaves: '#27ae60', gravel: '#95a5a6', bedrock: '#2c3e50'
      };
      for (const block of mapData) {
        const x = cx + (block.x - botPos.x) * scale;
        const y = cy + (block.z - botPos.z) * scale;
        ctx.fillStyle = colors[block.name] || '#555';
        ctx.fillRect(x - scale/2, y - scale/2, scale, scale);
      }
      // Bot marker
      ctx.fillStyle = '#e74c3c';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    function sendCommand() {
      const input = document.getElementById('cmdInput');
      const cmd = input.value.trim();
      if (!cmd) return;
      fetch('/api/v2/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command: cmd, type: 'chat' })
      });
      input.value = '';
    }

    document.getElementById('cmdInput').addEventListener('keypress', e => {
      if (e.key === 'Enter') sendCommand();
    });

    // Init
    resize();
    fetchStatus();
    fetchMap();
    fetchEntities();
    setInterval(fetchStatus, 2000);
    setInterval(fetchMap, 5000);
    setInterval(fetchEntities, 3000);
  </script>
</body>
</html>`;
  }

  /** @private */
  _bindEventBus() {
    if (!this.eventBus) return;

    const eventsToRelay = [
      'plan:start', 'plan:step', 'plan:complete',
      'agent:goal_selected', 'agent:tick',
      'navigation.started', 'navigation.finished',
      'combat.started', 'combat.finished',
      'bot.health_changed'
    ];

    for (const ev of eventsToRelay) {
      this.eventBus.onEvent(ev, (payload) => {
        this._broadcast({ type: ev, data: payload, timestamp: Date.now() });
      });
    }
  }

  /**
   * Broadcast всем WebSocket клиентам
   * @param {Object} message
   * @private
   */
  _broadcast(message) {
    const data = JSON.stringify(message);
    for (const client of this._wsClients) {
      try {
        client.write(`data: ${data}\n\n`);
      } catch {
        this._wsClients.delete(client);
      }
    }
  }

  /**
   * Запуск сервера
   * @returns {Promise<boolean>}
   */
  start() {
    return new Promise((resolve, reject) => {
      if (!this.enabled || this._isRunning) {
        resolve(true);
        return;
      }

      this.server.on('error', (err) => {
        this.logger?.error('[DashboardV2] Server error', { error: err.message });
        reject(err);
      });

      this.server.listen(this.port, () => {
        this._isRunning = true;
        this.logger?.info(`[DashboardV2] Running at http://localhost:${this.port}`);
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

      for (const client of this._wsClients) {
        try { client.end(); } catch { /* ignore */ }
      }
      this._wsClients.clear();

      this.server.close(() => {
        this._isRunning = false;
        this.logger?.info('[DashboardV2] Stopped');
        resolve(true);
      });

      setTimeout(() => {
        if (this._isRunning) {
          this._isRunning = false;
          resolve(true);
        }
      }, 5000);
    });
  }
}