import { env } from '../config/env.js';
import { BallModel } from '../models/index.js';
import { broadcastCommentaryUpdateAsync } from '../sockets/broadcaster.js';
import { type AiClientAdapter, generateAiText } from './ai.service.js';
import type { SerializedBall } from './ball.service.js';

const COMMENTARY_SYSTEM_INSTRUCTION = [
  'You are a concise, engaging live cricket commentator.',
  'Write EXACTLY ONE short sentence (maximum 25 words) describing ONLY the delivery facts provided inside <ball_data>.',
  'NEVER invent shot names, fielding positions, ball speeds, crowd reactions, player milestones, career stats, or any event not explicitly present in <ball_data>.',
  'Do not include quotes, markdown, or prefixes.',
].join(' ');

const inFlightCommentary = new Set<string>();

export const buildFallbackCommentary = (
  ball: Pick<
    SerializedBall,
    | 'over'
    | 'ballInOver'
    | 'striker'
    | 'bowler'
    | 'runs'
    | 'extrasType'
    | 'isWicket'
    | 'wicket'
    | 'scoreAfter'
  >
): string => {
  const deliveryLabel = `${ball.over}.${ball.ballInOver}`;
  const scoreLabel = `${ball.scoreAfter.runs}/${ball.scoreAfter.wickets}`;

  if (ball.isWicket && ball.wicket) {
    const fielderNote = ball.wicket.fielder ? ` (fielder: ${ball.wicket.fielder})` : '';
    return `${deliveryLabel}: WICKET! ${ball.bowler} dismisses ${ball.wicket.playerOut} (${ball.wicket.kind.replace('_', ' ')}${fielderNote}). Score: ${scoreLabel}.`;
  }

  if (ball.extrasType === 'wide') {
    return `${deliveryLabel}: ${ball.bowler} bowls a wide; ${ball.runs.extras} extra run(s) added. Score: ${scoreLabel}.`;
  }

  if (ball.extrasType === 'no_ball') {
    const batNote = ball.runs.batter > 0 ? ` plus ${ball.runs.batter} off the bat` : '';
    return `${deliveryLabel}: No ball from ${ball.bowler}${batNote} (${ball.runs.total} total). Score: ${scoreLabel}.`;
  }

  if (ball.extrasType === 'bye') {
    return `${deliveryLabel}: ${ball.runs.extras} bye(s) taken off ${ball.bowler}. Score: ${scoreLabel}.`;
  }

  if (ball.extrasType === 'leg_bye') {
    return `${deliveryLabel}: ${ball.runs.extras} leg bye(s) off ${ball.bowler}. Score: ${scoreLabel}.`;
  }

  if (ball.runs.batter === 6) {
    return `${deliveryLabel}: SIX! ${ball.striker} sends ${ball.bowler} over the boundary. Score: ${scoreLabel}.`;
  }

  if (ball.runs.batter === 4) {
    return `${deliveryLabel}: FOUR! ${ball.striker} scores a boundary off ${ball.bowler}. Score: ${scoreLabel}.`;
  }

  if (ball.runs.batter === 0) {
    return `${deliveryLabel}: Dot ball from ${ball.bowler} to ${ball.striker}. Score: ${scoreLabel}.`;
  }

  const runWord = ball.runs.batter === 1 ? 'run' : 'runs';
  return `${deliveryLabel}: ${ball.striker} takes ${ball.runs.batter} ${runWord} off ${ball.bowler}. Score: ${scoreLabel}.`;
};

const cleanCommentaryOutput = (raw: string): string => {
  return raw
    .replace(/\s+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim()
    .slice(0, 280);
};

export interface GenerateCommentaryOptions {
  adapter?: AiClientAdapter;
  apiKey?: string;
  model?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

export const generateAndStoreBallCommentary = async (
  ball: SerializedBall,
  options: GenerateCommentaryOptions = {}
): Promise<{ skipped: boolean; commentary?: string; source?: 'gemini' | 'fallback' }> => {
  const key = `${ball.matchId}:${ball.seq}`;
  if (inFlightCommentary.has(key)) {
    return { skipped: true };
  }

  inFlightCommentary.add(key);

  try {
    // Prevent duplicate generation if this ball already has generated commentary
    const existing = (await BallModel.findOne({ matchId: ball.matchId, seq: ball.seq })
      .select({ commentarySource: 1 })
      .lean()) as unknown as { commentarySource?: string } | null;

    if (
      existing &&
      (existing.commentarySource === 'gemini' || existing.commentarySource === 'fallback')
    ) {
      return { skipped: true };
    }

    const ballFacts = {
      innings: ball.innings,
      over: ball.over,
      ballInOver: ball.ballInOver,
      striker: ball.striker,
      ...(ball.nonStriker ? { nonStriker: ball.nonStriker } : {}),
      bowler: ball.bowler,
      runs: ball.runs,
      extrasType: ball.extrasType,
      isLegalDelivery: ball.isLegalDelivery,
      isWicket: ball.isWicket,
      ...(ball.wicket ? { wicket: ball.wicket } : {}),
      scoreAfter: ball.scoreAfter,
    };

    let commentary = buildFallbackCommentary(ball);
    let source: 'gemini' | 'fallback' = 'fallback';

    const hasKeyOrAdapter =
      Boolean(options.adapter) ||
      Boolean(options.apiKey ?? process.env.GEMINI_API_KEY ?? env.geminiApiKey);

    if (hasKeyOrAdapter) {
      try {
        const result = await generateAiText(`<ball_data>${JSON.stringify(ballFacts)}</ball_data>`, {
          systemInstruction: COMMENTARY_SYSTEM_INSTRUCTION,
          temperature: 0.3,
          maxOutputTokens: 80,
          adapter: options.adapter,
          apiKey: options.apiKey,
          model: options.model,
          timeoutMs: options.timeoutMs,
          maxRetries: options.maxRetries,
        });
        const cleaned = cleanCommentaryOutput(result.text);
        if (cleaned.length > 0) {
          commentary = cleaned;
          source = 'gemini';
        }
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'unknown error';
        console.warn(
          `[commentary] Fallback used for "${ball.matchId}" seq=${ball.seq} (${reason})`
        );
      }
    }

    const updated = await BallModel.findOneAndUpdate(
      {
        matchId: ball.matchId,
        seq: ball.seq,
        commentarySource: { $nin: ['gemini', 'fallback'] },
      },
      {
        $set: {
          commentary,
          commentarySource: source,
          commentaryGeneratedAt: new Date(),
        },
      },
      { new: true }
    ).lean();

    if (!updated) {
      return { skipped: true };
    }

    broadcastCommentaryUpdateAsync(ball.matchId, {
      type: 'commentary_update',
      matchId: ball.matchId,
      seq: ball.seq,
      commentary,
      source,
    });

    return { skipped: false, commentary, source };
  } finally {
    inFlightCommentary.delete(key);
  }
};

export const enqueueBallCommentary = (ball: SerializedBall): void => {
  if (!env.geminiCommentaryEnabled) {
    return;
  }

  // Strictly asynchronous background execution — never blocks simulator or ball broadcast
  setImmediate(() => {
    void generateAndStoreBallCommentary(ball).catch((error: unknown) => {
      const reason = error instanceof Error ? error.message : String(error);
      console.warn(
        `[commentary] Background job failed for "${ball.matchId}" seq=${ball.seq}: ${reason}`
      );
    });
  });
};
