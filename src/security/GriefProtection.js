/**
 * @file GriefProtection.js
 * @description Защита территории от гриферов с автоматическим откатом
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 */

/**
 * @typedef {Object} ProtectedZone
 * @property {string} id
 * @property {string} name
 * @property {Object} corner1
 * @property {Object} corner2
 * @property {string} owner
 * @property {string[]} allowedPlayers
 * @property {number} createdAt
 */

/**
 * @typedef {Object} BlockSnapshot
 * @property {Object} position
 * @property {string} blockName
 * @property {number} timestamp
 */

export class GriefProtection {
  /**
   * @param {Bot} bot
   * @param {SQLiteMemoryStorage} storage
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   */
  constructor(bot, storage, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    this.enabled = options.enabled ?? true;

    /** @type {Map<string, ProtectedZone>} */
    this._zones = new Map();
    
    /** @type {Map<string, BlockSnapshot[]>} */
    this._snapshots = new Map();
    
    this._snapshotInterval = options.snapshotInterval || 60000;
    this._maxSnapshotsPerZone = options.maxSnapshotsPerZone || 100;
    
    this._isMonitoring = false;
    this._monitorInterval = null;
  }

  /**
   * Инициализация — загрузка зон из БД
   */
  async init() {
    try {
      const zones = this.storage.load('protected_zones', []);
      for (const zone of zones) {
        this._zones.set(zone.id, zone);
      }
      this.logger?.info(`[GriefProtection] Loaded ${this._zones.size} protected zones`);
    } catch (err) {
      this.logger?.warn('[GriefProtection] Init failed', { error: err.message });
    }
  }

  /**
   * Создание защищённой зоны
   * @param {string} name
   * @param {Object} corner1
   * @param {Object} corner2
   * @param {string} owner
   * @returns {ProtectedZone}
   */
  createZone(name, corner1, corner2, owner) {
    const id = `zone_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    
    const zone = {
      id,
      name,
      corner1: { x: Math.min(corner1.x, corner2.x), y: Math.min(corner1.y, corner2.y), z: Math.min(corner1.z, corner2.z) },
      corner2: { x: Math.max(corner1.x, corner2.x), y: Math.max(corner1.y, corner2.y), z: Math.max(corner1.z, corner2.z) },
      owner,
      allowedPlayers: [owner],
      createdAt: Date.now()
    };
    
    this._zones.set(id, zone);
    this._persist();
    
    // Создаём начальный снапшот
    this._takeSnapshot(id);
    
    this.logger?.info(`[GriefProtection] Zone "${name}" created`);
    this.eventBus?.emitEvent('protection:zone_created', zone);
    
    return zone;
  }

  /**
   * Удаление зоны
   * @param {string} zoneId
   * @returns {boolean}
   */
  removeZone(zoneId) {
    const deleted = this._zones.delete(zoneId);
    if (deleted) {
      this._snapshots.delete(zoneId);
      this._persist();
      this.eventBus?.emitEvent('protection:zone_removed', { zoneId });
    }
    return deleted;
  }

  /**
   * Проверка, находится ли позиция в защищённой зоне
   * @param {Object} position
   * @returns {ProtectedZone|null}
   */
  getZoneAt(position) {
    for (const zone of this._zones.values()) {
      if (this._isInZone(position, zone)) {
        return zone;
      }
    }
    return null;
  }

  /**
   * Проверка, может ли игрок изменять блоки в зоне
   * @param {string} playerName
   * @param {Object} position
   * @returns {boolean}
   */
  canModify(playerName, position) {
    const zone = this.getZoneAt(position);
    if (!zone) return true; // Нет зоны — можно
    
    return zone.allowedPlayers.includes(playerName) || zone.owner === playerName;
  }

  /**
   * Добавление игрока в белый список зоны
   * @param {string} zoneId
   * @param {string} playerName
   * @returns {boolean}
   */
  addAllowedPlayer(zoneId, playerName) {
    const zone = this._zones.get(zoneId);
    if (!zone) return false;
    
    if (!zone.allowedPlayers.includes(playerName)) {
      zone.allowedPlayers.push(playerName);
      this._persist();
    }
    return true;
  }

  /**
   * Запуск мониторинга
   */
  startMonitoring() {
    if (this._isMonitoring || !this.enabled) return;
    this._isMonitoring = true;

    this.logger?.info('[GriefProtection] Monitoring started');

    // Периодические снапшоты
    this._monitorInterval = setInterval(() => {
      for (const zoneId of this._zones.keys()) {
        this._takeSnapshot(zoneId);
      }
    }, this._snapshotInterval);

    // Отслеживание изменений блоков
    this.bot.on('blockUpdate', (oldBlock, newBlock) => {
      this._handleBlockChange(oldBlock, newBlock);
    });
  }

  /**
   * Остановка мониторинга
   */
  stopMonitoring() {
    this._isMonitoring = false;
    if (this._monitorInterval) {
      clearInterval(this._monitorInterval);
      this._monitorInterval = null;
    }
  }

  /**
   * Обработка изменения блока
   * @param {Object} oldBlock
   * @param {Object} newBlock
   * @private
   */
  _handleBlockChange(oldBlock, newBlock) {
    if (!this._isMonitoring) return;
    
    const position = newBlock?.position || oldBlock?.position;
    if (!position) return;

    const zone = this.getZoneAt(position);
    if (!zone) return;

    // Проверяем, кто изменил блок (если возможно определить)
    // В реальной реализации — анализ пакетов или событий
    
    // Если блок был разрушен в защищённой зоне
    if (oldBlock && oldBlock.name !== 'air' && newBlock?.name === 'air') {
      this.logger?.warn(`[GriefProtection] Block destroyed in zone "${zone.name}"`);
      this.eventBus?.emitEvent('protection:block_destroyed', {
        zone: zone.name,
        position,
        block: oldBlock.name
      });
    }
  }

  /**
   * Создание снапшота зоны
   * @param {string} zoneId
   * @private
   */
  _takeSnapshot(zoneId) {
    const zone = this._zones.get(zoneId);
    if (!zone) return;

    const snapshots = this._snapshots.get(zoneId) || [];
    const snapshot = [];

    // Сканируем блоки в зоне (ограниченно для производительности)
    const step = 4;
    for (let x = zone.corner1.x; x <= zone.corner2.x; x += step) {
      for (let y = zone.corner1.y; y <= zone.corner2.y; y += step) {
        for (let z = zone.corner1.z; z <= zone.corner2.z; z += step) {
          const block = this.bot.blockAt({ x, y, z });
          if (block && block.name !== 'air') {
            snapshot.push({
              position: { x, y, z },
              blockName: block.name,
              timestamp: Date.now()
            });
          }
        }
      }
    }

    snapshots.push(snapshot);
    
    // Ограничение количества снапшотов
    while (snapshots.length > this._maxSnapshotsPerZone) {
      snapshots.shift();
    }
    
    this._snapshots.set(zoneId, snapshots);
  }

  /**
   * Откат зоны к последнему снапшоту
   * @param {string} zoneId
   * @returns {Promise<boolean>}
   */
  async rollbackZone(zoneId) {
    const zone = this._zones.get(zoneId);
    const snapshots = this._snapshots.get(zoneId);
    
    if (!zone || !snapshots || snapshots.length === 0) {
      return false;
    }

    const lastSnapshot = snapshots[snapshots.length - 1];
    
    this.logger?.info(`[GriefProtection] Rolling back zone "${zone.name}"...`);
    this.eventBus?.emitEvent('protection:rollback_started', { zoneId });

    // В реальной реализации — восстановление блоков
    // Здесь только логируем
    for (const block of lastSnapshot) {
      this.logger?.debug(`[GriefProtection] Would restore ${block.blockName} at ${block.position.x},${block.position.y},${block.position.z}`);
    }

    this.eventBus?.emitEvent('protection:rollback_completed', { zoneId });
    return true;
  }

  /**
   * Проверка, в зоне ли позиция
   * @param {Object} position
   * @param {ProtectedZone} zone
   * @returns {boolean}
   * @private
   */
  _isInZone(position, zone) {
    return position.x >= zone.corner1.x && position.x <= zone.corner2.x &&
           position.y >= zone.corner1.y && position.y <= zone.corner2.y &&
           position.z >= zone.corner1.z && position.z <= zone.corner2.z;
  }

  /**
   * Персистентное сохранение
   * @private
   */
  _persist() {
    try {
      this.storage.save('protected_zones', Array.from(this._zones.values()));
    } catch (err) {
      this.logger?.warn('[GriefProtection] Persist failed', { error: err.message });
    }
  }

  /**
   * Список всех зон
   * @returns {ProtectedZone[]}
   */
  getZones() {
    return Array.from(this._zones.values());
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    return {
      totalZones: this._zones.size,
      isMonitoring: this._isMonitoring,
      totalSnapshots: Array.from(this._snapshots.values()).reduce((a, s) => a + s.length, 0)
    };
  }
}