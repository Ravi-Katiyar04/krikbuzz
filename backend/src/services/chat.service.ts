import mongoose from 'mongoose';
import {
  ChatMessageModel,
  type ChatModerationSource,
  type IChatMessage,
  UserModel,
} from '../models/index.js';
import { broadcastChatMessageAsync } from '../sockets/broadcaster.js';
import { ApiError } from '../utils/apiError.js';
import type { ListChatQuery, SendChatBody } from '../validators/chat.validator.js';
import { assertDatabaseReady, getMatchById } from './match.service.js';
import { moderateChatMessage } from './moderation.service.js';

export interface SerializedChatMessage {
  id: string;
  matchId: string;
  userId: string;
  username: string;
  handle?: string;
  text: string;
  isPinned: boolean;
  timestamp: string;
}

const serializeChatMessage = (doc: IChatMessage & { _id: unknown }): SerializedChatMessage => ({
  id: String(doc._id),
  matchId: doc.matchId,
  userId: String(doc.user),
  username: doc.username,
  ...(doc.handle ? { handle: doc.handle } : {}),
  text: doc.message,
  isPinned: Boolean(doc.isPinned),
  timestamp: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
});

export interface SendChatOptions {
  moderationSource?: ChatModerationSource;
  skipModeration?: boolean;
}

export const sendChatMessage = async (
  matchIdentifier: string,
  userId: string,
  input: SendChatBody,
  options: SendChatOptions = {}
): Promise<SerializedChatMessage> => {
  assertDatabaseReady();

  if (!mongoose.isValidObjectId(userId)) {
    throw ApiError.unauthorized('Invalid user identifier in token', 'INVALID_TOKEN');
  }

  const match = await getMatchById(matchIdentifier);

  // Moderate BEFORE storing in MongoDB or broadcasting over WebSockets
  let moderationSource: ChatModerationSource = options.moderationSource ?? 'fallback';
  if (!options.skipModeration) {
    const decision = await moderateChatMessage(input.text);
    moderationSource = decision.source;
    if (!decision.allowed) {
      throw ApiError.unprocessableEntity(
        'Message violates community guidelines and was not posted',
        'MESSAGE_REJECTED'
      );
    }
  }

  const user = (await UserModel.findById(userId)
    .select({ name: 1, handle: 1 })
    .lean()) as unknown as { _id: mongoose.Types.ObjectId; name: string; handle?: string } | null;

  if (!user) {
    throw ApiError.notFound('Authenticated user not found');
  }

  const created = await ChatMessageModel.create({
    match: new mongoose.Types.ObjectId(match.id),
    matchId: match.matchId,
    user: new mongoose.Types.ObjectId(userId),
    username: user.name,
    ...(user.handle ? { handle: user.handle } : {}),
    message: input.text,
    moderationStatus: 'approved',
    moderationSource,
    isPinned: false,
    isHidden: false,
  });

  const rawObj = (typeof created.toObject === 'function'
    ? created.toObject()
    : created) as unknown as IChatMessage & { _id: unknown };

  const serialized = serializeChatMessage(rawObj);

  broadcastChatMessageAsync(match.matchId, {
    type: 'chat_message',
    matchId: match.matchId,
    data: serialized,
  });

  return serialized;
};

export const getRecentChatMessages = async (
  matchIdentifier: string,
  query: ListChatQuery
): Promise<{ matchId: string; data: SerializedChatMessage[] }> => {
  const match = await getMatchById(matchIdentifier);

  const filter: Record<string, unknown> = {
    matchId: match.matchId,
    isHidden: false,
    moderationStatus: 'approved',
  };

  if (query.since) {
    filter.createdAt = { $gt: new Date(query.since) };
    const docs = (await ChatMessageModel.find(filter)
      .sort({ createdAt: 1, _id: 1 })
      .limit(query.limit)
      .lean()) as unknown as (IChatMessage & { _id: unknown })[];

    return {
      matchId: match.matchId,
      data: docs.map(serializeChatMessage),
    };
  }

  // Fetch latest N messages descending, then reverse into natural ascending chat order
  const docs = (await ChatMessageModel.find(filter)
    .sort({ createdAt: -1, _id: -1 })
    .limit(query.limit)
    .lean()) as unknown as (IChatMessage & { _id: unknown })[];

  return {
    matchId: match.matchId,
    data: docs.reverse().map(serializeChatMessage),
  };
};
