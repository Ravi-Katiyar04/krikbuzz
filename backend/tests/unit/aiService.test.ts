import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type AiClientAdapter,
  clearAiCache,
  generateAiText,
} from '../../src/services/ai.service.js';

describe('reusable Gemini AI service', () => {
  beforeEach(() => {
    clearAiCache();
  });

  it('retries transient HTTP 429 rate-limit errors and returns text on recovery', async () => {
    let calls = 0;
    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => {
        calls += 1;
        if (calls === 1) {
          throw Object.assign(new Error('Rate limit secret-key-xyz'), { status: 429 });
        }
        return 'Recovered response';
      }),
    };

    const result = await generateAiText('test prompt', {
      adapter,
      maxRetries: 1,
      timeoutMs: 1000,
    });

    expect(calls).toBe(2);
    expect(result).toEqual({
      text: 'Recovered response',
      model: 'gemini-2.5-flash',
      cached: false,
    });
  });

  it('does not retry non-retryable HTTP 400 errors and sanitizes error text', async () => {
    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => {
        throw Object.assign(new Error('Bad request with secret-api-key-999'), { status: 400 });
      }),
    };

    await expect(
      generateAiText('test prompt', { adapter, maxRetries: 2, timeoutMs: 1000 })
    ).rejects.toThrow('Gemini API HTTP 400');

    expect(adapter.generateContent).toHaveBeenCalledTimes(1);
  });

  it('handles API timeouts cleanly', async () => {
    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => new Promise<string>(() => {})),
    };

    await expect(
      generateAiText('slow prompt', { adapter, maxRetries: 0, timeoutMs: 30 })
    ).rejects.toThrow(/timed out/i);
  });

  it('caches repeated prompts when cacheKey is supplied', async () => {
    const adapter: AiClientAdapter = {
      generateContent: vi.fn(async () => 'Cached answer'),
    };

    const first = await generateAiText('hello', {
      adapter,
      cacheKey: 'k1',
      cacheTtlMs: 5000,
    });
    const second = await generateAiText('hello', {
      adapter,
      cacheKey: 'k1',
      cacheTtlMs: 5000,
    });

    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(second.text).toBe('Cached answer');
    expect(adapter.generateContent).toHaveBeenCalledTimes(1);
  });
});
