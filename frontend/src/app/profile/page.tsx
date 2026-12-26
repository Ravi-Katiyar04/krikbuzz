'use client';

import { Award, CheckCircle2, Target, Trophy, User as UserIcon } from 'lucide-react';
import Link from 'next/link';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { useAuth } from '@/lib/auth';

export default function ProfilePage() {
  const { user, logout } = useAuth();

  return (
    <ProtectedRoute>
      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <Card className="p-6 sm:p-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-4">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-400">
                <UserIcon className="h-7 w-7" aria-hidden="true" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-bold text-white">{user?.name}</h1>
                  <Badge variant={user?.role === 'admin' ? 'amber' : 'emerald'}>{user?.role}</Badge>
                </div>
                <p className="text-sm text-slate-400">
                  @{user?.handle} · {user?.email}
                </p>
              </div>
            </div>
            <Button variant="secondary" size="sm" onClick={logout}>
              Logout
            </Button>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
                Total Points
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-white">
                {user?.stats.points ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                <Target className="h-4 w-4 text-sky-400" aria-hidden="true" />
                Predictions
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-white">
                {user?.stats.totalPredictions ?? 0}
              </p>
            </div>
            <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-slate-400">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                Exact Hits
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-white">
                {user?.stats.correctPredictions ?? 0}
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/matches/demo">
              <Button>
                <Award className="h-4 w-4" aria-hidden="true" />
                Go to Live Match Centre
              </Button>
            </Link>
            {user?.role === 'admin' && (
              <Link href="/admin">
                <Button variant="secondary">Open Admin Console</Button>
              </Link>
            )}
          </div>
        </Card>
      </main>
    </ProtectedRoute>
  );
}
