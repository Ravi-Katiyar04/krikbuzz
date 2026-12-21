import HealthStatus from '@/components/HealthStatus';

const stackItems = [
  { name: 'Frontend', detail: 'Next.js · TypeScript · Tailwind CSS' },
  { name: 'Backend', detail: 'Node.js · Express · TypeScript' },
  { name: 'Database', detail: 'MongoDB · Mongoose' },
  { name: 'Real-time', detail: 'Socket.IO' },
];

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <div className="space-y-8 rounded-2xl border border-slate-800 bg-slate-900/60 p-8 shadow-2xl sm:p-12">
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            Phase 1 · Project Foundation
          </p>
          <h1 className="text-4xl font-bold tracking-tight text-white sm:text-5xl">
            Krikbuzz Live
          </h1>
          <p className="max-w-2xl text-base text-slate-300 sm:text-lg">
            Clean full-stack starter architecture initialized with separate frontend and backend
            applications, environment configuration, linting, formatting, and a live API health
            check.
          </p>
        </div>

        <HealthStatus />

        <div className="grid gap-4 sm:grid-cols-2">
          {stackItems.map((item) => (
            <div key={item.name} className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
              <h2 className="text-sm font-semibold text-white">{item.name}</h2>
              <p className="mt-1 text-sm text-slate-400">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}
