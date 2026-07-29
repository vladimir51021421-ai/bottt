/**
 * @file humanity.test.js
 * @description Unit-тесты для модуля Humanity (HumanityLayer)
 */

import { describe, it, expect, vi } from 'vitest';
import vec3Pkg from 'vec3';
import { HumanityLayer } from '../../src/humanity/HumanityLayer.js';

const Vec3 = /** @type {any} */ (vec3Pkg);

describe('Humanity Module', () => {
  it('HumanityLayer applyHumanDelay should wait within range', async () => {
    const humanity = new HumanityLayer(/** @type {any} */ ({}), { enabled: true, minDelayMs: 20, maxDelayMs: 50 });
    const start = Date.now();
    await humanity.applyHumanDelay();
    const elapsed = Date.now() - start;

    expect(elapsed).toBeGreaterThanOrEqual(15);
  });

  it('HumanityLayer lookAtSmoothly should call bot.lookAt', async () => {
    const mockBot = /** @type {any} */ ({
      lookAt: vi.fn()
    });

    const humanity = new HumanityLayer(mockBot);
    await humanity.lookAtSmoothly(new Vec3(0, 64, 0));

    expect(mockBot.lookAt).toHaveBeenCalledWith(expect.any(Object), true);
  });
});
