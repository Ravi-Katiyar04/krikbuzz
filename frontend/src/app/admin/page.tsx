'use client';

import { Play, RotateCcw, ShieldCheck, Square } from 'lucide-react';
import { useState } from 'react';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import type { SimulateResponse } from '@/lib/types';

export default function AdminPage() {
  const { token } = useAuth();
  const [matchId, setMatchId] = useState('demo');
  const [intervalMs, setIntervalMs] = useState(3000);
  const [result, setResult] = useState<SimulateResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const runAction = async (action: 'start' | 'stop' | 'restart') => {
    if (!token) return;
    setError(null);
    setBusyAction(action);
    try {
      const response = await api.simulateMatch(
        matchId.trim(),
        action === 'stop' ? { action } : { action, intervalMs },
        token
      );
      setResult(response);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : 'Simulation command failed.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ProtectedRoute requiredRole="admin">
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Card className="space-y-6 p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <ShieldCheck className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-white">Simulator Control Console</h1>
              <p className="text-sm text-slate-400">
                Admin-only controls enforced server-side via JWT &amp; RBAC.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="sim-match"
                className="mb-1.5 block text-sm font-medium text-slate-200"
              >
                Match ID
              </label>
              <input
                id="sim-match"
                value={matchId}
                onChange={(e) => setMatchId(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
            <div>
              <label
                htmlFor="sim-interval"
                className="mb-1.5 block text-sm font-medium text-slate-200"
              >
                Ball Interval (ms)
              </label>
              <input
                id="sim-interval"
                type="number"
                min={500}
                max={60000}
                step={500}
                value={intervalMs}
                onChange={(e) => setIntervalMs(Number(e.target.value))}
                className="w-full rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2 text-sm tabular-nums text-white focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button onClick={() => runAction('start')} disabled={busyAction !== null}>
              <Play className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'start' ? 'Starting...' : 'Start Simulator'}
            </Button>
            <Button
              variant="danger"
              onClick={() => runAction('stop')}
              disabled={busyAction !== null}
            >
              <Square className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'stop' ? 'Stopping...' : 'Stop Simulator'}
            </Button>
            <Button
              variant="secondary"
              onClick={() => runAction('restart')}
              disabled={busyAction !== null}
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'restart' ? 'Restarting...' : 'Restart Cycle'}
            </Button>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-sm text-rose-200"
            >
              {error}
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={result.isRunning ? 'emerald' : 'slate'}>
                  {result.isRunning ? 'Running' : 'Stopped'}
                </Badge>
                <span className="font-mono text-xs text-slate-400">
                  match={result.matchId} · seq={result.lastBallSeq} · interval={result.intervalMs}ms
                </span>
              </div>
              <p className="mt-2 tabular-nums text-slate-300">
                Score: {result.score.home.runs}/{result.score.home.wickets} (
                {result.score.home.overs})
                {result.currentInnings === 2
                  ? ` vs ${result.score.away.runs}/${result.score.away.wickets} (${result.score.away.overs})`
                  : ''}
              </p>
            </div>
          )}
        </Card>
      </main>
    </ProtectedRoute>
  );
}
