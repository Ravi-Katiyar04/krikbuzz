import bcrypt from 'bcrypt';
import mongoose from 'mongoose';
import request from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import * as dbConfig from '../../src/config/db.js';
import { UserModel } from '../../src/models/index.js';
import { signAccessToken, verifyAccessToken } from '../../src/utils/jwt.js';

const TEST_SECRET = 'api_test_jwt_secret_key_with_at_least_32_characters_long';
const fanObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0101');
const adminObjectId = new mongoose.Types.ObjectId('67681234567890abcdef0202');
const now = new Date('2026-12-23T14:00:00.000Z');

describe('Authentication and RBAC API', () => {
  const app = createApp();
  let fanPasswordHash = '';

  beforeAll(async () => {
    process.env.JWT_SECRET = TEST_SECRET;
    process.env.BCRYPT_SALT_ROUNDS = '4';
    fanPasswordHash = await bcrypt.hash('Password123', 4);
  });

  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
  });

  it('POST /api/auth/signup registers a fan with hashed password and ignores client role', async () => {
    vi.spyOn(UserModel, 'exists').mockResolvedValue(null as never);
    const createSpy = vi.spyOn(UserModel, 'create').mockImplementation(async (doc: unknown) => {
      const payload = doc as {
        name: string;
        email: string;
        passwordHash: string;
        handle: string;
        role: string;
      };
      return {
        _id: fanObjectId,
        toObject: () => ({
          _id: fanObjectId,
          ...payload,
          stats: { totalPredictions: 0, correctPredictions: 0, points: 0 },
          createdAt: now,
          updatedAt: now,
        }),
      } as never;
    });

    const res = await request(app).post('/api/auth/signup').send({
      name: 'Rohit Fan',
      email: 'Rohit.Fan@Example.com',
      password: 'Password123',
      role: 'admin',
    });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user.email).toBe('rohit.fan@example.com');
    expect(res.body.user).not.toHaveProperty('passwordHash');
    expect(res.body.user).not.toHaveProperty('password');

    const createdArg = createSpy.mock.calls[0]?.[0] as unknown as {
      role: string;
      passwordHash: string;
    };
    expect(createdArg.role).toBe('fan');
    expect(createdArg.passwordHash).not.toBe('Password123');
    expect(await bcrypt.compare('Password123', createdArg.passwordHash)).toBe(true);
  });

  it('POST /api/auth/signup rejects duplicate email with 409 CONFLICT', async () => {
    vi.spyOn(UserModel, 'exists').mockResolvedValue({ _id: fanObjectId } as never);

    const res = await request(app).post('/api/auth/signup').send({
      name: 'Duplicate User',
      email: 'rohit.fan@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it('POST /api/auth/signup rejects invalid payloads with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/auth/signup').send({
      name: 'A',
      email: 'not-email',
      password: 'short',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/auth/login returns JWT token and safe user profile for valid credentials', async () => {
    vi.spyOn(UserModel, 'findOne').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: fanObjectId,
          name: 'Rohit Fan',
          email: 'rohit.fan@example.com',
          handle: 'rohit_fan_1234',
          passwordHash: fanPasswordHash,
          role: 'fan',
          stats: { totalPredictions: 0, correctPredictions: 0, points: 0 },
          createdAt: now,
          updatedAt: now,
        }),
      }),
    } as never);

    const res = await request(app).post('/api/auth/login').send({
      email: 'rohit.fan@example.com',
      password: 'Password123',
    });

    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    expect(res.body.user.id).toBe(String(fanObjectId));
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user).not.toHaveProperty('passwordHash');

    const decoded = verifyAccessToken(res.body.token);
    expect(decoded).toEqual({ userId: String(fanObjectId), role: 'fan' });
  });

  it('POST /api/auth/login rejects incorrect password with 401 INVALID_CREDENTIALS', async () => {
    vi.spyOn(UserModel, 'findOne').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue({
          _id: fanObjectId,
          name: 'Rohit Fan',
          email: 'rohit.fan@example.com',
          handle: 'rohit_fan_1234',
          passwordHash: fanPasswordHash,
          role: 'fan',
          stats: { totalPredictions: 0, correctPredictions: 0, points: 0 },
          createdAt: now,
          updatedAt: now,
        }),
      }),
    } as never);

    const res = await request(app).post('/api/auth/login').send({
      email: 'rohit.fan@example.com',
      password: 'WrongPassword1',
    });

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  it('GET /api/auth/me rejects missing, invalid, and expired tokens', async () => {
    const missing = await request(app).get('/api/auth/me');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('TOKEN_MISSING');

    const invalid = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('INVALID_TOKEN');

    const expiredToken = signAccessToken(
      { userId: String(fanObjectId), role: 'fan' },
      { expiresIn: '-1s' }
    );
    const expired = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('TOKEN_EXPIRED');
  });

  it('GET /api/auth/me returns authenticated user profile without passwordHash', async () => {
    const token = signAccessToken({ userId: String(fanObjectId), role: 'fan' });
    vi.spyOn(UserModel, 'findById').mockReturnValue({
      lean: vi.fn().mockResolvedValue({
        _id: fanObjectId,
        name: 'Rohit Fan',
        email: 'rohit.fan@example.com',
        handle: 'rohit_fan_1234',
        role: 'fan',
        stats: { totalPredictions: 0, correctPredictions: 0, points: 0 },
        createdAt: now,
        updatedAt: now,
      }),
    } as never);

    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.id).toBe(String(fanObjectId));
    expect(res.body.user.role).toBe('fan');
    expect(res.body.user).not.toHaveProperty('passwordHash');
  });

  it('GET /api/auth/admin-check forbids fans (403) and allows admins (200)', async () => {
    const fanToken = signAccessToken({ userId: String(fanObjectId), role: 'fan' });
    const adminToken = signAccessToken({ userId: String(adminObjectId), role: 'admin' });

    const fanRes = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${fanToken}`);
    expect(fanRes.status).toBe(403);
    expect(fanRes.body.error.code).toBe('FORBIDDEN');

    const adminRes = await request(app)
      .get('/api/auth/admin-check')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(adminRes.body).toEqual({
      status: 'ok',
      role: 'admin',
      userId: String(adminObjectId),
    });
  });
});
