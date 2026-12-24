import type { SerializedBall } from '../services/ball.service.js';
import { getSubscribersForMatch, unregisterSubscriber } from './roomRegistry.js';
import type { BallEventMessage } from './types.js';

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
