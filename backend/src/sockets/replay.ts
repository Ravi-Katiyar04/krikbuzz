import { isDatabaseConnected } from '../config/db.js';
import { BallModel, type IBall } from '../models/index.js';
import type { SerializedBall } from '../services/ball.service.js';
import { formatBallEvent } from './broadcaster.js';
import {
  getSubscriber,
  type KrikbuzzSocket,
  registerSubscriber,
  unregisterSubscriber,
} from './roomRegistry.js';

export type MissedBallsFetcher = (matchId: string, since: number) => Promise<SerializedBall[]>;

const serializeReplayBall = (doc: IBall & { _id: unknown }): SerializedBall => {
  const { _id, match, ...rest } = doc;
  return {
    id: String(_id),
    match: String(match),
    ...rest,
  };
};

export const fetchMissedBallsFromDb: MissedBallsFetcher = async (
  matchId: string,
  since: number
): Promise<SerializedBall[]> => {
  if (!isDatabaseConnected()) {
    return [];
  }

  const docs = (await BallModel.find({
    matchId: matchId.toLowerCase(),
    seq: { $gt: since },
  })
    .sort({ seq: 1 })
    .lean()) as unknown as (IBall & { _id: unknown })[];

  return docs.map(serializeReplayBall);
};

/**
 * Race-free replay-to-live handoff:
 * 1. Register subscriber synchronously in 'replaying' mode BEFORE awaiting MongoDB.
 *    Any live balls broadcast during replay are captured into subscriber.liveBuffer.
 * 2. Fetch and emit missed historical balls strictly ascending by seq.
 * 3. Synchronously drain liveBuffer sorted by seq, deduplicating any seq <= lastDeliveredSeq.
 * 4. Transition subscriber to 'live' mode and emit 'replay_complete'.
 */
export const subscribeWithReplay = async (
  socket: KrikbuzzSocket,
  matchId: string,
  since: number,
  options?: { fetcher?: MissedBallsFetcher }
): Promise<{ replayedCount: number; lastSeq: number }> => {
  const normalizedMatchId = matchId.toLowerCase();
  const fetcher = options?.fetcher ?? fetchMissedBallsFromDb;

  // Step 1: Synchronous registration in 'replaying' mode before any await
  const subscriber = registerSubscriber(socket, normalizedMatchId, since, {
    initialMode: 'replaying',
  });

  let missedBalls: SerializedBall[] = [];
  try {
    missedBalls = await fetcher(normalizedMatchId, since);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(
      `[ws] Replay query failed for match="${normalizedMatchId}" since=${since}: ${message}`
    );
    socket.emit('error_event', {
      type: 'error',
      code: 'REPLAY_FAILED',
      message: 'Failed to replay missed deliveries',
    });
  }

  // Ensure this exact subscriber instance is still active and connected
  const activeSub = getSubscriber(normalizedMatchId, socket.id);
  if (activeSub !== subscriber || !socket.connected) {
    unregisterSubscriber(socket, normalizedMatchId);
    return { replayedCount: 0, lastSeq: since };
  }

  let replayedCount = 0;

  // Step 2: Emit missed historical balls in strictly ascending sequence order
  const sortedMissed = [...missedBalls].sort((a, b) => a.seq - b.seq);
  for (const ball of sortedMissed) {
    if (ball.seq > subscriber.lastDeliveredSeq) {
      socket.emit('ball', formatBallEvent(ball));
      subscriber.lastDeliveredSeq = ball.seq;
      replayedCount += 1;
    }
  }

  // Step 3: Atomically drain live buffer (no awaits in this block)
  const bufferedEvents = [...subscriber.liveBuffer].sort((a, b) => a.seq - b.seq);
  subscriber.liveBuffer = [];

  for (const event of bufferedEvents) {
    if (event.seq > subscriber.lastDeliveredSeq) {
      socket.emit('ball', event);
      subscriber.lastDeliveredSeq = event.seq;
      replayedCount += 1;
    }
  }

  // Step 4: Switch to live streaming mode and notify client
  subscriber.mode = 'live';
  socket.emit('replay_complete', {
    type: 'replay_complete',
    matchId: normalizedMatchId,
    since,
    lastSeq: subscriber.lastDeliveredSeq,
    replayedCount,
  });

  console.log(
    `[ws] Replay complete socket=${socket.id} match="${normalizedMatchId}" since=${since} replayed=${replayedCount} lastSeq=${subscriber.lastDeliveredSeq}`
  );

  return { replayedCount, lastSeq: subscriber.lastDeliveredSeq };
};
