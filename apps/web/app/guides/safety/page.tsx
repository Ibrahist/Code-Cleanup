import type { Metadata } from 'next';
import { FiCheckCircle, FiShield, FiTool } from 'react-icons/fi';
import { HiOutlineShieldExclamation } from 'react-icons/hi2';
import { GuideShell } from '@/components/guide-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { HARD_RULES, HEALTH_WEIGHTS, TOOL_MATRIX } from '@/lib/guide-content';

export const metadata: Metadata = {
  title: 'Safety Rules, Tools & Triage — Code Cleanup',
  description:
    'Eight non-negotiable safety rules, SAFE / REVIEW / REPORT_ONLY triage buckets, protected paths, supported static tools, and health score calculation.',
};

export default function SafetyGuidePage() {
  return (
    <GuideShell
      currentPath="/guides/safety"
      eyebrow="Safety & Tools"
      title="Safety Guardrails, Triage Buckets & Tool Matrix"
      description="Every check is backed by real deterministic tools — never guesses — and protected by git, test, and dynamic-usage guardrails before any file is modified."
    >
      {/* Triage Buckets */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiShield className="h-5 w-5 text-primary" aria-hidden="true" />
          1. Triage Buckets
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <Badge variant="safe" className="w-fit font-mono">
                SAFE
              </Badge>
              <CardTitle className="pt-1 text-base">Formatting &amp; Safe Auto-Fixes</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Prettier, <code>gofmt</code>, <code>cargo fmt</code>, Ruff safe fixes, and safe ESLint
              rules (unused imports/vars, <code>prefer-const</code>, quotes, semicolons). Applied
              selectively per approved finding — never blanket <code>--fix</code> across an entire
              file.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Badge variant="review" className="w-fit font-mono">
                REVIEW
              </Badge>
              <CardTitle className="pt-1 text-base">Human Diff &amp; Candidate Review</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Dead files/exports/devDependencies/duplicates (<code>knip</code>), unused packages (
              <code>depcheck</code>), duplication blocks (<code>jscpd</code>), and non-trivial
              fixable lint rules. Blocked if baseline tests are absent or failing.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <Badge variant="report" className="w-fit font-mono">
                REPORT ONLY
              </Badge>
              <CardTitle className="pt-1 text-base">Architectural &amp; Protected Items</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              TypeScript errors (<code>tsc</code>), circular dependencies (<code>madge</code>),
              complexity hotspots (<code>complexity</code>, <code>max-depth</code>,{' '}
              <code>max-lines-per-function</code>), dynamic-usage false positives, and protected or{' '}
              <code>.gitignore</code>-matched paths.
            </CardContent>
          </Card>
        </div>
      </section>

      {/* 8 Hard Rules */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <HiOutlineShieldExclamation className="h-5 w-5 text-primary" aria-hidden="true" />
          2. Eight Non-Negotiable Safety Rules
        </h2>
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

      {/* Tool Coverage Matrix */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiTool className="h-5 w-5 text-primary" aria-hidden="true" />
          3. Supported Static Analysis Tools
        </h2>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Deterministic Tool Matrix</CardTitle>
            <CardDescription>
              Missing tools are marked <code>skipped-missing</code> without failing the scan.
              Crashed tools (bad config, non-zero error exit, or malformed JSON) are marked{' '}
              <code>failed</code> and flag the health score as incomplete so a broken tool is never
              reported as clean.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Supported static analysis tools">
              <TableHeader>
                <TableRow>
                  <TableHead>Tool</TableHead>
                  <TableHead>Language Scope</TableHead>
                  <TableHead>What It Checks</TableHead>
                  <TableHead>Bucket</TableHead>
                  <TableHead>Auto-Fix Isolation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {TOOL_MATRIX.map((row) => (
                  <TableRow key={row.tool}>
                    <TableCell className="font-mono text-xs font-semibold">{row.tool}</TableCell>
                    <TableCell className="text-xs">{row.scope}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{row.checks}</TableCell>
                    <TableCell className="font-mono text-xs">{row.bucket}</TableCell>
                    <TableCell className="text-xs">{row.autoFix}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      {/* Health Score & Incomplete Score */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">
          4. Health Score &amp; Crash Handling
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Deduction Weights (Starts at 100)</CardTitle>
              <CardDescription>Clamped between 0 and 100</CardDescription>
            </CardHeader>
            <CardContent>
              <Table aria-label="Health score deduction weights">
                <TableHeader>
                  <TableRow>
                    <TableHead>Category</TableHead>
                    <TableHead>Deduction</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {HEALTH_WEIGHTS.map((w) => (
                    <TableRow key={w.category}>
                      <TableCell className="text-xs">{w.category}</TableCell>
                      <TableCell className="font-mono text-xs font-semibold">{w.penalty}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Protected Paths &amp; Dynamic-Usage Guard</CardTitle>
              <CardDescription>Built-in false-positive protection</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>
                <strong>Protected Directories &amp; Files:</strong> <code>node_modules</code>,{' '}
                <code>.git</code>, <code>dist</code>, <code>build</code>, <code>.next</code>,{' '}
                <code>out</code>, <code>coverage</code>, <code>migrations</code>,{' '}
                <code>drizzle</code>, <code>vendor</code>, <code>.venv</code>, <code>target</code>,{' '}
                <code>__pycache__</code>, lockfiles, <code>*.min.*</code>, <code>*.d.ts</code>,{' '}
                <code>*.generated.*</code>, <code>*.g.ts</code>, and <code>*.pb.*</code>.
              </p>
              <p>
                <strong>Gitignore Support:</strong> Uses{' '}
                <code>git check-ignore --no-index --stdin -z</code> (with glob/negation matching) so
                nested <code>.gitignore</code> rules and negations are honored accurately.
              </p>
              <p>
                <strong>Dynamic Usage Guard:</strong> Any dead-code candidate referencing{' '}
                <code>import()</code>, <code>require(variable)</code>, bracket/string lookups,
                Next.js route conventions, Express/NestJS handlers, or <code>React.lazy()</code> is
                downgraded to <code>REPORT_ONLY</code> instead of suggested for deletion.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>
    </GuideShell>
  );
}
