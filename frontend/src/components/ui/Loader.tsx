import { Loader2 } from 'lucide-react';

export function Loader({ label = 'Loading...' }: { label?: string }) {
  return (
    <div
      className="flex items-center justify-center gap-2.5 py-8 text-sm text-slate-400"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-4 w-4 animate-spin text-emerald-400" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function SkeletonCard({ className = 'h-32' }: { className?: string }) {
  return (
    <div
      className={`animate-pulse rounded-2xl border border-slate-800/70 bg-slate-900/50 ${className}`}
      aria-hidden="true"
    />
  );
}
