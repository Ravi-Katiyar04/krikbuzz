import mongoose from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, MatchModel } from '../../src/models/index.js';
import { recordBall } from '../../src/services/ball.service.js';
import { DEMO_MATCH_ID, demoBallsData, demoMatchData } from '../../src/scripts/seedData.js';

const matchDoc = {
  _id: new mongoose.Types.ObjectId('67681234567890abcdef0001'),
  ...demoMatchData,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const sampleBallInput = {
  innings: 1,
  over: 2,
  ballInOver: 1,
  striker: 'V. Kohli',
  nonStriker: 'R. Sharma',
  bowler: 'P. Cummins',
  runs: { batter: 2, extras: 0, total: 2 },
  extrasType: 'none' as const,
  isLegalDelivery: true,
  isWicket: false,
  commentary: 'Driven smoothly into the gap for two.',
  scoreAfter: { runs: 25, wickets: 1, overs: '2.1' },
};

describe('ball.service recordBall sequence guarantees', () => {
  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
    vi.spyOn(MatchModel, 'findOne').mockReturnValue({
      lean: vi.fn().mockResolvedValue(matchDoc),
    } as never);
  });

  it('atomically increments lastBallSeq when seq is omitted', async () => {
    vi.spyOn(MatchModel, 'findOneAndUpdate').mockReturnValue({
      lean: vi.fn().mockResolvedValue({ ...matchDoc, lastBallSeq: 13 }),
    } as never);
    vi.spyOn(BallModel, 'create').mockResolvedValue({
      toObject: () => ({
        _id: new mongoose.Types.ObjectId(),
        match: matchDoc._id,
        matchId: DEMO_MATCH_ID,
        seq: 13,
        ...sampleBallInput,
        timestamp: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
      }),
    } as never);

    const created = await recordBall(DEMO_MATCH_ID, sampleBallInput);

    expect(MatchModel.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: matchDoc._id },
      { $inc: { lastBallSeq: 1 } },
      { new: true }
    );
    expect(created.seq).toBe(13);
    expect(created.matchId).toBe(DEMO_MATCH_ID);
  });

  it('rejects duplicate explicit seq numbers with 409 CONFLICT', async () => {
    vi.spyOn(BallModel, 'exists').mockResolvedValue({
      _id: new mongoose.Types.ObjectId(),
    } as never);

    await expect(
      recordBall(DEMO_MATCH_ID, {
        ...sampleBallInput,
        seq: demoBallsData[0]!.seq,
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('maps MongoDB duplicate key (11000) race condition to 409 CONFLICT', async () => {
    vi.spyOn(BallModel, 'exists').mockResolvedValue(null as never);
    vi.spyOn(BallModel, 'create').mockRejectedValue(
      Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
    );

    await expect(
      recordBall(DEMO_MATCH_ID, {
        ...sampleBallInput,
        seq: 14,
      })
    ).rejects.toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });
});
