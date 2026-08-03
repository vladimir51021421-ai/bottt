/**
 * @file NaturalDialogue.js
 * @description Полноценные диалоги с игроками, запоминание контекста
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 * @typedef {import('../llm/MultiAgentLLM.js').MultiAgentLLM} MultiAgentLLM
 * @typedef {import('../memory/MemoryRAG.js').MemoryRAG} MemoryRAG
 */

/**
 * @typedef {Object} DialogueContext
 * @property {string} playerName
 * @property {Array<{ role: string, content: string, timestamp: number }>} history
 * @property {Object} playerInfo
 * @property {string} currentTopic
 * @property {number} lastInteraction
 */

export class NaturalDialogue {
  /**
   * @param {Bot} bot
   * @param {MultiAgentLLM} llm
   * @param {MemoryRAG} memory
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   */
  constructor(bot, llm, memory, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.llm = llm;
    this.memory = memory;
    this.logger = logger;
    this.eventBus = eventBus;

    /** @type {Map<string, DialogueContext>} */
    this._contexts = new Map();
    this._maxHistoryLength = options.maxHistoryLength || 20;
    this._contextTimeoutMs = options.contextTimeoutMs || 300000; // 5 минут

    this._isEnabled = true;
  }

  /**
   * Обработка входящего сообщения
   * @param {string} playerName
   * @param {string} message
   * @returns {Promise<string|null>}
   */
  async handleMessage(playerName, message) {
    if (!this._isEnabled) return null;

    // Получаем или создаём контекст
    let context = this._contexts.get(playerName);
    if (!context) {
      context = this._createContext(playerName);
      this._contexts.set(playerName, context);
    }

    // Обновляем время последнего взаимодействия
    context.lastInteraction = Date.now();

    // Добавляем сообщение в историю
    context.history.push({
      role: 'user',
      content: message,
      timestamp: Date.now()
    });

    // Ограничение истории
    while (context.history.length > this._maxHistoryLength) {
      context.history.shift();
    }

    // Получаем релевантные воспоминания
    const memories = await this.memory.recall(message, 3);
    const memoryContext = memories.map(m => m.entry.text).join('; ');

    // Формируем промпт с контекстом
    const prompt = this._buildPrompt(context, message, memoryContext);

    // Генерируем ответ
    const response = await this.llm.chat(playerName, prompt);

    // Сохраняем ответ в историю
    context.history.push({
      role: 'assistant',
      content: response,
      timestamp: Date.now()
    });

    // Сохраняем важную информацию в память
    if (this._isImportantInfo(message)) {
      await this.memory.remember(
        `${playerName} сказал: ${message}`,
        { player: playerName, type: 'dialogue' }
      );
    }

    this.eventBus?.emitEvent('dialogue:response', { player: playerName, message, response });

    return response;
  }

  /**
   * Создание нового контекста диалога
   * @param {string} playerName
   * @returns {DialogueContext}
   * @private
   */
  _createContext(playerName) {
    return {
      playerName,
      history: [],
      playerInfo: {
        firstSeen: Date.now(),
        messageCount: 0
      },
      currentTopic: '',
      lastInteraction: Date.now()
    };
  }

  /**
   * Построение промпта с контекстом
   * @param {DialogueContext} context
   * @param {string} message
   * @param {string} memoryContext
   * @returns {string}
   * @private
   */
  _buildPrompt(context, message, memoryContext) {
    let prompt = `Ты разговариваешь с игроком ${context.playerName}.\n`;

    if (memoryContext) {
      prompt += `Ты помнишь о нём: ${memoryContext}\n`;
    }

    if (context.history.length > 1) {
      prompt += `\nИстория разговора:\n`;
      for (const entry of context.history.slice(-5)) {
        prompt += `${entry.role === 'user' ? context.playerName : 'Ты'}: ${entry.content}\n`;
      }
    }

    prompt += `\n${context.playerName}: ${message}\n\nОтветь естественно и кратко (1-2 предложения):`;

    return prompt;
  }

  /**
   * Проверка, важная ли информация
   * @param {string} message
   * @returns {boolean}
   * @private
   */
  _isImportantInfo(message) {
    const importantPatterns = [
      /меня зовут/i,
      /я живу/i,
      /мой дом/i,
      /запомни/i,
      /важно/i,
      /координаты/i,
      /база/i
    ];
    return importantPatterns.some(p => p.test(message));
  }

  /**
   * Получение контекста игрока
   * @param {string} playerName
   * @returns {DialogueContext|null}
   */
  getContext(playerName) {
    return this._contexts.get(playerName) || null;
  }

  /**
   * Очистка устаревших контекстов
   */
  cleanupContexts() {
    const now = Date.now();
    for (const [name, context] of this._contexts) {
      if (now - context.lastInteraction > this._contextTimeoutMs) {
        this._contexts.delete(name);
      }
    }
  }

  /**
   * Приветствие нового игрока
   * @param {string} playerName
   * @returns {Promise<string>}
   */
  async greetPlayer(playerName) {
    const greetings = [
      `Привет, ${playerName}! Рад тебя видеть!`,
      `Здравствуй, ${playerName}! Как дела?`,
      `О, ${playerName}! Привет!`,
      `Хей, ${playerName}! Что нового?`
    ];
    
    const greeting = greetings[Math.floor(Math.random() * greetings.length)];
    
    // Сохраняем в память
    await this.memory.remember(
      `Встретил игрока ${playerName}`,
      { player: playerName, type: 'meeting' }
    );

    return greeting;
  }

  /**
   * Прощание с игроком
   * @param {string} playerName
   * @returns {string}
   */
  farewellPlayer(playerName) {
    const farewells = [
      `Пока, ${playerName}! Удачи!`,
      `До встречи, ${playerName}!`,
      `Увидимся, ${playerName}!`,
      `Береги себя, ${playerName}!`
    ];
    
    return farewells[Math.floor(Math.random() * farewells.length)];
  }

  /**
   * Включение/выключение диалогов
   * @param {boolean} enabled
   */
  setEnabled(enabled) {
    this._isEnabled = enabled;
  }

  /**
   * Статистика диалогов
   * @returns {Object}
   */
  getStats() {
    return {
      activeContexts: this._contexts.size,
      totalPlayers: this._contexts.size,
      isEnabled: this._isEnabled
    };
  }
}