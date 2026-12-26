import { MapPin, RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import type { ConnectionStatus } from '@/lib/socket';
import type { Ball, Match } from '@/lib/types';
import { DeliveryBadge } from './DeliveryBadge';

export function Scoreboard({
  match,
  recentBalls,
  wsStatus,
  lastSeq,
}: {
  match: Match;
  recentBalls: Ball[];
  wsStatus: ConnectionStatus;
  lastSeq: number;
}) {
  const home = match.teams.home;
  const away = match.teams.away;
  const homeScore = match.score.home;
  const awayScore = match.score.away;
  const activeKey = match.currentInnings === 2 ? 'away' : 'home';
  const activeTeam = activeKey === 'home' ? home : away;
  const activeScore = activeKey === 'home' ? homeScore : awayScore;
  const runsNeeded =
    match.currentInnings === 2 && match.target !== undefined
      ? Math.max(0, match.target - awayScore.runs)
      : null;

  const isConnected = wsStatus === 'connected';
  const isReconnecting = wsStatus === 'reconnecting' || wsStatus === 'connecting';

  return (
    <Card className="overflow-hidden border-slate-800/90 bg-gradient-to-br from-slate-900/95 via-slate-900/85 to-slate-950">
      {/* Top Broadcast Meta Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-slate-950/60 px-4 py-2.5 sm:px-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={match.status === 'live' ? 'live' : 'slate'}
            pulse={match.status === 'live'}
          >
            {match.status === 'live' ? 'LIVE' : match.status.toUpperCase()}
          </Badge>
          <Badge variant="sky">{match.format}</Badge>
          <span className="hidden items-center gap-1 text-xs text-slate-400 sm:inline-flex">
            <MapPin className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
            {match.venue.name}, {match.venue.city}
          </span>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 ${
              isConnected
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : isReconnecting
                  ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                  : 'border-slate-700 bg-slate-800/80 text-slate-400'
            }`}
          >
            {isConnected ? (
              <Wifi className="h-3 w-3" aria-hidden="true" />
            ) : isReconnecting ? (
              <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
            ) : (
              <WifiOff className="h-3 w-3" aria-hidden="true" />
            )}
            <span className="tabular-nums">
              {isConnected
                ? `Live Sync · #${lastSeq}`
                : isReconnecting
                  ? 'Syncing...'
                  : `Offline · #${lastSeq}`}
            </span>
          </span>
        </div>
      </div>

      {/* Main Score Area */}
      <div className="p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
          <h1 className="text-lg font-bold text-white sm:text-xl">{match.title}</h1>
          {match.toss && (
            <p className="text-xs text-slate-400">
              Toss: {match.toss.winnerCode} opted to {match.toss.decision}
            </p>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {/* Home Team */}
          <div
            className={`flex items-center justify-between rounded-2xl border p-4 transition-colors ${
              activeKey === 'home'
                ? 'border-emerald-500/40 bg-emerald-500/5'
                : 'border-slate-800/80 bg-slate-950/40'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-xl text-sm font-extrabold text-white shadow-inner"
                style={{ backgroundColor: home.color ?? '#1d4ed8' }}
              >
                {home.shortName}
              </div>
              <div>
                <p className="font-bold text-white">{home.name}</p>
                <p className="text-xs text-slate-400">
                  {activeKey === 'home' ? 'Batting' : '1st Innings'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-3xl font-extrabold tracking-tight tabular-nums text-white sm:text-4xl">
                {homeScore.runs}/{homeScore.wickets}
              </p>
              <p className="text-xs font-medium tabular-nums text-slate-400">
                ({homeScore.overs} ov)
              </p>
            </div>
          </div>

          {/* Away Team */}
          <div
            className={`flex items-center justify-between rounded-2xl border p-4 transition-colors ${
              activeKey === 'away'
                ? 'border-emerald-500/40 bg-emerald-500/5'
                : 'border-slate-800/80 bg-slate-950/40'
            }`}
          >
            <div className="flex items-center gap-3">
              <div
                className="flex h-11 w-11 items-center justify-center rounded-xl text-sm font-extrabold text-slate-950 shadow-inner"
                style={{ backgroundColor: away.color ?? '#eab308' }}
              >
                {away.shortName}
              </div>
              <div>
                <p className="font-bold text-white">{away.name}</p>
                <p className="text-xs text-slate-400">
                  {activeKey === 'away' ? 'Chasing' : 'Yet to bat'}
                </p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-3xl font-extrabold tracking-tight tabular-nums text-white sm:text-4xl">
                {awayScore.runs}/{awayScore.wickets}
              </p>
              <p className="text-xs font-medium tabular-nums text-slate-400">
                ({awayScore.overs} ov)
              </p>
            </div>
          </div>
        </div>

        {/* Key Metrics Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-slate-800/80 pt-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs sm:text-sm">
            <div>
              <span className="text-slate-400">CRR </span>
              <span className="font-bold tabular-nums text-emerald-300">
                {activeScore.runRate.toFixed(2)}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Extras </span>
              <span className="font-bold tabular-nums text-white">{activeScore.extras}</span>
            </div>
            <div>
              <span className="text-slate-400">Innings </span>
              <span className="font-bold tabular-nums text-white">
                {match.currentInnings}/2 ({match.maxOvers} ov)
              </span>
            </div>
            {match.result ? (
              <span className="font-semibold text-emerald-300">{match.result}</span>
            ) : runsNeeded !== null ? (
              <span className="font-semibold text-amber-300">
                {activeTeam.shortName} need {runsNeeded} run(s) (Target {match.target})
              </span>
            ) : null}
          </div>

          {/* Recent Deliveries Strip */}
          {recentBalls.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Recent
              </span>
              {recentBalls.slice(-8).map((ball) => (
                <DeliveryBadge key={ball.seq} ball={ball} size="sm" />
              ))}
            </div>
          )}
        </div>
      </div>
    </Card>
  );
}
