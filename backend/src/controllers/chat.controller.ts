import type { Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import type { ValidatedRequest } from '../middleware/validate.js';
import { getRecentChatMessages, sendChatMessage } from '../services/chat.service.js';
import { ApiError } from '../utils/apiError.js';
import type { ListChatQuery, SendChatBody } from '../validators/chat.validator.js';
import type { MatchIdParam } from '../validators/match.validator.js';

export const sendChatMessageHandler = async (
  req: AuthenticatedRequest & ValidatedRequest<MatchIdParam, unknown, SendChatBody>,
  res: Response
): Promise<void> => {
  if (!req.auth) {
    throw ApiError.unauthorized('Authentication required');
  }

  const { id } = req.validated!.params;
  const body = req.validated!.body;
  const message = await sendChatMessage(id, req.auth.userId, body);
  res.status(201).json({ data: message });
};

export const getChatHistoryHandler = async (
  req: ValidatedRequest<MatchIdParam, ListChatQuery>,
  res: Response
): Promise<void> => {
  const { id } = req.validated!.params;
  const query = req.validated!.query;
  const result = await getRecentChatMessages(id, query);
  res.status(200).json(result);
};
