import { Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import type { Ball } from '@/lib/types';
import { DeliveryBadge } from './DeliveryBadge';

export function CommentaryFeed({ balls }: { balls: Ball[] }) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  if (ordered.length === 0) {
    return (
      <div className="py-12 text-center text-sm text-slate-400">
        Waiting for the first delivery to be bowled...
      </div>
    );
  }

  return (
    <div className="feed-scroll max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
      {ordered.map((ball, index) => (
        <article
          key={ball.seq}
          className={`flex items-start gap-3 rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5 transition-colors hover:border-slate-700/80 ${
            index === 0 ? 'animate-delivery-pop border-emerald-500/30 bg-emerald-500/5' : ''
          }`}
        >
          <div className="flex flex-col items-center gap-1 pt-0.5">
            <span className="text-xs font-bold tabular-nums text-slate-400">
              {ball.over}.{ball.ballInOver}
            </span>
            <DeliveryBadge ball={ball} size="sm" />
          </div>

          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-300">
                {ball.bowler} to {ball.striker}
              </span>
              {ball.commentarySource === 'gemini' && (
                <Badge variant="sky" className="px-1.5 py-0 text-[10px]">
                  <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                  AI
                </Badge>
              )}
              <span className="ml-auto text-[11px] tabular-nums text-slate-500">
                #{ball.seq} · {ball.scoreAfter.runs}/{ball.scoreAfter.wickets}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-slate-200">{ball.commentary}</p>
          </div>
        </article>
      ))}
    </div>
  );
}
