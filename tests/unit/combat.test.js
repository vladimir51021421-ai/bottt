/**
 * @file combat.test.js
 * @description Unit-тесты для модуля Combat (DangerDetector, FleeManager)
 */

import { describe, it, expect, vi } from 'vitest';
import vec3Pkg from 'vec3';
import { DangerDetector } from '../../src/combat/DangerDetector.js';
import { FleeManager } from '../../src/combat/FleeManager.js';

const Vec3 = /** @type {any} */ (vec3Pkg);

describe('Combat Module', () => {
  it('DangerDetector should return max danger level when hostile is close', () => {
    const mockBot = /** @type {any} */ ({
      entity: { position: new Vec3(0, 64, 0) },
      entities: {
        '1': { type: 'mob', name: 'zombie', position: new Vec3(2, 64, 0) }
      }
    });

    const detector = new DangerDetector(mockBot);
    expect(detector.getDangerLevel()).toBe(1.0);
  });

  it('FleeManager should navigate away from threat', async () => {
    const mockBot = /** @type {any} */ ({
      entity: { position: new Vec3(0, 64, 0) }
    });

    const mockNav = /** @type {any} */ ({
      gotoXZ: vi.fn()
    });

    const fleeManager = new FleeManager(mockBot, mockNav);
    await fleeManager.fleeFrom(new Vec3(-10, 64, 0), 16);

    expect(mockNav.gotoXZ).toHaveBeenCalled();
  });
});
