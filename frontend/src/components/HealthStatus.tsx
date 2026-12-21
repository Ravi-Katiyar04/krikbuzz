'use client';

import { useEffect, useState } from 'react';
import { config } from '@/lib/config';

type HealthState = 'checking' | 'ok' | 'offline';

export default function HealthStatus() {
  const [status, setStatus] = useState<HealthState>('checking');

  useEffect(() => {
    const controller = new AbortController();

    fetch(`${config.apiUrl}/api/health`, { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) {
          setStatus('offline');
          return;
        }
        const data = (await res.json()) as { status?: string };
        setStatus(data.status === 'ok' ? 'ok' : 'offline');
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setStatus('offline');
        }
      });

    return () => controller.abort();
  }, []);

  const badgeStyle =
    status === 'ok'
      ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
      : status === 'checking'
        ? 'border-amber-500/30 bg-amber-500/10 text-amber-300'
        : 'border-rose-500/30 bg-rose-500/10 text-rose-300';

  const dotStyle =
    status === 'ok' ? 'bg-emerald-400' : status === 'checking' ? 'bg-amber-400' : 'bg-rose-400';

  const label =
    status === 'ok'
      ? 'Backend API Online (GET /api/health → ok)'
      : status === 'checking'
        ? 'Checking backend API health...'
        : 'Backend API Offline';

  return (
    <div
      className={`inline-flex items-center gap-2.5 rounded-full border px-4 py-1.5 text-sm font-medium ${badgeStyle}`}
      role="status"
      aria-live="polite"
    >
      <span className={`h-2 w-2 rounded-full ${dotStyle}`} aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
