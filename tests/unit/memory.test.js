/**
 * @file memory.test.js
 * @description Unit-тесты для модуля Memory (SQLiteMemoryStorage, MemoryManager)
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { SQLiteMemoryStorage } from '../../src/memory/SQLiteMemoryStorage.js';
import { MemoryManager } from '../../src/memory/MemoryManager.js';

const TEST_DIR = path.resolve(process.cwd(), './test_sqlite_data');

describe('Memory Module (SQLite)', () => {
  /** @type {any} */
  let storage;


  beforeEach(() => {
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  afterEach(() => {
    if (storage) {
      try { storage.close(); } catch (err) {}
    }
    if (fs.existsSync(TEST_DIR)) {
      fs.rmSync(TEST_DIR, { recursive: true, force: true });
    }
  });

  it('SQLiteMemoryStorage should save and load key-value data', () => {
    storage = new SQLiteMemoryStorage('./test_sqlite_data');
    storage.save('testKey', { foo: 'bar', num: 42 });

    const loaded = storage.load('testKey');
    expect(loaded).toEqual({ foo: 'bar', num: 42 });
  });

  it('SQLiteMemoryStorage should log and retrieve events', () => {
    storage = new SQLiteMemoryStorage('./test_sqlite_data');
    storage.logEvent('test.event', { detail: 'hello' });

    const events = storage.getEvents('test.event', 10);
    expect(events.length).toBe(1);
    expect(events[0].type).toBe('test.event');
    expect(events[0].payload).toEqual({ detail: 'hello' });
  });

  it('MemoryManager should update stats and save state using SQLite', () => {
    storage = new SQLiteMemoryStorage('./test_sqlite_data');
    const memory = new MemoryManager(storage);

    memory.addHarvestCount(5);
    memory.saveAll();

    const loaded = storage.load('bot_memory');
    expect(loaded.stats.harvestedTotal).toBe(5);
  });
});
