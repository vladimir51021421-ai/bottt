/**
 * @file OptimizedConfig.js
 * @description Оптимизированная конфигурация с авто-определением версии и настройками производительности
 */

/**
 * Настройки производительности
 */
export const PERFORMANCE_CONFIG = Object.freeze({
  // Сканирование мира
  SCAN_RADIUS_BLOCKS: 16,        // Радиус сканирования блоков
  SCAN_INTERVAL_MS: 500,         // Интервал сканирования
  MAX_BLOCKS_PER_SCAN: 100,      // Максимум блоков за скан
  
  // Навигация
  PATHFINDING_TIMEOUT_MS: 10000, // Таймаут поиска пути
  STUCK_DETECTION_MS: 5000,      // Время до определения застревания
  
  // Инвентарь
  INVENTORY_CHECK_INTERVAL_MS: 1000,
  AUTO_DEPOSIT_THRESHOLD: 0.9,   // Депозит при 90% заполнения
  
  // LLM
  LLM_CACHE_TTL_MS: 60000,       // Кэш ответов LLM на 1 минуту
  LLM_MAX_RETRIES: 2,
  LLM_DECISION_INTERVAL_MS: 3000,
  
  // Чат
  CHAT_COOLDOWN_MS: 600,
  COMMAND_COOLDOWN_MS: 2000
});

/**
 * Настройки автоматизации
 */
export const AUTOMATION_CONFIG = Object.freeze({
  // Авто-авторизация
  AUTO_LOGIN_ENABLED: true,
  AUTO_REGISTER_ENABLED: true,
  AUTH_DELAY_MIN_MS: 800,
  AUTH_DELAY_MAX_MS: 2000,
  
  // Капчи
  CAPTCHA_AUTO_SOLVE: true,
  CAPTCHA_LLM_FALLBACK: true,    // Использовать LLM для сложных капч
  
  // Автономный режим
  AUTONOMOUS_DEFAULT: false,     // Автономность по умолчанию выключена
  AUTONOMOUS_TICK_MS: 3000,      // Интервал принятия решений
  
  // Выживание
  AUTO_EAT_ENABLED: true,
  AUTO_FLEE_ENABLED: true,
  AUTO_SLEEP_ENABLED: false,     // Спать ночью (если есть кровать)
  
  // Фермерство
  AUTO_REPLANT: true,            // Автопосадка после сбора
  AUTO_BONE_MEAL: false,         // Использовать костную муку
  AUTO_HOE: true                 // Автоматически мотыжить землю
});

/**
 * Настройки LLM
 */
export const LLM_CONFIG = Object.freeze({
  // Провайдеры (приоритет сверху вниз)
  PROVIDERS: ['openai', 'anthropic', 'lmstudio', 'ollama'],
  
  // Модели по умолчанию
  DEFAULT_MODELS: {
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-haiku-20240307',
    lmstudio: 'local-model',
    ollama: 'llama3.2'
  },
  
  // Промпты
  SYSTEM_PROMPTS: {
    decision: 'Ты — автономный Minecraft-бот. Анализируй состояние и выбирай действие. Отвечай JSON.',
    command: 'Ты — интерпретатор команд. Преобразуй команду в JSON-действие.',
    chat: 'Ты — дружелюбный Minecraft-бот. Отвечай кратко (до 200 символов).',
    captcha: 'Ты — решатель капч. Извлеки ответ из сообщения сервера.'
  },
  
  // Лимиты
  MAX_TOKENS: 500,
  TEMPERATURE: 0.7,
  TIMEOUT_MS: 30000
});

/**
 * Настройки безопасности
 */
export const SAFETY_CONFIG = Object.freeze({
  // Здоровье
  CRITICAL_HEALTH: 6,            // Критическое здоровье
  LOW_HEALTH: 10,                // Низкое здоровье
  
  // Голод
  CRITICAL_FOOD: 6,
  LOW_FOOD: 10,
  
  // Опасность
  DANGER_RADIUS: 16,             // Радиус обнаружения мобов
  FLEE_DISTANCE: 24,             // Дистанция убегания
  
  // Падение
  MAX_SAFE_FALL: 3,              // Максимальная безопасная высота падения
  
  // Лава/огонь
  AVOID_LAVA: true,
  AVOID_FIRE: true,
  AVOID_CACTUS: true
});

/**
 * Получает оптимальную версию Minecraft для подключения
 * @returns {string|false} — версия или false для авто-определения
 */
export function getOptimalVersion() {
  // false = авто-определение версии сервера
  // Это самый надёжный вариант — mineflayer сам определит версию
  const envVersion = process.env.BOT_VERSION;
  
  if (envVersion && envVersion !== 'auto') {
    return envVersion;
  }
  
  return false; // Авто-определение
}

/**
 * Получает полную конфигурацию бота
 * @returns {Object}
 */
export function getFullConfig() {
  return {
    performance: PERFORMANCE_CONFIG,
    automation: AUTOMATION_CONFIG,
    llm: LLM_CONFIG,
    safety: SAFETY_CONFIG,
    version: getOptimalVersion()
  };
}
