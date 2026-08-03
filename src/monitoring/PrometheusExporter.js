/**
 * @file PrometheusExporter.js
 * @description Prometheus metrics exporter для Grafana
 */

import http from 'http';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * @typedef {Object} Metric
 * @property {string} name
 * @property {string} help
 * @property {'counter' | 'gauge' | 'histogram'} type
 * @property {Map<string, number>} values — label -> value
 */

export class PrometheusExporter {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.port]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;
    this.port = options.port || 9090;

    /** @type {Map<string, Metric>} */
    this._metrics = new Map();
    
    this._server = null;
    this._isRunning = false;

    this._registerDefaultMetrics();
    this._bindEvents();
  }

  /**
   * Регистрация метрик по умолчанию
   * @private
   */
  _registerDefaultMetrics() {
    // Счётчики
    this.registerCounter('bot_actions_total', 'Total bot actions');
    this.registerCounter('bot_errors_total', 'Total bot errors');
    this.registerCounter('bot_deaths_total', 'Total bot deaths');
    this.registerCounter('items_collected_total', 'Total items collected');
    this.registerCounter('blocks_mined_total', 'Total blocks mined');
    this.registerCounter('mobs_killed_total', 'Total mobs killed');
    
    // Gauges
    this.registerGauge('bot_health', 'Current bot health');
    this.registerGauge('bot_food', 'Current bot food level');
    this.registerGauge('bot_experience_level', 'Current experience level');
    this.registerGauge('inventory_slots_used', 'Used inventory slots');
    this.registerGauge('nearby_entities', 'Number of nearby entities');
    this.registerGauge('memory_usage_bytes', 'Memory usage in bytes');
    this.registerGauge('uptime_seconds', 'Bot uptime in seconds');
  }

  /**
   * Привязка к событиям
   * @private
   */
  _bindEvents() {
    if (!this.eventBus) return;

    // Счётчики событий
    this.eventBus.onEvent('combat:mob_killed', () => {
      this.increment('mobs_killed_total');
    });

    this.eventBus.onEvent('bot.death', () => {
      this.increment('bot_deaths_total');
    });

    this.eventBus.onEvent('inventory:item_collected', (data) => {
      this.increment('items_collected_total', { item: data.item || 'unknown' });
    });

    this.eventBus.onEvent('mining:block_mined', (data) => {
      this.increment('blocks_mined_total', { block: data.block || 'unknown' });
    });
  }

  /**
   * Регистрация counter метрики
   * @param {string} name
   * @param {string} help
   */
  registerCounter(name, help) {
    this._metrics.set(name, {
      name,
      help,
      type: 'counter',
      values: new Map()
    });
  }

  /**
   * Регистрация gauge метрики
   * @param {string} name
   * @param {string} help
   */
  registerGauge(name, help) {
    this._metrics.set(name, {
      name,
      help,
      type: 'gauge',
      values: new Map()
    });
  }

  /**
   * Инкремент counter
   * @param {string} name
   * @param {Object} [labels]
   */
  increment(name, labels = {}) {
    const metric = this._metrics.get(name);
    if (!metric || metric.type !== 'counter') return;

    const key = this._labelsToKey(labels);
    const current = metric.values.get(key) || 0;
    metric.values.set(key, current + 1);
  }

  /**
   * Установка gauge значения
   * @param {string} name
   * @param {number} value
   * @param {Object} [labels]
   */
  setGauge(name, value, labels = {}) {
    const metric = this._metrics.get(name);
    if (!metric || metric.type !== 'gauge') return;

    const key = this._labelsToKey(labels);
    metric.values.set(key, value);
  }

  /**
   * Обновление метрик бота
   * @param {Object} botState
   */
  updateBotMetrics(botState) {
    if (botState.health !== undefined) {
      this.setGauge('bot_health', botState.health);
    }
    if (botState.food !== undefined) {
      this.setGauge('bot_food', botState.food);
    }
    if (botState.experienceLevel !== undefined) {
      this.setGauge('bot_experience_level', botState.experienceLevel);
    }
    if (botState.inventoryUsed !== undefined) {
      this.setGauge('inventory_slots_used', botState.inventoryUsed);
    }
    if (botState.nearbyEntities !== undefined) {
      this.setGauge('nearby_entities', botState.nearbyEntities);
    }
    
    // Системные метрики
    const memUsage = process.memoryUsage();
    this.setGauge('memory_usage_bytes', memUsage.heapUsed);
    this.setGauge('uptime_seconds', process.uptime());
  }

  /**
   * Генерация Prometheus формата
   * @returns {string}
   */
  generateMetrics() {
    let output = '';

    for (const metric of this._metrics.values()) {
      output += `# HELP ${metric.name} ${metric.help}\n`;
      output += `# TYPE ${metric.name} ${metric.type}\n`;
      
      for (const [labels, value] of metric.values) {
        if (labels) {
          output += `${metric.name}{${labels}} ${value}\n`;
        } else {
          output += `${metric.name} ${value}\n`;
        }
      }
      
      output += '\n';
    }

    return output;
  }

  /**
   * Запуск HTTP сервера
   * @returns {Promise<boolean>}
   */
  start() {
    return new Promise((resolve, reject) => {
      if (this._isRunning) {
        resolve(true);
        return;
      }

      this._server = http.createServer((req, res) => {
        if (req.url === '/metrics') {
          res.writeHead(200, { 'Content-Type': 'text/plain' });
          res.end(this.generateMetrics());
        } else if (req.url === '/health') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ status: 'ok' }));
        } else {
          res.writeHead(404);
          res.end();
        }
      });

      this._server.on('error', (err) => {
        this.logger?.error('[Prometheus] Server error', { error: err.message });
        reject(err);
      });

      this._server.listen(this.port, () => {
        this._isRunning = true;
        this.logger?.info(`[Prometheus] Metrics at http://localhost:${this.port}/metrics`);
        resolve(true);
      });
    });
  }

  /**
   * Остановка сервера
   * @returns {Promise<void>}
   */
  stop() {
    return new Promise((resolve) => {
      if (!this._isRunning || !this._server) {
        resolve();
        return;
      }

      this._server.close(() => {
        this._isRunning = false;
        this.logger?.info('[Prometheus] Stopped');
        resolve();
      });
    });
  }

  /**
   * @param {Object} labels
   * @returns {string}
   * @private
   */
  _labelsToKey(labels) {
    const entries = Object.entries(labels);
    if (entries.length === 0) return '';
    return entries.map(([k, v]) => `${k}="${v}"`).join(',');
  }
}