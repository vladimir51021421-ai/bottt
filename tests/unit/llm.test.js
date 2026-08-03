/**
 * @file llm.test.js
 * @description Unit-тесты для интеграции с LM Studio
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { LMStudioClient } from '../../src/llm/LMStudioClient.js';
import { ChatCommandHandler } from '../../src/cli/ChatCommandHandler.js';

describe('LMStudio Integration', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('LMStudioClient ask should format request and return reply', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Привет от LM Studio!' } }]
      })
    });
    vi.stubGlobal('fetch', mockFetch);

    const client = new LMStudioClient({ url: 'http://localhost:1234/v1/chat/completions' });
    const reply = await client.ask('Привет бот');

    expect(reply).toBe('Привет от LM Studio!');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:1234/v1/chat/completions',
      expect.objectContaining({ method: 'POST' })
    );

    vi.unstubAllGlobals();
  });

  it('ChatCommandHandler should process /bot command and check authorization', async () => {
    const mockBot = /** @type {any} */ ({
      username: 'DigitalFarmer',
      chat: vi.fn(),
      on: vi.fn(),
      removeAllListeners: vi.fn()
    });

    const handler = new ChatCommandHandler(mockBot, /** @type {any} */ ({}), undefined, 'MyNick');
    expect(handler.isAuthorized('MyNick')).toBe(true);
    expect(handler.isAuthorized('Stranger')).toBe(false);

    handler.sendChatChunks('А'.repeat(300));
    
    // Продвигаем таймеры на 2 секунды (достаточно для 2 сообщений с cooldown 600ms)
    await vi.advanceTimersByTimeAsync(2000);
    
    expect(mockBot.chat).toHaveBeenCalledTimes(2);
    
    // Очищаем interval чтобы избежать утечки
    handler.unbind();
  });
});
