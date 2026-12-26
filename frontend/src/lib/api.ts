import { config } from './config';
import type {
  AskMatchResponse,
  BallListResponse,
  ChatMessage,
  LeaderboardResponse,
  Match,
  MatchListResponse,
  Prediction,
  PredictionBucket,
  SimulateResponse,
  User,
} from './types';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly retryAfterSeconds?: number;

  constructor(status: number, code: string, message: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST';
  body?: unknown;
  token?: string | null;
  signal?: AbortSignal;
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetch(`${config.apiUrl}${path}`, {
    method: options.method ?? 'GET',
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
    signal: options.signal,
  });

  const retryAfterHeader = response.headers.get('Retry-After');
  const retryAfterSeconds = retryAfterHeader ? Number(retryAfterHeader) : undefined;

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errObj = (payload as { error?: { code?: string; message?: string } | string } | null)
      ?.error;
    const code =
      typeof errObj === 'object' && errObj?.code ? errObj.code : `HTTP_${response.status}`;
    const message =
      typeof errObj === 'object' && errObj?.message
        ? errObj.message
        : typeof errObj === 'string'
          ? errObj
          : `Request failed with status ${response.status}`;
    throw new ApiClientError(
      response.status,
      code,
      message,
      Number.isFinite(retryAfterSeconds) ? retryAfterSeconds : undefined
    );
  }

  return payload as T;
}

export const api = {
  // Auth
  signup: (data: { name: string; email: string; password: string }) =>
    apiRequest<{ user: User }>('/api/auth/signup', { method: 'POST', body: data }),

  login: (data: { email: string; password: string }) =>
    apiRequest<{ token: string; user: User }>('/api/auth/login', { method: 'POST', body: data }),

  getMe: (token: string) => apiRequest<{ user: User }>('/api/auth/me', { token }),

  // Matches & Balls
  listMatches: (params?: { status?: string; format?: string; page?: number; limit?: number }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.format) qs.set('format', params.format);
    if (params?.page) qs.set('page', String(params.page));
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return apiRequest<MatchListResponse>(`/api/matches${suffix}`);
  },

  getMatch: (id: string) => apiRequest<{ data: Match }>(`/api/matches/${encodeURIComponent(id)}`),

  getMatchBalls: (id: string, since = 0, limit = 100) =>
    apiRequest<BallListResponse>(
      `/api/matches/${encodeURIComponent(id)}/balls?since=${since}&limit=${limit}`
    ),

  // Admin Simulator Control
  simulateMatch: (
    id: string,
    body: { action: 'start' | 'stop' | 'restart'; intervalMs?: number },
    token: string
  ) =>
    apiRequest<SimulateResponse>(`/api/matches/${encodeURIComponent(id)}/simulate`, {
      method: 'POST',
      body,
      token,
    }),

  // Predictions & Leaderboard
  submitPrediction: (
    matchId: string,
    body: { innings: number; over: number; bucket: PredictionBucket },
    token: string
  ) =>
    apiRequest<{ data: Prediction }>(`/api/matches/${encodeURIComponent(matchId)}/predictions`, {
      method: 'POST',
      body,
      token,
    }),

  getLeaderboard: (matchId: string, page = 1, limit = 20) =>
    apiRequest<LeaderboardResponse>(
      `/api/matches/${encodeURIComponent(matchId)}/leaderboard?page=${page}&limit=${limit}`
    ),

  // Fan Chat
  getChatHistory: (matchId: string, limit = 50, since?: string) => {
    const qs = new URLSearchParams({ limit: String(limit) });
    if (since) qs.set('since', since);
    return apiRequest<{ matchId: string; data: ChatMessage[] }>(
      `/api/matches/${encodeURIComponent(matchId)}/chat?${qs.toString()}`
    );
  },

  sendChatMessage: (matchId: string, text: string, token: string) =>
    apiRequest<{ data: ChatMessage }>(`/api/matches/${encodeURIComponent(matchId)}/chat`, {
      method: 'POST',
      body: { text },
      token,
    }),

  // Ask the Match AI
  askMatch: (matchId: string, question: string) =>
    apiRequest<AskMatchResponse>(`/api/matches/${encodeURIComponent(matchId)}/ask`, {
      method: 'POST',
      body: { question },
    }),
};
