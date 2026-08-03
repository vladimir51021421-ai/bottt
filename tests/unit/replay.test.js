import { describe, it, expect, beforeEach } from 'vitest';
import { ReplaySystem } from '../../src/replay/ReplaySystem.js';

describe('Replay Module', () => {
  describe('ReplaySystem', () => {
    let replay;
    
    beforeEach(() => {
      const mockBot = {};
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      replay = new ReplaySystem(mockBot, mockLogger);
    });
    
    it('should initialize correctly', () => {
      expect(replay).toBeDefined();
    });
    
    it('should record actions', () => {
      expect(replay.recordedActions).toBeDefined();
      expect(Array.isArray(replay.recordedActions)).toBe(true);
    });
    
    it('should start recording', () => {
      replay.startRecording();
      expect(replay.isRecording).toBe(true);
    });
    
    it('should stop recording', () => {
      replay.stopRecording();
      expect(replay.isRecording).toBe(false);
    });
  });
});
