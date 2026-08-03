/**
 * @file UniversalLLMClient.js
 * @description Универсальный LLM-клиент с поддержкой OpenAI, Anthropic, LM Studio, Ollama
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

/**
 * Конфигурация LLM-провайдера
 * @typedef {Object} LLMConfig
 * @property {string} [provider] — 'openai' | 'anthropic' | 'lmstudio' | 'ollama' | 'auto'
 * @property {string} [apiKey] — API ключ (для OpenAI/Anthropic)
 * @property {string} [baseUrl] — URL API
 * @property {string} [model] — название модели
 * @property {number} [timeoutMs] — таймаут запроса
 * @property {number} [maxTokens] — максимум токенов в ответе
 * @property {number} [temperature] — температура генерации
 */

export class UniversalLLMClient {
  /**
   * @param {LLMConfig} [config] 
   * @param {Logger} [logger] 
   */
  constructor(config = {}, logger = undefined) {
    this.logger = logger;
    
    // Авто-определение провайдера из env
    this.provider = config.provider || this._detectProvider();
    this.apiKey = config.apiKey || process.env.LLM_API_KEY || process.env.OPENAI_API_KEY || '';
    this.baseUrl = config.baseUrl || this._getDefaultUrl();
    this.model = config.model || this._getDefaultModel();
    this.timeoutMs = config.timeoutMs || 30000;
    this.maxTokens = config.maxTokens || 500;
    this.temperature = config.temperature || 0.7;
    
    this._requestCount = 0;
    this._errorCount = 0;
    this._totalLatencyMs = 0;
  }

  /**
   * Авто-определение провайдера из переменных окружения
   * @returns {string}
   * @private
   */
  _detectProvider() {
    if (process.env.OPENAI_API_KEY) return 'openai';
    if (process.env.ANTHROPIC_API_KEY) return 'anthropic';
    if (process.env.OLLAMA_HOST) return 'ollama';
    if (process.env.LM_STUDIO_URL) return 'lmstudio';
    return 'lmstudio'; // По умолчанию LM Studio
  }

  /**
   * URL по умолчанию для провайдера
   * @returns {string}
   * @private
   */
  _getDefaultUrl() {
    switch (this.provider) {
      case 'openai':
        return 'https://api.openai.com/v1/chat/completions';
      case 'anthropic':
        return 'https://api.anthropic.com/v1/messages';
      case 'ollama':
        return process.env.OLLAMA_HOST || 'http://localhost:11434/api/chat';
      case 'lmstudio':
      default:
        return process.env.LM_STUDIO_URL || 'http://localhost:1234/v1/chat/completions';
    }
  }

  /**
   * Модель по умолчанию для провайдера
   * @returns {string}
   * @private
   */
  _getDefaultModel() {
    switch (this.provider) {
      case 'openai':
        return process.env.OPENAI_MODEL || 'gpt-4o-mini';
      case 'anthropic':
        return process.env.ANTHROPIC_MODEL || 'claude-3-haiku-20240307';
      case 'ollama':
        return process.env.OLLAMA_MODEL || 'llama3.2';
      case 'lmstudio':
      default:
        return process.env.LM_STUDIO_MODEL || 'local-model';
    }
  }

  /**
   * Главный метод — отправляет запрос к LLM
   * @param {string} prompt — пользовательский промпт
   * @param {string} [systemPrompt] — системный промпт
   * @param {Object} [options] — дополнительные опции
   * @returns {Promise<string>}
   */
  async ask(prompt, systemPrompt = 'Ты — полезный ассистент.', options = {}) {
    const startTime = Date.now();
    this._requestCount++;

    try {
      let response;
      
      switch (this.provider) {
        case 'openai':
        case 'lmstudio':
          response = await this._callOpenAICompatible(prompt, systemPrompt, options);
          break;
        case 'anthropic':
          response = await this._callAnthropic(prompt, systemPrompt, options);
          break;
        case 'ollama':
          response = await this._callOllama(prompt, systemPrompt, options);
          break;
        default:
          response = await this._callOpenAICompatible(prompt, systemPrompt, options);
      }

      this._totalLatencyMs += Date.now() - startTime;
      return response;
      
    } catch (err) {
      this._errorCount++;
      this.logger?.error(`[LLM] Request failed (${this.provider})`, { error: err.message });
      return `[LLM Error]: ${err.message}`;
    }
  }

  /**
   * OpenAI-совместимый API (OpenAI, LM Studio, Together, etc.)
   * @param {string} prompt
   * @param {string} systemPrompt
   * @param {Object} [options]
   * @param {string} [options.model]
   * @param {number} [options.temperature]
   * @param {number} [options.maxTokens]
   * @returns {Promise<string>}
   * @private
   */
  async _callOpenAICompatible(prompt, systemPrompt, options = {}) {
    const payload = {
      model: options.model || this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ],
      temperature: options.temperature ?? this.temperature,
      max_tokens: options.maxTokens || this.maxTokens
    };

    const headers = {
      'Content-Type': 'application/json'
    };
    
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText.slice(0, 200)}`);
      }

      const data = await response.json();
      return data?.choices?.[0]?.message?.content?.trim() || '';
      
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Anthropic API (Claude)
   * @param {string} prompt
   * @param {string} systemPrompt
   * @param {Object} [options]
   * @param {string} [options.model]
   * @param {number} [options.maxTokens]
   * @returns {Promise<string>}
   * @private
   */
  async _callAnthropic(prompt, systemPrompt, options = {}) {
    const payload = {
      model: options.model || this.model,
      max_tokens: options.maxTokens || this.maxTokens,
      system: systemPrompt,
      messages: [
        { role: 'user', content: prompt }
      ]
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
          'anthropic-version': '2023-06-01'
        },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText.slice(0, 200)}`);
      }

      const data = await response.json();
      return data?.content?.[0]?.text?.trim() || '';
      
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Ollama API
   * @param {string} prompt
   * @param {string} systemPrompt
   * @param {Object} [options]
   * @param {string} [options.model]
   * @param {number} [options.temperature]
   * @param {number} [options.maxTokens]
   * @returns {Promise<string>}
   * @private
   */
  async _callOllama(prompt, systemPrompt, options = {}) {
    const payload = {
      model: options.model || this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: prompt }
      ],
      stream: false,
      options: {
        temperature: options.temperature ?? this.temperature,
        num_predict: options.maxTokens || this.maxTokens
      }
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText.slice(0, 200)}`);
      }

      const data = await response.json();
      return data?.message?.content?.trim() || '';
      
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Отправляет запрос с изображением к LLM (Vision API)
   * @param {string} prompt 
   * @param {string} systemPrompt 
   * @param {string} base64Image - Base64 encoded image
   * @returns {Promise<string>}
   */
  async askWithVision(prompt, systemPrompt = 'Ты — полезный ассистент.', base64Image) {
    const startTime = Date.now();
    this._requestCount++;

    try {
      let response;
      
      switch (this.provider) {
        case 'openai':
        case 'lmstudio':
          response = await this._callOpenAICompatibleVision(prompt, systemPrompt, base64Image);
          break;
        case 'ollama':
          response = await this._callOllamaVision(prompt, systemPrompt, base64Image);
          break;
        default:
          response = await this._callOpenAICompatibleVision(prompt, systemPrompt, base64Image);
      }

      this._totalLatencyMs += Date.now() - startTime;
      return response;
      
    } catch (err) {
      this._errorCount++;
      this.logger?.error(`[LLM] Vision request failed (${this.provider})`, { error: err.message });
      return `[LLM Error]: ${err.message}`;
    }
  }

  /**
   * OpenAI-совместимый API с поддержкой Vision
   * @param {string} prompt
   * @param {string} systemPrompt
   * @param {string} base64Image
   * @returns {Promise<string>}
   * @private
   */
  async _callOpenAICompatibleVision(prompt, systemPrompt, base64Image) {
    const payload = {
      model: this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { 
          role: 'user', 
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: `data:image/png;base64,${base64Image}` } }
          ]
        }
      ],
      temperature: this.temperature,
      max_tokens: this.maxTokens
    };

    const headers = {
      'Content-Type': 'application/json'
    };
    
    if (this.apiKey) {
      headers['Authorization'] = `Bearer ${this.apiKey}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText.slice(0, 200)}`);
      }

      const data = await response.json();
      return data?.choices?.[0]?.message?.content?.trim() || '';
      
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Ollama API с поддержкой Vision
   * @param {string} prompt
   * @param {string} systemPrompt
   * @param {string} base64Image
   * @returns {Promise<string>}
   * @private
   */
  async _callOllamaVision(prompt, systemPrompt, base64Image) {
    const payload = {
      model: this.model,
      messages: [
        { role: 'system', content: systemPrompt },
        { 
          role: 'user', 
          content: prompt,
          images: [base64Image]
        }
      ],
      stream: false
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const response = await fetch(this.baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`HTTP ${response.status}: ${errorText.slice(0, 200)}`);
      }

      const data = await response.json();
      return data?.message?.content?.trim() || '';
      
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Проверяет доступность LLM
   * @returns {Promise<boolean>}
   */
  async isAvailable() {
    try {
      const response = await this.ask('Hi', 'Respond with just "ok"', { maxTokens: 10 });
      return !response.startsWith('[LLM Error]');
    } catch {
      return false;
    }
  }

  /**
   * Статистика использования
   * @returns {Object}
   */
  getStats() {
    return {
      provider: this.provider,
      model: this.model,
      requests: this._requestCount,
      errors: this._errorCount,
      avgLatencyMs: this._requestCount > 0 ? Math.round(this._totalLatencyMs / this._requestCount) : 0,
      successRate: this._requestCount > 0 
        ? ((this._requestCount - this._errorCount) / this._requestCount * 100).toFixed(1) + '%'
        : 'N/A'
    };
  }
}
