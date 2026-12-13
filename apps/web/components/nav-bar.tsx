'use client';

import * as React from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  FiBookOpen,
  FiCpu,
  FiMenu,
  FiMoon,
  FiPlayCircle,
  FiShield,
  FiSliders,
  FiSun,
  FiTerminal,
  FiX,
} from 'react-icons/fi';
import { useTheme } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: FiBookOpen },
  { href: '/guides/quickstart', label: 'Quickstart', icon: FiPlayCircle },
  { href: '/guides/cli', label: 'CLI', icon: FiTerminal },
  { href: '/guides/plugins', label: 'Plugins', icon: FiCpu },
  { href: '/guides/safety', label: 'Safety', icon: FiShield },
  { href: '/guides/configuration', label: 'Config', icon: FiSliders },
];

export function NavBar() {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const [mobileOpen, setMobileOpen] = React.useState(false);

  React.useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  return (
    <header className="sticky top-3 z-30 mx-auto w-full max-w-5xl px-3 sm:px-6">
      <div className="flex h-14 items-center justify-between gap-3 rounded-2xl border border-black/10 bg-white/70 px-3 shadow-lg shadow-black/5 ring-1 ring-inset ring-white/50 backdrop-blur-xl backdrop-saturate-150 dark:border-white/15 dark:bg-zinc-900/65 dark:shadow-black/30 dark:ring-white/10 sm:px-4">
        <Link
          href="/"
          aria-label="Code Cleanup Guides Home"
          className="flex shrink-0 items-center gap-2 rounded-md py-1"
        >
          <Image
            src="/code-cleanup-logo-a-icon.svg"
            alt="Code Cleanup"
            width={32}
            height={32}
            unoptimized
            priority
            className="h-7 w-7 sm:h-8 sm:w-8"
          />
          <span className="text-sm font-semibold tracking-tight sm:text-base">Code Cleanup</span>
        </Link>

        <nav
          aria-label="Main navigation"
          className="hidden items-center justify-center gap-1 rounded-xl border border-black/5 bg-black/[0.03] p-1 dark:border-white/10 dark:bg-white/[0.04] md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium transition-all',
                  active
                    ? 'bg-white/90 text-foreground shadow-sm dark:bg-white/15 dark:text-white'
                    : 'text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10',
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-xl hover:bg-black/5 dark:hover:bg-white/10"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {theme === 'dark' ? (
              <FiSun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <FiMoon className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="rounded-xl hover:bg-black/5 dark:hover:bg-white/10 md:hidden"
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? (
              <FiX className="h-5 w-5" aria-hidden="true" />
            ) : (
              <FiMenu className="h-5 w-5" aria-hidden="true" />
            )}
          </Button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          id="mobile-nav"
          aria-label="Mobile navigation"
          className="mt-2 rounded-2xl border border-black/10 bg-white/85 p-2 shadow-lg shadow-black/5 ring-1 ring-inset ring-white/50 backdrop-blur-xl backdrop-saturate-150 dark:border-white/15 dark:bg-zinc-900/85 dark:shadow-black/30 dark:ring-white/10 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={cn(
                    'flex min-h-[44px] items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                    active
                      ? 'bg-black/10 text-foreground dark:bg-white/15 dark:text-white'
                      : 'text-muted-foreground hover:bg-black/5 hover:text-foreground dark:hover:bg-white/10',
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
