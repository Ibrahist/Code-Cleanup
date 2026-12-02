import type { Metadata } from 'next';
import './globals.css';
import { NavBar } from '@/components/nav-bar';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: 'Code Cleanup — Safe Static Audit & Cleanup Dashboard',
  description:
    'Audit and safely clean up messy code with deterministic linters, dead-code detectors, diff approval, and test verification.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen bg-background font-sans text-foreground">
        <Providers>
          <NavBar />
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
