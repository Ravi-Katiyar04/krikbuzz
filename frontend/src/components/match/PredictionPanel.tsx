'use client';

import { AlertCircle, CheckCircle2, Lock, Target } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { getNextPredictableOver } from '@/lib/matchHelpers';
import type { PredictionStatusPayload, PredictionUpdatePayload } from '@/lib/socket';
import type { Match, Prediction, PredictionBucket } from '@/lib/types';

const BUCKETS: { value: PredictionBucket; label: string; hint: string }[] = [
  { value: '0-5', label: '0–5', hint: 'Quiet over' },
  { value: '6-10', label: '6–10', hint: 'Balanced' },
  { value: '11+', label: '11+', hint: 'Big over' },
];

export function PredictionPanel({
  match,
  liveDistribution,
  liveStatus,
}: {
  match: Match;
  liveDistribution: PredictionUpdatePayload | null;
  liveStatus: PredictionStatusPayload | null;
}) {
  const { user, token, isAuthenticated } = useAuth();
  const targetOver = getNextPredictableOver(match);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket>('6-10');
  const [submittedByOver, setSubmittedByOver] = useState<Record<string, Prediction>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const overKey = `${match.currentInnings}:${targetOver}`;
  const submitted = submittedByOver[overKey] ?? null;

  const isLocked =
    liveStatus?.innings === match.currentInnings &&
    liveStatus?.over === targetOver &&
    liveStatus.status === 'locked';

  const isScored =
    liveStatus?.innings === match.currentInnings &&
    liveStatus?.over === targetOver &&
    liveStatus.status === 'scored';

  const handleSubmit = async () => {
    if (!token) return;
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const res = await api.submitPrediction(
        match.matchId,
        {
          innings: match.currentInnings,
          over: targetOver,
          bucket: selectedBucket,
        },
        token
      );
      setSubmittedByOver((prev) => ({ ...prev, [overKey]: res.data }));
      setSuccessMsg(`Prediction locked in: ${selectedBucket} runs in over ${targetOver}.`);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not submit your prediction. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const totalVotes =
    liveDistribution?.innings === match.currentInnings && liveDistribution?.over === targetOver
      ? liveDistribution.totalPredictions
      : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h3 className="text-sm font-bold text-white">Predict Over {targetOver}</h3>
        </div>
        <Badge variant={isScored ? 'emerald' : isLocked ? 'amber' : 'sky'}>
          {isScored ? 'Scored' : isLocked ? 'Locked' : `Inn ${match.currentInnings}`}
        </Badge>
      </div>

      <p className="text-xs text-slate-400">
        Exact bucket: <strong className="text-emerald-300">10 pts</strong> · Adjacent:{' '}
        <strong className="text-sky-300">3 pts</strong> · Miss: 0 pts
      </p>

      {/* Bucket Selection */}
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Runs prediction bucket">
        {BUCKETS.map((bucket) => {
          const active = (submitted?.bucket ?? selectedBucket) === bucket.value;
          const count =
            liveDistribution?.innings === match.currentInnings &&
            liveDistribution?.over === targetOver
              ? liveDistribution.bucketCounts[bucket.value]
              : 0;
          const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;

          return (
            <button
              key={bucket.value}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={Boolean(submitted) || isLocked || isScored || match.status !== 'live'}
              onClick={() => setSelectedBucket(bucket.value)}
              className={`relative cursor-pointer overflow-hidden rounded-xl border p-3 text-center transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 disabled:cursor-not-allowed ${
                active
                  ? 'border-emerald-500 bg-emerald-500/15 text-white shadow-sm shadow-emerald-500/20'
                  : 'border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600'
              }`}
            >
              <span className="block text-base font-extrabold tabular-nums">{bucket.label}</span>
              <span className="block text-[10px] text-slate-400">{bucket.hint}</span>
              {totalVotes > 0 && (
                <>
                  <span className="mt-1.5 block text-[10px] font-semibold tabular-nums text-emerald-300">
                    {pct}%
                  </span>
                  <span
                    className="absolute bottom-0 left-0 h-0.5 bg-emerald-400/70 transition-all"
                    style={{ width: `${pct}%` }}
                    aria-hidden="true"
                  />
                </>
              )}
            </button>
          );
        })}
      </div>

      {/* Status Messages */}
      {isScored && liveStatus && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Over {liveStatus.over} complete: <strong>{liveStatus.actualRuns} runs</strong> (bucket{' '}
            <strong>{liveStatus.actualBucket}</strong>). Leaderboard updated!
          </span>
        </div>
      )}

      {isLocked && !isScored && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Over {targetOver} has started — predictions are locked.</span>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {successMsg && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Action Area */}
      {!isAuthenticated ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-center text-xs text-slate-400">
          <Link href="/login" className="font-semibold text-emerald-400 hover:text-emerald-300">
            Sign in as a fan
          </Link>{' '}
          to lock your prediction for over {targetOver}.
        </div>
      ) : user?.role !== 'fan' ? (
        <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3 text-center text-xs text-amber-200">
          Admin accounts cannot submit fan predictions.
        </div>
      ) : submitted ? (
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-center text-xs text-slate-300">
          Your pick for over {targetOver}:{' '}
          <strong className="text-emerald-300">{submitted.bucket} runs</strong>
        </div>
      ) : (
        <Button
          onClick={handleSubmit}
          disabled={submitting || isLocked || isScored || match.status !== 'live'}
          className="w-full"
        >
          {submitting
            ? 'Submitting...'
            : match.status !== 'live'
              ? 'Match Not Live'
              : `Predict ${selectedBucket} Runs`}
        </Button>
      )}
    </div>
  );
}
