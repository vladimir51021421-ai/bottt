/**
 * @file tests/unit/task06.test.js
 * @description Тесты для SwarmCoordinator, FormationManager, EndPortalFinder, ModdedServerAdapter
 */

import { describe, it, expect, vi } from 'vitest';
import { SwarmCoordinator } from '../../src/multibot/SwarmCoordinator.js';
import { FormationManager } from '../../src/multibot/FormationManager.js';
import { EndPortalFinder } from '../../src/bossfight/EndPortalFinder.js';
import { ModdedServerAdapter } from '../../src/adapters/ModdedServerAdapter.js';

describe('SwarmCoordinator', () => {
  it('should register and assign tasks to swarm members', () => {
    const coordinator = new SwarmCoordinator();
    coordinator.registerBot('bot-1', 'FarmerBot1', {}, 'farmer');
    coordinator.assignTask('bot-1', 'harvest_wheat');

    const status = coordinator.getSwarmStatus();
    expect(status.length).toBe(1);
    expect(status[0].username).toBe('FarmerBot1');
    expect(status[0].role).toBe('farmer');
    expect(status[0].task).toBe('harvest_wheat');
  });

  it('should broadcast messages to all bots', () => {
    const chat1 = vi.fn();
    const chat2 = vi.fn();

    const coordinator = new SwarmCoordinator();
    coordinator.registerBot('b1', 'Bot1', { chat: chat1 }, 'miner');
    coordinator.registerBot('b2', 'Bot2', { chat: chat2 }, 'fighter');

    coordinator.broadcast('Assemble at base!');
    expect(chat1).toHaveBeenCalledWith('Assemble at base!');
    expect(chat2).toHaveBeenCalledWith('Assemble at base!');
  });
});

describe('FormationManager', () => {
  it('should calculate line formation positions', () => {
    const manager = new FormationManager();
    const positions = manager.calculatePositions(['b1', 'b2', 'b3'], { x: 0, y: 64, z: 0 }, 'line', 2);

    expect(positions.length).toBe(3);
    expect(positions[0].targetPos.x).toBe(-2);
    expect(positions[1].targetPos.x).toBe(0);
    expect(positions[2].targetPos.x).toBe(2);
  });

  it('should calculate column formation positions', () => {
    const manager = new FormationManager();
    const positions = manager.calculatePositions(['b1', 'b2'], { x: 0, y: 64, z: 0 }, 'column', 3);

    expect(positions.length).toBe(2);
    expect(positions[0].targetPos.z).toBe(3);
    expect(positions[1].targetPos.z).toBe(6);
  });
});

describe('EndPortalFinder', () => {
  it('should triangulate stronghold position from two ender eye throws', () => {
    const finder = new EndPortalFinder(/** @type {any} */ (null), /** @type {any} */ (null), /** @type {any} */ (null));
    
    // Бросок 1: (0, 0) под углом 45 градусов (направление y = x)
    const throw1 = { pos: { x: 0, z: 0 }, angle: 45 };
    // Бросок 2: (100, 0) под углом -45 градусов (направление y = -x + 100)
    const throw2 = { pos: { x: 100, z: 0 }, angle: -45 };

    const result = finder.triangulateStronghold(throw1, throw2);
    expect(result).not.toBeNull();
    expect(result?.x).toBe(50);
  });
});

describe('ModdedServerAdapter', () => {
  it('should parse balance from Essentials message', () => {
    const adapter = new ModdedServerAdapter(/** @type {any} */ (null));
    const handled = adapter.handleServerMessage('Balance: $1,500.50');

    expect(handled).toBe(true);
    expect(adapter.balance).toBe(1500.50);
  });

  it('should detect WorldGuard region protection', () => {
    const adapter = new ModdedServerAdapter(/** @type {any} */ (null));
    const handled = adapter.handleServerMessage('Hey! Sorry, but you can\'t break blocks here.');

    expect(handled).toBe(true);
    expect(adapter.hasWorldGuard).toBe(true);
  });
});
