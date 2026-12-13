import type { Metadata } from 'next';
import { FiCheckCircle, FiGitBranch, FiTerminal } from 'react-icons/fi';
import { GuideShell } from '@/components/guide-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { WORKFLOW_STEPS } from '@/lib/guide-content';

export const metadata: Metadata = {
  title: 'Quickstart Guide — Code Cleanup',
  description:
    'Prerequisites, standalone skill installation, first read-only dry-run audit, and verified safe apply workflow.',
};

export default function QuickstartGuidePage() {
  return (
    <GuideShell
      currentPath="/guides/quickstart"
      eyebrow="Quickstart"
      title="Get Started in 3 Minutes"
      description="Install Code Cleanup as a standalone skill or agent plugin, run a read-only dry-run audit on any git repository, and apply verified SAFE fixes on a dedicated cleanup branch."
    >
      {/* Prerequisites */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">1. Prerequisites</h2>
        <Card>
          <CardContent className="grid gap-3 pt-5 sm:grid-cols-3">
            <div className="rounded-md border bg-background p-3">
              <div className="font-mono text-xs font-semibold text-primary">
                Node.js &ge; 22.0.0
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Required across the CLI scripts, monorepo workspace, and native dependencies.
              </p>
            </div>
            <div className="rounded-md border bg-background p-3">
              <div className="font-mono text-xs font-semibold text-primary">Git Repository</div>
              <p className="mt-1 text-xs text-muted-foreground">
                Used for clean-tree checks, <code>.gitignore</code> protection via{' '}
                <code>git check-ignore</code>, cleanup branches, and automatic rollback.
              </p>
            </div>
            <div className="rounded-md border bg-background p-3">
              <div className="font-mono text-xs font-semibold text-primary">
                Project Linters (Optional)
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                Any installed tools (ESLint, Prettier, tsc, Knip, Madge, Ruff, Go, Rust) run
                automatically; missing tools are skipped cleanly.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>

      {/* Install standalone skill */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          2. Install the Standalone Skill or Run from Source
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiTerminal className="h-4 w-4 text-primary" aria-hidden="true" />
                Copy Skill into Any Project (Zero Runtime Deps)
              </CardTitle>
              <CardDescription>
                <code>skill/code-cleanup/scripts/scanner/</code> bundles the compiled scanner so it
                works outside this repository without npm installs.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-200">
                {[
                  '# Global install (e.g., Claude Code)',
                  'cp -r skill/code-cleanup ~/.claude/skills/code-cleanup',
                  '',
                  '# Or project-local install',
                  'cp -r skill/code-cleanup /path/to/your-repo/.claude/skills/code-cleanup',
                  '',
                  '# Run directly against any target project',
                  'node ~/.claude/skills/code-cleanup/scripts/run-scan.mjs --project /path/to/your-repo --dry-run',
                ].join('\n')}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiTerminal className="h-4 w-4 text-primary" aria-hidden="true" />
                Try It on Generated Sample Repositories
              </CardTitle>
              <CardDescription>
                Generate messy JS, TS+React, and Express sample repos locally to practice scanning
                and applying fixes safely.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-200">
                {[
                  '# Generate samples/plain-js, samples/ts-react, samples/express-api',
                  'node scripts/create-samples.mjs',
                  '',
                  '# 1. Detect stack & installed tools',
                  'node skill/code-cleanup/scripts/detect-stack.mjs --project samples/plain-js',
                  '',
                  '# 2. Read-only audit + write CLEANUP_REPORT.md',
                  'node skill/code-cleanup/scripts/run-scan.mjs --project samples/plain-js --dry-run --report CLEANUP_REPORT.md',
                  '',
                  '# 3. Apply verified SAFE fixes on a cleanup/<date> branch',
                  'node skill/code-cleanup/scripts/run-scan.mjs --project samples/plain-js --apply-safe',
                ].join('\n')}
              </pre>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 6-Step Pipeline */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiGitBranch className="h-5 w-5 text-primary" aria-hidden="true" />
          3. The 6-Step Safe Cleanup Pipeline
        </h2>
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

      {/* Verification & Rollback Guarantee */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          4. What Happens When a Fix Breaks Tests or Build?
        </h2>
        <Card>
          <CardContent className="space-y-3 pt-5 text-sm text-muted-foreground">
            <div className="flex items-start gap-3">
              <FiCheckCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <p>
                <strong>Baseline always runs before commits:</strong> Passing{' '}
                <code>--skip-baseline</code> during a dry-run scan never bypasses verification when
                applying. If no baseline was recorded, <code>applySafeFixes()</code> runs tests and
                build before making the first commit.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <FiCheckCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <p>
                <strong>Build-only repositories are verified too:</strong> If a project has no test
                script but has a passing <code>build</code> script, every commit is verified against
                the build and reverted if compilation fails.
              </p>
            </div>
            <div className="flex items-start gap-3">
              <FiCheckCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <p>
                <strong>Unverified applies require explicit opt-in:</strong> If neither tests nor a
                build can verify the repository, Code Cleanup refuses to keep unverified commits
                unless you explicitly pass <code>--allow-unverified</code>.
              </p>
            </div>
          </CardContent>
        </Card>
      </section>
    </GuideShell>
  );
}
