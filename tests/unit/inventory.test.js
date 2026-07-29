/**
 * @file inventory.test.js
 * @description Unit-тесты для модуля Inventory (ToolManager, InventoryManager)
 */

import { describe, it, expect, vi } from 'vitest';
import { ToolManager } from '../../src/inventory/ToolManager.js';
import { InventoryManager } from '../../src/inventory/InventoryManager.js';

describe('Inventory Module', () => {
  it('ToolManager should equip best hoe available in inventory', async () => {
    const mockBot = /** @type {any} */ ({
      inventory: {
        items: () => [
          { name: 'wooden_hoe', type: 1 },
          { name: 'diamond_hoe', type: 2 }
        ]
      }
    });

    const mockActuator = /** @type {any} */ ({
      equip: vi.fn()
    });

    const toolManager = new ToolManager(mockBot, mockActuator);
    const equipped = await toolManager.equipBestHoe();

    expect(equipped).toBe(true);
    expect(mockActuator.equip).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'diamond_hoe' }),
      'hand'
    );
  });

  it('InventoryManager should report full when emptySlotCount is 0', () => {
    const mockBot = /** @type {any} */ ({
      inventory: {
        emptySlotCount: () => 0
      }
    });

    const invManager = new InventoryManager(mockBot, /** @type {any} */ ({}), /** @type {any} */ ({}));
    expect(invManager.isFull()).toBe(true);
  });
});
