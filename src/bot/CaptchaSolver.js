/**
 * @file CaptchaSolver.js
 * @description Продвинутый решатель капч — текстовые, математические, через LLM
 */

import { UniversalLLMClient } from '../llm/UniversalLLMClient.js';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class CaptchaSolver {
  /**
   * @param {Bot} bot 
   * @param {Logger} logger 
   */
  constructor(bot, logger) {
    this.bot = bot;
    this.logger = logger;
    this.llm = new UniversalLLMClient({}, logger);
    this.solvedCount = 0;
    this.failedCount = 0;
  }

  /**
   * Главный метод — пытается решить капчу из текста
   * @param {string} text 
   * @returns {Promise<boolean>} true если капча была решена
   */
  async trySolve(text) {
    // 1. Простой код (4-8 символов)
    if (await this._solveSimpleCode(text)) return true;
    
    // 2. Математическая капча
    if (await this._solveMathCaptcha(text)) return true;
    
    // 3. Капча через LLM (для сложных случаев)
    if (await this._solveWithLLM(text)) return true;
    
    return false;
  }

  /**
   * Решает простую текстовую капчу (код из цифр/букв)
   * @param {string} text 
   * @returns {Promise<boolean>}
   * @private
   */
  async _solveSimpleCode(text) {
    // Паттерны: "введите код 1234", "captcha: abcd", "напишите 5678"
    const patterns = [
      /(?:введите|напишите|type|enter|code|код|captcha|капча)\s*[:\-]?\s*["']?([a-zA-Z0-9]{3,8})["']?/i,
      /["']([a-zA-Z0-9]{4,8})["']\s*(?:в чат|in chat)/i,
      /(?:код|code)\s*[=:]\s*([a-zA-Z0-9]{3,8})/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match && match[1]) {
        const code = match[1];
        // Проверяем, что это похоже на капчу, а не на обычное слово
        if (this._looksLikeCaptcha(code)) {
          this.logger.info(`[CaptchaSolver] Detected code captcha: ${code}`);
          await this._sendAnswer(code);
          this.solvedCount++;
          return true;
        }
      }
    }
    return false;
  }

  /**
   * Проверяет, похожа ли строка на капчу
   * @param {string} str 
   * @returns {boolean}
   * @private
   */
  _looksLikeCaptcha(str) {
    // Капча обычно: 4-8 символов, содержит цифры или смешанный регистр
    if (str.length < 3 || str.length > 10) return false;
    
    const hasDigit = /\d/.test(str);
    const hasMixedCase = /[a-z]/.test(str) && /[A-Z]/.test(str);
    const isAllNumbers = /^\d+$/.test(str);
    
    return hasDigit || hasMixedCase || isAllNumbers;
  }

  /**
   * Решает математическую капчу
   * @param {string} text 
   * @returns {Promise<boolean>}
   * @private
   */
  async _solveMathCaptcha(text) {
    // Паттерны: "решите 5 + 3", "сколько будет 10 - 4", "what is 7 * 2"
    const patterns = [
      /(?:решите|сколько будет|вычислите|solve|what is|calculate)\s*[:\-]?\s*(\d+)\s*([+\-×x*÷\/])\s*(\d+)/i,
      /(\d+)\s*([+\-×x*÷\/])\s*(\d+)\s*=\s*\?/i
    ];

    for (const pattern of patterns) {
      const match = text.match(pattern);
      if (match) {
        const a = parseInt(match[1], 10);
        const op = match[2];
        const b = parseInt(match[3], 10);
        
        let result;
        switch (op) {
          case '+': result = a + b; break;
          case '-': result = a - b; break;
          case '*': case '×': case 'x': result = a * b; break;
          case '/': case '÷': result = Math.floor(a / b); break;
          default: continue;
        }

        this.logger.info(`[CaptchaSolver] Solved math captcha: ${a} ${op} ${b} = ${result}`);
        await this._sendAnswer(String(result));
        this.solvedCount++;
        return true;
      }
    }
    return false;
  }

  /**
   * Решает капчу через LLM (для сложных/нестандартных случаев)
   * @param {string} text 
   * @returns {Promise<boolean>}
   * @private
   */
  async _solveWithLLM(text) {
    // Проверяем, похоже ли сообщение на капчу
    const captchaKeywords = ['captcha', 'капча', 'проверка', 'verify', 'бот', 'robot', 'человек', 'human'];
    const isCaptcha = captchaKeywords.some(kw => text.toLowerCase().includes(kw));
    
    if (!isCaptcha) return false;

    this.logger.info('[CaptchaSolver] Attempting LLM captcha solve...');
    
    const prompt = `Сервер Minecraft прислал сообщение с капчей. Извлеки ответ.

Сообщение сервера: "${text}"

ПРАВИЛА:
1. Если это математический пример — реши его
2. Если просят ввести код — извлеки код
3. Если просят написать слово — напиши слово
4. Ответь ТОЛЬКО ответом, без пояснений
5. Если не понимаешь — ответь "UNKNOWN"

Ответ:`;

    try {
      const response = await this.llm.ask(prompt, 'Ты — решатель капч. Отвечай только ответом.');
      const answer = response.trim();
      
      if (answer && answer !== 'UNKNOWN' && answer.length < 50) {
        this.logger.info(`[CaptchaSolver] LLM solved captcha: ${answer}`);
        await this._sendAnswer(answer);
        this.solvedCount++;
        return true;
      }
    } catch (err) {
      this.logger.warn('[CaptchaSolver] LLM captcha solve failed', { error: err.message });
    }
    
    this.failedCount++;
    return false;
  }

  /**
   * Отправляет ответ в чат с задержкой (имитация человека)
   * @param {string} answer 
   * @private
   */
  async _sendAnswer(answer) {
    // Случайная задержка 0.5-2 секунды (как человек)
    const delay = 500 + Math.random() * 1500;
    
    await new Promise(resolve => setTimeout(resolve, delay));
    
    if (this.bot) {
      this.bot.chat(answer);
    }
  }

  /**
   * Обрабатывает капчу-картинку (если сервер прислал карту с изображением)
   * Требует LLM с поддержкой Vision (например, LLaVA через LM Studio)
   * @param {Buffer} imageBuffer 
   * @returns {Promise<string|null>}
   */
  async solveImageCaptcha(imageBuffer) {
    this.logger.info('[CaptchaSolver] Attempting to solve image captcha with Vision LLM...');
    
    // Конвертируем буфер в base64 для отправки в Vision API
    const base64Image = imageBuffer.toString('base64');
    
    try {
      // Используем UniversalLLMClient с поддержкой vision через LM Studio (LLaVA / Qwen-VL)
      const visionPrompt = `This is a Minecraft server captcha image. Please read and return ONLY the text or answer shown in the image. If it's a math problem, solve it. Return only the answer, nothing else.`;
      
      // LM Studio с vision-моделью поддерживает передачу изображений
      const response = await this.llm.askWithVision(visionPrompt, 'You are a captcha solver. Return only the exact text or answer from the image.', base64Image);
      
      if (response && !response.startsWith('[LLM Error]') && response.length < 50) {
        this.logger.info(`[CaptchaSolver] Image captcha solved: ${response}`);
        await this._sendAnswer(response);
        this.solvedCount++;
        return response;
      }
      
      this.failedCount++;
      this.logger.warn('[CaptchaSolver] Vision LLM returned invalid response');
      return null;
    } catch (err) {
      this.logger.error('[CaptchaSolver] Image captcha solve failed', { error: err.message });
      this.failedCount++;
      return null;
    }
  }

  /**
   * Статистика решателя
   * @returns {Object}
   */
  getStats() {
    return {
      solved: this.solvedCount,
      failed: this.failedCount,
      successRate: this.solvedCount + this.failedCount > 0 
        ? (this.solvedCount / (this.solvedCount + this.failedCount) * 100).toFixed(1) + '%'
        : 'N/A'
    };
  }
}