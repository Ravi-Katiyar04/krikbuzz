'use client';

import { useEffect, useRef, useState } from 'react';
import {
  createMatchSocketClient,
  type CommentaryUpdatePayload,
  type ConnectionStatus,
  type LeaderboardEventPayload,
  type PredictionStatusPayload,
  type PredictionUpdatePayload,
} from '@/lib/socket';
import type { Ball, ChatMessage } from '@/lib/types';

interface UseMatchSocketParams {
  matchId: string;
  initialSince: number;
  token: string | null;
  enabled: boolean;
  onBall: (ball: Ball) => void;
  onCommentaryUpdate: (event: CommentaryUpdatePayload) => void;
  onPredictionUpdate: (event: PredictionUpdatePayload) => void;
  onPredictionStatus: (event: PredictionStatusPayload) => void;
  onLeaderboard: (event: LeaderboardEventPayload) => void;
  onChatMessage: (message: ChatMessage) => void;
}

export function useMatchSocket(params: UseMatchSocketParams) {
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [lastSeq, setLastSeq] = useState<number>(params.initialSince);
  const [socketError, setSocketError] = useState<string | null>(null);

  const callbacksRef = useRef(params);
  callbacksRef.current = params;

  useEffect(() => {
    if (!params.enabled || !params.token) {
      setStatus('disconnected');
      setSocketError(null);
      return;
    }

    setSocketError(null);
    const client = createMatchSocketClient({
      matchId: params.matchId,
      initialSince: params.initialSince,
      token: params.token,
      onBall: (event) => callbacksRef.current.onBall(event.data),
      onCommentaryUpdate: (event) => callbacksRef.current.onCommentaryUpdate(event),
      onPredictionUpdate: (event) => callbacksRef.current.onPredictionUpdate(event),
      onPredictionStatus: (event) => callbacksRef.current.onPredictionStatus(event),
      onLeaderboard: (event) => callbacksRef.current.onLeaderboard(event),
      onChatMessage: (event) => callbacksRef.current.onChatMessage(event.data),
      onStatusChange: (nextStatus) => {
        setStatus(nextStatus);
        if (nextStatus === 'connected') {
          setSocketError(null);
        }
      },
      onSeqChange: (seq) => setLastSeq(seq),
      onError: (err) => setSocketError(err.message),
    });

    return () => {
      client.disconnect();
    };
  }, [params.enabled, params.matchId, params.initialSince, params.token]);

  return { status, lastSeq, socketError };
}
