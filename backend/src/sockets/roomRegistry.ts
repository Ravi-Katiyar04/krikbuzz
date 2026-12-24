import type { Socket } from 'socket.io';
import { env } from '../config/env.js';
import type { BallEventMessage, ClientToServerEvents, ServerToClientEvents } from './types.js';

export type KrikbuzzSocket = Socket<ClientToServerEvents, ServerToClientEvents>;

export interface SubscriberState {
  socket: KrikbuzzSocket;
  matchId: string;
  mode: 'replaying' | 'live';
  lastDeliveredSeq: number;
  liveBuffer: BallEventMessage[];
  maxBufferSize: number;
}

const MATCH_ID_PATTERN = /^[a-z0-9-]+$/;

const matchSubscribers = new Map<string, Map<string, SubscriberState>>();

export const getRoomName = (matchId: string): string => `match:${matchId.toLowerCase()}`;

export const normalizeMatchId = (raw: unknown): string | null => {
  if (typeof raw !== 'string') {
    return null;
  }
  const normalized = raw.trim().toLowerCase();
  if (normalized.length === 0 || normalized.length > 64 || !MATCH_ID_PATTERN.test(normalized)) {
    return null;
  }
  return normalized;
};

export const normalizeSince = (raw: unknown): number | null => {
  if (raw === undefined || raw === null || raw === '') {
    return 0;
  }
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 ? raw : null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!/^\d+$/.test(trimmed)) {
      return null;
    }
    const parsed = Number(trimmed);
    return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
};

export const registerSubscriber = (
  socket: KrikbuzzSocket,
  matchId: string,
  since: number,
  options?: { initialMode?: 'replaying' | 'live'; maxBufferSize?: number }
): SubscriberState => {
  const normalizedMatchId = matchId.toLowerCase();
  let roomMap = matchSubscribers.get(normalizedMatchId);
  if (!roomMap) {
    roomMap = new Map<string, SubscriberState>();
    matchSubscribers.set(normalizedMatchId, roomMap);
  }

  const state: SubscriberState = {
    socket,
    matchId: normalizedMatchId,
    mode: options?.initialMode ?? 'replaying',
    lastDeliveredSeq: since,
    liveBuffer: [],
    maxBufferSize: options?.maxBufferSize ?? env.socketMaxBufferSize,
  };

  roomMap.set(socket.id, state);
  void socket.join(getRoomName(normalizedMatchId));
  return state;
};

export const unregisterSubscriber = (socket: KrikbuzzSocket, matchId: string): void => {
  const normalizedMatchId = matchId.toLowerCase();
  const roomMap = matchSubscribers.get(normalizedMatchId);
  if (roomMap) {
    roomMap.delete(socket.id);
    if (roomMap.size === 0) {
      matchSubscribers.delete(normalizedMatchId);
    }
  }
  void socket.leave(getRoomName(normalizedMatchId));
};

export const removeSocketFromAllRooms = (socketId: string): void => {
  for (const [matchId, roomMap] of matchSubscribers.entries()) {
    roomMap.delete(socketId);
    if (roomMap.size === 0) {
      matchSubscribers.delete(matchId);
    }
  }
};

export const getSubscribersForMatch = (matchId: string): SubscriberState[] => {
  const roomMap = matchSubscribers.get(matchId.toLowerCase());
  return roomMap ? Array.from(roomMap.values()) : [];
};

export const getSubscriber = (matchId: string, socketId: string): SubscriberState | undefined => {
  return matchSubscribers.get(matchId.toLowerCase())?.get(socketId);
};

export const getMatchSubscriberCount = (matchId: string): number => {
  return matchSubscribers.get(matchId.toLowerCase())?.size ?? 0;
};

export const getTotalSubscriberCount = (): number => {
  let total = 0;
  for (const roomMap of matchSubscribers.values()) {
    total += roomMap.size;
  }
  return total;
};

export const clearAllSubscribers = (): void => {
  matchSubscribers.clear();
};
