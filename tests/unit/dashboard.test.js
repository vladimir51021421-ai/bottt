import { describe, it, expect, beforeEach } from 'vitest';
import { DashboardV2 } from '../../src/dashboard/DashboardV2.js';

describe('Dashboard Module', () => {
  describe('DashboardV2', () => {
    let dashboard;
    let mockBot;
    let mockLogger;
    let mockEventBus;

    beforeEach(() => {
      mockBot = {
        entity: {
          position: { x: 0, y: 64, z: 0 }
        },
        health: 20,
        food: 20,
        foodSaturation: 5,
        oxygenLevel: 300,
        inventory: {
          items: () => [],
          emptySlotCount: () => 36
        },
        game: { dimension: 'overworld', gameMode: 'survival' },
        time: { day: 0, timeOfDay: 6000 },
        experience: { level: 0, points: 0 },
        players: {},
        entities: {},
        blockAt: () => null,
        username: 'TestBot'
      };
      mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      mockEventBus = {
        onEvent: () => {},
        emitEvent: () => {}
      };
      dashboard = new DashboardV2(mockBot, undefined, mockLogger, mockEventBus, { port: 3003, enabled: false });
    });

    it('should initialize correctly', () => {
      expect(dashboard).toBeDefined();
      expect(dashboard.bot).toBe(mockBot);
      expect(dashboard.logger).toBe(mockLogger);
      expect(dashboard.eventBus).toBe(mockEventBus);
    });

    it('should have correct port configuration', () => {
      expect(dashboard.port).toBe(3003);
      expect(dashboard.enabled).toBe(false);
    });

    it('should generate full status', () => {
      const status = dashboard._getFullStatus();
      expect(status).toBeDefined();
      expect(status.online).toBe(true);
      expect(status.username).toBe('TestBot');
      expect(status.health).toBe(20);
      expect(status.food).toBe(20);
      expect(status.position).toBeDefined();
    });

    it('should return offline status when bot is null', () => {
      dashboard.bot = null;
      const status = dashboard._getFullStatus();
      expect(status.online).toBe(false);
    });

    it('should get world map data', () => {
      const mapData = dashboard._getWorldMap(32);
      expect(mapData).toBeDefined();
      expect(mapData.blocks).toBeDefined();
      expect(Array.isArray(mapData.blocks)).toBe(true);
    });

    it('should get nearby entities', () => {
      const entities = dashboard._getNearbyEntities();
      expect(entities).toBeDefined();
      expect(Array.isArray(entities)).toBe(true);
    });

    it('should ensure public directory exists', () => {
      expect(() => dashboard._ensurePublicDir('/tmp/test-dashboard-public')).not.toThrow();
    });

    it('should have WebSocket clients set', () => {
      expect(dashboard._wsClients).toBeDefined();
      expect(dashboard._wsClients instanceof Set).toBe(true);
    });

    it('should have map cache', () => {
      expect(dashboard._mapCache).toBeDefined();
      expect(dashboard._mapCache instanceof Map).toBe(true);
    });
  });
});
