import type { ReactNode } from 'react';

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <section
      className={`rounded-2xl border border-slate-800/80 bg-slate-900/75 shadow-xl shadow-black/20 backdrop-blur-sm ${className}`}
    >
      {children}
    </section>
  );
}
