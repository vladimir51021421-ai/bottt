/**
 * @file bootstrap.test.js
 * @description Smoke-тест проверки контейнера и базовой конфигурации
 */

import { describe, it, expect } from 'vitest';
import { DependencyContainer } from '../../src/core/DependencyContainer.js';
import { ConfigLoader } from '../../src/config/ConfigLoader.js';
import { EventBus } from '../../src/core/EventBus.js';

describe('Bootstrap Smoke Test', () => {
  it('should initialize DependencyContainer properly', () => {
    const container = new DependencyContainer();
    const eventBus = new EventBus();

    container.register('eventBus', eventBus);

    expect(container.has('eventBus')).toBe(true);
    expect(container.get('eventBus')).toBe(eventBus);
  });

  it('should load default configuration without errors', () => {
    const configLoader = new ConfigLoader();
    const config = configLoader.load();

    expect(config).toBeDefined();
    expect(config.bot).toBeDefined();
    expect(config.bot.version).toBe('1.20.4');
  });
});
