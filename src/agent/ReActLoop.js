/**
 * @file ReActLoop.js
 * @description ReAct (Reasoning + Acting) цикл для автономного ИИ-агента
 * Каждая итерация: Observe → Think (LLM) → Act (Tool Call) → Observe Result
 */

/**
 * @typedef {import('./ToolRegistry.js').ToolRegistry} ToolRegistry
 * @typedef {import('../llm/LMStudioClient.js').LMStudioClient} LMStudioClient
 * @typedef {import('../perception/WorldModel.js').WorldModel} WorldModel
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class ReActLoop {
  /**
   * @param {LMStudioClient} llmClient 
   * @param {ToolRegistry} toolRegistry 
   * @param {WorldModel} [worldModel] 
   * @param {Logger} [logger] 
   * @param {{ maxIterations?: number, minDelayMs?: number }} [config] 
   */
  constructor(llmClient, toolRegistry, worldModel = undefined, logger = undefined, config = {}) {
    this.llm = llmClient;
    this.toolRegistry = toolRegistry;
    this.worldModel = worldModel;
    this.logger = logger;
    this.maxIterations = config.maxIterations ?? 15;
    this.minDelayMs = config.minDelayMs ?? 1000;
    this.isRunning = false;

    /** @type {Array<{ role: string, content: string }>} */
    this.conversationHistory = [];
  }

  /**
   * Запуск ReAct-цикла для выполнения задачи
   * @param {string} task 
   * @param {string} [systemPrompt] 
   * @returns {Promise<{ success: boolean, iterations: number, result: string }>}
   */
  async run(task, systemPrompt = undefined) {
    this.isRunning = true;
    this.conversationHistory = [];

    const sysPrompt = systemPrompt || this._buildSystemPrompt();

    // Начальное наблюдение
    const observation = this._observe();
    const initialPrompt = `ЗАДАЧА: ${task}\n\nТЕКУЩЕЕ НАБЛЮДЕНИЕ:\n${observation}\n\nДОСТУПНЫЕ ИНСТРУМЕНТЫ:\n${this._getToolList()}\n\nОтветь в формате:\nTHINK: <твои рассуждения>\nACT: <имя_инструмента>({"param": "value"})\nили\nFINISH: <результат>`;

    this.conversationHistory.push({ role: 'user', content: initialPrompt });

    let iterations = 0;
    let lastResult = '';

    while (this.isRunning && iterations < this.maxIterations) {
      iterations++;

      // Think — запрос к LLM
      const fullPrompt = this.conversationHistory.map(m => `${m.role}: ${m.content}`).join('\n\n');
      const llmResponse = await this.llm.ask(fullPrompt, sysPrompt);

      if (this.logger) {
        this.logger.debug(`ReAct iteration ${iterations}: LLM response: ${llmResponse.substring(0, 200)}`);
      }

      this.conversationHistory.push({ role: 'assistant', content: llmResponse });

      // Проверка на FINISH
      const finishMatch = llmResponse.match(/FINISH:\s*(.+)/s);
      if (finishMatch) {
        lastResult = finishMatch[1].trim();
        this.isRunning = false;
        return { success: true, iterations, result: lastResult };
      }

      // Парсинг ACT
      const actMatch = llmResponse.match(/ACT:\s*(\w+)\((.+?)\)/s);
      if (actMatch) {
        const toolName = actMatch[1];
        let toolParams = {};

        try {
          toolParams = JSON.parse(actMatch[2]);
        } catch {
          toolParams = {};
        }

        try {
          const toolResult = await this.toolRegistry.executeTool(toolName, toolParams);
          const resultStr = JSON.stringify(toolResult, null, 2);
          lastResult = resultStr;

          if (this.logger) {
            this.logger.info(`ReAct: Tool "${toolName}" result: ${resultStr.substring(0, 200)}`);
          }

          // Новое наблюдение после действия
          const newObs = this._observe();
          this.conversationHistory.push({
            role: 'user',
            content: `РЕЗУЛЬТАТ ИНСТРУМЕНТА "${toolName}":\n${resultStr}\n\nНОВОЕ НАБЛЮДЕНИЕ:\n${newObs}\n\nПродолжай. Если задача выполнена, ответь FINISH: <результат>`
          });
        } catch (err) {
          const error = /** @type {Error} */ (err);
          this.conversationHistory.push({
            role: 'user',
            content: `ОШИБКА ИНСТРУМЕНТА "${toolName}": ${error.message}\n\nПопробуй другой подход.`
          });
        }
      } else {
        // LLM не выдал ACT — попросим действовать
        this.conversationHistory.push({
          role: 'user',
          content: 'Ответь в формате ACT: tool_name({"param": "value"}) или FINISH: результат'
        });
      }

      // Rate limiting
      await new Promise(resolve => setTimeout(resolve, this.minDelayMs));
    }

    this.isRunning = false;
    return { success: false, iterations, result: lastResult || 'Max iterations reached' };
  }

  /**
   * Остановка цикла
   */
  stop() {
    this.isRunning = false;
  }

  /**
   * Текущее наблюдение мира
   * @private
   * @returns {string}
   */
  _observe() {
    if (!this.worldModel) return 'WorldModel not available';
    try {
      const snapshot = this.worldModel.getSnapshot();
      return JSON.stringify(snapshot, null, 2).substring(0, 2000);
    } catch {
      return 'Error getting world snapshot';
    }
  }

  /**
   * Список доступных инструментов для промпта
   * @private
   * @returns {string}
   */
  _getToolList() {
    const schemas = this.toolRegistry.getToolSchemas();
    return schemas.map(s => `- ${s.function.name}: ${s.function.description}`).join('\n');
  }

  /**
   * Системный промпт по умолчанию
   * @private
   * @returns {string}
   */
  _buildSystemPrompt() {
    return `Ты — автономный ИИ-агент Minecraft бота "Digital Farmer".
Ты умеешь наблюдать за миром, рассуждать и выполнять действия через инструменты.

Формат ответа:
THINK: <рассуждения>
ACT: <имя_инструмента>({"param": "value"})

Когда задача выполнена:
FINISH: <описание результата>

Правила:
- Используй только доступные инструменты
- Будь кратким в рассуждениях
- Не повторяй одно и то же действие если оно не сработало`;
  }
}
