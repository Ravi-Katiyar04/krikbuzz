import mongoose, { type FilterQuery } from 'mongoose';
import { isDatabaseConnected } from '../config/db.js';
import { type IMatch, MatchModel } from '../models/index.js';
import { ApiError } from '../utils/apiError.js';
import { buildPaginationMeta, getSkip, type PaginatedResult } from '../utils/pagination.js';
import type { ListMatchesQuery } from '../validators/match.validator.js';

export interface SerializedMatch extends Omit<IMatch, 'createdAt' | 'updatedAt'> {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

const serializeMatch = (doc: IMatch & { _id: unknown }): SerializedMatch => {
  const { _id, ...rest } = doc;
  return {
    id: String(_id),
    ...rest,
  };
};

export const assertDatabaseReady = (): void => {
  if (!isDatabaseConnected()) {
    throw ApiError.serviceUnavailable('Database connection is not available');
  }
};

export const listMatches = async (
  query: ListMatchesQuery
): Promise<PaginatedResult<SerializedMatch>> => {
  assertDatabaseReady();

  const filter: FilterQuery<IMatch> = {};
  if (query.status) {
    filter.status = query.status;
  }
  if (query.format) {
    filter.format = query.format;
  }

  const skip = getSkip({ page: query.page, limit: query.limit });

  const [matches, total] = await Promise.all([
    MatchModel.find(filter)
      .sort({ status: 1, startTime: -1, matchId: 1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    MatchModel.countDocuments(filter),
  ]);

  return {
    data: matches.map((match) => serializeMatch(match as IMatch & { _id: unknown })),
    pagination: buildPaginationMeta(total, { page: query.page, limit: query.limit }),
  };
};

export const getMatchById = async (identifier: string): Promise<SerializedMatch> => {
  assertDatabaseReady();

  const normalized = identifier.trim().toLowerCase();
  const filter: FilterQuery<IMatch> = mongoose.isValidObjectId(normalized)
    ? { $or: [{ matchId: normalized }, { _id: new mongoose.Types.ObjectId(normalized) }] }
    : { matchId: normalized };

  const match = await MatchModel.findOne(filter).lean();
  if (!match) {
    throw ApiError.notFound(`Match '${normalized}' not found`);
  }

  return serializeMatch(match as IMatch & { _id: unknown });
};
