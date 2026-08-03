/**
 * @file tests/unit/goap.test.js
 * @description Тесты для GOAPPlanner, GoalManager, PlanExecutor
 */

import { describe, it, expect, vi } from 'vitest';
import { GOAPPlanner } from '../../src/planner/GOAPPlanner.js';
import { GoalManager } from '../../src/planner/GoalManager.js';
import { PlanExecutor } from '../../src/planner/PlanExecutor.js';
import { SkillRegistry } from '../../src/skills/SkillRegistry.js';
import { SkillAdapter } from '../../src/skills/SkillAdapter.js';

describe('GOAPPlanner', () => {
  it('should find a plan to satisfy a simple goal', () => {
    const registry = new SkillRegistry();

    registry.register(SkillAdapter.createSkill({
      name: 'chop_tree',
      execute: async () => {},
      preconditions: {},
      effects: { hasLogs: true }
    }));

    registry.register(SkillAdapter.createSkill({
      name: 'craft_planks',
      execute: async () => {},
      preconditions: { hasLogs: true },
      effects: { hasPlanks: true }
    }));

    const planner = new GOAPPlanner(registry);
    const result = planner.plan({}, { hasPlanks: true });

    expect(result).not.toBeNull();
    expect(result?.plan).toEqual(['chop_tree', 'craft_planks']);
  });

  it('should return empty plan when goal is already satisfied', () => {
    const registry = new SkillRegistry();
    const planner = new GOAPPlanner(registry);
    const result = planner.plan({ hasPlanks: true }, { hasPlanks: true });

    expect(result).not.toBeNull();
    expect(result?.plan).toEqual([]);
    expect(result?.cost).toBe(0);
  });

  it('should return null when no plan is possible', () => {
    const registry = new SkillRegistry();
    registry.register(SkillAdapter.createSkill({
      name: 'noop',
      execute: async () => {},
      preconditions: { impossibleCondition: true },
      effects: { somethingElse: true }
    }));

    const planner = new GOAPPlanner(registry, 5);
    const result = planner.plan({}, { hasDiamond: true });
    expect(result).toBeNull();
  });
});

describe('GoalManager', () => {
  it('should return highest priority unachieved goal', () => {
    const manager = new GoalManager();

    manager.addGoal({
      id: 'g1', name: 'Get Wood', priority: 50,
      preconditions: {}, targetState: { hasWood: true },
      isAchieved: (wm) => wm.hasWood === true
    });

    manager.addGoal({
      id: 'g2', name: 'Get Diamond', priority: 90,
      preconditions: {}, targetState: { hasDiamond: true },
      isAchieved: (wm) => wm.hasDiamond === true
    });

    const active = manager.getActiveGoal({ hasWood: false, hasDiamond: false });
    expect(active).not.toBeNull();
    expect(active?.id).toBe('g2');
  });

  it('should mark achieved goals as completed', () => {
    const manager = new GoalManager();

    manager.addGoal({
      id: 'g1', name: 'Get Wood', priority: 50,
      preconditions: {}, targetState: { hasWood: true },
      isAchieved: (wm) => wm.hasWood === true
    });

    manager.updateGoals({ hasWood: true });
    const goal = manager.goals.get('g1');
    expect(goal?.status).toBe('completed');
  });

  it('should recursively remove sub-goals', () => {
    const manager = new GoalManager();

    manager.addGoal({
      id: 'parent', name: 'Build House', priority: 70,
      preconditions: {}, targetState: {},
      isAchieved: () => false
    });

    manager.addGoal({
      id: 'child1', name: 'Get Planks', priority: 60,
      preconditions: {}, targetState: {},
      isAchieved: () => false, parentId: 'parent'
    });

    manager.removeGoal('parent');
    expect(manager.goals.size).toBe(0);
  });
});

describe('PlanExecutor', () => {
  it('should execute a plan step by step', async () => {
    const registry = new SkillRegistry();
    /** @type {string[]} */
    const executionOrder = [];


    registry.register(SkillAdapter.createSkill({
      name: 'step_a',
      execute: async () => { executionOrder.push('a'); }
    }));

    registry.register(SkillAdapter.createSkill({
      name: 'step_b',
      execute: async () => { executionOrder.push('b'); }
    }));

    const planner = new GOAPPlanner(registry);
    const eventBus = { emitEvent: vi.fn() };
    const executor = new PlanExecutor(registry, planner, /** @type {any} */ (eventBus));

    const result = await executor.execute(['step_a', 'step_b']);
    expect(result.success).toBe(true);
    expect(result.completedSteps).toBe(2);
    expect(executionOrder).toEqual(['a', 'b']);
  });

  it('should handle skill failure', async () => {
    const registry = new SkillRegistry();

    registry.register(SkillAdapter.createSkill({
      name: 'failing_skill',
      execute: async () => { throw new Error('boom'); }
    }));

    const planner = new GOAPPlanner(registry);
    const eventBus = { emitEvent: vi.fn() };
    const executor = new PlanExecutor(registry, planner, /** @type {any} */ (eventBus));

    const result = await executor.execute(['failing_skill']);
    expect(result.success).toBe(false);
    expect(result.error).toBe('boom');
  });
});
