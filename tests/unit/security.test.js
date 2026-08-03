import { describe, it, expect, beforeEach } from 'vitest';
import { AntiDetectionV2 } from '../../src/security/AntiDetectionV2.js';
import { GriefProtection } from '../../src/security/GriefProtection.js';
import { TrapDetector } from '../../src/security/TrapDetector.js';

describe('Security Module', () => {
  describe('AntiDetectionV2', () => {
    let detector;
    
    beforeEach(() => {
      const mockBot = { entity: { position: { x: 0, y: 0, z: 0 } } };
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      detector = new AntiDetectionV2(mockBot, mockLogger);
    });
    
    it('should initialize with default settings', () => {
      expect(detector).toBeDefined();
      expect(detector.enabled).toBe(true);
    });
    
    it('should track detection events', () => {
      expect(detector.detectionCount).toBeDefined();
    });
  });
  
  describe('GriefProtection', () => {
    let protection;
    
    beforeEach(() => {
      const mockBot = {};
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      protection = new GriefProtection(mockBot, mockLogger);
    });
    
    it('should initialize correctly', () => {
      expect(protection).toBeDefined();
    });
    
    it('should have protected regions list', () => {
      expect(protection.protectedRegions).toBeDefined();
      expect(Array.isArray(protection.protectedRegions)).toBe(true);
    });
  });
  
  describe('TrapDetector', () => {
    let trapDetector;
    
    beforeEach(() => {
      const mockBot = {};
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      trapDetector = new TrapDetector(mockBot, mockLogger);
    });
    
    it('should initialize correctly', () => {
      expect(trapDetector).toBeDefined();
    });
    
    it('should track detected traps', () => {
      expect(trapDetector.detectedTraps).toBeDefined();
      expect(Array.isArray(trapDetector.detectedTraps)).toBe(true);
    });
  });
});
