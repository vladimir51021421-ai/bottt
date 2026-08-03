/**
 * @file ReplaySystem.js
 * @description Запись и воспроизведение действий бота
 */

import fs from 'fs';
import path from 'path';

/**
 * @typedef {import('mineflayer').Bot} Bot
 * @typedef {import('../logger/Logger.js').Logger} Logger
 * @typedef {import('../core/EventBus.js').EventBus} EventBus
 */

/**
 * @typedef {Object} ReplayFrame
 * @property {number} timestamp
 * @property {Object} position
 * @property {Object} rotation
 * @property {string} action
 * @property {Object} [data]
 */

/**
 * @typedef {Object} Replay
 * @property {string} id
 * @property {string} name
 * @property {number} startTime
 * @property {number} endTime
 * @property {ReplayFrame[]} frames
 * @property {Object} metadata
 */

export class ReplaySystem {
  /**
   * @param {Bot} bot
   * @param {Logger} [logger]
   * @param {EventBus} [eventBus]
   * @param {Object} [options]
   * @param {string} [options.replayDir]
   * @param {number} [options.maxFrames]
   */
  constructor(bot, logger = undefined, eventBus = undefined, options = {}) {
    this.bot = bot;
    this.logger = logger;
    this.eventBus = eventBus;
    this.replayDir = path.resolve(process.cwd(), options.replayDir || './replays');
    this.maxFrames = options.maxFrames || 10000;

    this._isRecording = false;
    this._isPlaying = false;
    this._currentReplay = null;
    this._recordInterval = null;
    this._playbackIndex = 0;
  }

  /**
   * Начало записи
   * @param {string} [name]
   * @returns {string} ID записи
   */
  startRecording(name = '') {
    if (this._isRecording) {
      this.logger?.warn('[Replay] Already recording');
      return null;
    }

    const id = `replay_${Date.now()}`;
    
    this._currentReplay = {
      id,
      name: name || id,
      startTime: Date.now(),
      endTime: 0,
      frames: [],
      metadata: {
        botUsername: this.bot.username,
        version: '1.0'
      }
    };

    this._isRecording = true;
    this._ensureDir();

    // Записываем кадры каждые 100мс
    this._recordInterval = setInterval(() => {
      this._recordFrame();
    }, 100);

    this.logger?.info(`[Replay] Recording started: ${id}`);
    this.eventBus?.emitEvent('replay:recording_started', { id });

    return id;
  }

  /**
   * Остановка записи
   * @returns {Replay|null}
   */
  stopRecording() {
    if (!this._isRecording || !this._currentReplay) {
      return null;
    }

    this._isRecording = false;
    
    if (this._recordInterval) {
      clearInterval(this._recordInterval);
      this._recordInterval = null;
    }

    this._currentReplay.endTime = Date.now();
    
    // Сохраняем в файл
    this._saveReplay(this._currentReplay);

    this.logger?.info(`[Replay] Recording stopped: ${this._currentReplay.frames.length} frames`);
    this.eventBus?.emitEvent('replay:recording_stopped', { 
      id: this._currentReplay.id,
      frames: this._currentReplay.frames.length
    });

    const replay = this._currentReplay;
    this._currentReplay = null;
    
    return replay;
  }

  /**
   * Запись кадра
   * @private
   */
  _recordFrame() {
    if (!this._isRecording || !this._currentReplay || !this.bot?.entity) return;

    const pos = this.bot.entity.position;
    const frame = {
      timestamp: Date.now() - this._currentReplay.startTime,
      position: { x: pos.x, y: pos.y, z: pos.z },
      rotation: { yaw: this.bot.entity.yaw, pitch: this.bot.entity.pitch },
      action: 'move',
      data: {
        health: this.bot.health,
        food: this.bot.food,
        onGround: this.bot.entity.onGround
      }
    };

    this._currentReplay.frames.push(frame);

    // Ограничение размера
    if (this._currentReplay.frames.length > this.maxFrames) {
      this._currentReplay.frames.shift();
    }
  }

  /**
   * Запись действия
   * @param {string} action
   * @param {Object} [data]
   */
  recordAction(action, data = {}) {
    if (!this._isRecording || !this._currentReplay) return;

    const pos = this.bot.entity?.position;
    
    this._currentReplay.frames.push({
      timestamp: Date.now() - this._currentReplay.startTime,
      position: pos ? { x: pos.x, y: pos.y, z: pos.z } : null,
      rotation: { yaw: this.bot.entity?.yaw || 0, pitch: this.bot.entity?.pitch || 0 },
      action,
      data
    });
  }

  /**
   * Воспроизведение записи
   * @param {string} replayId
   * @returns {Promise<boolean>}
   */
  async playReplay(replayId) {
    if (this._isPlaying) {
      this.logger?.warn('[Replay] Already playing');
      return false;
    }

    const replay = this._loadReplay(replayId);
    if (!replay) {
      this.logger?.warn(`[Replay] Not found: ${replayId}`);
      return false;
    }

    this._isPlaying = true;
    this._playbackIndex = 0;

    this.logger?.info(`[Replay] Playing: ${replayId} (${replay.frames.length} frames)`);
    this.eventBus?.emitEvent('replay:playback_started', { id: replayId });

    const startTime = Date.now();

    for (const frame of replay.frames) {
      if (!this._isPlaying) break;

      // Ждём нужное время
      const targetTime = startTime + frame.timestamp;
      const waitTime = targetTime - Date.now();
      if (waitTime > 0) {
        await this._delay(waitTime);
      }

      // Выполняем действие
      await this._executeFrame(frame);
      this._playbackIndex++;
    }

    this._isPlaying = false;
    this.logger?.info('[Replay] Playback completed');
    this.eventBus?.emitEvent('replay:playback_completed', { id: replayId });

    return true;
  }

  /**
   * Выполнение кадра
   * @param {ReplayFrame} frame
   * @private
   */
  async _executeFrame(frame) {
    if (!this.bot?.entity) return;

    // Устанавливаем взгляд
    if (frame.rotation) {
      await this.bot.look(frame.rotation.yaw, frame.rotation.pitch, true);
    }

    // Выполняем действие
    switch (frame.action) {
      case 'move':
        // Навигация к позиции
        if (frame.position) {
          // В реальной реализации — pathfinder
        }
        break;
      case 'jump':
        this.bot.setControlState('jump', true);
        setTimeout(() => this.bot.setControlState('jump', false), 200);
        break;
      case 'attack':
        // Атака
        break;
      case 'place':
        // Размещение блока
        break;
    }
  }

  /**
   * Остановка воспроизведения
   */
  stopPlayback() {
    this._isPlaying = false;
  }

  /**
   * Сохранение записи в файл
   * @param {Replay} replay
   * @private
   */
  _saveReplay(replay) {
    try {
      const filePath = path.join(this.replayDir, `${replay.id}.json`);
      fs.writeFileSync(filePath, JSON.stringify(replay, null, 2));
      this.logger?.debug(`[Replay] Saved: ${filePath}`);
    } catch (err) {
      this.logger?.error('[Replay] Save failed', { error: err.message });
    }
  }

  /**
   * Загрузка записи из файла
   * @param {string} replayId
   * @returns {Replay|null}
   * @private
   */
  _loadReplay(replayId) {
    try {
      const filePath = path.join(this.replayDir, `${replayId}.json`);
      if (!fs.existsSync(filePath)) return null;
      
      const data = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(data);
    } catch (err) {
      this.logger?.error('[Replay] Load failed', { error: err.message });
      return null;
    }
  }

  /**
   * Список всех записей
   * @returns {Array}
   */
  listReplays() {
    try {
      this._ensureDir();
      const files = fs.readdirSync(this.replayDir).filter(f => f.endsWith('.json'));
      
      return files.map(f => {
        const data = this._loadReplay(f.replace('.json', ''));
        return data ? {
          id: data.id,
          name: data.name,
          duration: data.endTime - data.startTime,
          frames: data.frames.length
        } : null;
      }).filter(Boolean);
    } catch {
      return [];
    }
  }

  /**
   * @private
   */
  _ensureDir() {
    if (!fs.existsSync(this.replayDir)) {
      fs.mkdirSync(this.replayDir, { recursive: true });
    }
  }

  /**
   * @param {number} ms
   * @private
   */
  _delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Статус
   * @returns {Object}
   */
  getStatus() {
    return {
      isRecording: this._isRecording,
      isPlaying: this._isPlaying,
      currentReplayId: this._currentReplay?.id,
      playbackIndex: this._playbackIndex
    };
  }
}