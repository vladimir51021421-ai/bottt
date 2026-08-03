/**
 * @file survival.test.js
 * @description Unit-тесты для SurvivalManager и FoodRegistry
 */

import { describe, it, expect, beforeEach, vi } from 'vitest';
import EventEmitter from 'events';
import { EventBus } from '../../src/core/EventBus.js';
import { SurvivalManager } from '../../src/survival/SurvivalManager.js';
import { sortFoodByEfficiency, getFoodStats } from '../../src/survival/FoodRegistry.js';

describe('FoodRegistry', () => {
  it('should return correct food stats', () => {
    const cookedBeef = getFoodStats('cooked_beef');
    expect(cookedBeef).not.toBeNull();
    expect(cookedBeef?.food).toBe(8);
    expect(cookedBeef?.saturation).toBe(12.8);
  });

  it('should sort food items by saturation efficiency', () => {
    const inventory = [
      { name: 'apple', count: 5 },
      { name: 'golden_carrot', count: 2 },
      { name: 'cooked_beef', count: 10 }
    ];
    const sorted = sortFoodByEfficiency(inventory);
    expect(sorted[0].name).toBe('golden_carrot');
    expect(sorted[1].name).toBe('cooked_beef');
    expect(sorted[2].name).toBe('apple');
  });
});

describe('SurvivalManager', () => {
  /** @type {any} */
  let mockBot;
  /** @type {any} */
  let mockActuator;
  /** @type {EventBus} */
  let eventBus;
  /** @type {SurvivalManager} */
  let survival;

  beforeEach(() => {
    mockBot = new EventEmitter();
    mockBot.food = 10; // Low food threshold
    mockBot.inventory = {
      items: () => [
        { name: 'apple', count: 3 },
        { name: 'golden_carrot', count: 2 }
      ]
    };
    mockBot.time = { timeOfDay: 14000 };
    mockBot.findBlock = vi.fn().mockReturnValue({ position: { x: 10, y: 64, z: 10 } });
    mockBot.sleep = vi.fn().mockResolvedValue(undefined);

    mockActuator = {
      equip: vi.fn().mockResolvedValue(undefined),
      consume: vi.fn().mockResolvedValue(undefined)
    };

    eventBus = new EventBus();
    survival = new SurvivalManager(mockBot, mockActuator, eventBus, undefined, { foodThreshold: 14 });
    survival.bind();
  });

  it('should automatically select and eat best food on low hunger', async () => {
    await survival.checkHunger();

    expect(mockActuator.equip).toHaveBeenCalledWith(expect.objectContaining({ name: 'golden_carrot' }), 'hand');
    expect(mockActuator.consume).toHaveBeenCalled();
  });

  it('should attempt sleep at night if bed is found', async () => {
    await survival.checkNightAndSleep();

    expect(mockBot.findBlock).toHaveBeenCalled();
    expect(mockBot.sleep).toHaveBeenCalled();
  });
});
