/**
 * @file tests/unit/task05.test.js
 * @description Тесты для BuildingEngine, ExplorationEngine, TradingEngine, SocialEngine
 */

import { describe, it, expect, vi } from 'vitest';
import { BuildingEngine } from '../../src/building/BuildingEngine.js';
import { ExplorationEngine } from '../../src/exploration/ExplorationEngine.js';
import { SocialEngine } from '../../src/social/SocialEngine.js';

describe('BuildingEngine', () => {
  it('should calculate total blocks and progress correctly', async () => {
    const blueprint = {
      name: 'small_pillar',
      width: 1, height: 2, depth: 1,
      layers: [
        [['cobblestone']],
        [['cobblestone']]
      ]
    };

    const engine = new BuildingEngine(/** @type {any} */ (null), /** @type {any} */ (null), /** @type {any} */ (null));
    const result = await engine.buildFromBlueprint(blueprint, { x: 0, y: 64, z: 0 });

    expect(result.total).toBe(2);
  });

  it('should serialize and deserialize blueprints', () => {
    const blueprint = {
      name: 'test', width: 1, height: 1, depth: 1, layers: [[['stone']]]
    };
    const json = BuildingEngine.serializeBlueprint(blueprint);
    const parsed = BuildingEngine.deserializeBlueprint(json);
    expect(parsed.name).toBe('test');
  });
});

describe('ExplorationEngine', () => {
  it('should generate spiral points correctly', () => {
    const engine = new ExplorationEngine(/** @type {any} */ (null), /** @type {any} */ (null));
    const center = { x: 0, y: 64, z: 0 };
    const points = (/** @type {any} */ (engine))._generateSpiralPoints(center, 64, 32);


    expect(points.length).toBeGreaterThan(0);
    expect(points[0]).toEqual({ x: 0, y: 64, z: 0 });
  });

  it('should compute chunk key correctly', () => {
    const engine = new ExplorationEngine(/** @type {any} */ (null), /** @type {any} */ (null));
    expect(engine.getChunkKey({ x: 35, z: -10 })).toBe('2,-1');
  });
});

describe('SocialEngine', () => {
  it('should parse !status command', async () => {
    const chatFn = vi.fn();
    const bot = {
      username: 'BotAI',
      health: 20,
      food: 18,
      chat: chatFn,
      on: vi.fn(),
      players: {}
    };

    const social = new SocialEngine(/** @type {any} */ (bot), /** @type {any} */ ({}));
    await social.handleCommand('Player1', '!status');

    expect(chatFn).toHaveBeenCalledWith('[Status] HP: 20/20 | Food: 18/20');
  });

  it('should adjust and track player reputation', () => {
    const social = new SocialEngine(/** @type {any} */ (null), /** @type {any} */ ({}));
    social.adjustReputation('Player1', 10);
    social.adjustReputation('Player1', 5);

    expect(social.getReputation('Player1')).toBe(15);
  });
});
