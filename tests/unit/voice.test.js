import { describe, it, expect, beforeEach } from 'vitest';
import { VoiceCommandProcessor } from '../../src/voice/VoiceCommandProcessor.js';

describe('Voice Module', () => {
  describe('VoiceCommandProcessor', () => {
    let processor;
    
    beforeEach(() => {
      const mockBot = { chat: () => {} };
      const mockLogger = { info: () => {}, warn: () => {}, error: () => {} };
      processor = new VoiceCommandProcessor(mockBot, mockLogger);
    });
    
    it('should initialize correctly', () => {
      expect(processor).toBeDefined();
      expect(processor.bot).toBeDefined();
    });
    
    it('should process voice commands', async () => {
      const result = await processor.process('help');
      expect(result).toBeDefined();
    });
    
    it('should track command history', () => {
      expect(processor.commandHistory).toBeDefined();
      expect(Array.isArray(processor.commandHistory)).toBe(true);
    });
  });
});
