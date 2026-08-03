/**
 * @file tests/unit/gathering.test.js
 * @description Тесты для LumberjackEngine, MiningEngine, HusbandryEngine
 */

import { describe, it, expect, vi } from 'vitest';
import { LumberjackEngine } from '../../src/gathering/LumberjackEngine.js';
import { MiningEngine } from '../../src/gathering/MiningEngine.js';

describe('LumberjackEngine', () => {
  it('should find connected tree logs via flood fill', () => {
    const blocks = {
      '0,64,0': { name: 'oak_log', position: { x: 0, y: 64, z: 0, offset: (/** @type {any} */ dx, /** @type {any} */ dy, /** @type {any} */ dz) => ({ x: dx, y: 64 + dy, z: dz }) } },
      '0,65,0': { name: 'oak_log', position: { x: 0, y: 65, z: 0, offset: (/** @type {any} */ dx, /** @type {any} */ dy, /** @type {any} */ dz) => ({ x: dx, y: 65 + dy, z: dz }) } },
      '0,66,0': { name: 'oak_log', position: { x: 0, y: 66, z: 0, offset: (/** @type {any} */ dx, /** @type {any} */ dy, /** @type {any} */ dz) => ({ x: dx, y: 66 + dy, z: dz }) } }
    };

    const bot = {
      blockAt: (/** @type {any} */ pos) => {
        const key = `${pos.x},${pos.y},${pos.z}`;
        return (/** @type {Record<string, any>} */ (blocks))[key] || { name: 'air', position: pos };
      }
    };

    const engine = new LumberjackEngine(/** @type {any} */ (bot), /** @type {any} */ ({}), /** @type {any} */ ({}));
    const startLog = blocks['0,64,0'];
    const tree = engine.findTree(/** @type {any} */ (startLog));
    expect(tree.length).toBe(3);
  });

  it('should return empty array for non-log blocks', () => {
    const bot = { blockAt: () => ({ name: 'stone' }) };
    const engine = new LumberjackEngine(/** @type {any} */ (bot), /** @type {any} */ ({}), /** @type {any} */ ({}));
    const nonLog = { name: 'stone', position: { x: 0, y: 64, z: 0 } };
    const tree = engine.findTree(/** @type {any} */ (nonLog));
    expect(tree.length).toBe(0);
  });
});

describe('MiningEngine', () => {
  it('should detect unsafe blocks (lava above)', () => {
    const bot = {
      blockAt: (/** @type {any} */ pos) => {
        if (pos.y === 65) return { name: 'lava' };
        if (pos.y === 63) return { name: 'stone' };
        return { name: 'stone' };
      }
    };

    const engine = new MiningEngine(/** @type {any} */ (bot), /** @type {any} */ ({}), /** @type {any} */ ({}));
    const pos = { offset: (/** @type {any} */ dx, /** @type {any} */ dy, /** @type {any} */ dz) => ({ x: 0, y: 64 + dy, z: 0 }) };

    expect(engine.isSafeToDig(/** @type {any} */ (pos))).toBe(false);
  });

  it('should allow safe digging', () => {
    const bot = {
      blockAt: () => ({ name: 'stone' })
    };

    const engine = new MiningEngine(/** @type {any} */ (bot), /** @type {any} */ ({}), /** @type {any} */ ({}));
    const pos = { offset: () => ({ x: 0, y: 65, z: 0 }) };
    expect(engine.isSafeToDig(/** @type {any} */ (pos))).toBe(true);
  });
});
