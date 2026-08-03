/**
 * @file tests/unit/combat_engine.test.js
 * @description Тесты для CombatEngine, WeaponRegistry, MobFarmMode
 */

import { describe, it, expect, vi } from 'vitest';
import { selectBestWeapon, WEAPON_REGISTRY } from '../../src/combat/WeaponRegistry.js';
import { CombatEngine } from '../../src/combat/CombatEngine.js';

describe('WeaponRegistry', () => {
  it('should select netherite_sword as best weapon', () => {
    const items = [
      { name: 'stone_sword', rawItem: {} },
      { name: 'netherite_sword', rawItem: {} },
      { name: 'iron_axe', rawItem: {} }
    ];
    const best = selectBestWeapon(items);
    expect(best).not.toBeNull();
    expect(best?.name).toBe('netherite_sword');

  });

  it('should return null when no weapons available', () => {
    const items = [
      { name: 'dirt', rawItem: {} },
      { name: 'cobblestone', rawItem: {} }
    ];
    const best = selectBestWeapon(items);
    expect(best).toBeNull();
  });

  it('should have correct netherite_sword cooldown', () => {
    expect(WEAPON_REGISTRY.netherite_sword.cooldownMs).toBe(625);
    expect(WEAPON_REGISTRY.netherite_sword.damage).toBe(8);
  });
});

describe('CombatEngine', () => {
  function createMockBot() {
    return {
      health: 20,
      entity: { position: { x: 0, y: 64, z: 0, distanceTo: () => 5 } },
      inventory: { items: () => [] },
      heldItem: null,
      attack: vi.fn(),
      pathfinder: { setGoal: vi.fn() }
    };
  }

  it('should not engage player targets when PvP is disabled', () => {
    const bot = createMockBot();
    const engine = new CombatEngine(
      /** @type {any} */ (bot),
      /** @type {any} */ ({}),
      /** @type {any} */ ({})
    );
    engine.allowPvP = false;

    const target = { type: 'player', username: 'TestPlayer', position: { x: 5, y: 64, z: 5 } };
    expect(engine.shouldEngage(/** @type {any} */ (target))).toBe(false);
  });

  it('should not engage when bot health is critical', () => {
    const bot = createMockBot();
    bot.health = 4;
    const engine = new CombatEngine(
      /** @type {any} */ (bot),
      /** @type {any} */ ({}),
      /** @type {any} */ ({})
    );

    const target = { type: 'mob', name: 'zombie', position: { x: 5, y: 64, z: 5 } };
    expect(engine.shouldEngage(/** @type {any} */ (target))).toBe(false);
  });

  it('should engage hostile targets when healthy', () => {
    const bot = createMockBot();
    const engine = new CombatEngine(
      /** @type {any} */ (bot),
      /** @type {any} */ ({}),
      /** @type {any} */ ({})
    );

    const target = { type: 'mob', name: 'zombie', position: { x: 5, y: 64, z: 5 } };
    expect(engine.shouldEngage(/** @type {any} */ (target))).toBe(true);
  });
});
