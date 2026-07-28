/**
 * BotClient - Обёртка над Mineflayer для работы с ботом
 * @module bot/Client
 */

const mineflayer = require('mineflayer');

class BotClient {
  /**
   * Создаёт экземпляр BotClient
   * @param {Object} config - Конфигурация подключения
   * @param {Object} logger - Экземпляр Logger
   * @param {EventBus} eventBus - Шина событий
   */
  constructor(config, logger, eventBus) {
    this.config = config;
    this.logger = logger;
    this.eventBus = eventBus;
    this.bot = null;
    this.isConnected = false;
  }

  /**
   * Подключение к серверу
   * @returns {Promise<Object>} Экземпляр бота
   */
  async connect() {
    return new Promise((resolve, reject) => {
      try {
        const botOptions = {
          username: this.config.username,
          host: this.config.host,
          port: this.config.port,
          auth: this.config.auth || 'microsoft',
          version: this.config.version || '1.20.4'
        };

        this.logger.info('Connecting to server...', botOptions);
        this.bot = mineflayer.createBot(botOptions);

        this._setupEvents();

        this.bot.once('spawn', () => {
          this.isConnected = true;
          this.logger.info('Bot spawned successfully', { 
            username: this.bot.username,
            position: this.bot.entity.position,
            version: this.bot.version
          });
          resolve(this.bot);
        });

        this.bot.once('error', (err) => {
          this.logger.error('Bot connection error', { error: err.message });
          reject(err);
        });

        // Timeout for connection
        setTimeout(() => {
          if (!this.isConnected) {
            const error = new Error('Connection timeout');
            this.logger.error('Connection timeout');
            reject(error);
          }
        }, 30000);

      } catch (error) {
        this.logger.error('Failed to create bot instance', { error: error.message });
        reject(error);
      }
    });
  }

  /**
   * Настройка обработчиков событий Mineflayer
   * @private
   */
  _setupEvents() {
    if (!this.bot) return;

    this.bot.on('login', () => {
      this.logger.info('Logged in to server');
      this.eventBus.publish('bot:login');
    });

    this.bot.on('spawn', () => {
      this.logger.debug('Bot spawned');
      this.eventBus.publish('bot:spawn');
    });

    this.bot.on('despawn', () => {
      this.logger.warning('Bot despawned');
      this.isConnected = false;
      this.eventBus.publish('bot:despawn');
    });

    this.bot.on('kicked', (reason) => {
      this.logger.warning('Bot kicked', { reason: reason.toString() });
      this.isConnected = false;
      this.eventBus.publish('bot:kicked', { reason: reason.toString() });
    });

    this.bot.on('error', (err) => {
      this.logger.error('Bot error', { error: err.message });
      this.eventBus.publish('bot:error', { error: err.message });
    });

    this.bot.on('end', () => {
      this.logger.info('Bot disconnected');
      this.isConnected = false;
      this.eventBus.publish('bot:end');
    });

    this.bot.on('chat', (username, message) => {
      this.logger.debug('Chat message', { username, message });
      this.eventBus.publish('bot:chat', { username, message });
    });

    this.bot.on('health', () => {
      this.eventBus.publish('bot:health', {
        health: this.bot.health,
        food: this.bot.food,
        foodSaturation: this.bot.foodSaturation
      });
    });

    this.bot.on('death', () => {
      this.logger.warning('Bot died');
      this.eventBus.publish('bot:death');
    });

    this.bot.on('weatherChanged', () => {
      this.logger.debug('Weather changed', { raining: this.bot.isRaining });
      this.eventBus.publish('bot:weather', { raining: this.bot.isRaining, thundering: this.bot.isThundering });
    });

    this.bot.on('time', () => {
      this.eventBus.publish('bot:time', {
        time: this.bot.time.timeOfDay,
        age: this.bot.time.age
      });
    });
  }

  /**
   * Отключение от сервера
   */
  disconnect() {
    if (this.bot) {
      this.logger.info('Disconnecting bot...');
      this.bot.quit();
      this.bot = null;
      this.isConnected = false;
    }
  }

  /**
   * Получение экземпляра бота
   * @returns {Object|null} Экземпляр Mineflayer бота
   */
  getBot() {
    return this.bot;
  }

  /**
   * Проверка подключения
   * @returns {boolean} Статус подключения
   */
  isOnline() {
    return this.isConnected && this.bot !== null;
  }
}

module.exports = BotClient;
