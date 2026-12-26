import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  BallModel,
  ChatMessageModel,
  MatchModel,
  PredictionModel,
  UserModel,
} from '../../src/models/index.js';
import { DEMO_MATCH_ID, demoBallsData, demoMatchData } from '../../src/scripts/seedData.js';

describe('Mongoose models and indexes', () => {
  it('validates User model, hides passwordHash, defaults role to fan, and declares unique indexes', () => {
    const valid = new UserModel({
      name: 'Test User',
      email: 'test@krikbuzz.live',
      passwordHash: '$2b$12$examplehashedpasswordvalue000000000000000000000000',
      handle: 'test_user',
    });
    expect(valid.validateSync()).toBeUndefined();
    expect(valid.role).toBe('fan');
    expect(UserModel.schema.path('passwordHash').options.select).toBe(false);
    expect(valid.toJSON()).not.toHaveProperty('passwordHash');

    const invalid = new UserModel({ name: 'A', email: 'not-an-email', handle: 'Bad Handle!' });
    const err = invalid.validateSync();
    expect(err?.errors.name).toBeDefined();
    expect(err?.errors.email).toBeDefined();
    expect(err?.errors.handle).toBeDefined();
    expect(err?.errors.passwordHash).toBeDefined();

    const invalidRole = new UserModel({
      name: 'Test User',
      email: 'role@krikbuzz.live',
      passwordHash: '$2b$12$examplehashedpasswordvalue000000000000000000000000',
      handle: 'role_user',
      role: 'superuser',
    });
    expect(invalidRole.validateSync()?.errors.role).toBeDefined();

    const indexes = UserModel.schema.indexes();
    expect(indexes.some(([fields, opts]) => fields.email === 1 && opts?.unique)).toBe(true);
    expect(indexes.some(([fields, opts]) => fields.handle === 1 && opts?.unique)).toBe(true);
  });

  it('validates Match model and declares unique matchId & query indexes', () => {
    const match = new MatchModel(demoMatchData);
    expect(match.validateSync()).toBeUndefined();
    expect(match.matchId).toBe(DEMO_MATCH_ID);

    const indexes = MatchModel.schema.indexes();
    expect(indexes.some(([fields, opts]) => fields.matchId === 1 && opts?.unique)).toBe(true);
    expect(indexes.some(([fields]) => fields.status === 1 && fields.startTime === -1)).toBe(true);
  });

  it('enforces Ball validation and unique compound sequence indexes', async () => {
    const matchObjectId = new mongoose.Types.ObjectId();

    const validBall = new BallModel({
      ...demoBallsData[0],
      match: matchObjectId,
      matchId: DEMO_MATCH_ID,
    });
    expect(validBall.validateSync()).toBeUndefined();

    const badTotal = new BallModel({
      ...demoBallsData[0],
      match: matchObjectId,
      matchId: DEMO_MATCH_ID,
      runs: { batter: 4, extras: 1, total: 2 },
    });
    expect(badTotal.validateSync()?.errors['runs.total']).toBeDefined();

    const missingWicket = new BallModel({
      ...demoBallsData[0],
      match: matchObjectId,
      matchId: DEMO_MATCH_ID,
      isWicket: true,
    });
    await expect(missingWicket.validate()).rejects.toMatchObject({
      errors: { wicket: expect.anything() },
    });

    const indexes = BallModel.schema.indexes();
    expect(
      indexes.some(([fields, opts]) => fields.match === 1 && fields.seq === 1 && opts?.unique)
    ).toBe(true);
    expect(
      indexes.some(([fields, opts]) => fields.matchId === 1 && fields.seq === 1 && opts?.unique)
    ).toBe(true);
  });

  it('validates Prediction and ChatMessage models and indexes', () => {
    const matchId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();

    const prediction = new PredictionModel({
      match: matchId,
      matchId: DEMO_MATCH_ID,
      user: userId,
      marketType: 'match_winner',
      question: 'Who wins?',
      choice: 'IND',
    });
    expect(prediction.validateSync()).toBeUndefined();

    const chat = new ChatMessageModel({
      match: matchId,
      matchId: DEMO_MATCH_ID,
      user: userId,
      username: 'Test Fan',
      handle: 'test_fan',
      message: 'What a shot!',
    });
    expect(chat.validateSync()).toBeUndefined();
    expect(chat.moderationStatus).toBe('approved');

    expect(
      PredictionModel.schema
        .indexes()
        .some(([fields]) => fields.matchId === 1 && fields.user === 1 && fields.createdAt === -1)
    ).toBe(true);
    expect(
      PredictionModel.schema
        .indexes()
        .some(
          ([fields, opts]) =>
            fields.matchId === 1 &&
            fields.cycleStartSeq === 1 &&
            fields.innings === 1 &&
            fields.over === 1 &&
            fields.user === 1 &&
            opts?.unique === true
        )
    ).toBe(true);
    expect(
      ChatMessageModel.schema
        .indexes()
        .some(([fields]) => fields.matchId === 1 && fields.createdAt === -1)
    ).toBe(true);
  });

  it('keeps demo seed ball sequences strictly increasing and totals consistent', () => {
    const seqs = demoBallsData.map((b) => b.seq);
    expect(new Set(seqs).size).toBe(seqs.length);
    for (let i = 1; i < seqs.length; i++) {
      expect(seqs[i]).toBeGreaterThan(seqs[i - 1]!);
    }

    const totalRuns = demoBallsData.reduce((sum, b) => sum + b.runs.total, 0);
    const totalWickets = demoBallsData.filter((b) => b.isWicket).length;
    expect(totalRuns).toBe(demoMatchData.score.home.runs);
    expect(totalWickets).toBe(demoMatchData.score.home.wickets);
    expect(demoBallsData[demoBallsData.length - 1]?.seq).toBe(demoMatchData.lastBallSeq);
  });
});
