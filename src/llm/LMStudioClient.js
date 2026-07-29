/**
 * @file LMStudioClient.js
 * @description Клиент взаимодействия с локальной нейросетью через LM Studio (OpenAI API-совместимый сервер)
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {Object} LMStudioConfig
 * @property {string} [url]
 * @property {string} [model]
 * @property {number} [timeoutMs]
 */

export class LMStudioClient {
  /**
   * @param {LMStudioConfig} [config] 
   * @param {Logger} [logger] 
   */
  constructor(config = {}, logger = undefined) {
    this.url = config.url || process.env.LM_STUDIO_URL || 'http://localhost:1234/v1/chat/completions';
    this.model = config.model || process.env.LM_STUDIO_MODEL || 'local-model';
    this.timeoutMs = config.timeoutMs || 15000;
    this.logger = logger;
  }

  /**
   * Отправляет запрос к LM Studio и возвращает текстовый ответ
   * @param {string} prompt 
   * @param {string} [systemContext] 
   * @returns {Promise<string>}
   */
  async ask(prompt, systemContext = 'Ты — автономый Minecraft-бот Digital Farmer. Отвечай кратко (до 200 символов).') {
    if (this.logger) {
      this.logger.info(`LMStudioClient: Sending prompt: "${prompt}"`);
    }

    const payload = {
      model: this.model,
      messages: [
        { role: 'system', content: systemContext },
        { role: 'user', content: prompt }
      ],
      temperature: 0.7,
      max_tokens: 150
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        throw new Error(`LM Studio HTTP error: ${response.status} ${response.statusText}`);
      }

      const data = /** @type {any} */ (await response.json());
      const reply = data?.choices?.[0]?.message?.content?.trim();

      if (!reply) {
        throw new Error('LM Studio returned empty response');
      }

      return reply;
    } catch (err) {
      const error = /** @type {Error} */ (err);
      if (this.logger) {
        this.logger.error(`LMStudioClient: Failed to fetch completion`, { error: error.message });
      }
      return `[Ошибка LM Studio]: ${error.message}`;
    } finally {
      clearTimeout(timer);
    }
  }
}
