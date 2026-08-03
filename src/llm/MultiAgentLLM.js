/**
 * @file MultiAgentLLM.js
 * @description Несколько специализированных LLM для разных задач
 */

import { UniversalLLMClient } from './UniversalLLMClient.js';

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Роли агентов
 */
const AGENT_ROLES = Object.freeze({
  PLANNER: 'planner',
  DIALOGUE: 'dialogue',
  ANALYST: 'analyst',
  COMBAT: 'combat',
  BUILDER: 'builder'
});

/**
 * Системные промпты для каждой роли
 */
const ROLE_PROMPTS = Object.freeze({
  [AGENT_ROLES.PLANNER]: `Ты — планировщик задач для Minecraft-бота. 
Анализируй цели и разбивай их на конкретные шаги.
Отвечай кратко и структурированно. Формат: JSON с массивом steps.`,

  [AGENT_ROLES.DIALOGUE]: `Ты — дружелюбный Minecraft-бот для общения с игроками.
Отвечай естественно, с юмором, но кратко.
Запоминай контекст разговора и обращайся по имени.`,

  [AGENT_ROLES.ANALYST]: `Ты — аналитик игровой ситуации в Minecraft.
Анализируй данные о мире, инвентаре, угрозах.
Давай краткие, actionable рекомендации.`,

  [AGENT_ROLES.COMBAT]: `Ты — боевой тактик Minecraft-бота.
Оценивай угрозы, выбирай оружие и тактику.
Приоритет — выживание бота.`,

  [AGENT_ROLES.BUILDER]: `Ты — строитель в Minecraft.
Планируй постройки, рассчитывай материалы.
Давай пошаговые инструкции.`
});

export class MultiAgentLLM {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {Object} [options.providers] — конфигурация для каждой роли
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    this.logger = logger;
    this.eventBus = eventBus;

    /** @type {Map<string, UniversalLLMClient>} */
    this._agents = new Map();

    /** @type {Map<string, Array>} */
    this._conversationHistory = new Map();

    // Инициализация агентов с конфигурацией по умолчанию
    const providers = options.providers || {};
    
    for (const role of Object.values(AGENT_ROLES)) {
      const config = providers[role] || {};
      this._agents.set(role, new UniversalLLMClient(config, logger?.child(`LLM:${role}`)));
      this._conversationHistory.set(role, []);
    }

    this._maxHistoryLength = options.maxHistoryLength || 10;
  }

  /**
   * Запрос к конкретному агенту
   * @param {string} role
   * @param {string} prompt
   * @param {Object} [options]
   * @returns {Promise<string>}
   */
  async ask(role, prompt, options = {}) {
    const agent = this._agents.get(role);
    if (!agent) {
      this.logger?.warn(`[MultiAgent] Unknown role: ${role}`);
      return `[Error] Unknown agent role: ${role}`;
    }

    const systemPrompt = ROLE_PROMPTS[role] || 'Ты — полезный ассистент.';
    
    // Добавляем историю разговора
    const history = this._conversationHistory.get(role) || [];
    const contextPrompt = this._buildContextPrompt(prompt, history);

    const response = await agent.ask(contextPrompt, systemPrompt, options);

    // Сохраняем в историю
    this._addToHistory(role, prompt, response);

    this.eventBus?.emitEvent('llm:response', { role, prompt: prompt.slice(0, 50), response: response.slice(0, 100) });

    return response;
  }

  /**
   * Планирование задачи
   * @param {string} goal
   * @param {Object} [context]
   * @returns {Promise<Object>}
   */
  async planTask(goal, context = {}) {
    const prompt = `Цель: ${goal}
Контекст: ${JSON.stringify(context)}

Разбей на шаги (JSON):`;

    const response = await this.ask(AGENT_ROLES.PLANNER, prompt);
    
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Fallback
    }

    return { steps: [{ action: 'manual', description: goal }] };
  }

  /**
   * Диалог с игроком
   * @param {string} playerName
   * @param {string} message
   * @returns {Promise<string>}
   */
  async chat(playerName, message) {
    const prompt = `Игрок ${playerName}: "${message}"

Ответь дружелюбно и кратко:`;

    return this.ask(AGENT_ROLES.DIALOGUE, prompt);
  }

  /**
   * Анализ ситуации
   * @param {Object} gameState
   * @returns {Promise<Object>}
   */
  async analyzeSituation(gameState) {
    const prompt = `Текущее состояние:
${JSON.stringify(gameState, null, 2)}

Дай краткий анализ и рекомендации (JSON):`;

    const response = await this.ask(AGENT_ROLES.ANALYST, prompt);
    
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Fallback
    }

    return { analysis: response, recommendations: [] };
  }

  /**
   * Боевое решение
   * @param {Object} combatState
   * @returns {Promise<Object>}
   */
  async getCombatDecision(combatState) {
    const prompt = `Боевая ситуация:
${JSON.stringify(combatState, null, 2)}

Выбери действие (JSON с полями action, target, reason):`;

    const response = await this.ask(AGENT_ROLES.COMBAT, prompt);
    
    try {
      const jsonMatch = response.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Fallback
    }

    return { action: 'flee', reason: 'fallback' };
  }

  /**
   * Построение контекста с историей
   * @param {string} prompt
   * @param {Array} history
   * @returns {string}
   * @private
   */
  _buildContextPrompt(prompt, history) {
    if (history.length === 0) return prompt;

    let context = 'История разговора:\n';
    for (const entry of history.slice(-5)) {
      context += `User: ${entry.prompt}\nAssistant: ${entry.response}\n\n`;
    }
    context += `User: ${prompt}`;
    
    return context;
  }

  /**
   * Добавление в историю
   * @param {string} role
   * @param {string} prompt
   * @param {string} response
   * @private
   */
  _addToHistory(role, prompt, response) {
    const history = this._conversationHistory.get(role) || [];
    history.push({ prompt, response, timestamp: Date.now() });
    
    // Ограничение размера
    while (history.length > this._maxHistoryLength) {
      history.shift();
    }
    
    this._conversationHistory.set(role, history);
  }

  /**
   * Очистка истории для роли
   * @param {string} role
   */
  clearHistory(role) {
    this._conversationHistory.set(role, []);
  }

  /**
   * Статистика всех агентов
   * @returns {Object}
   */
  getStats() {
    const stats = {};
    for (const [role, agent] of this._agents) {
      stats[role] = agent.getStats();
    }
    return stats;
  }

  /**
   * Доступные роли
   * @returns {string[]}
   */
  getAvailableRoles() {
    return Object.values(AGENT_ROLES);
  }
}