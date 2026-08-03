/**
 * @file EmotionalIntelligence.js
 * @description Распознавание настроения игрока по тексту
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * Эмоциональные состояния
 */
const EMOTIONS = Object.freeze({
  HAPPY: 'happy',
  SAD: 'sad',
  ANGRY: 'angry',
  EXCITED: 'excited',
  NEUTRAL: 'neutral',
  CONFUSED: 'confused',
  GRATEFUL: 'grateful',
  FRUSTRATED: 'frustrated'
});

/**
 * Паттерны для распознавания эмоций
 */
const EMOTION_PATTERNS = Object.freeze({
  [EMOTIONS.HAPPY]: [
    /спасибо/i, /круто/i, /класс/i, /отлично/i, /супер/i,
    /😊|😄|😃|🎉|❤️|👍/, /ура/i, /здорово/i, /кайф/i
  ],
  [EMOTIONS.SAD]: [
    /грустно/i, /печально/i, /жаль/i, /увы/i, /😢|😭|💔/,
    /плохо/i, /не везёт/i, /расстроен/i
  ],
  [EMOTIONS.ANGRY]: [
    /бесит/i, /злюсь/i, /ненавижу/i, /😠|😡|🤬/, /достал/i,
    /надоело/i, /идиот/i, /тупой/i, /wtf/i, /блин/i
  ],
  [EMOTIONS.EXCITED]: [
    /wow/i, /ого/i, /ничего себе/i, /😲|🤯|🔥/, /невероятно/i,
    /потрясающе/i, /амazing/i, /awesome/i
  ],
  [EMOTIONS.CONFUSED]: [
    /не понимаю/i, /что\?/i, /как\?/i, /🤔|❓/, /хм/i,
    /странно/i, /непонятно/i, /что за/i
  ],
  [EMOTIONS.GRATEFUL]: [
    /благодарю/i, /спасибо/i, /thanks/i, /thx/i, /🙏/,
    /признателен/i, /выручил/i
  ],
  [EMOTIONS.FRUSTRATED]: [
    /не работает/i, /не получается/i, /опять/i, /снова/i,
    /😤|😩/, /задолбал/i, /глючит/i, /лагает/i
  ]
});

/**
 * Ответы на эмоции
 */
const EMOTION_RESPONSES = Object.freeze({
  [EMOTIONS.HAPPY]: [
    'Рад, что тебе нравится! 😊',
    'Отлично! Я тоже доволен!',
    'Супер! Продолжаем в том же духе!'
  ],
  [EMOTIONS.SAD]: [
    'Не грусти! Всё наладится!',
    'Держись! Я рядом, если нужна помощь.',
    'Не переживай, всё будет хорошо!'
  ],
  [EMOTIONS.ANGRY]: [
    'Понимаю, бывает. Давай разберёмся.',
    'Спокойствие, только спокойствие.',
    'Извини, если что-то не так. Как помочь?'
  ],
  [EMOTIONS.EXCITED]: [
    'Да, это действительно круто! 🔥',
    'Я тоже в восторге!',
    'Невероятно, правда?!'
  ],
  [EMOTIONS.CONFUSED]: [
    'Давай объясню подробнее.',
    'Что именно непонятно?',
    'Сейчас разберёмся вместе.'
  ],
  [EMOTIONS.GRATEFUL]: [
    'Всегда рад помочь! 🙏',
    'Не за что! Обращайся!',
    'Пожалуйста! Это моя работа.'
  ],
  [EMOTIONS.FRUSTRATED]: [
    'Понимаю, это раздражает. Давай исправим.',
    'Не сдавайся! Попробуем по-другому.',
    'Терпение, всё получится!'
  ],
  [EMOTIONS.NEUTRAL]: [
    'Понял тебя.',
    'Хорошо.',
    'Ок.'
  ]
});

export class EmotionalIntelligence {
  /**
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   */
  constructor(logger = undefined, eventBus = undefined) {
    this.logger = logger;
    this.eventBus = eventBus;

    /** @type {Map<string, { emotion: string, history: Array }>} */
    this._playerEmotions = new Map();
  }

  /**
   * Анализ эмоции в тексте
   * @param {string} text
   * @returns {{ emotion: string, confidence: number }}
   */
  analyzeEmotion(text) {
    const scores = {};
    
    // Подсчёт совпадений для каждой эмоции
    for (const [emotion, patterns] of Object.entries(EMOTION_PATTERNS)) {
      scores[emotion] = 0;
      for (const pattern of patterns) {
        if (pattern.test(text)) {
          scores[emotion]++;
        }
      }
    }

    // Находим эмоцию с максимальным счётом
    let maxEmotion = EMOTIONS.NEUTRAL;
    let maxScore = 0;
    
    for (const [emotion, score] of Object.entries(scores)) {
      if (score > maxScore) {
        maxScore = score;
        maxEmotion = emotion;
      }
    }

    // Confidence = score / max possible
    const confidence = Math.min(maxScore / 3, 1);

    return { emotion: maxEmotion, confidence };
  }

  /**
   * Обработка сообщения игрока
   * @param {string} playerName
   * @param {string} message
   * @returns {{ emotion: string, response: string|null }}
   */
  processMessage(playerName, message) {
    const { emotion, confidence } = this.analyzeEmotion(message);
    
    // Сохраняем в историю
    let playerData = this._playerEmotions.get(playerName);
    if (!playerData) {
      playerData = { emotion: EMOTIONS.NEUTRAL, history: [] };
      this._playerEmotions.set(playerName, playerData);
    }
    
    playerData.emotion = emotion;
    playerData.history.push({
      message,
      emotion,
      confidence,
      timestamp: Date.now()
    });
    
    // Ограничение истории
    if (playerData.history.length > 50) {
      playerData.history.shift();
    }

    // Генерируем ответ если уверенность высокая
    let response = null;
    if (confidence > 0.3 && emotion !== EMOTIONS.NEUTRAL) {
      const responses = EMOTION_RESPONSES[emotion];
      response = responses[Math.floor(Math.random() * responses.length)];
    }

    this.eventBus?.emitEvent('emotion:detected', {
      player: playerName,
      emotion,
      confidence
    });

    return { emotion, response };
  }

  /**
   * Получение текущей эмоции игрока
   * @param {string} playerName
   * @returns {string}
   */
  getPlayerEmotion(playerName) {
    return this._playerEmotions.get(playerName)?.emotion || EMOTIONS.NEUTRAL;
  }

  /**
   * Получение истории эмоций игрока
   * @param {string} playerName
   * @returns {Array}
   */
  getEmotionHistory(playerName) {
    return this._playerEmotions.get(playerName)?.history || [];
  }

  /**
   * Анализ тренда настроения
   * @param {string} playerName
   * @returns {'improving' | 'declining' | 'stable'}
   */
  getMoodTrend(playerName) {
    const history = this._playerEmotions.get(playerName)?.history || [];
    if (history.length < 3) return 'stable';

    const recent = history.slice(-5);
    const positiveEmotions = [EMOTIONS.HAPPY, EMOTIONS.EXCITED, EMOTIONS.GRATEFUL];
    const negativeEmotions = [EMOTIONS.SAD, EMOTIONS.ANGRY, EMOTIONS.FRUSTRATED];

    let positiveCount = 0;
    let negativeCount = 0;

    for (const entry of recent) {
      if (positiveEmotions.includes(entry.emotion)) positiveCount++;
      if (negativeEmotions.includes(entry.emotion)) negativeCount++;
    }

    if (positiveCount > negativeCount + 1) return 'improving';
    if (negativeCount > positiveCount + 1) return 'declining';
    return 'stable';
  }

  /**
   * Статистика
   * @returns {Object}
   */
  getStats() {
    const players = Array.from(this._playerEmotions.entries());
    const emotionCounts = {};
    
    for (const [, data] of players) {
      emotionCounts[data.emotion] = (emotionCounts[data.emotion] || 0) + 1;
    }

    return {
      totalPlayers: players.length,
      emotionDistribution: emotionCounts
    };
  }
}