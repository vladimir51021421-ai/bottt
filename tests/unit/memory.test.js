/**
 * @file memory.test.js
 * @description Unit-тесты для модуля Memory (MemoryStorage, MemoryManager)
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { MemoryStorage } from '../../src/memory/MemoryStorage.js';
import { MemoryManager } from '../../src/memory/MemoryManager.js';

const TEST_DIR = path.resolve(process.cwd(), './test_data');

describe('Memory Module', () => {
  beforeEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  it('MemoryStorage should write and load JSON files', () => {
    const storage = new MemoryStorage('./test_data');
    storage.save('testKey', { foo: 'bar', num: 42 });

    const loaded = storage.load('testKey');
    expect(loaded).toEqual({ foo: 'bar', num: 42 });
  });

  it('MemoryManager should update stats and save state', () => {
    const storage = new MemoryStorage('./test_data');
    const memory = new MemoryManager(storage);

    memory.addHarvestCount(5);
    memory.saveAll();

    const loaded = storage.load('bot_memory');
    expect(loaded.stats.harvestedTotal).toBe(5);
  });
});
