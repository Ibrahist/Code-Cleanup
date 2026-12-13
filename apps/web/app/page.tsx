import Link from 'next/link';
import {
  FiArrowRight,
  FiArrowUpRight,
  FiCheckCircle,
  FiCpu,
  FiPlayCircle,
  FiShield,
  FiSliders,
  FiTerminal,
} from 'react-icons/fi';
import { HomeShowcase, QuickCopyCommand } from '@/components/home-showcase';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { HARD_RULES, PLUGIN_PACKS, WORKFLOW_STEPS } from '@/lib/guide-content';

const KEY_STATS = [
  { value: '0', label: 'Runtime Deps', detail: 'Bundled standalone engine' },
  { value: '10', label: 'Static Tools', detail: 'JS/TS, Python, Go, Rust' },
  { value: '9', label: 'AI Plugin Packs', detail: 'Synced from one SKILL.md' },
  { value: '100%', label: 'Auto-Reverted', detail: 'On test or build failure' },
];

const TRIAGE_COLUMNS = [
  {
    bucket: 'SAFE',
    variant: 'safe' as const,
    title: 'Deterministic Auto-Fixes',
    desc: 'Prettier, gofmt, cargo fmt, safe Ruff & ESLint rules applied selectively by exact fix range.',
  },
  {
    bucket: 'REVIEW',
    variant: 'review' as const,
    title: 'Human Diff Decisions',
    desc: 'Knip v5 unused files/exports/devDeps, Depcheck, and jscpd duplication — blocked if baseline fails.',
  },
  {
    bucket: 'REPORT ONLY',
    variant: 'report' as const,
    title: 'Architecture & Guarded Paths',
    desc: 'Type errors, circular imports, complexity hotspots, dynamic-usage code, and gitignored files.',
  },
];

export default function HomeGuidePage() {
  return (
    <div className="relative mx-auto max-w-5xl space-y-20 pb-16 pt-4 sm:space-y-24 sm:pt-8">
      {/* Band 1: Centered Editorial Hero + Interactive Centerpiece */}
      <section className="relative space-y-10">
        {/* Subtle ambient terracotta spotlight */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-12 left-1/2 -z-10 h-64 w-full max-w-2xl -translate-x-1/2 rounded-full bg-primary/15 blur-3xl dark:bg-primary/20"
        />

        <div className="mx-auto max-w-3xl space-y-6 text-center">
          <div className="inline-flex flex-wrap items-center justify-center gap-2 rounded-full border border-black/10 bg-card/80 px-3.5 py-1.5 font-mono text-xs text-muted-foreground shadow-sm backdrop-blur dark:border-white/15">
            <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
            <span className="font-semibold text-foreground">Code Cleanup v0.1.0</span>
            <span aria-hidden="true">·</span>
            <span>Usage Guides</span>
            <span aria-hidden="true">·</span>
            <span>Node &ge;22</span>
          </div>

          <h1 className="text-4xl font-semibold tracking-[-0.035em] text-foreground sm:text-5xl lg:text-[3.75rem] lg:leading-[1.06]">
            Clean messy codebases{' '}
            <span className="text-primary">without breaking a single test.</span>
          </h1>

          <p className="mx-auto max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            One deterministic engine shared across CLI scripts and nine AI coding tool plugins. Real
            linters find issues, approved fixes apply selectively on a fresh{' '}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground sm:text-sm">
              cleanup/&lt;date&gt;
            </code>{' '}
            branch, and regressions revert automatically.
          </p>

          <div className="flex flex-col items-center justify-center gap-3 pt-1 sm:flex-row">
            <Link href="/guides/quickstart" className="w-full sm:w-auto">
              <Button size="lg" type="button" className="h-11 w-full rounded-full px-6 sm:w-auto">
                <FiPlayCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                Start Quickstart Guide
                <FiArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link href="/guides/plugins" className="w-full sm:w-auto">
              <Button
                variant="outline"
                size="lg"
                type="button"
                className="h-11 w-full rounded-full bg-card/80 px-6 sm:w-auto"
              >
                <FiCpu className="mr-2 h-4 w-4" aria-hidden="true" />
                Install in Your AI Tool
              </Button>
            </Link>
          </div>
        </div>

        {/* Interactive 3-Tab Studio Preview */}
        <HomeShowcase />
      </section>

      {/* Band 2: Typographic Architectural Metrics Strip */}
      <section aria-label="Key capabilities" className="border-y border-border/80 py-8">
        <div className="grid grid-cols-2 gap-6 sm:grid-cols-4 sm:gap-4">
          {KEY_STATS.map((stat) => (
            <div key={stat.label} className="space-y-1 text-center sm:text-left">
              <div className="font-mono text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
                {stat.value}
              </div>
              <div className="text-sm font-medium text-foreground">{stat.label}</div>
              <div className="text-xs text-muted-foreground">{stat.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Band 3: Asymmetric Bento Documentation Hub */}
      <section className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="font-mono text-xs uppercase tracking-widest text-primary">
              Documentation
            </div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Explore the Usage Guides
            </h2>
          </div>
          <p className="max-w-md text-sm text-muted-foreground">
            Everything you need to run standalone audits, wire up your AI coding agent, and tune
            project rules.
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Featured Bento 1: Quickstart (7 cols) */}
          <Link
            href="/guides/quickstart"
            className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border bg-card p-6 transition-all hover:border-primary/60 hover:shadow-lg sm:p-7 lg:col-span-7"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-primary/10 blur-2xl transition-opacity group-hover:opacity-100"
            />
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-primary">
                  01 · Start Here
                </span>
                <FiArrowUpRight
                  className="h-5 w-5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-xl font-semibold tracking-tight">Quickstart in 3 Minutes</h3>
              <p className="max-w-lg text-sm leading-relaxed text-muted-foreground">
                Verify Node 22+, copy the zero-dependency skill into any project, run a read-only
                audit, and apply verified fixes on a clean branch.
              </p>
            </div>

            <div className="mt-6 grid gap-2 sm:grid-cols-3">
              {['1. Detect Stack', '2. Dry-Run Audit', '3. Verified Apply'].map((step) => (
                <div
                  key={step}
                  className="rounded-lg border bg-background/80 px-3 py-2 font-mono text-xs font-medium text-foreground"
                >
                  {step}
                </div>
              ))}
            </div>
          </Link>

          {/* Featured Bento 2: 9 Agent Plugins (5 cols) */}
          <Link
            href="/guides/plugins"
            className="group flex flex-col justify-between rounded-2xl border bg-card p-6 transition-all hover:border-primary/60 hover:shadow-lg sm:p-7 lg:col-span-5"
          >
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs uppercase tracking-wider text-primary">
                  02 · AI Tools
                </span>
                <FiArrowUpRight
                  className="h-5 w-5 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-xl font-semibold tracking-tight">9 Multi-Agent Plugins</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Pre-packaged packs with bundled scanner scripts and verified manifests.
              </p>
            </div>

            <div className="mt-5 flex flex-wrap gap-1.5">
              {PLUGIN_PACKS.map((pack) => (
                <span
                  key={pack.tool}
                  className="rounded-md border bg-background px-2 py-1 font-mono text-[11px] text-muted-foreground transition-colors group-hover:border-primary/30 group-hover:text-foreground"
                >
                  {pack.tool}
                </span>
              ))}
            </div>
          </Link>

          {/* Bottom Bento Row: 3 equal 4-col cards */}
          <Link
            href="/guides/cli"
            className="group flex flex-col justify-between rounded-2xl border bg-card p-6 transition-all hover:border-primary/60 hover:shadow-lg lg:col-span-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <FiTerminal className="h-5 w-5 text-primary" aria-hidden="true" />
                <FiArrowUpRight
                  className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-lg font-semibold tracking-tight">CLI &amp; Scripts</h3>
              <p className="text-sm text-muted-foreground">
                Every flag for <code>detect-stack</code>, <code>check-clean-tree</code>, and{' '}
                <code>run-scan</code>, including JSON output and inline overrides.
              </p>
            </div>
            <div className="mt-5 rounded-lg border bg-background px-3 py-2 font-mono text-[11px] text-muted-foreground">
              --dry-run · --apply-safe · --json
            </div>
          </Link>

          <Link
            href="/guides/safety"
            className="group flex flex-col justify-between rounded-2xl border bg-card p-6 transition-all hover:border-primary/60 hover:shadow-lg lg:col-span-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <FiShield className="h-5 w-5 text-primary" aria-hidden="true" />
                <FiArrowUpRight
                  className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-lg font-semibold tracking-tight">Safety &amp; Tool Matrix</h3>
              <p className="text-sm text-muted-foreground">
                Triage buckets, selective fix isolation, <code>git check-ignore</code> protection,
                and crash-aware health scores.
              </p>
            </div>
            <div className="mt-5 flex items-center gap-1.5">
              <Badge variant="safe" className="font-mono text-[10px]">
                SAFE
              </Badge>
              <Badge variant="review" className="font-mono text-[10px]">
                REVIEW
              </Badge>
              <Badge variant="report" className="font-mono text-[10px]">
                REPORT
              </Badge>
            </div>
          </Link>

          <Link
            href="/guides/configuration"
            className="group flex flex-col justify-between rounded-2xl border bg-card p-6 transition-all hover:border-primary/60 hover:shadow-lg lg:col-span-4"
          >
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <FiSliders className="h-5 w-5 text-primary" aria-hidden="true" />
                <FiArrowUpRight
                  className="h-4 w-4 text-muted-foreground transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                  aria-hidden="true"
                />
              </div>
              <h3 className="text-lg font-semibold tracking-tight">Config &amp; Security</h3>
              <p className="text-sm text-muted-foreground">
                <code>.cleanup.json</code> thresholds, <code>ruleOverrides</code>, child-process env
                isolation, Docker sandbox, and CI/CD.
              </p>
            </div>
            <div className="mt-5 rounded-lg border bg-background px-3 py-2 font-mono text-[11px] text-muted-foreground">
              .cleanup.json · --network none
            </div>
          </Link>
        </div>
      </section>

      {/* Band 4: Split Editorial Timeline (6-Step Pipeline) */}
      <section id="how-it-works" className="grid gap-8 scroll-mt-20 lg:grid-cols-12 lg:gap-12">
        <div className="space-y-4 lg:col-span-4">
          <div className="lg:sticky lg:top-24 lg:space-y-4">
            <div className="font-mono text-xs uppercase tracking-widest text-primary">Workflow</div>
            <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              How Code Cleanup Works (6-Step Pipeline)
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Whether invoked by an AI coding assistant or directly from your terminal, every run
              follows the exact same six deterministic stages.
            </p>
            <div className="pt-1">
              <Link
                href="/guides/quickstart"
                className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-primary hover:underline"
              >
                Read step-by-step walkthrough
                <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        <ol className="relative space-y-6 before:absolute before:bottom-3 before:left-[15px] before:top-3 before:w-px before:bg-border lg:col-span-8">
          {WORKFLOW_STEPS.map((item) => (
            <li key={item.step} className="relative pl-11">
              <span
                aria-hidden="true"
                className="absolute left-0 top-0.5 flex h-8 w-8 items-center justify-center rounded-full border border-primary/40 bg-card font-mono text-xs font-semibold text-primary shadow-sm"
              >
                {item.num}
              </span>
              <div className="rounded-xl border bg-card/80 p-4 sm:p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-base font-semibold tracking-tight">{item.step}</h3>
                  <code className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground">
                    {item.fn}
                  </code>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Band 5: Triage Flow + Safety Manifesto Ledger */}
      <section id="hard-rules" className="space-y-8 scroll-mt-20">
        <div className="grid gap-4 md:grid-cols-3">
          {TRIAGE_COLUMNS.map((col) => (
            <div key={col.bucket} className="rounded-2xl border bg-card p-5">
              <Badge variant={col.variant} className="font-mono">
                {col.bucket}
              </Badge>
              <h3 className="mt-3 text-base font-semibold tracking-tight">{col.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{col.desc}</p>
            </div>
          ))}
        </div>

        <div className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-muted/40 px-5 py-4 sm:px-6">
            <div>
              <div className="font-mono text-xs uppercase tracking-widest text-primary">
                Guardrails
              </div>
              <h2 className="mt-0.5 text-xl font-semibold tracking-tight sm:text-2xl">
                Non-Negotiable Safety Rules
              </h2>
            </div>
            <Link
              href="/guides/safety"
              className="inline-flex items-center gap-1.5 font-mono text-xs font-medium text-primary hover:underline"
            >
              Full Tool Matrix &amp; Scoring
              <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>

          <div className="grid divide-y divide-border md:grid-cols-2 md:divide-x md:divide-y-0">
            <div className="divide-y divide-border">
              {HARD_RULES.slice(0, 4).map((rule, idx) => (
                <div key={idx} className="flex items-start gap-3.5 p-4 sm:p-5">
                  <span className="mt-0.5 font-mono text-xs font-semibold text-primary">
                    0{idx + 1}
                  </span>
                  <p className="text-sm leading-relaxed text-foreground/90">{rule}</p>
                </div>
              ))}
            </div>
            <div className="divide-y divide-border">
              {HARD_RULES.slice(4).map((rule, idx) => (
                <div key={idx + 4} className="flex items-start gap-3.5 p-4 sm:p-5">
                  <span className="mt-0.5 font-mono text-xs font-semibold text-primary">
                    0{idx + 5}
                  </span>
                  <p className="text-sm leading-relaxed text-foreground/90">{rule}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Band 6: Closing Callout Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-primary/25 bg-card p-6 text-center sm:p-10">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 -bottom-20 mx-auto h-48 max-w-xl rounded-full bg-primary/15 blur-3xl"
        />
        <div className="relative mx-auto max-w-2xl space-y-5">
          <div className="inline-flex items-center gap-1.5 font-mono text-xs uppercase tracking-widest text-primary">
            <FiCheckCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Zero Edits in Dry-Run Mode
          </div>
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            Run your first read-only audit right now.
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Start with a dry-run report to inspect every finding and diff before touching a single
            line of code.
          </p>

          <QuickCopyCommand command="node scripts/run-scan.mjs --project . --dry-run" />

          <div className="flex flex-col items-center justify-center gap-2.5 pt-2 sm:flex-row">
            <Link href="/guides/quickstart" className="w-full sm:w-auto">
              <Button size="lg" type="button" className="w-full rounded-full sm:w-auto">
                Open Quickstart Guide
                <FiArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Button>
            </Link>
            <Link href="/guides/configuration" className="w-full sm:w-auto">
              <Button
                variant="outline"
                size="lg"
                type="button"
                className="w-full rounded-full sm:w-auto"
              >
                Configure .cleanup.json
              </Button>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
