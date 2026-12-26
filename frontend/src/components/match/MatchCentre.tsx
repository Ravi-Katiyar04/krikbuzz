'use client';

import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  BarChart3,
  MessageSquare,
  Radio,
  RefreshCw,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { SkeletonCard } from '@/components/ui/Loader';
import { useMatchSocket } from '@/hooks/useMatchSocket';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { mergeUniqueBalls, mergeUniqueChatMessages, patchBallCommentary } from '@/lib/matchHelpers';
import type {
  CommentaryUpdatePayload,
  LeaderboardEventPayload,
  PredictionStatusPayload,
  PredictionUpdatePayload,
} from '@/lib/socket';
import type { Ball, ChatMessage, LeaderboardEntry, Match } from '@/lib/types';
import { AskMatchPanel } from './AskMatchPanel';
import { CommentaryFeed } from './CommentaryFeed';
import { FanChatPanel } from './FanChatPanel';
import { LeaderboardPanel } from './LeaderboardPanel';
import { MatchStatsTable } from './MatchStatsTable';
import { PredictionPanel } from './PredictionPanel';
import { Scoreboard } from './Scoreboard';

type MainTab = 'commentary' | 'stats' | 'ask';
type SideTab = 'predict' | 'chat';

export function MatchCentre({ matchId }: { matchId: string }) {
  const { token, user } = useAuth();
  const [mainTab, setMainTab] = useState<MainTab>('commentary');
  const [sideTab, setSideTab] = useState<SideTab>('predict');

  const [matchState, setMatchState] = useState<Match | null>(null);
  const [balls, setBalls] = useState<Ball[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [livePredUpdate, setLivePredUpdate] = useState<PredictionUpdatePayload | null>(null);
  const [livePredStatus, setLivePredStatus] = useState<PredictionStatusPayload | null>(null);
  const [initialSince, setInitialSince] = useState<number>(0);

  const matchQuery = useQuery({
    queryKey: ['match', matchId],
    queryFn: () => api.getMatch(matchId),
    refetchInterval: token ? false : 5000, // Fallback polling for unauthenticated spectators
  });

  const ballsQuery = useQuery({
    queryKey: ['match-balls', matchId],
    queryFn: () => api.getMatchBalls(matchId, 0, 100),
    refetchInterval: token ? false : 5000,
  });

  const leaderboardQuery = useQuery({
    queryKey: ['match-leaderboard', matchId],
    queryFn: () => api.getLeaderboard(matchId, 1, 20),
    refetchInterval: token ? false : 15000,
  });

  const chatQuery = useQuery({
    queryKey: ['match-chat', matchId],
    queryFn: () => api.getChatHistory(matchId, 50),
    refetchInterval: token ? false : 10000,
  });

  useEffect(() => {
    if (matchQuery.data?.data) {
      setMatchState(matchQuery.data.data);
    }
  }, [matchQuery.data]);

  useEffect(() => {
    if (ballsQuery.data) {
      setBalls((prev) => mergeUniqueBalls(prev, ballsQuery.data.data));
      setInitialSince((prev) => Math.max(prev, ballsQuery.data.latestSeq));
    }
  }, [ballsQuery.data]);

  useEffect(() => {
    if (leaderboardQuery.data) {
      setLeaderboard(leaderboardQuery.data.data);
    }
  }, [leaderboardQuery.data]);

  useEffect(() => {
    if (chatQuery.data) {
      setChatMessages((prev) => mergeUniqueChatMessages(prev, chatQuery.data.data));
    }
  }, [chatQuery.data]);

  const handleBall = useCallback(
    (incoming: Ball) => {
      setBalls((prev) => mergeUniqueBalls(prev, [incoming]));
      setMatchState((prev) => {
        if (!prev) return prev;
        const sideKey = incoming.innings === 2 ? 'away' : 'home';
        const prevSide = prev.score[sideKey];
        const nextBalls = prevSide.balls + (incoming.isLegalDelivery ? 1 : 0);
        const nextRunRate =
          nextBalls > 0 ? Math.round(((incoming.scoreAfter.runs * 6) / nextBalls) * 100) / 100 : 0;
        const nextExtras = prevSide.extras + incoming.runs.extras;
        return {
          ...prev,
          currentInnings: incoming.innings,
          lastBallSeq: Math.max(prev.lastBallSeq, incoming.seq),
          score: {
            ...prev.score,
            [sideKey]: {
              ...prevSide,
              runs: incoming.scoreAfter.runs,
              wickets: incoming.scoreAfter.wickets,
              overs: incoming.scoreAfter.overs,
              balls: nextBalls,
              runRate: nextRunRate,
              extras: nextExtras,
            },
          },
        };
      });
      // Refresh full stats lazily on wickets or completed overs
      if (incoming.isWicket || (incoming.isLegalDelivery && incoming.ballInOver === 6)) {
        void matchQuery.refetch();
      }
    },
    [matchQuery]
  );

  const handleCommentaryUpdate = useCallback((event: CommentaryUpdatePayload) => {
    setBalls((prev) => patchBallCommentary(prev, event.seq, event.commentary, event.source));
  }, []);

  const handlePredictionUpdate = useCallback((event: PredictionUpdatePayload) => {
    setLivePredUpdate(event);
  }, []);

  const handlePredictionStatus = useCallback((event: PredictionStatusPayload) => {
    setLivePredStatus(event);
  }, []);

  const handleLeaderboard = useCallback((event: LeaderboardEventPayload) => {
    setLeaderboard(event.data);
  }, []);

  const handleChatMessage = useCallback((message: ChatMessage) => {
    setChatMessages((prev) => mergeUniqueChatMessages(prev, [message]));
  }, []);

  const {
    status: wsStatus,
    lastSeq,
    socketError,
  } = useMatchSocket({
    matchId,
    initialSince,
    token,
    enabled: Boolean(matchState && token),
    onBall: handleBall,
    onCommentaryUpdate: handleCommentaryUpdate,
    onPredictionUpdate: handlePredictionUpdate,
    onPredictionStatus: handlePredictionStatus,
    onLeaderboard: handleLeaderboard,
    onChatMessage: handleChatMessage,
  });

  if (matchQuery.isLoading && !matchState) {
    return (
      <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <SkeletonCard className="h-56" />
        <div className="grid gap-6 lg:grid-cols-12">
          <SkeletonCard className="h-96 lg:col-span-8" />
          <SkeletonCard className="h-96 lg:col-span-4" />
        </div>
      </main>
    );
  }

  if (matchQuery.isError || !matchState) {
    const message =
      matchQuery.error instanceof ApiClientError
        ? matchQuery.error.message
        : 'Unable to load match data. Make sure the backend server and MongoDB are running.';

    return (
      <main className="mx-auto max-w-xl px-4 py-20">
        <Card className="space-y-4 p-8 text-center">
          <AlertCircle className="mx-auto h-10 w-10 text-rose-400" aria-hidden="true" />
          <h1 className="text-xl font-bold text-white">Match Unavailable</h1>
          <p className="text-sm text-slate-400">{message}</p>
          <Button variant="secondary" onClick={() => void matchQuery.refetch()}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Retry
          </Button>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      {/* Live Scoreboard Hero */}
      <Scoreboard
        match={matchState}
        recentBalls={balls}
        wsStatus={wsStatus}
        lastSeq={Math.max(lastSeq, matchState.lastBallSeq)}
      />

      {socketError && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Real-time stream notice: {socketError}. Retrying automatically...</span>
        </div>
      )}

      {/* Main Responsive Grid */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left Main Content (Commentary / Scorecard / Ask AI) */}
        <div className="space-y-4 lg:col-span-8">
          <Card className="p-4 sm:p-6">
            <div
              role="tablist"
              aria-label="Match details tabs"
              className="mb-5 flex gap-1.5 overflow-x-auto rounded-xl border border-slate-800/80 bg-slate-950/70 p-1"
            >
              {(
                [
                  { id: 'commentary', label: 'Ball-by-Ball', icon: Radio },
                  { id: 'stats', label: 'Scorecard', icon: BarChart3 },
                  { id: 'ask', label: 'Ask the Match', icon: Sparkles },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = mainTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setMainTab(tab.id)}
                    className={`inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition-all sm:text-sm ${
                      active
                        ? 'bg-emerald-500/15 text-emerald-300 shadow-sm'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {mainTab === 'commentary' && <CommentaryFeed balls={balls} />}
            {mainTab === 'stats' && <MatchStatsTable match={matchState} />}
            {mainTab === 'ask' && <AskMatchPanel matchId={matchState.matchId} />}
          </Card>
        </div>

        {/* Right Engagement Sidebar (Predictions + Leaderboard / Fan Chat) */}
        <aside className="space-y-6 lg:col-span-4">
          <Card className="p-4 sm:p-5">
            <div
              role="tablist"
              aria-label="Fan engagement tabs"
              className="mb-4 grid grid-cols-2 gap-1.5 rounded-xl border border-slate-800/80 bg-slate-950/70 p-1"
            >
              <button
                role="tab"
                type="button"
                aria-selected={sideTab === 'predict'}
                onClick={() => setSideTab('predict')}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                  sideTab === 'predict'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Target className="h-3.5 w-3.5" aria-hidden="true" />
                Predictions
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={sideTab === 'chat'}
                onClick={() => setSideTab('chat')}
                className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-all ${
                  sideTab === 'chat'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" aria-hidden="true" />
                Fan Chat
              </button>
            </div>

            {sideTab === 'predict' ? (
              <div className="space-y-6">
                <PredictionPanel
                  match={matchState}
                  liveDistribution={livePredUpdate}
                  liveStatus={livePredStatus}
                />
                <div className="border-t border-slate-800/80 pt-5">
                  <div className="mb-3 flex items-center gap-2">
                    <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-white">Live Leaderboard</h3>
                  </div>
                  <LeaderboardPanel entries={leaderboard} currentUserId={user?.id} />
                </div>
              </div>
            ) : (
              <FanChatPanel
                matchId={matchState.matchId}
                messages={chatMessages}
                onMessageSent={handleChatMessage}
              />
            )}
          </Card>
        </aside>
      </div>
    </main>
  );
}
