import mongoose from 'mongoose';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import { resetChatRateLimiter } from '../../src/middleware/chatRateLimit.js';
import { ChatMessageModel, MatchModel, UserModel } from '../../src/models/index.js';
import * as moderationService from '../../src/services/moderation.service.js';
import { createEmptyInningsScore } from '../../src/simulation/scoring.js';
import {
  clearAllSubscribers,
  type KrikbuzzSocket,
  registerSubscriber,
} from '../../src/sockets/roomRegistry.js';
import { signAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'chat_api_test_jwt_secret_key_with_at_least_32_characters';
const matchObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0888');
const fan1Id = new mongoose.Types.ObjectId('67681234567890abcdef0101');
const fan2Id = new mongoose.Types.ObjectId('67681234567890abcdef0102');

const makeMatch = () => ({
  _id: matchObjectId,
  matchId: 'demo',
  title: 'India vs Australia — Demo',
  format: 'T20',
  status: 'live',
  venue: { name: 'Wankhede', city: 'Mumbai', country: 'India' },
  startTime: new Date(),
  teams: {
    home: { name: 'India', shortName: 'IND' },
    away: { name: 'Australia', shortName: 'AUS' },
  },
  currentInnings: 1,
  maxOvers: 20,
  score: {
    home: createEmptyInningsScore(),
    away: createEmptyInningsScore(),
  },
  battingStats: [],
  bowlingStats: [],
  lastBallSeq: 12,
  cycleStartSeq: 0,
  simulationState: { isRunning: true, intervalMs: 3000 },
  isDemo: true,
  createdAt: new Date(),
  updatedAt: new Date(),
});

const createMockSocket = (id: string) => {
  const emitted: { event: string; payload: unknown }[] = [];
  const socket = {
    id,
    connected: true,
    join: vi.fn().mockResolvedValue(undefined),
    leave: vi.fn().mockResolvedValue(undefined),
    emit: vi.fn((event: string, payload: unknown) => {
      emitted.push({ event, payload });
      return true;
    }),
    disconnect: vi.fn(),
  };
  return {
    socket: socket as unknown as KrikbuzzSocket,
    emitted,
  };
};

describe('Fan Chat API, Rate Limiting, Moderation, and Broadcasting', () => {
  const app = createApp();
  let fan1Token = '';
  let fan2Token = '';

  beforeAll(() => {
    process.env.JWT_SECRET = TEST_SECRET;
    fan1Token = signAccessToken({ userId: String(fan1Id), role: 'fan' });
    fan2Token = signAccessToken({ userId: String(fan2Id), role: 'fan' });
  });

  beforeEach(() => {
    resetChatRateLimiter();
    clearAllSubscribers();
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(makeMatch()),
    } as never);
    vi.spyOn(UserModel, 'findById').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: fan1Id,
          name: 'Aarav Sharma',
          handle: 'aarav_cric',
        }),
      }),
    } as never);
    vi.spyOn(ChatMessageModel, 'create').mockImplementation(async (doc: unknown) => {
      const payload = doc as Record<string, unknown>;
      return {
        toObject: () => ({
          _id: new mongoose.Types.ObjectId(),
          ...payload,
          createdAt: new Date('2026-12-26T10:00:00.000Z'),
          updatedAt: new Date('2026-12-26T10:00:00.000Z'),
        }),
      } as never;
    });
  });

  it('rejects unauthenticated requests (401) and invalid/empty text (400)', async () => {
    const unauth = await request(app)
      .post('/api/matches/demo/chat')
      .send({ text: 'India needs 20 runs!' });
    expect(unauth.status).toBe(401);

    const empty = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: '   \u200B  ' });
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('stores approved messages and broadcasts strictly to subscribed match room', async () => {
    vi.spyOn(moderationService, 'moderateChatMessage').mockResolvedValue({
      allowed: true,
      category: 'safe',
      source: 'gemini',
    });

    const demoListener = createMockSocket('sock-demo');
    const otherListener = createMockSocket('sock-other');
    registerSubscriber(demoListener.socket, 'demo', 0, { initialMode: 'live' });
    registerSubscriber(otherListener.socket, 'other-match', 0, { initialMode: 'live' });

    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'India needs 20 runs!' });

    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      matchId: 'demo',
      userId: String(fan1Id),
      username: 'Aarav Sharma',
      handle: 'aarav_cric',
      text: 'India needs 20 runs!',
    });

    // Allow setImmediate broadcaster to flush
    await new Promise((resolve) => setImmediate(resolve));
    expect(demoListener.emitted).toHaveLength(1);
    expect(demoListener.emitted[0]?.event).toBe('chat_message');
    expect(otherListener.emitted).toHaveLength(0);
  });

  it('blocks abusive messages with HTTP 422 without storing or broadcasting', async () => {
    vi.spyOn(moderationService, 'moderateChatMessage').mockResolvedValue({
      allowed: false,
      category: 'abuse',
      source: 'gemini',
    });

    const demoListener = createMockSocket('sock-demo');
    registerSubscriber(demoListener.socket, 'demo', 0, { initialMode: 'live' });

    const createSpy = vi.spyOn(ChatMessageModel, 'create');

    const res = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'Some abusive text' });

    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('MESSAGE_REJECTED');
    expect(createSpy).not.toHaveBeenCalled();

    await new Promise((resolve) => setImmediate(resolve));
    expect(demoListener.emitted).toHaveLength(0);
  });

  it('enforces 5 messages per 10 seconds per user and skips moderation when limited', async () => {
    const modSpy = vi.spyOn(moderationService, 'moderateChatMessage').mockResolvedValue({
      allowed: true,
      category: 'safe',
      source: 'fallback',
    });

    for (let i = 1; i <= 5; i++) {
      const ok = await request(app)
        .post('/api/matches/demo/chat')
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ text: `Cheer ${i}!` });
      expect(ok.status).toBe(201);
    }

    const blocked = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'Cheer 6!' });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('RATE_LIMIT_EXCEEDED');
    expect(blocked.headers['retry-after']).toBeDefined();
    expect(modSpy).toHaveBeenCalledTimes(5);

    // Different user is still permitted
    const otherOk = await request(app)
      .post('/api/matches/demo/chat')
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ text: 'Hello from fan 2!' });
    expect(otherOk.status).toBe(201);
  });

  it('handles concurrent messages cleanly', async () => {
    vi.spyOn(moderationService, 'moderateChatMessage').mockResolvedValue({
      allowed: true,
      category: 'safe',
      source: 'fallback',
    });

    const responses = await Promise.all(
      [1, 2, 3].map((n) =>
        request(app)
          .post('/api/matches/demo/chat')
          .set('Authorization', `Bearer ${fan1Token}`)
          .send({ text: `Concurrent cheer ${n}` })
      )
    );

    expect(responses.map((r) => r.status)).toEqual([201, 201, 201]);
  });

  it('GET /api/matches/demo/chat returns recent chat history in chronological order', async () => {
    const newer = {
      _id: new mongoose.Types.ObjectId(),
      matchId: 'demo',
      user: fan2Id,
      username: 'Priya',
      message: 'Second message',
      isPinned: false,
      createdAt: new Date('2026-12-26T10:01:00.000Z'),
    };
    const older = {
      _id: new mongoose.Types.ObjectId(),
      matchId: 'demo',
      user: fan1Id,
      username: 'Aarav',
      message: 'First message',
      isPinned: false,
      createdAt: new Date('2026-12-26T10:00:00.000Z'),
    };

    const chain = {
      sort: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      lean: vi.fn().mockResolvedValue([newer, older]),
    };
    vi.spyOn(ChatMessageModel, 'find').mockReturnValue(chain as never);

    const res = await request(app).get('/api/matches/demo/chat?limit=20');
    expect(res.status).toBe(200);
    expect(res.body.matchId).toBe('demo');
    expect(res.body.data.map((m: { text: string }) => m.text)).toEqual([
      'First message',
      'Second message',
    ]);
  });
});
