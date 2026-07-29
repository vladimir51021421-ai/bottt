/**
 * @file actuator.test.js
 * @description Unit-тесты для ActuatorManager и ActionRetryPolicy
 */

import { describe, it, expect, vi } from 'vitest';
import { ActuatorManager } from '../../src/actions/ActuatorManager.js';
import { ActionRetryPolicy } from '../../src/actions/ActionRetryPolicy.js';

describe('ActuatorManager & ActionRetryPolicy', () => {
  it('should enforce mutex locking and prohibit parallel atomic execution', async () => {
    const mockBot = /** @type {any} */ ({
      dig: vi.fn().mockImplementation(() => new Promise(resolve => setTimeout(resolve, 50)))
    });

    const actuator = new ActuatorManager(mockBot);
    const fakeBlock = /** @type {any} */ ({ name: 'wheat', position: { x: 0, y: 0, z: 0 } });

    const p1 = actuator.dig(fakeBlock);
    await expect(actuator.dig(fakeBlock)).rejects.toThrow('ActuatorManager mutex lock');

    await p1;
    expect(actuator.isLocked).toBe(false);
  });

  it('should retry failed actions with exponential backoff up to maxAttempts', async () => {
    const policy = new ActionRetryPolicy(3, 10);
    let attempts = 0;

    const failingFn = async () => {
      attempts++;
      if (attempts < 3) throw new Error('Transient network error');
      return 'success';
    };

    const result = await policy.execute(failingFn, 'testAction');
    expect(result).toBe('success');
    expect(attempts).toBe(3);
  });

  it('should fail when max attempts exceeded', async () => {
    const policy = new ActionRetryPolicy(2, 5);
    const alwaysFailingFn = async () => {
      throw new Error('Fatal error');
    };

    await expect(policy.execute(alwaysFailingFn, 'fatal')).rejects.toThrow('Fatal error');
  });
});
