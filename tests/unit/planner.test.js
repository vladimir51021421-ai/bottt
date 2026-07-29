/**
 * @file planner.test.js
 * @description Unit-тесты для модуля Planner (FSM, TaskQueue, Planner)
 */

import { describe, it, expect, vi } from 'vitest';
import { FSM, AGENT_STATES } from '../../src/planner/FSM.js';
import { TaskQueue } from '../../src/planner/TaskQueue.js';
import { Planner } from '../../src/planner/Planner.js';
import { DecisionEngine } from '../../src/decision/DecisionEngine.js';

describe('Planner Module', () => {
  it('FSM should transition through states correctly', () => {
    const fsm = new FSM();
    expect(fsm.getState()).toBe(AGENT_STATES.IDLE);

    fsm.transitionTo(AGENT_STATES.FARMING);
    expect(fsm.getState()).toBe(AGENT_STATES.FARMING);
  });

  it('TaskQueue should enqueue tasks ordered by priority', () => {
    const queue = new TaskQueue();
    queue.enqueue({ id: '1', type: 'FARM', priority: 10 });
    queue.enqueue({ id: '2', type: 'FLEE', priority: 100 });
    queue.enqueue({ id: '3', type: 'EAT', priority: 50 });

    expect(queue.dequeue()?.type).toBe('FLEE');
    expect(queue.dequeue()?.type).toBe('EAT');
    expect(queue.dequeue()?.type).toBe('FARM');
  });

  it('Planner should create tasks according to DecisionEngine decisions', () => {
    const mockDecisionEngine = /** @type {any} */ ({
      decide: vi.fn().mockReturnValue('EAT')
    });

    const planner = new Planner(mockDecisionEngine);
    const decision = planner.plan({
      health: 20,
      food: 5,
      matureCropsCount: 0,
      dangerLevel: 0,
      isInventoryFull: false
    });

    expect(decision).toBe('EAT');
    expect(planner.fsm.getState()).toBe(AGENT_STATES.EATING);
    expect(planner.taskQueue.peek()?.type).toBe('EAT');
  });
});
