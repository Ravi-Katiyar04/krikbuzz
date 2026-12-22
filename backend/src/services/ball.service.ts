import mongoose from 'mongoose';
import { BallModel, type IBall, MatchModel } from '../models/index.js';
import { ApiError } from '../utils/apiError.js';
import { buildPaginationMeta, getSkip, type PaginatedResult } from '../utils/pagination.js';
import type { ListBallsQuery } from '../validators/match.validator.js';
import { assertDatabaseReady, getMatchById } from './match.service.js';

export interface SerializedBall extends Omit<IBall, 'match' | 'createdAt' | 'updatedAt'> {
  id: string;
  match: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListBallsResult extends PaginatedResult<SerializedBall> {
  matchId: string;
  since: number;
  latestSeq: number;
}

export interface RecordBallInput extends Omit<
  IBall,
  'match' | 'matchId' | 'seq' | 'createdAt' | 'updatedAt' | 'timestamp'
> {
  seq?: number;
  timestamp?: Date;
}

const serializeBall = (doc: IBall & { _id: unknown }): SerializedBall => {
  const { _id, match, ...rest } = doc;
  return {
    id: String(_id),
    match: String(match),
    ...rest,
  };
};

export const listBallsByMatch = async (
  matchIdentifier: string,
  query: ListBallsQuery
): Promise<ListBallsResult> => {
  const match = await getMatchById(matchIdentifier);

  const filter = {
    matchId: match.matchId,
    seq: { $gt: query.since },
  };
  const skip = getSkip({ page: query.page, limit: query.limit });

  const [balls, total, latestBall] = await Promise.all([
    BallModel.find(filter).sort({ seq: 1 }).skip(skip).limit(query.limit).lean(),
    BallModel.countDocuments(filter),
    BallModel.findOne({ matchId: match.matchId }).sort({ seq: -1 }).select({ seq: 1 }).lean(),
  ]);

  return {
    matchId: match.matchId,
    since: query.since,
    latestSeq: latestBall?.seq ?? 0,
    data: balls.map((ball) => serializeBall(ball as IBall & { _id: unknown })),
    pagination: buildPaginationMeta(total, { page: query.page, limit: query.limit }),
  };
};

export const recordBall = async (
  matchIdentifier: string,
  input: RecordBallInput
): Promise<SerializedBall> => {
  assertDatabaseReady();

  const match = await getMatchById(matchIdentifier);
  let seq = input.seq;

  if (seq !== undefined) {
    if (!Number.isInteger(seq) || seq < 1) {
      throw ApiError.badRequest('Ball sequence number (seq) must be a positive integer');
    }
    const existing = await BallModel.exists({ matchId: match.matchId, seq });
    if (existing) {
      throw ApiError.conflict(`Ball sequence ${seq} already exists for match '${match.matchId}'`);
    }
  } else {
    const updatedMatch = await MatchModel.findOneAndUpdate(
      { _id: new mongoose.Types.ObjectId(match.id) },
      { $inc: { lastBallSeq: 1 } },
      { new: true }
    ).lean();

    if (!updatedMatch) {
      throw ApiError.notFound(`Match '${match.matchId}' not found`);
    }
    seq = updatedMatch.lastBallSeq;
  }

  try {
    const created = await BallModel.create({
      ...input,
      match: new mongoose.Types.ObjectId(match.id),
      matchId: match.matchId,
      seq,
      timestamp: input.timestamp ?? new Date(),
    });

    if (input.seq !== undefined && input.seq > match.lastBallSeq) {
      await MatchModel.updateOne(
        { _id: new mongoose.Types.ObjectId(match.id), lastBallSeq: { $lt: input.seq } },
        { $set: { lastBallSeq: input.seq } }
      );
    }

    return serializeBall(created.toObject() as IBall & { _id: unknown });
  } catch (error) {
    const mongoError = error as { code?: number };
    if (mongoError.code === 11000) {
      throw ApiError.conflict(`Ball sequence ${seq} already exists for match '${match.matchId}'`);
    }
    throw error;
  }
};
