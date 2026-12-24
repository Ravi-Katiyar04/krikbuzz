import mongoose from 'mongoose';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as dbConfig from '../../src/config/db.js';
import { BallModel, PredictionModel, UserModel } from '../../src/models/index.js';
import {
  lockPredictionsForOver,
  scoreCompletedOverPredictions,
} from '../../src/services/prediction.service.js';

describe('prediction locking and idempotent scoring engine', () => {
  const userA = new mongoose.Types.ObjectId('67681234567890abcdef0101');
  const userB = new mongoose.Types.ObjectId('67681234567890abcdef0102');
  const userC = new mongoose.Types.ObjectId('67681234567890abcdef0103');
  const predAId = new mongoose.Types.ObjectId('67681234567890abcdef1001');
  const predBId = new mongoose.Types.ObjectId('67681234567890abcdef1002');
  const predCId = new mongoose.Types.ObjectId('67681234567890abcdef1003');

  beforeEach(() => {
    vi.spyOn(dbConfig, 'isDatabaseConnected').mockReturnValue(true);
  });

  it('locks pending predictions when the target over begins', async () => {
    const updateSpy = vi
      .spyOn(PredictionModel, 'updateMany')
      .mockResolvedValue({ acknowledged: true, modifiedCount: 3 } as never);

    const lockedCount = await lockPredictionsForOver('demo', 0, 1, 5);
    expect(lockedCount).toBe(3);
    expect(updateSpy).toHaveBeenCalledWith(
      {
        matchId: 'demo',
        cycleStartSeq: 0,
        innings: 1,
        over: 5,
        marketType: 'next_over_runs',
        status: 'pending',
      },
      expect.objectContaining({
        $set: expect.objectContaining({ status: 'locked' }),
      })
    );
  });

  it('scores predictions accurately including extras and prevents double scoring', async () => {
    // Over 5 total runs: 4 + 1 (wide) + 2 + 1 (leg bye) = 8 runs -> bucket '6-10'
    vi.spyOn(BallModel, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi
          .fn()
          .mockResolvedValue([
            { runs: { total: 4 } },
            { runs: { total: 1 } },
            { runs: { total: 2 } },
            { runs: { total: 1 } },
          ]),
      }),
    } as never);

    const preds = [
      { _id: predAId, user: userA, bucket: '6-10', choice: '6-10', status: 'locked' }, // exact -> 10
      { _id: predBId, user: userB, bucket: '0-5', choice: '0-5', status: 'locked' }, // adjacent -> 3
      { _id: predCId, user: userC, bucket: '11+', choice: '11+', status: 'locked' }, // adjacent -> 3
    ];

    const state = new Map<string, string>(preds.map((p) => [String(p._id), p.status]));

    vi.spyOn(PredictionModel, 'find').mockReturnValue({
      lean: vi.fn().mockImplementation(async () =>
        preds.filter((p) => {
          const s = state.get(String(p._id));
          return s === 'pending' || s === 'locked';
        })
      ),
    } as never);

    vi.spyOn(PredictionModel, 'findOneAndUpdate').mockImplementation(
      (filter: Record<string, unknown>) =>
        ({
          lean: vi.fn().mockImplementation(async () => {
            const key = String(filter._id);
            const current = state.get(key);
            if (current !== 'pending' && current !== 'locked') {
              return null;
            }
            state.set(key, 'scored');
            return { _id: filter._id, status: 'scored' };
          }),
        }) as never
    );

    const userUpdateSpy = vi
      .spyOn(UserModel, 'updateOne')
      .mockResolvedValue({ acknowledged: true, modifiedCount: 1 } as never);
    vi.spyOn(PredictionModel, 'aggregate').mockResolvedValue([]);

    // First scoring pass awards 10, 3, 3
    const firstPass = await scoreCompletedOverPredictions('demo', 0, 1, 5);
    expect(firstPass).toEqual({ scoredCount: 3, actualRuns: 8, actualBucket: '6-10' });
    expect(userUpdateSpy).toHaveBeenCalledTimes(3);
    expect(userUpdateSpy).toHaveBeenCalledWith(
      { _id: userA },
      { $inc: { 'stats.totalPredictions': 1, 'stats.correctPredictions': 1, 'stats.points': 10 } }
    );
    expect(userUpdateSpy).toHaveBeenCalledWith(
      { _id: userB },
      { $inc: { 'stats.totalPredictions': 1, 'stats.correctPredictions': 0, 'stats.points': 3 } }
    );
    expect(userUpdateSpy).toHaveBeenCalledWith(
      { _id: userC },
      { $inc: { 'stats.totalPredictions': 1, 'stats.correctPredictions': 0, 'stats.points': 3 } }
    );

    // Re-running scoring on the same over is completely idempotent (0 additional updates!)
    const secondPass = await scoreCompletedOverPredictions('demo', 0, 1, 5);
    expect(secondPass).toEqual({ scoredCount: 0, actualRuns: 8, actualBucket: '6-10' });
    expect(userUpdateSpy).toHaveBeenCalledTimes(3);
  });

  it('scopes scoring strictly to the active match cycle after simulator restart', async () => {
    const ballFindSpy = vi.spyOn(BallModel, 'find').mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([]),
      }),
    } as never);
    const predFindSpy = vi.spyOn(PredictionModel, 'find').mockReturnValue({
      lean: vi.fn().mockResolvedValue([]),
    } as never);

    await scoreCompletedOverPredictions('demo', 120, 1, 0);

    expect(ballFindSpy).toHaveBeenCalledWith({
      matchId: 'demo',
      seq: { $gt: 120 },
      innings: 1,
      over: 0,
    });
    expect(predFindSpy).toHaveBeenCalledWith({
      matchId: 'demo',
      cycleStartSeq: 120,
      innings: 1,
      over: 0,
      marketType: 'next_over_runs',
      status: { $in: ['pending', 'locked'] },
    });
  });
});
