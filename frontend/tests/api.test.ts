import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiClientError, apiRequest } from '../src/lib/api';

describe('frontend API client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('attaches Bearer token and returns parsed JSON on success', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      headers: new Headers(),
      json: async () => ({ user: { id: 'u1', name: 'Aarav', role: 'fan' } }),
    } as Response);

    const res = await api.getMe('jwt-123');
    expect(res.user.name).toBe('Aarav');

    const [url, init] = fetchSpy.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/api/auth/me');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer jwt-123');
  });

  it('maps backend errors and Retry-After header to ApiClientError', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({ 'Retry-After': '7' }),
      json: async () => ({
        error: { code: 'RATE_LIMIT_EXCEEDED', message: 'Too many messages' },
      }),
    } as Response);

    await expect(apiRequest('/api/matches/demo/chat', { method: 'POST' })).rejects.toMatchObject({
      name: 'ApiClientError',
      status: 429,
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many messages',
      retryAfterSeconds: 7,
    });
  });

  it('handles moderation HTTP 422 cleanly', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: false,
      status: 422,
      headers: new Headers(),
      json: async () => ({
        error: { code: 'MESSAGE_REJECTED', message: 'Message violates guidelines' },
      }),
    } as Response);

    let caught: unknown;
    try {
      await api.sendChatMessage('demo', 'bad text', 'tok');
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiClientError);
    expect((caught as ApiClientError).status).toBe(422);
    expect((caught as ApiClientError).code).toBe('MESSAGE_REJECTED');
  });
});
