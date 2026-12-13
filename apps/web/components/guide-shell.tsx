import Link from 'next/link';
import { FiArrowLeft, FiArrowRight, FiBookOpen } from 'react-icons/fi';
import { GUIDE_NAV_ITEMS } from '@/lib/guide-content';

interface GuideShellProps {
  currentPath: string;
  eyebrow: string;
  title: string;
  description: string;
  children: React.ReactNode;
}

export function GuideShell({
  currentPath,
  eyebrow,
  title,
  description,
  children,
}: GuideShellProps) {
  const currentIdx = GUIDE_NAV_ITEMS.findIndex((item) => item.href === currentPath);
  const prevItem = currentIdx > 0 ? GUIDE_NAV_ITEMS[currentIdx - 1] : null;
  const nextItem =
    currentIdx >= 0 && currentIdx < GUIDE_NAV_ITEMS.length - 1
      ? GUIDE_NAV_ITEMS[currentIdx + 1]
      : null;

  return (
    <div className="mx-auto max-w-5xl space-y-10 pb-12 sm:space-y-12">
      <header className="space-y-4 rounded-lg border bg-card/90 p-5 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 font-mono text-xs text-muted-foreground">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 transition-colors hover:text-foreground"
          >
            <FiBookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Guides</span>
          </Link>
          <span aria-hidden="true">/</span>
          <span className="uppercase tracking-widest text-primary">{eyebrow}</span>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl lg:text-4xl">{title}</h1>
        <p className="max-w-3xl text-sm leading-relaxed text-muted-foreground sm:text-base">
          {description}
        </p>

        <nav
          aria-label="All guides"
          className="flex flex-wrap gap-2 border-t pt-4 font-mono text-xs"
        >
          {GUIDE_NAV_ITEMS.map((item) => {
            const active = item.href === currentPath;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={
                  active
                    ? 'rounded border border-primary bg-primary/10 px-3 py-1.5 font-medium text-foreground'
                    : 'rounded border bg-background px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground'
                }
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <div className="space-y-10">{children}</div>

      <nav aria-label="Guide pagination" className="grid gap-3 border-t pt-6 sm:grid-cols-2">
        {prevItem ? (
          <Link
            href={prevItem.href}
            className="group flex flex-col gap-1 rounded-lg border bg-card p-4 transition-colors hover:border-primary/60"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
              <FiArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              Previous Guide
            </span>
            <span className="font-medium group-hover:text-primary">{prevItem.label}</span>
            <span className="text-xs text-muted-foreground">{prevItem.description}</span>
          </Link>
        ) : (
          <div />
        )}

        {nextItem ? (
          <Link
            href={nextItem.href}
            className="group flex flex-col gap-1 rounded-lg border bg-card p-4 text-left transition-colors hover:border-primary/60 sm:items-end sm:text-right"
          >
            <span className="inline-flex items-center gap-1.5 font-mono text-xs text-muted-foreground">
              Next Guide
              <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span className="font-medium group-hover:text-primary">{nextItem.label}</span>
            <span className="text-xs text-muted-foreground">{nextItem.description}</span>
          </Link>
        ) : (
          <div />
        )}
      </nav>
    </div>
  );
}
