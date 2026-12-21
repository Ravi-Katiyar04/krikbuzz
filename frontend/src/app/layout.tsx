import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Krikbuzz Live',
  description: 'Real-time cricket platform — Phase 1 project foundation.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
