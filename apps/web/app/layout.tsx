import type { Metadata, Viewport } from 'next';
import './globals.css';
import { NavBar } from '@/components/nav-bar';
import { Providers } from '@/components/providers';

export const metadata: Metadata = {
  title: 'Code Cleanup — Usage Guides & Documentation',
  description:
    'Complete usage guides for Code Cleanup: quickstart, CLI scripts, nine multi-agent plugin packs, safety rules, triage buckets, and configuration.',
  icons: {
    icon: '/code-cleanup-logo-a-icon.svg',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-screen overflow-x-hidden bg-background font-sans text-foreground">
        <Providers>
          <NavBar />
          <main className="mx-auto w-full max-w-7xl px-3 py-4 sm:px-6 sm:py-6">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
