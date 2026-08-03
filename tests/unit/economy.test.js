import { describe, it, expect, beforeEach } from 'vitest';
import { TradingEngine } from '../../src/economy/TradingEngine.js';
import { VillagerTradingAI } from '../../src/economy/VillagerTradingAI.js';

describe('Economy Module', () => {
  describe('TradingEngine', () => {
    let engine;
    
    beforeEach(() => {
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      engine = new TradingEngine(mockLogger);
    });
    
    it('should initialize with empty trades', () => {
      expect(engine.trades).toBeDefined();
      expect(Array.isArray(engine.trades)).toBe(true);
    });
    
    it('should track trade statistics', () => {
      const stats = engine.getStats();
      expect(stats).toHaveProperty('totalTrades');
      expect(stats).toHaveProperty('successRate');
    });
  });
  
  describe('VillagerTradingAI', () => {
    let ai;
    
    beforeEach(() => {
      const mockBot = { findNearbyVillagers: () => [] };
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      ai = new VillagerTradingAI(mockBot, mockLogger);
    });
    
    it('should initialize correctly', () => {
      expect(ai).toBeDefined();
      expect(ai.bot).toBeDefined();
    });
    
    it('should track trading history', () => {
      expect(ai.tradeHistory).toBeDefined();
      expect(Array.isArray(ai.tradeHistory)).toBe(true);
    });
  });
});
