import type { ReactNode } from 'react';

type BadgeVariant = 'live' | 'emerald' | 'amber' | 'rose' | 'sky' | 'slate';

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  live: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  emerald: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  amber: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
  rose: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  sky: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  slate: 'border-slate-700/80 bg-slate-800/70 text-slate-300',
};

export function Badge({
  children,
  variant = 'slate',
  pulse = false,
  className = '',
}: {
  children: ReactNode;
  variant?: BadgeVariant;
  pulse?: boolean;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {pulse && (
        <span className="relative flex h-2 w-2" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-current" />
        </span>
      )}
      {children}
    </span>
  );
}
