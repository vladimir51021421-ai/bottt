/**
 * @file MemoryRAG.js
 * @description Долгосрочная память с векторным поиском (RAG)
 * Использует локальные эмбеддинги и cosine similarity для поиска
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('./SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 */

/**
 * @typedef {Object} MemoryEntry
 * @property {string} id
 * @property {string} text
 * @property {number[]} embedding
 * @property {Object} metadata
 * @property {number} timestamp
 */

/**
 * Простой токенизатор для создания эмбеддингов
 */
class SimpleTokenizer {
  constructor() {
    this.vocab = new Map();
    this.vocabSize = 0;
    this.embeddingDim = 64;
  }

  /**
   * Токенизация текста
   * @param {string} text
   * @returns {string[]}
   */
  tokenize(text) {
    return text.toLowerCase()
      .replace(/[^\w\sа-яё]/gi, '')
      .split(/\s+/)
      .filter(t => t.length > 1);
  }

  /**
   * Создание эмбеддинга для текста
   * @param {string} text
   * @returns {number[]}
   */
  embed(text) {
    const tokens = this.tokenize(text);
    const embedding = new Array(this.embeddingDim).fill(0);

    for (const token of tokens) {
      // Простой hash-based embedding
      const hash = this._hash(token);
      for (let i = 0; i < this.embeddingDim; i++) {
        embedding[i] += Math.sin(hash * (i + 1)) * 0.1;
      }
    }

    // Нормализация
    const norm = Math.sqrt(embedding.reduce((a, b) => a + b * b, 0));
    if (norm > 0) {
      for (let i = 0; i < this.embeddingDim; i++) {
        embedding[i] /= norm;
      }
    }

    return embedding;
  }

  /**
   * @param {string} str
   * @returns {number}
   * @private
   */
  _hash(str) {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return Math.abs(hash);
  }
}

export class MemoryRAG {
  /**
   * @param {SQLiteMemoryStorage} storage
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {number} [options.maxMemories]
   * @param {number} [options.similarityThreshold]
   */
  constructor(storage, logger = undefined, eventBus = undefined, options = {}) {
    this.storage = storage;
    this.logger = logger;
    this.eventBus = eventBus;
    this.maxMemories = options.maxMemories || 10000;
    this.similarityThreshold = options.similarityThreshold || 0.7;

    this.tokenizer = new SimpleTokenizer();
    
    /** @type {Map<string, MemoryEntry>} */
    this._memoryCache = new Map();
    this._cacheLoaded = false;
  }

  /**
   * Инициализация — загрузка кэша из БД
   */
  async init() {
    if (this._cacheLoaded) return;

    try {
      const memories = this.storage.load('rag_memories', []);
      for (const mem of memories) {
        this._memoryCache.set(mem.id, mem);
      }
      this._cacheLoaded = true;
      this.logger?.info(`[MemoryRAG] Loaded ${this._memoryCache.size} memories`);
    } catch (err) {
      this.logger?.warn('[MemoryRAG] Failed to load cache', { error: err.message });
    }
  }

  /**
   * Сохранение памяти
   * @param {string} text
   * @param {Object} [metadata]
   * @returns {string} ID записи
   */
  async remember(text, metadata = {}) {
    await this.init();

    const id = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const embedding = this.tokenizer.embed(text);

    const entry = {
      id,
      text,
      embedding,
      metadata,
      timestamp: Date.now()
    };

    this._memoryCache.set(id, entry);

    // Ограничение размера кэша
    if (this._memoryCache.size > this.maxMemories) {
      const oldestKey = this._memoryCache.keys().next().value;
      this._memoryCache.delete(oldestKey);
    }

    // Персистентное сохранение
    this._persist();

    this.eventBus?.emitEvent('memory:stored', { id, text: text.slice(0, 50) });
    return id;
  }

  /**
   * Поиск похожих воспоминаний
   * @param {string} query
   * @param {number} [topK=5]
   * @returns {Array<{ entry: MemoryEntry, similarity: number }>}
   */
  async recall(query, topK = 5) {
    await this.init();

    const queryEmbedding = this.tokenizer.embed(query);
    const results = [];

    for (const entry of this._memoryCache.values()) {
      const similarity = this._cosineSimilarity(queryEmbedding, entry.embedding);
      
      if (similarity >= this.similarityThreshold) {
        results.push({ entry, similarity });
      }
    }

    // Сортировка по схожести
    results.sort((a, b) => b.similarity - a.similarity);

    return results.slice(0, topK);
  }

  /**
   * Получение контекста для LLM
   * @param {string} query
   * @param {number} [maxTokens=500]
   * @returns {string}
   */
  async getContext(query, maxTokens = 500) {
    const memories = await this.recall(query, 5);
    
    if (memories.length === 0) {
      return '';
    }

    let context = 'Релевантные воспоминания:\n';
    let tokenCount = 0;

    for (const { entry, similarity } of memories) {
      const line = `- ${entry.text} (схожесть: ${(similarity * 100).toFixed(0)}%)\n`;
      const lineTokens = line.split(/\s+/).length;
      
      if (tokenCount + lineTokens > maxTokens) break;
      
      context += line;
      tokenCount += lineTokens;
    }

    return context;
  }

  /**
   * Cosine similarity между двумя векторами
   * @param {number[]} a
   * @param {number[]} b
   * @returns {number}
   * @private
   */
  _cosineSimilarity(a, b) {
    if (a.length !== b.length) return 0;

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denominator = Math.sqrt(normA) * Math.sqrt(normB);
    return denominator === 0 ? 0 : dotProduct / denominator;
  }

  /**
   * Персистентное сохранение в БД
   * @private
   */
  _persist() {
    try {
      const memories = Array.from(this._memoryCache.values());
      this.storage.save('rag_memories', memories);
    } catch (err) {
      this.logger?.warn('[MemoryRAG] Persist failed', { error: err.message });
    }
  }

  /**
   * Удаление памяти
   * @param {string} id
   * @returns {boolean}
   */
  async forget(id) {
    const deleted = this._memoryCache.delete(id);
    if (deleted) {
      this._persist();
    }
    return deleted;
  }

  /**
   * Очистка всех воспоминаний
   */
  async clear() {
    this._memoryCache.clear();
    this._persist();
    this.logger?.info('[MemoryRAG] All memories cleared');
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    return {
      totalMemories: this._memoryCache.size,
      maxMemories: this.maxMemories,
      similarityThreshold: this.similarityThreshold
    };
  }
}