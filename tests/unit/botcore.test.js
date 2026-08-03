/**
 * @file tests/unit/botcore.test.js
 * @description Интеграционный тест BotCore и всех зарегистрированных движков
 */

import { describe, it, expect, vi } from 'vitest';
import { BotCore } from '../../src/core/BotCore.js';
import { ServiceRegistry } from '../../src/core/ServiceRegistry.js';
import { EventBus } from '../../src/core/EventBus.js';

describe('BotCore Integration', () => {
  function createMockBot() {
    return {
      username: 'FarmerBot',
      inventory: {
        items: () => [],
        slots: new Array(45).fill(null),
        count: () => 0
      },
      entity: { position: { x: 0, y: 64, z: 0 } },
      health: 20,
      food: 20,
      entities: {},
      on: vi.fn(),
      once: vi.fn(),
      loadPlugin: vi.fn(),
      findBlock: () => null,
      findBlocks: () => [],
      blockAt: () => null,
      pathfinder: {
        setMovements: vi.fn()
      }
    };
  }

  function createMockContainer() {
    const container = new ServiceRegistry();
    
    const loggerMock = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
      debug: vi.fn(),
      child: () => loggerMock
    };

    container.register('logger', loggerMock);
    container.register('eventBus', new EventBus());
    container.register('lifecycle', {});
    container.register('config', {
      bot: { version: '1.20.4' },
      survival: { foodThreshold: 14, sleepAtNight: true, activeAtNight: false }
    });

    return container;
  }

  it('should instantiate BotCore with all tasks 01-06 modules registered', () => {
    const bot = createMockBot();
    const container = createMockContainer();
    const core = new BotCore(/** @type {any} */ (bot), container);

    expect(core.combat).toBeDefined();
    expect(core.mobFarm).toBeDefined();
    expect(core.lumberjack).toBeDefined();
    expect(core.mining).toBeDefined();
    expect(core.husbandry).toBeDefined();
    expect(core.crafting).toBeDefined();
    expect(core.building).toBeDefined();
    expect(core.exploration).toBeDefined();
    expect(core.trading).toBeDefined();
    expect(core.social).toBeDefined();
    expect(core.dashboard).toBeDefined();
    expect(core.agentLoop).toBeDefined();
  });
});
