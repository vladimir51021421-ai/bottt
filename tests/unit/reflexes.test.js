/**
 * @file reflexes.test.js
 * @description Unit-тесты для ReflexManager (Уровень 1 - Рефлексы безопасности)
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import EventEmitter from 'events';
import { EventBus } from '../../src/core/EventBus.js';
import { ReflexManager } from '../../src/reflexes/ReflexManager.js';
import { EVENTS } from '../../src/config/constants.js';

function createMockBot() {
  const bot = /** @type {any} */ (new EventEmitter());
  bot.health = 20;
  bot.oxygenLevel = 20;
  bot.entity = { position: { x: 0, y: 64, z: 0, distanceTo: () => 0 } };
  bot.pathfinder = { setGoal: vi.fn() };
  bot.setControlState = vi.fn();
  bot.blockAt = vi.fn((pos) => ({ name: 'stone', position: pos }));
  return bot;
}

describe('ReflexManager', () => {
  /** @type {any} */
  let mockBot;
  /** @type {EventBus} */
  let eventBus;
  /** @type {ReflexManager} */
  let reflexManager;

  beforeEach(() => {
    mockBot = createMockBot();
    eventBus = new EventBus();
    reflexManager = new ReflexManager(mockBot, eventBus, undefined);
    reflexManager.bind();
  });

  it('should trigger interrupt on critical low health', () => {
    /** @type {any} */
    let interruptedEvent = null;
    eventBus.onEvent(EVENTS.REFLEX_INTERRUPT, (data) => {
      interruptedEvent = data;
    });

    mockBot.health = 4; // Below threshold of 6
    mockBot.emit('health');

    expect(interruptedEvent).not.toBeNull();
    expect(interruptedEvent.reason).toBe('critical_health');
    expect(mockBot.pathfinder.setGoal).toHaveBeenCalledWith(null);
  });

  it('should trigger jump on drowning', () => {
    /** @type {any} */
    let interruptedEvent = null;
    eventBus.onEvent(EVENTS.REFLEX_INTERRUPT, (data) => {
      interruptedEvent = data;
    });

    mockBot.oxygenLevel = 2; // Below threshold of 4
    mockBot.emit('physicsTick');

    expect(mockBot.setControlState).toHaveBeenCalledWith('jump', true);
    expect(interruptedEvent).not.toBeNull();
    expect(interruptedEvent.reason).toBe('drowning');
  });

  it('should detect unsafe move into lava', () => {
    mockBot.blockAt.mockReturnValue({ name: 'lava' });
    const isSafe = reflexManager.isMoveSafe(/** @type {any} */ ({ x: 10, y: 64, z: 10, offset: () => ({ name: 'air' }) }));
    expect(isSafe).toBe(false);
  });
});
