import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GoalExecutor } from '../../src/agent/GoalExecutor.js';

describe('GoalExecutor', () => {
  let mockBot;
  let mockEventBus;
  let mockLogger;
  let mockFarming;
  let mockNavigation;
  let mockMining;
  let mockLumberjack;
  let mockInventory;
  let mockHomeSystem;
  let mockEntityTracker;
  let mockAgentLoop;
  let goalExecutor;

  beforeEach(() => {
    mockBot = {
      players: {},
      nearestEntity: vi.fn(),
      entity: { position: { distanceTo: vi.fn().mockReturnValue(5) } },
      pathfinder: { setGoal: vi.fn() },
      registry: {
        blocksByName: {
          oak_log: { id: 17 },
          diamond_ore: { id: 56 }
        }
      },
      findBlock: vi.fn(),
      blockAt: vi.fn()
    };

    mockEventBus = {
      onEvent: vi.fn((event, cb) => {
        // Store callback for manual triggering in tests
        if (!mockEventBus._callbacks) mockEventBus._callbacks = {};
        mockEventBus._callbacks[event] = cb;
      })
    };

    mockLogger = {
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn()
    };

    mockFarming = { processCycle: vi.fn().mockResolvedValue() };
    mockNavigation = { goTo: vi.fn().mockResolvedValue() };
    mockMining = { digVein: vi.fn().mockResolvedValue() };
    mockLumberjack = { chopTree: vi.fn().mockResolvedValue() };
    mockInventory = { depositHarvestToChest: vi.fn().mockResolvedValue() };
    mockHomeSystem = { 
      getNearestChest: vi.fn().mockReturnValue({ position: { x: 0, y: 0, z: 0 } }),
      enableGuard: vi.fn()
    };
    mockEntityTracker = { getDroppedItems: vi.fn().mockReturnValue([]) };
    mockAgentLoop = { 
      pause: vi.fn(),
      isPaused: vi.fn().mockReturnValue(false)
    };

    goalExecutor = new GoalExecutor(mockBot, {
      eventBus: mockEventBus,
      logger: mockLogger,
      farming: mockFarming,
      navigation: mockNavigation,
      mining: mockMining,
      lumberjack: mockLumberjack,
      inventory: mockInventory,
      homeSystem: mockHomeSystem,
      entityTracker: mockEntityTracker,
      agentLoop: mockAgentLoop
    });

    goalExecutor.bind();
  });

  it('should call farming.processCycle on farm goal', async () => {
    const callback = mockEventBus._callbacks['agent:goal_selected'];
    await callback({ goal: 'farm' });
    
    expect(mockFarming.processCycle).toHaveBeenCalledWith(32);
    expect(mockLogger.info).toHaveBeenCalledWith(expect.stringContaining('Executing goal: farm'));
  });

  it('should call agentLoop.pause on idle/stop goal', async () => {
    const callback = mockEventBus._callbacks['agent:goal_selected'];
    await callback({ goal: 'idle' });
    
    expect(mockAgentLoop.pause).toHaveBeenCalled();
    expect(mockBot.pathfinder.setGoal).toHaveBeenCalledWith(null);
  });

  it('should ignore new goals while busy', async () => {
    const callback = mockEventBus._callbacks['agent:goal_selected'];
    
    // Start first goal (will set _busy = true)
    const promise1 = callback({ goal: 'farm' });
    
    // Try to execute second goal immediately
    await callback({ goal: 'mine' });
    
    // Second goal should be ignored
    expect(mockMining.digVein).not.toHaveBeenCalled();
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('Busy executing'));
    
    await promise1;
  });

  it('should handle unknown goals gracefully', async () => {
    const callback = mockEventBus._callbacks['agent:goal_selected'];
    await callback({ goal: 'unknown_goal' });
    
    expect(mockLogger.warn).toHaveBeenCalledWith(expect.stringContaining('Unknown goal'));
  });

  it('should handle nlp:command events', async () => {
    const callback = mockEventBus._callbacks['nlp:command'];
    await callback({ action: 'farm', params: null });
    
    expect(mockFarming.processCycle).toHaveBeenCalledWith(32);
  });
});
