/**
 * @file PostmortemEngine.js
 * @description Пост-провальный анализ и обучение на ошибках (RAG по SQLite)
 */

/**
 * @typedef {import('../llm/LMStudioClient.js').LMStudioClient} LMStudioClient
 * @typedef {import('../memory/SQLiteMemoryStorage.js').SQLiteMemoryStorage} SQLiteMemoryStorage
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class PostmortemEngine {
  /**
   * @param {LMStudioClient} llmClient 
   * @param {SQLiteMemoryStorage} storage 
   * @param {Logger} [logger] 
   */
  constructor(llmClient, storage, logger = undefined) {
    this.llm = llmClient;
    this.storage = storage;
    this.logger = logger;
  }

  /**
   * Анализ провала и извлечение урока
   * @param {Error} error 
   * @param {{ task?: string, action?: string, worldSnapshot?: any, inventory?: any[] }} context 
   * @returns {Promise<{ lesson: string, tags: string[] }>}
   */
  async analyzeFailure(error, context = {}) {
    const failureReport = [
      `ОШИБКА: ${error.message}`,
      `ЗАДАЧА: ${context.task || 'unknown'}`,
      `ДЕЙСТВИЕ: ${context.action || 'unknown'}`,
      `ИНВЕНТАРЬ: ${JSON.stringify(context.inventory || []).substring(0, 500)}`,
      `СОСТОЯНИЕ МИРА: ${JSON.stringify(context.worldSnapshot || {}).substring(0, 800)}`
    ].join('\n');

    const prompt = `Проанализируй провал Minecraft бота и выведи КРАТКИЙ урок (1-2 предложения), который поможет избежать этой ошибки в будущем.\n\n${failureReport}\n\nОтветь в формате:\nУРОК: <текст урока>\nТЕГИ: <тег1, тег2, тег3>`;

    let lesson = `Ошибка при "${context.action}": ${error.message}`;
    let tags = [context.task || 'general', context.action || 'unknown'];

    try {
      const response = await this.llm.ask(prompt, 'Ты — аналитик ошибок Minecraft бота. Отвечай кратко.');

      const lessonMatch = response.match(/УРОК:\s*(.+)/);
      const tagsMatch = response.match(/ТЕГИ:\s*(.+)/);

      if (lessonMatch) {
        lesson = lessonMatch[1].trim();
      }
      if (tagsMatch) {
        tags = tagsMatch[1].split(',').map(t => t.trim()).filter(Boolean);
      }
    } catch (llmErr) {
      if (this.logger) {
        this.logger.warn('PostmortemEngine: LLM analysis failed, using fallback lesson');
      }
    }

    // Сохранение урока в БД
    this._storeLesson(lesson, tags);

    // Логирование события
    this.storage.logEvent('postmortem', {
      error: error.message,
      task: context.task,
      action: context.action,
      lesson,
      tags
    });

    if (this.logger) {
      this.logger.info(`PostmortemEngine: Lesson learned — "${lesson}" [tags: ${tags.join(', ')}]`);
    }

    return { lesson, tags };
  }

  /**
   * Получение релевантных уроков по описанию задачи
   * @param {string} taskDescription 
   * @param {number} [limit=5] 
   * @returns {{ text: string, tags: string[], created_at: number }[]}
   */
  getRelevantLessons(taskDescription, limit = 5) {
    const keywords = taskDescription.toLowerCase().split(/\s+/).filter(w => w.length > 2);

    try {
      const db = this.storage.db;
      const allLessons = db.prepare('SELECT text, tags, created_at FROM knowledge ORDER BY created_at DESC LIMIT 100').all();

      // Ранжирование по количеству совпадающих ключевых слов
      const scored = /** @type {any[]} */ (allLessons).map((/** @type {any} */ row) => {
        const text = (row.text || '').toLowerCase();
        const rowTags = (row.tags || '').toLowerCase();
        let score = 0;

        for (const kw of keywords) {
          if (text.includes(kw)) score += 2;
          if (rowTags.includes(kw)) score += 3;
        }

        return {
          text: row.text,
          tags: row.tags ? row.tags.split(',').map((/** @type {string} */ t) => t.trim()) : [],
          created_at: row.created_at,
          score
        };
      });

      return scored
        .filter(s => s.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(({ score, ...rest }) => rest);
    } catch (err) {
      if (this.logger) {
        this.logger.warn('PostmortemEngine: Failed to retrieve lessons');
      }
      return [];
    }
  }

  /**
   * Сохранение урока в knowledge table
   * @private
   * @param {string} lesson 
   * @param {string[]} tags 
   */
  _storeLesson(lesson, tags) {
    try {
      const db = this.storage.db;
      const stmt = db.prepare('INSERT INTO knowledge (text, tags, created_at) VALUES (?, ?, ?)');
      stmt.run(lesson, tags.join(','), Date.now());
    } catch (err) {
      if (this.logger) {
        this.logger.error('PostmortemEngine: Failed to store lesson');
      }
    }
  }
}
