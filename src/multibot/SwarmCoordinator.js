/**
 * @file SwarmCoordinator.js
 * @description Координатор роя мульти-ботов:
 *  - реестр участников и ролей
 *  - heartbeat-мониторинг и failover (бот умер -> задача переназначается)
 *  - выбор лидера (детерминированно, по наименьшему id)
 *  - межботовое общение через приватный чат (whisper-протокол [SWARM])
 */

/**
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * @typedef {Object} SwarmMember
 * @property {string} id
 * @property {string} username
 * @property {'miner' | 'builder' | 'fighter' | 'farmer' | 'scout'} role
 * @property {any} botInstance
 * @property {string|null} currentTask
 */

/** Префикс протокола роя в приватных сообщениях */
export const SWARM_PREFIX = '[SWARM]';

export class SwarmCoordinator {
  /**
   * @param {Logger} [logger] 
   * @param {EventBus} [eventBus] шина для публикации swarm-событий
   * @param {{ checkInterval?: number, heartbeatTimeout?: number }} [options]
   */
  constructor(logger = undefined, eventBus = undefined, options = {}) {
    /** @type {Map<string, SwarmMember>} */
    this.members = new Map();
    /** @type {Map<string, number>} id -> timestamp последнего heartbeat */
    this.heartbeats = new Map();
    this.logger = logger;
    this.eventBus = eventBus;
    this.options = Object.assign({ checkInterval: 5000, heartbeatTimeout: 15000 }, options);
    /** @type {ReturnType<typeof setInterval> | null} */
    this._monitorInterval = null;
    /** @type {string|null} */
    this.leaderId = null;
  }

  /**
   * Регистрация бота в рое
   * @param {string} id
   * @param {string} username
   * @param {any} botInstance
   * @param {'miner' | 'builder' | 'fighter' | 'farmer' | 'scout'} [role='scout']
   */
  registerBot(id, username, botInstance, role = 'scout') {
    this.members.set(id, { id, username, role, botInstance, currentTask: null });
    this.heartbeats.set(id, Date.now());

    // Если лидера нет — первый зарегистрированный становится лидером
    if (!this.leaderId) this.electLeader();

    if (this.logger) {
      this.logger.info(`SwarmCoordinator: Registered bot "${username}" [id=${id}] with role "${role}"`);
    }
    if (this.eventBus) {
      this.eventBus.emitEvent('swarm.member_joined', { id, username, role });
    }
  }

  /**
   * Снятие бота с учёта; его задача переназначается живому участнику
   * @param {string} id
   */
  unregisterBot(id) {
    const member = this.members.get(id);
    if (!member) return;

    const orphanedTask = member.currentTask;
    this.members.delete(id);
    this.heartbeats.delete(id);

    if (this.logger) {
      this.logger.info(`SwarmCoordinator: Unregistered bot ${member.username} [${id}]`);
    }
    if (this.eventBus) {
      this.eventBus.emitEvent('swarm.member_left', { id, username: member.username });
    }

    // Если ушёл лидер — перевыборы
    if (this.leaderId === id) {
      this.leaderId = null;
      this.electLeader();
    }

    // Failover: подхват осиротевшей задачи
    if (orphanedTask) {
      this._reassignTask(orphanedTask, id);
    }
  }

  /**
   * Назначение роли боту
   * @param {string} id
   * @param {'miner' | 'builder' | 'fighter' | 'farmer' | 'scout'} role
   */
  setRole(id, role) {
    const member = this.members.get(id);
    if (member) member.role = role;
  }

  /**
   * Назначение задачи боту с подтверждением приёма.
   * Если бот отклонил задачу — она переназначается другому свободному.
   * @param {string} id
   * @param {string} task
   */
  assignTask(id, task) {
    const member = this.members.get(id);
    if (!member) return;

    // Если у бота нет receiveSwarmTask — принимаем задачу сразу (синхронно)
    if (!member.botInstance || typeof member.botInstance.receiveSwarmTask !== 'function') {
      member.currentTask = task;
      if (this.logger) {
        this.logger.info(`SwarmCoordinator: Assigned task "${task}" to bot "${member.username}"`);
      }
      if (this.eventBus) {
        this.eventBus.emitEvent('swarm.task_assigned', { id, task });
      }
      return;
    }

    // Асинхронное подтверждение приёма задачи
    Promise.resolve(this._requestTaskAcceptance(member, task))
      .then((accepted) => {
        if (accepted) {
          member.currentTask = task;
          if (this.logger) {
            this.logger.info(`SwarmCoordinator: Assigned task "${task}" to bot "${member.username}"`);
          }
          if (this.eventBus) {
            this.eventBus.emitEvent('swarm.task_assigned', { id, task });
          }
        } else {
          if (this.logger) {
            this.logger.info(`SwarmCoordinator: Bot ${member.username} rejected task "${task}", reassigning`);
          }
          this._reassignTask(task, id);
        }
      })
      .catch(() => this._reassignTask(task, id));
  }

  /**
   * Отметка задачи как выполненной (бот освобождается)
   * @param {string} id
   */
  completeTask(id) {
    const member = this.members.get(id);
    if (!member) return;
    const task = member.currentTask;
    member.currentTask = null;
    if (task && this.eventBus) {
      this.eventBus.emitEvent('swarm.task_completed', { id, task });
    }
  }

  /**
   * Heartbeat от бота (вызывается самим ботом или приходит по whisper)
   * @param {string} id
   */
  receiveHeartbeat(id) {
    if (!this.members.has(id)) return;
    this.heartbeats.set(id, Date.now());
  }

  /**
   * Периодический мониторинг: бот без heartbeat считается мёртвым,
   * снимается с учёта, его задача уходит другому (failover)
   */
  startMonitoring() {
    if (this._monitorInterval) return;
    this._monitorInterval = setInterval(() => {
      const now = Date.now();
      for (const [id, ts] of this.heartbeats.entries()) {
        if (now - ts > this.options.heartbeatTimeout) {
          const member = this.members.get(id);
          if (member && this.logger) {
            this.logger.warn(`SwarmCoordinator: no heartbeat from ${member.username} (${id}), treating as offline`);
          }
          this.unregisterBot(id);
        }
      }
    }, this.options.checkInterval);
    // Не держим процесс живым только ради мониторинга
    if (typeof this._monitorInterval.unref === 'function') this._monitorInterval.unref();
  }

  stopMonitoring() {
    if (this._monitorInterval) {
      clearInterval(this._monitorInterval);
      this._monitorInterval = null;
    }
  }

  /**
   * Детерминированный выбор лидера — наименьший id среди живых
   */
  electLeader() {
    const ids = Array.from(this.members.keys()).sort();
    this.leaderId = ids.length > 0 ? ids[0] : null;
    if (this.logger) this.logger.info(`SwarmCoordinator: elected leader ${this.leaderId}`);
    if (this.eventBus) {
      this.eventBus.emitEvent('swarm.leader', { leaderId: this.leaderId });
    }
  }

  /**
   * Переназначение задачи первому свободному участнику
   * @private
   * @param {string} task
   * @param {string} failedId
   */
  _reassignTask(task, failedId) {
    const candidates = Array.from(this.members.values())
      .filter((m) => m.id !== failedId && m.currentTask == null);
    if (candidates.length === 0) {
      if (this.logger) {
        this.logger.warn(`SwarmCoordinator: no idle members to reassign task "${task}"`);
      }
      if (this.eventBus) {
        this.eventBus.emitEvent('swarm.task_orphaned', { task, failedId });
      }
      return;
    }
    const pick = candidates[0];
    if (this.logger) {
      this.logger.info(`SwarmCoordinator: reassigning task "${task}" from ${failedId} to ${pick.username}`);
    }
    this.assignTask(pick.id, task);
  }

  /**
   * Запрос у бота подтверждения приёма задачи
   * @private
   * @param {SwarmMember} member
   * @param {string} task
   * @returns {Promise<boolean>}
   */
  async _requestTaskAcceptance(member, task) {
    try {
      if (member.botInstance && typeof member.botInstance.receiveSwarmTask === 'function') {
        const res = member.botInstance.receiveSwarmTask(task);
        if (res && typeof res.then === 'function') return await res;
        return !!res;
      }
      // Нет API подтверждения — считаем, что принял
      return true;
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (this.logger) {
        this.logger.warn(`SwarmCoordinator: task request error for ${member.username}: ${err?.message || err}`);
      }
      return false;
    }
  }

  // ─── МЕЖБОТОВОЕ ОБЩЕНИЕ (whisper-протокол) ───────────────

  /**
   * Приватное сообщение конкретному боту роя по протоколу [SWARM].
   * Транспорт — whisper того бота, который отправляет (senderInstance),
   * либо любого доступного участника, если sender не указан.
   * @param {string} targetId
   * @param {{ type: string, [key: string]: any }} message
   * @param {any} [senderInstance] bot-инстанс отправителя
   * @returns {boolean}
   */
  sendPrivateMessage(targetId, message, senderInstance = undefined) {
    const target = this.members.get(targetId);
    if (!target) return false;

    const sender = senderInstance || this._anyBotInstance();
    if (!sender || typeof sender.whisper !== 'function') return false;

    try {
      sender.whisper(target.username, `${SWARM_PREFIX} ${JSON.stringify(message)}`);
      return true;
    } catch (e) {
      const err = /** @type {any} */ (e);
      if (this.logger) {
        this.logger.warn(`SwarmCoordinator: whisper to ${target.username} failed: ${err?.message || err}`);
      }
      return false;
    }
  }

  /**
   * Подписка бота на swarm-сообщения из приватного чата.
   * Обрабатывает heartbeat / task_complete / task_failed / help_request.
   * @param {any} bot bot-инстанс, который слушает whisper
   * @param {string} selfId id этого бота в рое
   * @param {(msg: object, from: string) => void} [onMessage] хук для прочих сообщений
   */
  bindSwarmChat(bot, selfId, onMessage = undefined) {
    if (!bot || typeof bot.on !== 'function') return;

    bot.on('whisper', (/** @type {string} */ from, /** @type {string} */ raw) => {
      if (typeof raw !== 'string' || !raw.startsWith(SWARM_PREFIX)) return;

      let msg;
      try {
        msg = JSON.parse(raw.slice(SWARM_PREFIX.length).trim());
      } catch {
        return; // не наш протокол / битый JSON — игнорируем
      }

      switch (msg.type) {
        case 'heartbeat':
          if (msg.id) this.receiveHeartbeat(msg.id);
          break;
        case 'task_complete':
          if (msg.id) this.completeTask(msg.id);
          break;
        case 'task_failed':
          if (msg.id && msg.task) {
            if (this.logger) {
              this.logger.warn(`SwarmCoordinator: bot ${msg.id} failed task "${msg.task}": ${msg.reason || '?'}`);
            }
            this.completeTask(msg.id);
            this._reassignTask(msg.task, msg.id);
          }
          break;
        case 'help_request':
          if (this.eventBus) {
            this.eventBus.emitEvent('swarm.help_request', { from: msg.id || from, position: msg.position });
          }
          break;
        default:
          break;
      }

      if (onMessage) onMessage(msg, from);
    });
  }

  /**
   * Рассылка сообщения всем ботам роя (публичный чат каждого)
   * @param {string} message
   */
  broadcast(message) {
    for (const member of this.members.values()) {
      if (member.botInstance && typeof member.botInstance.chat === 'function') {
        member.botInstance.chat(message);
      }
    }
  }

  /**
   * Статус всех участников роя
   * @returns {Array<{ id: string, username: string, role: string, task: string|null, isLeader: boolean, alive: boolean }>}
   */
  getSwarmStatus() {
    const now = Date.now();
    return Array.from(this.members.values()).map((m) => ({
      id: m.id,
      username: m.username,
      role: m.role,
      task: m.currentTask,
      isLeader: m.id === this.leaderId,
      alive: now - (this.heartbeats.get(m.id) || 0) <= this.options.heartbeatTimeout
    }));
  }

  /**
   * @private
   * @returns {any|null}
   */
  _anyBotInstance() {
    for (const m of this.members.values()) {
      if (m.botInstance) return m.botInstance;
    }
    return null;
  }
}
