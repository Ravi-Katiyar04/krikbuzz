import type { Metadata } from 'next';
import { Navbar } from '@/components/layout/Navbar';
import { Providers } from '@/components/Providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krikbuzz Live — Real-Time Cricket Broadcast, Predictions & AI',
  description:
    'Live ball-by-ball cricket scoreboard, instant WebSocket commentary, over predictions, fan chat, and grounded Gemini AI match insights.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col text-slate-100 antialiased">
        <Providers>
          <Navbar />
          <div className="flex-1">{children}</div>
          <footer className="mt-12 border-t border-slate-800/70 bg-slate-950/60 py-6 text-center text-xs text-slate-500">
            <div className="mx-auto max-w-7xl px-4">
              Krikbuzz Live · Real-Time Cricket Scoreboard, Predictions &amp; Grounded AI
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
