import { getDeliveryLabel, getDeliveryTone } from '@/lib/matchHelpers';
import type { Ball } from '@/lib/types';

const TONE_CLASSES: Record<ReturnType<typeof getDeliveryTone>, string> = {
  wicket: 'bg-rose-500 text-white shadow-sm shadow-rose-500/40',
  six: 'bg-violet-500 text-white shadow-sm shadow-violet-500/40',
  four: 'bg-emerald-500 text-slate-950 shadow-sm shadow-emerald-500/30',
  extra: 'bg-amber-500/20 text-amber-300 border border-amber-500/40',
  dot: 'bg-slate-800 text-slate-400 border border-slate-700/80',
  run: 'bg-slate-700/80 text-slate-100 border border-slate-600/60',
};

export function DeliveryBadge({ ball, size = 'md' }: { ball: Ball; size?: 'sm' | 'md' }) {
  const label = getDeliveryLabel(ball);
  const tone = getDeliveryTone(ball);
  const sizing =
    size === 'sm' ? 'h-7 min-w-[28px] px-1.5 text-[11px]' : 'h-8 min-w-[32px] px-2 text-xs';

  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums ${sizing} ${TONE_CLASSES[tone]}`}
      title={`Over ${ball.over}.${ball.ballInOver} — ${ball.runs.total} run(s)`}
      aria-label={`Over ${ball.over}.${ball.ballInOver}: ${ball.isWicket ? 'Wicket' : `${ball.runs.total} runs`}`}
    >
      {label}
    </span>
  );
}
