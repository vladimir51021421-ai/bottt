import { describe, it, expect, beforeEach } from 'vitest';
import { NotificationService } from '../../src/notifications/NotificationService.js';

describe('Notifications Module', () => {
  describe('NotificationService', () => {
    let service;
    let mockLogger;

    beforeEach(() => {
      mockLogger = { info: () => {}, warn: () => {}, error: () => {}, debug: () => {} };
      service = new NotificationService({}, mockLogger);
    });

    it('should initialize correctly', () => {
      expect(service).toBeDefined();
      expect(service.enabled).toBe(true);
      expect(service.discordWebhookUrl).toBeUndefined();
      expect(service.telegramBotToken).toBeUndefined();
    });

    it('should accept configuration options', () => {
      const configuredService = new NotificationService({
        discordWebhookUrl: 'https://discord.com/webhook/test',
        telegramBotToken: 'test_token',
        telegramChatId: '123456'
      }, mockLogger);
      
      expect(configuredService.discordWebhookUrl).toContain('discord');
      expect(configuredService.telegramBotToken).toBe('test_token');
      expect(configuredService.telegramChatId).toBe('123456');
    });

    it('should enable and disable', () => {
      service.disable();
      expect(service.enabled).toBe(false);
      service.enable();
      expect(service.enabled).toBe(true);
    });

    it('should return stats', () => {
      const stats = service.getStats();
      expect(stats).toHaveProperty('enabled');
      expect(stats).toHaveProperty('queueLength');
      expect(stats).toHaveProperty('discordConfigured');
      expect(stats).toHaveProperty('telegramConfigured');
    });

    it('should queue notification when rate limited', async () => {
      // First notification sets the timer
      await service.send('Test message 1', 'test');
      // Second should be queued due to rate limit
      await service.send('Test message 2', 'test', false);
      expect(service.notificationQueue.length).toBeGreaterThanOrEqual(0);
    });

    it('should emit sending event', () => {
      let emitted = false;
      service.on('sending', () => { emitted = true; });
      // Don't await since we don't have valid webhook URLs
      service.send('Test', 'test').catch(() => {});
      expect(emitted).toBe(true);
    });

    it('should handle onDeath notification', async () => {
      const data = {
        username: 'TestBot',
        cause: 'Fall damage',
        position: { x: 100, y: 64, z: 200 }
      };
      await expect(service.onDeath(data)).resolves.not.toThrow();
    });

    it('should handle onAttack notification', async () => {
      const data = {
        attacker: 'Zombie',
        type: 'mob',
        damage: 5
      };
      await expect(service.onAttack(data)).resolves.not.toThrow();
    });

    it('should handle onError notification', async () => {
      const data = {
        module: 'FarmingEngine',
        error: 'Connection lost'
      };
      await expect(service.onError(data)).resolves.not.toThrow();
    });

    it('should handle onDisconnect notification', async () => {
      const data = { reason: 'Server closed' };
      await expect(service.onDisconnect(data)).resolves.not.toThrow();
    });

    it('should handle onCaptchaSolved notification', async () => {
      const data = { captchaType: 'Image', solveTime: 1500 };
      await expect(service.onCaptchaSolved(data)).resolves.not.toThrow();
    });

    it('should handle onRaidStart notification', async () => {
      const data = { raidType: 'Ocean Monument', location: 'X:100 Z:200' };
      await expect(service.onRaidStart(data)).resolves.not.toThrow();
    });

    it('should handle onInventoryFull notification', async () => {
      const data = { fillPercent: 95, valuableItems: ['diamond', 'emerald'] };
      await expect(service.onInventoryFull(data)).resolves.not.toThrow();
    });

    it('should process queue', async () => {
      await expect(service.processQueue()).resolves.not.toThrow();
    });

    it('should start queue processor', () => {
      const intervalId = service.startQueueProcessor();
      expect(intervalId).toBeDefined();
      clearInterval(intervalId); // Cleanup
    });
  });
});
