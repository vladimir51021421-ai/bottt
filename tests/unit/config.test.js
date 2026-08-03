import { describe, it, expect, beforeEach } from 'vitest';
import { ConfigHotReloader } from '../../src/config/ConfigHotReloader.js';

describe('Config Module', () => {
  describe('ConfigHotReloader', () => {
    let reloader;
    let testConfigPath;

    beforeEach(() => {
      testConfigPath = '/tmp/test-config.json';
      reloader = new ConfigHotReloader({
        files: [],
        onReload: () => {},
        onError: () => {}
      });
    });

    it('should initialize correctly', () => {
      expect(reloader).toBeDefined();
      expect(reloader.enabled).toBe(true);
      expect(reloader.files).toEqual([]);
    });

    it('should accept options in constructor', () => {
      const customReloader = new ConfigHotReloader({
        files: ['/tmp/config1.json', '/tmp/config2.json'],
        onReload: () => {},
        onError: () => {}
      });
      expect(customReloader.files).toHaveLength(2);
    });

    it('should start and stop watching', () => {
      expect(() => reloader.start()).not.toThrow();
      expect(() => reloader.stop()).not.toThrow();
    });

    it('should emit started event', () => {
      let emitted = false;
      reloader.on('started', () => { emitted = true; });
      reloader.start();
      expect(emitted).toBe(true);
    });

    it('should emit stopped event', () => {
      let emitted = false;
      reloader.on('stopped', () => { emitted = true; });
      reloader.start();
      reloader.stop();
      expect(emitted).toBe(true);
    });

    it('should add file dynamically', () => {
      reloader.addFile('/tmp/dynamic-config.json');
      expect(reloader.files).toContain('/tmp/dynamic-config.json');
    });

    it('should remove file dynamically', () => {
      reloader.addFile('/tmp/to-remove.json');
      reloader.removeFile('/tmp/to-remove.json');
      expect(reloader.files).not.toContain('/tmp/to-remove.json');
    });

    it('should return undefined for non-cached config', () => {
      const config = reloader.getConfig('/tmp/non-existent.json');
      expect(config).toBeUndefined();
    });

    it('should return empty map for getAllConfigs when nothing loaded', () => {
      const configs = reloader.getAllConfigs();
      expect(configs).toBeDefined();
      expect(configs.size).toBe(0);
    });
  });
});
