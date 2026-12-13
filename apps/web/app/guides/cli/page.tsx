import type { Metadata } from 'next';
import { FiTerminal } from 'react-icons/fi';
import { GuideShell } from '@/components/guide-shell';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { RUN_SCAN_FLAGS } from '@/lib/guide-content';

export const metadata: Metadata = {
  title: 'CLI & Scripts Guide — Code Cleanup',
  description:
    'Complete CLI reference for detect-stack.mjs, check-clean-tree.mjs, and run-scan.mjs bundled with the skill and plugin packs.',
};

export default function CliGuidePage() {
  return (
    <GuideShell
      currentPath="/guides/cli"
      eyebrow="CLI & Scripts"
      title="CLI & Bundled Skill Scripts"
      description="Three zero-dependency Node.js (.mjs) scripts power both standalone CLI usage and all nine agent plugin packs. Every script supports --help and loads the bundled ./scanner/index.js automatically."
    >
      {/* The 3 Scripts */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">1. Core Scripts</h2>
        <div className="grid gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-mono text-base">
                <FiTerminal className="h-4 w-4 text-primary" aria-hidden="true" />
                detect-stack.mjs
              </CardTitle>
              <CardDescription>
                Inspects languages, package manager (pnpm, npm, yarn, bun), frameworks, test/build
                commands, and installed static tools.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-900">
                {[
                  'node scripts/detect-stack.mjs --project /path/to/repo',
                  'node scripts/detect-stack.mjs --help',
                ].join('\n')}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-mono text-base">
                <FiTerminal className="h-4 w-4 text-primary" aria-hidden="true" />
                check-clean-tree.mjs
              </CardTitle>
              <CardDescription>
                Verifies git working tree cleanliness (exits with code <code>2</code> if dirty) and
                optionally creates a fresh <code>cleanup/YYYY-MM-DD</code> branch (never reusing a
                stale branch from an older commit).
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-900">
                {[
                  '# Check whether the working tree is clean',
                  'node scripts/check-clean-tree.mjs --project /path/to/repo',
                  '',
                  '# Create and check out a fresh cleanup/<date> branch when clean',
                  'node scripts/check-clean-tree.mjs --project /path/to/repo --create-branch',
                ].join('\n')}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 font-mono text-base">
                <FiTerminal className="h-4 w-4 text-primary" aria-hidden="true" />
                run-scan.mjs
              </CardTitle>
              <CardDescription>
                Runs baseline checks, executes all detected deterministic tools in read-only mode,
                triages findings, writes <code>CLEANUP_REPORT.md</code>, and optionally applies
                verified <code>SAFE</code> fixes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-900">
                {[
                  '# Read-only audit + Markdown report',
                  'node scripts/run-scan.mjs --project /path/to/repo --dry-run --report CLEANUP_REPORT.md',
                  '',
                  '# Structured JSON output for CI or scripts',
                  'node scripts/run-scan.mjs --project /path/to/repo --dry-run --json',
                  '',
                  '# Apply verified SAFE fixes (one commit per category, auto-revert on regression)',
                  'node scripts/run-scan.mjs --project /path/to/repo --apply-safe',
                  '',
                  '# Override config inline without creating .cleanup.json in the target repo',
                  'node scripts/run-scan.mjs --project /path/to/repo --dry-run --config-json \'{"maxComplexity":10}\'',
                ].join('\n')}
              </pre>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Flag Reference Table */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">2. run-scan.mjs Flag Reference</h2>
        <Card>
          <CardContent className="pt-5">
            <Table aria-label="run-scan.mjs command-line flags">
              <TableHeader>
                <TableRow>
                  <TableHead>Flag</TableHead>
                  <TableHead>Default</TableHead>
                  <TableHead>Behavior</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {RUN_SCAN_FLAGS.map((item) => (
                  <TableRow key={item.flag}>
                    <TableCell className="font-mono text-xs font-semibold">{item.flag}</TableCell>
                    <TableCell className="font-mono text-xs">{item.defaultValue}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{item.purpose}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      {/* Portable Path Resolution */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          3. How Portable Script Paths Work Outside This Repo
        </h2>
        <Card>
          <CardContent className="space-y-3 pt-5 text-sm text-muted-foreground">
            <p>
              When copied into an unrelated project or installed via any of the nine plugin packs,
              the scripts resolve the bundled scanner in this order:
            </p>
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>
                <code>./scanner/index.js</code> bundled right next to the script (default for
                installed skills and plugin packs — requires zero external npm packages).
              </li>
              <li>
                Workspace package <code>@code-cleanup/scanner</code> if installed in{' '}
                <code>node_modules</code>.
              </li>
              <li>
                Monorepo fallback <code>../../../packages/scanner/dist/index.js</code> when running
                inside this repository.
              </li>
            </ol>
            <p>
              In Claude Code plugins, commands automatically invoke{' '}
              <code>${'{CLAUDE_PLUGIN_ROOT}'}/skills/code-cleanup/scripts/*.mjs</code> so they work
              from any working directory.
            </p>
          </CardContent>
        </Card>
      </section>
    </GuideShell>
  );
}
