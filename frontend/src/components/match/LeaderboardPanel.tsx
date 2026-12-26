import { Trophy } from 'lucide-react';
import type { LeaderboardEntry } from '@/lib/types';

export function LeaderboardPanel({
  entries,
  currentUserId,
}: {
  entries: LeaderboardEntry[];
  currentUserId?: string;
}) {
  if (entries.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-slate-400">
        No scored predictions yet. Be the first fan on the board!
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      {entries.map((entry) => {
        const isMe = currentUserId && entry.userId === currentUserId;
        const rankStyle =
          entry.rank === 1
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            : entry.rank === 2
              ? 'bg-slate-400/20 text-slate-200 border-slate-400/40'
              : entry.rank === 3
                ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                : 'bg-slate-800/80 text-slate-400 border-slate-700';

        return (
          <div
            key={entry.userId}
            className={`flex items-center justify-between gap-3 rounded-xl border px-3 py-2 text-sm transition-colors ${
              isMe
                ? 'border-emerald-500/40 bg-emerald-500/10'
                : 'border-slate-800/80 bg-slate-950/40'
            }`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-bold tabular-nums ${rankStyle}`}
              >
                {entry.rank === 1 ? <Trophy className="h-3 w-3" aria-hidden="true" /> : entry.rank}
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold text-white">
                  {entry.name}
                  {isMe && <span className="ml-1.5 text-[10px] text-emerald-300">(You)</span>}
                </p>
                <p className="truncate text-[11px] text-slate-400">
                  @{entry.handle} · {entry.exactHits} exact · {entry.accuracy}%
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm font-extrabold tabular-nums text-emerald-300">
                {entry.totalPoints}
              </p>
              <p className="text-[10px] uppercase text-slate-500">pts</p>
            </div>
          </div>
        );
      })}
    </div>
  );
}
