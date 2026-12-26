import type { SerializedBall } from '../services/ball.service.js';
import { getSubscribersForMatch, unregisterSubscriber } from './roomRegistry.js';
import type {
  BallEventMessage,
  ChatMessageEventMessage,
  CommentaryUpdateEventMessage,
  LeaderboardEventMessage,
  PredictionStatusMessage,
  PredictionUpdateMessage,
} from './types.js';

export const formatBallEvent = (ball: SerializedBall): BallEventMessage => ({
  type: 'ball',
  seq: ball.seq,
  data: ball,
});

export interface BroadcastStats {
  delivered: number;
  buffered: number;
  skippedDuplicates: number;
  droppedSlowClients: number;
}

export const broadcastBallToMatch = (matchId: string, ball: SerializedBall): BroadcastStats => {
  const message = formatBallEvent(ball);
  const subscribers = getSubscribersForMatch(matchId);
  const stats: BroadcastStats = {
    delivered: 0,
    buffered: 0,
    skippedDuplicates: 0,
    droppedSlowClients: 0,
  };

  for (const subscriber of subscribers) {
    try {
      if (!subscriber.socket.connected) {
        unregisterSubscriber(subscriber.socket, matchId);
        continue;
      }

      if (message.seq <= subscriber.lastDeliveredSeq) {
        stats.skippedDuplicates += 1;
        continue;
      }

      if (subscriber.mode === 'replaying') {
        if (subscriber.liveBuffer.length >= subscriber.maxBufferSize) {
          console.warn(
            `[ws] Dropping stalled client socket=${subscriber.socket.id} (buffer limit ${subscriber.maxBufferSize} reached)`
          );
          subscriber.socket.emit('error_event', {
            type: 'error',
            code: 'SLOW_CONSUMER',
            message: 'Client replay buffer exceeded; disconnecting',
          });
          subscriber.socket.disconnect(true);
          unregisterSubscriber(subscriber.socket, matchId);
          stats.droppedSlowClients += 1;
          continue;
        }
        subscriber.liveBuffer.push(message);
        stats.buffered += 1;
        continue;
      }

      subscriber.socket.emit('ball', message);
      subscriber.lastDeliveredSeq = message.seq;
      stats.delivered += 1;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(`[ws] Broadcast error for socket=${subscriber.socket.id}: ${msg}`);
    }
  }

  return stats;
};

export const broadcastBallAsync = (matchId: string, ball: SerializedBall): void => {
  setImmediate(() => {
    try {
      const stats = broadcastBallToMatch(matchId, ball);
      if (stats.delivered > 0 || stats.buffered > 0) {
        console.log(
          `[ws] Broadcast match="${matchId}" seq=${ball.seq} (delivered=${stats.delivered}, buffered=${stats.buffered}, deduped=${stats.skippedDuplicates})`
        );
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(`[ws] Async broadcast failure for match="${matchId}" seq=${ball.seq}: ${msg}`);
    }
  });
};

type MatchBroadcastEvent =
  | { name: 'prediction_update'; payload: PredictionUpdateMessage }
  | { name: 'prediction_status'; payload: PredictionStatusMessage }
  | { name: 'leaderboard'; payload: LeaderboardEventMessage }
  | { name: 'chat_message'; payload: ChatMessageEventMessage }
  | { name: 'commentary_update'; payload: CommentaryUpdateEventMessage };

const emitToMatchSubscribers = (matchId: string, event: MatchBroadcastEvent): number => {
  const subscribers = getSubscribersForMatch(matchId);
  let delivered = 0;

  for (const subscriber of subscribers) {
    try {
      if (!subscriber.socket.connected) {
        unregisterSubscriber(subscriber.socket, matchId);
        continue;
      }
      if (event.name === 'prediction_update') {
        subscriber.socket.emit('prediction_update', event.payload);
      } else if (event.name === 'prediction_status') {
        subscriber.socket.emit('prediction_status', event.payload);
      } else if (event.name === 'leaderboard') {
        subscriber.socket.emit('leaderboard', event.payload);
      } else if (event.name === 'chat_message') {
        subscriber.socket.emit('chat_message', event.payload);
      } else {
        subscriber.socket.emit('commentary_update', event.payload);
      }
      delivered += 1;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error(
        `[ws] Broadcast error (${event.name}) for socket=${subscriber.socket.id}: ${msg}`
      );
    }
  }

  return delivered;
};

export const broadcastPredictionUpdateAsync = (
  matchId: string,
  payload: PredictionUpdateMessage
): void => {
  setImmediate(() => {
    emitToMatchSubscribers(matchId, { name: 'prediction_update', payload });
  });
};

export const broadcastPredictionStatusAsync = (
  matchId: string,
  payload: PredictionStatusMessage
): void => {
  setImmediate(() => {
    emitToMatchSubscribers(matchId, { name: 'prediction_status', payload });
  });
};

export const broadcastLeaderboardAsync = (
  matchId: string,
  payload: LeaderboardEventMessage
): void => {
  setImmediate(() => {
    emitToMatchSubscribers(matchId, { name: 'leaderboard', payload });
  });
};

export const broadcastChatMessageAsync = (
  matchId: string,
  payload: ChatMessageEventMessage
): void => {
  setImmediate(() => {
    const delivered = emitToMatchSubscribers(matchId, { name: 'chat_message', payload });
    if (delivered > 0) {
      console.log(`[ws] Broadcast chat_message match="${matchId}" (delivered=${delivered})`);
    }
  });
};

export const broadcastCommentaryUpdateAsync = (
  matchId: string,
  payload: CommentaryUpdateEventMessage
): void => {
  setImmediate(() => {
    emitToMatchSubscribers(matchId, { name: 'commentary_update', payload });
  });
};
