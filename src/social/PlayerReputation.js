/**
 * @file PlayerReputation.js
 * @description Система репутации игроков, чёрный список
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 */

/**
 * Уровни репутации
 */
const REPUTATION_LEVELS = Object.freeze({
  HOSTILE: -100,
  UNTRUSTED: -50,
  NEUTRAL: 0,
  FRIENDLY: 50,
  TRUSTED: 100
});

/**
 * Действия и их влияние на репутацию
 */
const REPUTATION_ACTIONS = Object.freeze({
  // Положительные
  GAVE_ITEM: +10,
  HELPED_COMBAT: +15,
  SHARED_RESOURCES: +5,
  BUILT_TOGETHER: +10,
  DEFENDED: +20,
  
  // Отрицательные
  ATTACKED_ME: -30,
  STOLE_ITEM: -25,
  GRIEFED: -50,
  BETRAYED: -40,
  SPAMMED: -10,
  INSULTED: -15
});

export class PlayerReputation {
  /**
   * @param {SQLiteMemoryStorage} storage
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   */
  constructor(storage, logger = undefined, eventBus = undefined) {
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;

    /** @type {Map<string, { score: number, history: Array, firstSeen: number, lastSeen: number }>} */
    this._reputations = new Map();
    
    /** @type {Set<string>} */
    this._blacklist = new Set();
    
    /** @type {Set<string>} */
    this._whitelist = new Set();

    this._initialized = false;
  }

  /**
   * Инициализация — загрузка из БД
   */
  async init() {
    if (this._initialized) return;

    try {
      const data = this.storage.load('player_reputations', {});
      
      for (const [name, rep] of Object.entries(data.reputations || {})) {
        this._reputations.set(name, rep);
      }
      
      for (const name of data.blacklist || []) {
        this._blacklist.add(name);
      }
      
      for (const name of data.whitelist || []) {
        this._whitelist.add(name);
      }

      this._initialized = true;
      this.logger?.info(`[Reputation] Loaded ${this._reputations.size} player reputations`);
    } catch (err) {
      this.logger?.warn('[Reputation] Init failed', { error: err.message });
    }
  }

  /**
   * Получение репутации игрока
   * @param {string} playerName
   * @returns {number}
   */
  getReputation(playerName) {
    return this._reputations.get(playerName)?.score || REPUTATION_LEVELS.NEUTRAL;
  }

  /**
   * Получение уровня репутации
   * @param {string} playerName
   * @returns {string}
   */
  getReputationLevel(playerName) {
    const score = this.getReputation(playerName);
    
    if (score <= REPUTATION_LEVELS.HOSTILE) return 'hostile';
    if (score <= REPUTATION_LEVELS.UNTRUSTED) return 'untrusted';
    if (score >= REPUTATION_LEVELS.TRUSTED) return 'trusted';
    if (score >= REPUTATION_LEVELS.FRIENDLY) return 'friendly';
    return 'neutral';
  }

  /**
   * Изменение репутации
   * @param {string} playerName
   * @param {string} action
   * @param {string} [details]
   */
  async modifyReputation(playerName, action, details = '') {
    await this.init();

    const change = REPUTATION_ACTIONS[action] || 0;
    if (change === 0) return;

    let rep = this._reputations.get(playerName);
    if (!rep) {
      rep = { score: 0, history: [], firstSeen: Date.now(), lastSeen: Date.now() };
      this._reputations.set(playerName, rep);
    }

    rep.score = Math.max(-100, Math.min(100, rep.score + change));
    rep.lastSeen = Date.now();
    rep.history.push({
      action,
      change,
      details,
      timestamp: Date.now()
    });

    // Ограничение истории
    if (rep.history.length > 50) {
      rep.history.shift();
    }

    // Автоматический бан при очень низкой репутации
    if (rep.score <= REPUTATION_LEVELS.HOSTILE && !this._blacklist.has(playerName)) {
      this.addToBlacklist(playerName, 'Automatic: hostile reputation');
    }

    this._persist();

    this.logger?.info(`[Reputation] ${playerName}: ${change > 0 ? '+' : ''}${change} (${action})`);
    this.eventBus?.emitEvent('reputation:changed', { player: playerName, change, newScore: rep.score });
  }

  /**
   * Добавление в чёрный список
   * @param {string} playerName
   * @param {string} [reason]
   */
  addToBlacklist(playerName, reason = '') {
    this._blacklist.add(playerName);
    this._persist();
    
    this.logger?.warn(`[Reputation] ${playerName} blacklisted: ${reason}`);
    this.eventBus?.emitEvent('reputation:blacklisted', { player: playerName, reason });
  }

  /**
   * Удаление из чёрного списка
   * @param {string} playerName
   * @returns {boolean}
   */
  removeFromBlacklist(playerName) {
    const removed = this._blacklist.delete(playerName);
    if (removed) {
      this._persist();
      this.eventBus?.emitEvent('reputation:unblacklisted', { player: playerName });
    }
    return removed;
  }

  /**
   * Проверка, в чёрном ли списке
   * @param {string} playerName
   * @returns {boolean}
   */
  isBlacklisted(playerName) {
    return this._blacklist.has(playerName);
  }

  /**
   * Добавление в белый список
   * @param {string} playerName
   */
  addToWhitelist(playerName) {
    this._whitelist.add(playerName);
    this._persist();
  }

  /**
   * Проверка, в белом ли списке
   * @param {string} playerName
   * @returns {boolean}
   */
  isWhitelisted(playerName) {
    return this._whitelist.has(playerName);
  }

  /**
   * Проверка, можно ли доверять игроку
   * @param {string} playerName
   * @returns {boolean}
   */
  isTrusted(playerName) {
    if (this._blacklist.has(playerName)) return false;
    if (this._whitelist.has(playerName)) return true;
    return this.getReputation(playerName) >= REPUTATION_LEVELS.FRIENDLY;
  }

  /**
   * Получение истории игрока
   * @param {string} playerName
   * @returns {Array}
   */
  getHistory(playerName) {
    return this._reputations.get(playerName)?.history || [];
  }

  /**
   * Персистентное сохранение
   * @private
   */
  _persist() {
    try {
      this.storage.save('player_reputations', {
        reputations: Object.fromEntries(this._reputations),
        blacklist: Array.from(this._blacklist),
        whitelist: Array.from(this._whitelist)
      });
    } catch (err) {
      this.logger?.warn('[Reputation] Persist failed', { error: err.message });
    }
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    const players = Array.from(this._reputations.entries());
    
    return {
      totalPlayers: players.length,
      blacklisted: this._blacklist.size,
      whitelisted: this._whitelist.size,
      trusted: players.filter(([_, r]) => r.score >= REPUTATION_LEVELS.TRUSTED).length,
      hostile: players.filter(([_, r]) => r.score <= REPUTATION_LEVELS.HOSTILE).length
    };
  }
}