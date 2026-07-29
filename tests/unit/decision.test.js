/**
 * @file decision.test.js
 * @description Unit-тесты для модуля Decision (BehaviorTree, UtilityAI, DecisionEngine)
 */

import { describe, it, expect } from 'vitest';
import { UtilityAI } from '../../src/decision/UtilityAI.js';
import { DecisionEngine } from '../../src/decision/DecisionEngine.js';
import { SelectorNode, SequenceNode, ActionNode, Node, BT_STATUS } from '../../src/decision/BehaviorTree.js';

describe('UtilityAI & DecisionEngine', () => {
  it('UtilityAI should prioritize FLEE when dangerLevel is high', () => {
    const ai = new UtilityAI();
    const actions = ai.evaluate({
      health: 20,
      food: 20,
      matureCropsCount: 10,
      dangerLevel: 1.0,
      isInventoryFull: false
    });

    expect(actions[0].action).toBe('FLEE');
  });

  it('UtilityAI should prioritize EAT when food is low', () => {
    const ai = new UtilityAI();
    const actions = ai.evaluate({
      health: 20,
      food: 4,
      matureCropsCount: 5,
      dangerLevel: 0,
      isInventoryFull: false
    });

    expect(actions[0].action).toBe('EAT');
  });

  it('DecisionEngine should pick top Utility AI action', () => {
    const engine = new DecisionEngine();
    const decision = engine.decide({
      health: 20,
      food: 20,
      matureCropsCount: 15,
      dangerLevel: 0,
      isInventoryFull: false
    });

    expect(decision).toBe('FARM');
  });
});

describe('BehaviorTree Nodes', () => {
  it('BehaviorTree SelectorNode should return first successful child', async () => {
    const tree = new SelectorNode([
      new ActionNode(async () => BT_STATUS.FAILURE),
      new ActionNode(async () => BT_STATUS.SUCCESS),
      new ActionNode(async () => BT_STATUS.FAILURE)
    ]);

    const result = await tree.tick();
    expect(result).toBe(BT_STATUS.SUCCESS);
  });

  it('BehaviorTree SequenceNode should return SUCCESS when all children succeed', async () => {
    const baseNode = new Node();
    expect(await baseNode.tick()).toBe(BT_STATUS.FAILURE);

    const tree = new SequenceNode([
      new ActionNode(async () => BT_STATUS.SUCCESS),
      new ActionNode(async () => BT_STATUS.SUCCESS)
    ]);

    const result = await tree.tick();
    expect(result).toBe(BT_STATUS.SUCCESS);
  });
});

