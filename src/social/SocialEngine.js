/**
 * @file SocialEngine.js
 * @description Социальное взаимодействие с игроками, обработка команд чата и репутация
 */

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../navigation/PathfinderAdapter.js').PathfinderAdapter} PathfinderAdapter
 * @typedef {import('../llm/LMStudioClient.js').LMStudioClient} LMStudioClient
 * @typedef {import('../logger/Logger.js').Logger} Logger
 */

export class SocialEngine {
  /**
   * @param {Bot} bot 
   * @param {PathfinderAdapter} navigation 
   * @param {LMStudioClient} [llmClient] 
   * @param {Logger} [logger] 
   */
  constructor(bot, navigation, llmClient = undefined, logger = undefined) {
    this.bot = bot;
    this.navigation = navigation;
    this.llm = llmClient;
    this.logger = logger;

    /** @type {Map<string, { reputation: number, isFollowing: boolean }>} */
    this.playerStates = new Map();
    this.followingPlayer = null;

    this._bindChatEvents();
  }

  /**
   * Подключение событий чата
   * @private
   */
  _bindChatEvents() {
    if (!this.bot) return;

    this.bot.on('chat', (username, message) => {
      if (username === this.bot.username) return;
      this.handleChat(username, message);
    });
  }

  /**
   * Обработка сообщений игроков
   * @param {string} username 
   * @param {string} message 
   */
  async handleChat(username, message) {
    const trimmed = message.trim();

    // Парсинг базовых команд (!status, !follow, !stay, !come)
    if (trimmed.startsWith('!')) {
      await this.handleCommand(username, trimmed);
      return;
    }

    // Если упоминается имя бота — генерируем ответ через LLM
    if (this.bot.username && trimmed.toLowerCase().includes(this.bot.username.toLowerCase())) {
      if (this.llm) {
        const reply = await this.llm.ask(
          `Игрок ${username} пишет: "${trimmed}". Ответь ему от лица бота.`,
          'Ты — игрок Minecraft по имени Digital Farmer. Отвечай дружелюбно, естественно и коротко.'
        );
        this.bot.chat(reply);
      }
    }
  }

  /**
   * Обработка текстовых команд
   * @param {string} username 
   * @param {string} commandStr 
   */
  async handleCommand(username, commandStr) {
    const parts = commandStr.slice(1).split(/\s+/);
    const cmd = parts[0].toLowerCase();

    if (this.logger) {
      this.logger.info(`SocialEngine: Received command "!${cmd}" from ${username}`);
    }

    switch (cmd) {
      case 'status': {
        const hp = this.bot.health;
        const food = this.bot.food;
        this.bot.chat(`[Status] HP: ${hp}/20 | Food: ${food}/20`);
        break;
      }
      case 'come': {
        const player = this.bot.players[username]?.entity;
        if (player) {
          this.bot.chat(`Иду к тебе, ${username}!`);
          await this.navigation.goTo(player.position);
        } else {
          this.bot.chat(`Не вижу тебя, ${username}.`);
        }
        break;
      }
      case 'follow': {
        this.followingPlayer = username;
        this.bot.chat(`Следую за тобой, ${username}!`);
        this._startFollowLoop(username);
        break;
      }
      case 'stay':
      case 'stop': {
        this.followingPlayer = null;
        this.bot.chat('Остановился.');
        break;
      }
      default:
        this.bot.chat(`Неизвестная команда: !${cmd}. Доступно: !status, !come, !follow, !stay`);
    }
  }

  /**
   * Цикл следования за игроком
   * @private
   * @param {string} username 
   */
  async _startFollowLoop(username) {
    while (this.followingPlayer === username && this.bot) {
      const player = this.bot.players[username]?.entity;
      if (player) {
        const dist = this.bot.entity.position.distanceTo(player.position);
        if (dist > 3) {
          try {
            await this.navigation.goTo(player.position);
          } catch {
            // Игнорируем ошибки пути при следовании
          }
        }
      }
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  /**
   * Изменение репутации игрока
   * @param {string} username 
   * @param {number} delta 
   */
  adjustReputation(username, delta) {
    const current = this.playerStates.get(username) || { reputation: 0, isFollowing: false };
    current.reputation += delta;
    this.playerStates.set(username, current);
  }

  /**
   * Получение репутации игрока
   * @param {string} username 
   * @returns {number}
   */
  getReputation(username) {
    return this.playerStates.get(username)?.reputation || 0;
  }
}
