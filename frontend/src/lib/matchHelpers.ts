import type { Ball, ChatMessage, Match } from './types';

export const mergeUniqueBalls = (existing: Ball[], incoming: Ball[]): Ball[] => {
  const bySeq = new Map<number, Ball>();
  for (const ball of existing) {
    bySeq.set(ball.seq, ball);
  }
  for (const ball of incoming) {
    const prev = bySeq.get(ball.seq);
    // Preserve upgraded Gemini/fallback commentary if already received
    if (prev && prev.commentarySource === 'gemini' && ball.commentarySource === 'placeholder') {
      continue;
    }
    bySeq.set(ball.seq, ball);
  }
  return Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
};

export const patchBallCommentary = (
  balls: Ball[],
  seq: number,
  commentary: string,
  source: 'gemini' | 'fallback'
): Ball[] => {
  return balls.map((ball) =>
    ball.seq === seq ? { ...ball, commentary, commentarySource: source } : ball
  );
};

export const mergeUniqueChatMessages = (
  existing: ChatMessage[],
  incoming: ChatMessage[]
): ChatMessage[] => {
  const byId = new Map<string, ChatMessage>();
  for (const msg of existing) {
    byId.set(msg.id, msg);
  }
  for (const msg of incoming) {
    byId.set(msg.id, msg);
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
};

export const getDeliveryLabel = (ball: Ball): string => {
  if (ball.isWicket) return 'W';
  if (ball.extrasType === 'wide') return ball.runs.extras > 1 ? `${ball.runs.extras}Wd` : 'Wd';
  if (ball.extrasType === 'no_ball') return ball.runs.batter > 0 ? `${ball.runs.total}Nb` : 'Nb';
  if (ball.extrasType === 'bye') return `${ball.runs.extras}B`;
  if (ball.extrasType === 'leg_bye') return `${ball.runs.extras}Lb`;
  if (ball.runs.batter === 0) return '•';
  return String(ball.runs.batter);
};

export const getDeliveryTone = (
  ball: Ball
): 'wicket' | 'six' | 'four' | 'extra' | 'dot' | 'run' => {
  if (ball.isWicket) return 'wicket';
  if (ball.extrasType !== 'none') return 'extra';
  if (ball.runs.batter === 6) return 'six';
  if (ball.runs.batter === 4) return 'four';
  if (ball.runs.batter === 0) return 'dot';
  return 'run';
};

export const getNextPredictableOver = (match: Match): number => {
  const sideKey = match.currentInnings === 2 ? 'away' : 'home';
  const balls = match.score[sideKey]?.balls ?? 0;
  // If balls === 12 (2.0 overs complete), over 2 hasn't started yet -> predictable!
  // If balls === 13 (2.1), over 2 already started -> next predictable over is 3.
  const nextOver = balls % 6 === 0 ? Math.floor(balls / 6) : Math.floor(balls / 6) + 1;
  return Math.min(nextOver, Math.max(0, (match.maxOvers ?? 20) - 1));
};

export const formatChatTime = (isoTimestamp: string): string => {
  const date = new Date(isoTimestamp);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
};
