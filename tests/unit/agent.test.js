/**
 * @file tests/unit/agent.test.js
 * @description Тесты для ToolRegistry, ReActLoop, PostmortemEngine
 */

import { describe, it, expect, vi } from 'vitest';
import { ToolRegistry } from '../../src/agent/ToolRegistry.js';
import { ReActLoop } from '../../src/agent/ReActLoop.js';

describe('ToolRegistry', () => {
  function createMockBot() {
    return {
      entity: { position: { x: 100, y: 64, z: 200, distanceTo: () => 5 } },
      inventory: { items: () => [{ name: 'diamond', count: 3 }] },
      health: 20,
      food: 18,
      experience: { level: 5 },
      entities: {},
      findBlock: () => null,
      blockAt: () => null,
      chat: vi.fn(),
      sleep: vi.fn()
    };
  }

  it('should register built-in tools on construction', () => {
    const bot = createMockBot();
    const registry = new ToolRegistry(/** @type {any} */ (bot));

    expect(registry.tools.size).toBeGreaterThan(5);
    expect(registry.tools.has('get_position')).toBe(true);
    expect(registry.tools.has('check_inventory')).toBe(true);
    expect(registry.tools.has('chat_message')).toBe(true);
  });

  it('should execute get_position tool', async () => {
    const bot = createMockBot();
    const registry = new ToolRegistry(/** @type {any} */ (bot));
    const result = await registry.executeTool('get_position', {});

    expect(result.x).toBe(100);
    expect(result.y).toBe(64);
    expect(result.z).toBe(200);
  });

  it('should execute check_inventory tool', async () => {
    const bot = createMockBot();
    const registry = new ToolRegistry(/** @type {any} */ (bot));
    const result = await registry.executeTool('check_inventory', {});

    expect(result).toEqual([{ name: 'diamond', count: 3 }]);
  });

  it('should return tool schemas for LLM', () => {
    const bot = createMockBot();
    const registry = new ToolRegistry(/** @type {any} */ (bot));
    const schemas = registry.getToolSchemas();

    expect(schemas.length).toBeGreaterThan(5);
    expect(schemas[0]).toHaveProperty('type', 'function');
    expect(schemas[0]).toHaveProperty('function');
    expect(schemas[0].function).toHaveProperty('name');
    expect(schemas[0].function).toHaveProperty('description');
  });

  it('should throw on unknown tool', async () => {
    const bot = createMockBot();
    const registry = new ToolRegistry(/** @type {any} */ (bot));

    await expect(registry.executeTool('nonexistent_tool', {})).rejects.toThrow('Unknown tool');
  });

  it('should register custom tools', () => {
    const bot = createMockBot();
    const registry = new ToolRegistry(/** @type {any} */ (bot));

    registry.register({
      name: 'custom_tool',
      description: 'A custom test tool',
      parameters: { type: 'object', properties: {} },
      execute: async () => ({ custom: true })
    });

    expect(registry.tools.has('custom_tool')).toBe(true);
  });
});

describe('ReActLoop', () => {
  it('should stop after FINISH response', async () => {
    const mockLLM = {
      ask: vi.fn().mockResolvedValue('THINK: Задача проста\nFINISH: Готово')
    };

    const mockToolRegistry = {
      getToolSchemas: () => [],
      executeTool: vi.fn()
    };

    const loop = new ReActLoop(
      /** @type {any} */ (mockLLM),
      /** @type {any} */ (mockToolRegistry),
      undefined,
      undefined,
      { maxIterations: 5, minDelayMs: 0 }
    );

    const result = await loop.run('Test task');
    expect(result.success).toBe(true);
    expect(result.result).toBe('Готово');
    expect(result.iterations).toBe(1);
  });

  it('should respect maxIterations', async () => {
    const mockLLM = {
      ask: vi.fn().mockResolvedValue('THINK: Думаю...\nНе знаю что делать')
    };

    const mockToolRegistry = {
      getToolSchemas: () => [],
      executeTool: vi.fn()
    };

    const loop = new ReActLoop(
      /** @type {any} */ (mockLLM),
      /** @type {any} */ (mockToolRegistry),
      undefined,
      undefined,
      { maxIterations: 3, minDelayMs: 0 }
    );

    const result = await loop.run('Impossible task');
    expect(result.success).toBe(false);
    expect(result.iterations).toBe(3);
  });
});
