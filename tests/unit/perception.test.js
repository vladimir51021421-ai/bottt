/**
 * @file perception.test.js
 * @description Unit-тесты для модуля Perception (CropScanner, SpatialGrid, EntityTracker)
 */

import { describe, it, expect } from 'vitest';
import vec3Pkg from 'vec3';
import { SpatialGrid } from '../../src/perception/SpatialGrid.js';
import { CropScanner } from '../../src/perception/CropScanner.js';
import { EntityTracker } from '../../src/perception/EntityTracker.js';

const Vec3 = /** @type {any} */ (vec3Pkg);

describe('Perception Module', () => {
  it('SpatialGrid should correctly insert and query objects by radius', () => {
    const grid = new SpatialGrid(16);
    const p1 = new Vec3(5, 64, 5);
    const p2 = new Vec3(100, 64, 100);

    grid.insert(p1, { name: 'wheat' });
    grid.insert(p2, { name: 'chest' });

    const results = grid.queryRadius(new Vec3(0, 64, 0), 20);
    expect(results.length).toBe(1);
    expect(results[0].name).toBe('wheat');
  });

  it('CropScanner should classify mature crops by metadata >= 7', () => {
    const mockBot = /** @type {any} */ ({
      registry: { blocksByName: { wheat: { id: 100 } } },
      findBlocks: () => [new Vec3(1, 64, 1)],
      blockAt: () => ({ name: 'wheat', metadata: 7 })
    });

    const scanner = new CropScanner(mockBot);
    const { mature, growing } = scanner.scan(16);

    expect(mature.length).toBe(1);
    expect(growing.length).toBe(0);
  });

  it('EntityTracker should identify hostile entities nearby', () => {
    const mockBot = /** @type {any} */ ({
      entity: { position: new Vec3(0, 64, 0) },
      entities: {
        '1': {
          type: 'mob',
          name: 'zombie',
          position: new Vec3(5, 64, 0)
        },
        '2': {
          type: 'mob',
          name: 'cow',
          position: new Vec3(3, 64, 0)
        }
      }
    });

    const tracker = new EntityTracker(mockBot);
    const hostiles = tracker.getHostileEntities(16);

    expect(hostiles.length).toBe(1);
    expect(hostiles[0].name).toBe('zombie');
  });
});
