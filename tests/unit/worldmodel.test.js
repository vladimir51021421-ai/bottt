/**
 * @file worldmodel.test.js
 * @description Unit-тесты для WorldModel
 */

import { describe, it, expect, beforeEach } from 'vitest';
import EventEmitter from 'events';
import { WorldModel } from '../../src/perception/WorldModel.js';
import { EntityTracker } from '../../src/perception/EntityTracker.js';

describe('WorldModel', () => {
  /** @type {any} */
  let mockBot;
  /** @type {EntityTracker} */
  let tracker;
  /** @type {WorldModel} */
  let worldModel;

  beforeEach(() => {
    mockBot = new EventEmitter();
    mockBot.health = 18;
    mockBot.food = 15;
    mockBot.oxygenLevel = 20;
    mockBot.entity = { position: { x: 10, y: 64, z: 20, distanceTo: () => 5 } };
    mockBot.inventory = { items: () => [{ name: 'iron_ingot', count: 3 }] };
    mockBot.entities = {
      '1': { id: 1, name: 'zombie', type: 'hostile', position: { x: 12, y: 64, z: 20 } }
    };
    mockBot.time = { timeOfDay: 1000 };
    mockBot.isRaining = false;
    mockBot.game = { dimension: 'overworld' };

    tracker = new EntityTracker(mockBot);
    worldModel = new WorldModel(mockBot, tracker);
  });

  it('should return a clean, serializable snapshot without circular references', () => {
    const snapshot = worldModel.getSnapshot();

    expect(snapshot.health).toBe(18);
    expect(snapshot.food).toBe(15);
    expect(snapshot.position).toEqual({ x: 10, y: 64, z: 20 });
    expect(snapshot.inventory).toEqual([{ name: 'iron_ingot', count: 3 }]);
    expect(snapshot.nearbyEntities.hostile.length).toBe(1);

    // Verify JSON serialization passes without error
    const json = JSON.stringify(snapshot);
    expect(typeof json).toBe('string');
  });

  it('should update block cache on blockUpdate event', () => {
    mockBot.emit('blockUpdate', null, { name: 'stone', position: { x: 5, y: 64, z: 5 } });
    expect(worldModel.blockCache.has('5,64,5')).toBe(true);

    mockBot.emit('blockUpdate', null, { name: 'air', position: { x: 5, y: 64, z: 5 } });
    expect(worldModel.blockCache.has('5,64,5')).toBe(false);
  });
});
