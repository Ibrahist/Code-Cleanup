import Link from 'next/link';
import {
  FiArrowRight,
  FiBookOpen,
  FiCheckCircle,
  FiCpu,
  FiGitBranch,
  FiPlayCircle,
  FiShield,
  FiSliders,
  FiTerminal,
} from 'react-icons/fi';
import { HiOutlineCpuChip, HiOutlineShieldExclamation } from 'react-icons/hi2';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { HARD_RULES, PLUGIN_PACKS, WORKFLOW_STEPS } from '@/lib/guide-content';

const GUIDE_CARDS = [
  {
    href: '/guides/quickstart',
    title: 'Quickstart',
    eyebrow: '01 · Start Here',
    icon: FiPlayCircle,
    summary:
      'Prerequisites (Node 22+), installing the standalone skill in any project, running your first read-only audit, and applying verified fixes.',
  },
  {
    href: '/guides/cli',
    title: 'CLI & Bundled Scripts',
    eyebrow: '02 · Commands',
    icon: FiTerminal,
    summary:
      'Full flag reference for detect-stack.mjs, check-clean-tree.mjs, and run-scan.mjs — including --dry-run, --apply-safe, --allow-unverified, and --config-json.',
  },
  {
    href: '/guides/plugins',
    title: '9 Multi-Agent Plugins',
    eyebrow: '03 · AI Tools',
    icon: FiCpu,
    summary:
      'Install and invoke Code Cleanup in Claude Code, OpenAI Codex, Cursor, Google Antigravity, Devin, Hermes, Kimi, Muse, and OpenCode.',
  },
  {
    href: '/guides/safety',
    title: 'Safety Rules & Tools',
    eyebrow: '04 · Guardrails',
    icon: FiShield,
    summary:
      'How SAFE / REVIEW / REPORT_ONLY triage works, protected paths via git check-ignore, selective ESLint/Ruff isolation, and health scoring.',
  },
  {
    href: '/guides/configuration',
    title: 'Configuration & Security',
    eyebrow: '05 · Reference',
    icon: FiSliders,
    summary:
      'Customize .cleanup.json thresholds, rule overrides, child-process secret isolation, Docker sandbox mode, env vars, and CI/CD.',
  },
];

export default function HomeGuidePage() {
  return (
    <div className="mx-auto max-w-5xl space-y-10 pb-12 sm:space-y-14">
      {/* Terminal-First Documentation Hero */}
      <section className="rounded-lg border bg-card/90 p-5 sm:p-8 lg:p-10">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                v0.1.0 · Docs
              </span>
              <span>Node &ge;22</span>
              <span aria-hidden="true">/</span>
              <span>0 Runtime Deps</span>
              <span aria-hidden="true">/</span>
              <span>9 Agent Packs</span>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl lg:leading-[1.08]">
              How to audit, triage, and clean code safely.
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Code Cleanup pairs deterministic static tools (ESLint, Prettier, TypeScript, Knip,
              Depcheck, Madge, jscpd, Ruff, Go, and Rust) with strict git and test guardrails. Every
              edit is diff-previewed, applied selectively on a fresh{' '}
              <code>cleanup/&lt;date&gt;</code> branch, verified against your tests and build, and
              reverted automatically on regression.
            </p>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Link href="/guides/quickstart" className="w-full sm:w-auto">
                <Button size="lg" type="button" className="w-full sm:w-auto">
                  <FiPlayCircle className="mr-2 h-4 w-4" aria-hidden="true" />
                  Read Quickstart Guide
                  <FiArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link href="/guides/plugins" className="w-full sm:w-auto">
                <Button variant="outline" size="lg" type="button" className="w-full sm:w-auto">
                  <FiCpu className="mr-2 h-4 w-4" aria-hidden="true" />
                  Install in Your AI Tool
                </Button>
              </Link>
              <Link href="/guides/cli" className="w-full sm:w-auto">
                <Button variant="ghost" size="lg" type="button" className="w-full sm:w-auto">
                  <FiTerminal className="mr-2 h-4 w-4" aria-hidden="true" />
                  CLI Reference
                </Button>
              </Link>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 sm:grid-cols-4">
              <div className="rounded-md border bg-background px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Scanner
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold">0 Runtime Deps</div>
              </div>
              <div className="rounded-md border bg-background px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Plugins
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold">9 AI Tools</div>
              </div>
              <div className="rounded-md border bg-background px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Edits
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold">Selective Only</div>
              </div>
              <div className="rounded-md border bg-background px-3 py-2">
                <div className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Guardrail
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold">Auto-Revert</div>
              </div>
            </div>
          </div>

          {/* Terminal Session Preview */}
          <div className="min-w-0 lg:col-span-5">
            <div className="overflow-hidden rounded-lg border bg-zinc-950 text-zinc-100">
              <div className="flex items-center justify-between border-b border-zinc-800 bg-zinc-900/90 px-3.5 py-2">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" aria-hidden="true" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" aria-hidden="true" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" aria-hidden="true" />
                </div>
                <span className="font-mono text-[11px] text-zinc-400">code-cleanup · dry-run</span>
              </div>
              <pre className="overflow-x-auto p-4 font-mono text-xs leading-relaxed text-zinc-200">
                <code>
                  <span className="text-zinc-500">$</span>{' '}
                  <span className="text-amber-300">
                    node scripts/run-scan.mjs --project . --dry-run
                  </span>
                  {'\n'}
                  <span className="text-zinc-400">[detect]</span>{' '}
                  <span>typescript · pnpm · nextjs · clean git tree (main)</span>
                  {'\n'}
                  <span className="text-zinc-400">[baseline]</span>{' '}
                  <span className="text-emerald-400">tests PASSED (exit 0)</span> ·{' '}
                  <span className="text-emerald-400">build PASSED</span>
                  {'\n'}
                  <span className="text-zinc-400">[scan]</span>{' '}
                  <span>prettier · eslint (2-pass) · tsc · knip · madge</span>
                  {'\n'}
                  <span className="text-zinc-400">[triage]</span>{' '}
                  <span className="text-emerald-400">SAFE: 4</span> ·{' '}
                  <span className="text-amber-300">REVIEW: 2</span> ·{' '}
                  <span className="text-rose-400">REPORT_ONLY: 1</span>
                  {'\n'}
                  <span className="text-zinc-400">[guard]</span>{' '}
                  <span>protected *.generated.ts &amp; .gitignore via git check-ignore</span>
                  {'\n'}
                  <span className="text-zinc-400">[done]</span>{' '}
                  <span>
                    Health Score: <strong className="text-emerald-400">94/100</strong> · wrote
                    CLEANUP_REPORT.md
                  </span>
                </code>
              </pre>
            </div>
          </div>
        </div>
      </section>

      {/* Dedicated Guide Directory */}
      <section className="space-y-4">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">
            Documentation
          </div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FiBookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
            Usage Guides
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Choose a guide below to learn how to install, configure, and run Code Cleanup in your
            workflow.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {GUIDE_CARDS.map((guide) => {
            const Icon = guide.icon;
            return (
              <Link key={guide.href} href={guide.href} className="group block">
                <Card className="h-full transition-colors group-hover:border-primary/60">
                  <CardHeader>
                    <div className="font-mono text-xs font-semibold text-primary">
                      {guide.eyebrow}
                    </div>
                    <CardTitle className="flex items-center justify-between gap-2 text-base">
                      <span className="inline-flex items-center gap-2">
                        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                        {guide.title}
                      </span>
                      <FiArrowRight
                        className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                        aria-hidden="true"
                      />
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="text-sm text-muted-foreground">
                    {guide.summary}
                  </CardContent>
                </Card>
              </Link>
            );
          })}
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="space-y-4 scroll-mt-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs uppercase tracking-widest text-primary">Workflow</div>
            <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <FiGitBranch className="h-5 w-5 text-primary" aria-hidden="true" />
              How Code Cleanup Works (6-Step Pipeline)
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Every CLI script and all nine agent plugin packs share the exact same bundled zero-dep
              engine (<code>@code-cleanup/scanner</code>).
            </p>
          </div>
          <Link
            href="/guides/quickstart"
            className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
          >
            Full Quickstart Walkthrough <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {WORKFLOW_STEPS.map((item) => (
            <Card key={item.step}>
              <CardHeader>
                <div className="font-mono text-xs font-semibold text-primary">{item.num}</div>
                <CardTitle className="text-base">{item.step}</CardTitle>
                <CardDescription className="font-mono text-xs">{item.fn}</CardDescription>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">{item.detail}</CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* 8 Hard Rules */}
      <section id="hard-rules" className="space-y-4 scroll-mt-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs uppercase tracking-widest text-primary">
              Guardrails
            </div>
            <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <HiOutlineShieldExclamation className="h-5 w-5 text-primary" aria-hidden="true" />
              Non-Negotiable Safety Rules
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Enforced deterministically by the scanner engine and synced into every plugin pack.
            </p>
          </div>
          <Link
            href="/guides/safety"
            className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
          >
            Tools &amp; Triage Guide <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <Card>
          <CardContent className="grid gap-3 pt-5 md:grid-cols-2">
            {HARD_RULES.map((rule, idx) => (
              <div
                key={idx}
                className="flex items-start gap-3 rounded-md border bg-background p-3 text-sm"
              >
                <FiCheckCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span>{rule}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      {/* Quick Plugin Install Matrix */}
      <section id="skill-plugins" className="space-y-4 scroll-mt-20">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="font-mono text-xs uppercase tracking-widest text-primary">
              Multi-Agent
            </div>
            <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
              <HiOutlineCpuChip className="h-5 w-5 text-primary" aria-hidden="true" />
              Quick Install for 9 AI Coding Tools
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Every pack bundles the zero-dependency scanner so it runs cleanly in any unrelated
              repository.
            </p>
          </div>
          <Link
            href="/guides/plugins"
            className="inline-flex items-center gap-1 font-mono text-xs text-primary hover:underline"
          >
            Detailed Plugin Guides <FiArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <Card>
          <CardContent className="pt-5">
            <Table aria-label="Nine agent plugin packs">
              <TableHeader>
                <TableRow>
                  <TableHead>AI Tool</TableHead>
                  <TableHead>Install Command</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {PLUGIN_PACKS.map((pack) => (
                  <TableRow key={pack.tool}>
                    <TableCell className="font-medium">{pack.tool}</TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {pack.install}
                    </TableCell>
                    <TableCell>
                      <Badge variant={pack.status === 'Verified' ? 'safe' : 'review'}>
                        {pack.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
