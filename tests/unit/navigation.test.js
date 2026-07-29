/**
 * @file navigation.test.js
 * @description Unit-тесты для PathfinderAdapter и StuckDetector
 */

import { describe, it, expect, vi } from 'vitest';
import vec3Pkg from 'vec3';
import mcDataPkg from 'minecraft-data';
import { PathfinderAdapter } from '../../src/navigation/PathfinderAdapter.js';
import { StuckDetector } from '../../src/navigation/StuckDetector.js';

const Vec3 = /** @type {any} */ (vec3Pkg);
const mcData = mcDataPkg('1.20.4');

describe('Navigation Module', () => {
  it('should configure pathfinder movements with dontAllowJumping = true', () => {
    /** @type {any} */
    let configuredMovements = null;
    const mockBot = /** @type {any} */ ({
      registry: mcData,
      pathfinder: {
        setMovements: (/** @type {any} */ move) => {
          configuredMovements = move;
        }
      }
    });

    const adapter = new PathfinderAdapter(mockBot);
    expect(adapter).toBeDefined();
    expect(configuredMovements).not.toBeNull();
    if (configuredMovements) {
      expect(configuredMovements.dontAllowJumping).toBe(true);
      expect(configuredMovements.allowParkour).toBe(false);
    }
  });

  it('should detect stuck state during navigation and trigger navigation.stuck event', async () => {
    const mockBot = /** @type {any} */ ({
      entity: {
        position: new Vec3(10, 64, 10)
      }
    });

    const mockAdapter = /** @type {any} */ ({
      isNavigating: true,
      stop: vi.fn()
    });

    const mockEventBus = /** @type {any} */ ({
      emitEvent: vi.fn()
    });

    const detector = new StuckDetector(mockBot, mockAdapter, mockEventBus, undefined, { checkIntervalMs: 20, stuckThresholdMs: 50 });
    detector.start();

    await new Promise(resolve => setTimeout(resolve, 150));

    expect(mockAdapter.stop).toHaveBeenCalled();
    expect(mockEventBus.emitEvent).toHaveBeenCalledWith('navigation.stuck', expect.any(Object));

    detector.stop();
  });
});

