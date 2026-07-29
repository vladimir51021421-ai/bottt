/**
 * @file farming.test.js
 * @description Unit-тесты для модуля Farming (CropRegistry, ReplantEngine, FarmFieldManager)
 */

import { describe, it, expect, vi } from 'vitest';
import vec3Pkg from 'vec3';
import { CropRegistry } from '../../src/farming/CropRegistry.js';
import { ReplantEngine } from '../../src/farming/ReplantEngine.js';
import { FarmFieldManager } from '../../src/farming/FarmFieldManager.js';

const Vec3 = /** @type {any} */ (vec3Pkg);

describe('Farming Module', () => {
  it('CropRegistry should return correct seed name for crops', () => {
    const registry = new CropRegistry();
    expect(registry.getSeedName('wheat')).toBe('wheat_seeds');
    expect(registry.getSeedName('carrots')).toBe('carrot');
    expect(registry.getSeedName('unknown')).toBeUndefined();
  });

  it('FarmFieldManager should detect if position is within bounds', () => {
    const manager = new FarmFieldManager();
    manager.registerField('field1', new Vec3(0, 60, 0), new Vec3(10, 70, 10));

    expect(manager.isWithinField(new Vec3(5, 64, 5))).toBe(true);
    expect(manager.isWithinField(new Vec3(20, 64, 5))).toBe(false);
  });

  it('ReplantEngine should plant seeds if present in inventory and on farmland', async () => {
    const mockBot = /** @type {any} */ ({
      inventory: {
        items: () => [{ name: 'wheat_seeds', type: 10 }]
      },
      blockAt: () => ({ name: 'farmland' })
    });

    const mockActuator = /** @type {any} */ ({
      equip: vi.fn(),
      placeBlock: vi.fn()
    });

    const mockNav = /** @type {any} */ ({});

    const replantEngine = new ReplantEngine(mockBot, mockActuator, mockNav);
    const success = await replantEngine.replant(new Vec3(5, 65, 5), 'wheat');

    expect(success).toBe(true);
    expect(mockActuator.equip).toHaveBeenCalled();
    expect(mockActuator.placeBlock).toHaveBeenCalled();
  });
});
