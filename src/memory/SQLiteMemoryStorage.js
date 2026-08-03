/**
 * @file SQLiteMemoryStorage.js
 * @description Хранилище на SQLite с WAL-режимом и graceful close
 */

import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class SQLiteMemoryStorage {
  /**
   * @param {string} [dbDir='./data']
   * @param {Logger} [logger]
   */
  constructor(dbDir = './data', logger = undefined) {
    this.dbDir = path.resolve(process.cwd(), dbDir);
    this.logger = logger;
    this._closed = false;
    this._ensureDir();

    const dbPath = path.join(this.dbDir, 'bot_memory.db');
    
    // Открываем с WAL-режимом для надёжности и производительности
    this.db = new Database(dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.pragma('foreign_keys = ON');
    
    // Оптимизации производительности
    this.db.pragma('cache_size = -64000');  // 64MB кэш
    this.db.pragma('temp_store = MEMORY');  // Временные таблицы в памяти
    this.db.pragma('mmap_size = 268435456'); // 256MB memory-mapped I/O
    
    this._initTables();
    this._migrateOldJsonFiles();
    
    // Кэш prepared statements для производительности
    /** @type {Map<string, import('better-sqlite3').Statement>} */
    this._stmtCache = new Map();
    
    this.logger?.debug('[SQLite] Database initialized', { path: dbPath });
  }

  /**
   * Получение или создание prepared statement
   * @param {string} sql
   * @returns {import('better-sqlite3').Statement}
   * @private
   */
  _getStmt(sql) {
    let stmt = this._stmtCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this._stmtCache.set(sql, stmt);
    }
    return stmt;
  }

  /**
   * @private
   */
  _ensureDir() {
    if (!fs.existsSync(this.dbDir)) {
      fs.mkdirSync(this.dbDir, { recursive: true });
    }
  }

  /**
   * Инициализация таблиц
   * @private
   */
  _initTables() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        timestamp INTEGER NOT NULL,
        type TEXT NOT NULL,
        payload_json TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
      CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp);

      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        status TEXT NOT NULL,
        started_at INTEGER,
        finished_at INTEGER,
        result_json TEXT
      );

      CREATE TABLE IF NOT EXISTS locations (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        x REAL NOT NULL,
        y REAL NOT NULL,
        z REAL NOT NULL,
        dimension TEXT DEFAULT 'overworld',
        category TEXT,
        notes TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_locations_category ON locations(category);

      CREATE TABLE IF NOT EXISTS knowledge (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        text TEXT NOT NULL,
        tags TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS key_value (
        key TEXT PRIMARY KEY,
        value_json TEXT NOT NULL
      );
    `);
  }

  /**
   * Миграция старых JSON файлов
   * @private
   */
  _migrateOldJsonFiles() {
    try {
      const files = fs.readdirSync(this.dbDir);
      for (const file of files) {
        if (file.endsWith('.json') && !file.endsWith('.bak')) {
          const key = path.basename(file, '.json');
          const filePath = path.join(this.dbDir, file);
          
          try {
            const raw = fs.readFileSync(filePath, 'utf8');
            this.save(key, JSON.parse(raw));
            
            const bakPath = path.join(this.dbDir, `${file}.bak`);
            fs.renameSync(filePath, bakPath);
            this.logger?.info(`[SQLite] Migrated ${file} to database`);
          } catch (err) {
            const error = /** @type {Error} */ (err);
            this.logger?.warn(`[SQLite] Failed to migrate ${file}`, { error: error.message });
          }
        }
      }
    } catch (err) {
      const error = /** @type {Error} */ (err);
      this.logger?.error('[SQLite] Migration error', { error: error.message });
    }
  }

  /**
   * Проверка, что БД открыта
   * @private
   */
  _ensureOpen() {
    if (this._closed) {
      throw new Error('Database is closed');
    }
  }

  /**
   * Сохранить данные по ключу
   * @param {string} key
   * @param {any} data
   */
  save(key, data) {
    this._ensureOpen();
    const stmt = this._getStmt(`
      INSERT INTO key_value (key, value_json) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json
    `);
    stmt.run(key, JSON.stringify(data));
  }

  /**
   * Загрузить данные по ключу
   * @param {string} key
   * @param {any} [defaultValue=null]
   * @returns {any}
   */
  load(key, defaultValue = null) {
    this._ensureOpen();
    const stmt = this._getStmt('SELECT value_json FROM key_value WHERE key = ?');
    const row = /** @type {{ value_json: string } | undefined} */ (stmt.get(key));
    if (!row) return defaultValue;
    
    try {
      return JSON.parse(row.value_json);
    } catch {
      return defaultValue;
    }
  }

  /**
   * Запись события
   * @param {string} type
   * @param {Record<string, any>} payload
   */
  logEvent(type, payload = {}) {
    this._ensureOpen();
    const stmt = this._getStmt('INSERT INTO events (timestamp, type, payload_json) VALUES (?, ?, ?)');
    stmt.run(Date.now(), type, JSON.stringify(payload));
  }

  /**
   * Получение событий по типу
   * @param {string} type
   * @param {number} [limit=50]
   * @returns {Array<{ id: number, timestamp: number, type: string, payload: Record<string, any> }>}
   */
  getEvents(type, limit = 50) {
    this._ensureOpen();
    const stmt = this._getStmt('SELECT * FROM events WHERE type = ? ORDER BY id DESC LIMIT ?');
    const rows = /** @type {Array<{ id: number, timestamp: number, type: string, payload_json: string | null }>} */ (stmt.all(type, limit));
    return rows.map(row => ({
      id: row.id,
      timestamp: row.timestamp,
      type: row.type,
      payload: row.payload_json ? JSON.parse(row.payload_json) : {}
    }));
  }

  /**
   * Сохранение локации
   * @param {{ id: string, name: string, x: number, y: number, z: number, dimension?: string, category?: string, notes?: string }} loc
   */
  saveLocation(loc) {
    this._ensureOpen();
    const stmt = this._getStmt(`
      INSERT INTO locations (id, name, x, y, z, dimension, category, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name, x = excluded.x, y = excluded.y, z = excluded.z,
        dimension = excluded.dimension, category = excluded.category, notes = excluded.notes
    `);
    stmt.run(loc.id, loc.name, loc.x, loc.y, loc.z, loc.dimension || 'overworld', loc.category || 'general', loc.notes || '');
  }

  /**
   * Получение всех локаций
   * @param {number} [limit=100]
   */
  getLocations(limit = 100) {
    this._ensureOpen();
    const stmt = this._getStmt('SELECT * FROM locations LIMIT ?');
    return stmt.all(limit);
  }

  /**
   * Graceful close с WAL checkpoint
   */
  close() {
    if (this._closed) return;
    
    try {
      // Очищаем кэш prepared statements
      this._stmtCache.clear();
      
      // WAL checkpoint — фиксация всех изменений
      this.db.pragma('wal_checkpoint(TRUNCATE)');
      this.logger?.debug('[SQLite] WAL checkpoint completed');
      
      // Закрытие соединения
      this.db.close();
      this._closed = true;
      this.logger?.info('[SQLite] Database closed gracefully');
    } catch (err) {
      const error = /** @type {Error} */ (err);
      this.logger?.error('[SQLite] Error during close', { error: error.message });
    }
  }

  /**
   * Проверка состояния
   * @returns {boolean}
   */
  isClosed() {
    return this._closed;
  }
}
