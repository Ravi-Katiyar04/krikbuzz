'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin, MessageSquare, Radio, Sparkles, Trophy } from 'lucide-react';
import Link from 'next/link';
import HealthStatus from '@/components/HealthStatus';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SkeletonCard } from '@/components/ui/Loader';
import { api } from '@/lib/api';

const highlights = [
  {
    title: 'Sub-Second Live Stream',
    description: 'Sequence-tracked Socket.IO updates with automatic replay on reconnect.',
    icon: Radio,
  },
  {
    title: 'Over Predictions & Board',
    description: 'Pick 0–5, 6–10, or 11+ runs before each over locks and earn live points.',
    icon: Trophy,
  },
  {
    title: 'Moderated Fan Chat',
    description: 'Real-time match rooms protected by server rate limits and Gemini moderation.',
    icon: MessageSquare,
  },
  {
    title: 'Grounded Match AI',
    description: 'AI ball commentary plus Ask the Match backed strictly by MongoDB stats.',
    icon: Sparkles,
  },
];

export default function HomePage() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['matches-directory'],
    queryFn: () => api.listMatches({ limit: 12 }),
    refetchInterval: 15_000,
  });

  const matches = data?.data ?? [];

  return (
    <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
      {/* Broadcast Hero */}
      <section className="relative overflow-hidden rounded-3xl border border-slate-800/90 bg-gradient-to-br from-slate-900 via-slate-900/95 to-emerald-950/40 p-6 shadow-2xl sm:p-10">
        <div className="max-w-3xl space-y-5">
          <div className="flex flex-wrap items-center gap-2.5">
            <Badge variant="live" pulse>
              LIVE BROADCAST
            </Badge>
            <HealthStatus />
          </div>

          <h1 className="text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            Every ball, every prediction, <span className="text-emerald-400">live.</span>
          </h1>

          <p className="text-sm leading-relaxed text-slate-300 sm:text-lg">
            Follow ball-by-ball cricket commentary with instant WebSocket delivery, predict upcoming
            overs against fans worldwide, chat safely, and ask AI grounded in live match data.
          </p>

          <div className="flex flex-wrap gap-3 pt-1">
            <Link href="/matches/demo">
              <Button size="lg">
                Watch Demo Match Live
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link href="/signup">
              <Button variant="secondary" size="lg">
                Create Fan Account
              </Button>
            </Link>
          </div>
        </div>
      </section>

      {/* Matches Directory */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white">Live &amp; Recent Matches</h2>
          <Link
            href="/matches/demo"
            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300"
          >
            Open Demo Match →
          </Link>
        </div>

        {isLoading ? (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <SkeletonCard className="h-44" />
            <SkeletonCard className="h-44" />
            <SkeletonCard className="h-44" />
          </div>
        ) : isError || matches.length === 0 ? (
          <Card className="p-6 text-center text-sm text-slate-400">
            No matches loaded from the API yet. Connect MongoDB and run the backend server to stream
            the always-live{' '}
            <Link href="/matches/demo" className="font-semibold text-emerald-400">
              demo match
            </Link>
            .
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {matches.map((match) => (
              <Link
                key={match.matchId}
                href={`/matches/${match.matchId}`}
                className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <Card className="h-full p-5 transition-all duration-150 group-hover:border-emerald-500/40 group-hover:bg-slate-900">
                  <div className="mb-3 flex items-center justify-between">
                    <Badge
                      variant={match.status === 'live' ? 'live' : 'slate'}
                      pulse={match.status === 'live'}
                    >
                      {match.status.toUpperCase()}
                    </Badge>
                    <Badge variant="sky">{match.format}</Badge>
                  </div>

                  <h3 className="font-bold text-white group-hover:text-emerald-300">
                    {match.title}
                  </h3>

                  <div className="mt-4 space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-200">{match.teams.home.name}</span>
                      <span className="font-extrabold tabular-nums text-white">
                        {match.score.home.runs}/{match.score.home.wickets}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          ({match.score.home.overs})
                        </span>
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-slate-200">{match.teams.away.name}</span>
                      <span className="font-extrabold tabular-nums text-white">
                        {match.score.away.runs}/{match.score.away.wickets}{' '}
                        <span className="text-xs font-normal text-slate-400">
                          ({match.score.away.overs})
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-slate-800/80 pt-3 text-xs text-slate-400">
                    <span className="inline-flex items-center gap-1 truncate">
                      <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      {match.venue.city}
                    </span>
                    <span className="font-semibold text-emerald-400 group-hover:translate-x-0.5 transition-transform">
                      Enter Centre →
                    </span>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* Feature Highlights */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {highlights.map((item) => {
          const Icon = item.icon;
          return (
            <Card key={item.title} className="p-5">
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-400">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-sm font-bold text-white">{item.title}</h3>
              <p className="mt-1 text-xs leading-relaxed text-slate-400">{item.description}</p>
            </Card>
          );
        })}
      </section>
    </main>
  );
}
