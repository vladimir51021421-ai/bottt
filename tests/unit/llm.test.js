/**
 * @file llm.test.js
 * @description Unit-тесты для интеграции с LM Studio
 */

import { describe, it, expect, vi } from 'vitest';
import { LMStudioClient } from '../../src/llm/LMStudioClient.js';
import { ChatCommandHandler } from '../../src/cli/ChatCommandHandler.js';

describe('LMStudio Integration', () => {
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
      on: vi.fn()
    });

    const handler = new ChatCommandHandler(mockBot, /** @type {any} */ ({}), undefined, 'MyNick');
    expect(handler.isAuthorized('MyNick')).toBe(true);
    expect(handler.isAuthorized('Stranger')).toBe(false);

    handler.sendChatChunks('А'.repeat(300));
    expect(mockBot.chat).toHaveBeenCalledTimes(2);
  });
});
