import type { Metadata } from 'next';
import { FiLock, FiPackage, FiShield, FiSliders } from 'react-icons/fi';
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
import { CLEANUP_CONFIG_EXAMPLE, ENV_VARS } from '@/lib/guide-content';

export const metadata: Metadata = {
  title: 'Configuration & Security — Code Cleanup',
  description:
    'Configure .cleanup.json thresholds, ruleOverrides, tool toggles, sandbox execution, environment variables, and CI/CD workflows.',
};

export default function ConfigurationGuidePage() {
  return (
    <GuideShell
      currentPath="/guides/configuration"
      eyebrow="Configuration & Security"
      title="Configuration, Security & CI/CD"
      description="Tune thresholds and rule overrides via .cleanup.json or --config-json, understand the security model when scanning untrusted repositories, and integrate Code Cleanup into CI/CD."
    >
      {/* .cleanup.json */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiSliders className="h-5 w-5 text-primary" aria-hidden="true" />
          1. Configuring <code>.cleanup.json</code>
        </h2>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Example .cleanup.json</CardTitle>
              <CardDescription>
                Place in your repository root, or pass inline via <code>--config-json</code> /{' '}
                <code>--config-file</code> without modifying tracked files.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-900">
                {CLEANUP_CONFIG_EXAMPLE}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">How Options Take Effect</CardTitle>
              <CardDescription>All fields are enforced by the scanner engine</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm text-muted-foreground">
              <p>
                <strong>Complexity Thresholds:</strong> <code>maxDepth</code> (default 4),{' '}
                <code>maxComplexity</code> (default 12), and <code>maxLinesPerFunction</code>{' '}
                (default 80) are forwarded directly to ESLint via <code>--rule</code> flags.
              </p>
              <p>
                <strong>Rule Overrides:</strong> <code>ruleOverrides</code> supports{' '}
                <code>&quot;off&quot;</code> (suppresses matching findings),{' '}
                <code>&quot;warn&quot;</code>, and <code>&quot;error&quot;</code> (overrides finding
                severity).
              </p>
              <p>
                <strong>Commit Guard:</strong> <code>maxFilesPerCommit</code> (default 30) skips any
                category that would modify more files than allowed in one commit.
              </p>
              <p>
                <strong>Symlink Safety:</strong> <code>loadCleanupConfig()</code> verifies via{' '}
                <code>realpath</code> that <code>.cleanup.json</code> does not symlink outside the
                project root.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Security & Sandbox */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiLock className="h-5 w-5 text-primary" aria-hidden="true" />
          2. Security Model &amp; Untrusted Repositories
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiShield className="h-4 w-4 text-primary" aria-hidden="true" />
                Code Execution &amp; Env Isolation
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm text-muted-foreground">
              <p>
                <strong>Execution Notice:</strong> Scanning a repository executes code from that
                repository (ESLint/Prettier/Knip configs &amp; plugins, plus baseline{' '}
                <code>test</code> and <code>build</code> scripts).
              </p>
              <p>
                <strong>Allow-Listed Child Env:</strong> Every child process receives only a minimal
                allow-listed environment (<code>PATH</code>, locale, temp/toolchain paths) and never
                inherits <code>ANTHROPIC_API_KEY</code>, <code>AUTH_SECRET</code>, OAuth secrets, or{' '}
                <code>DATABASE_URL</code>.
              </p>
              <p>
                <strong>No Shell Interpolation:</strong> All external commands run via{' '}
                <code>spawnSync</code> / <code>spawn</code> argument arrays.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiPackage className="h-4 w-4 text-primary" aria-hidden="true" />
                Offline Docker Sandbox
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5 text-sm text-muted-foreground">
              <p>
                For untrusted or remote Git repositories, build and use{' '}
                <code>docker/Dockerfile.sandbox</code> with <code>SCAN_SANDBOX_MODE=docker</code>:
              </p>
              <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-3 font-mono text-xs leading-relaxed text-zinc-900">
                {[
                  'docker build -f docker/Dockerfile.sandbox -t code-cleanup-sandbox:latest .',
                ].join('\n')}
              </pre>
              <p>
                The sandbox executes with <code>--network none</code>, <code>--read-only</code>,{' '}
                <code>--memory 1g</code>, <code>--cpus 1</code>, <code>/workspace:ro</code>, and
                forwards saved configuration via <code>--config-json</code>.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Environment Variables */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">3. Environment Variables (.env)</h2>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Validated at Startup with Zod</CardTitle>
            <CardDescription>
              Used when running the optional self-hosted container or API stack.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Environment variables">
              <TableHeader>
                <TableRow>
                  <TableHead>Variable</TableHead>
                  <TableHead>Default</TableHead>
                  <TableHead>Purpose</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ENV_VARS.map((v) => (
                  <TableRow key={v.name}>
                    <TableCell className="font-mono text-xs font-semibold">{v.name}</TableCell>
                    <TableCell className="font-mono text-xs">{v.def}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{v.desc}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      {/* CI/CD & Quality Gates */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">4. CI/CD &amp; Quality Gates</h2>
        <Card>
          <CardContent className="space-y-2.5 pt-5 text-sm text-muted-foreground">
            <p>
              <strong>ci.yml (Node 22):</strong> Enforces strict{' '}
              <code>pnpm install --frozen-lockfile</code>, ESLint, TypeScript typecheck, Prettier
              check, Vitest (&ge;80% scanner coverage), build, skill &amp; plugin validation,
              Playwright E2E, and a Docker image smoke test that completes a real scan and apply.
            </p>
            <p>
              <strong>security.yml &amp; cleanup-scan.yml:</strong> CodeQL, gitleaks,{' '}
              <code>pnpm audit --prod</code>, Trivy SARIF scanning, and PR dry-run cleanup reports.
            </p>
            <p>
              <strong>release.yml &amp; scripts/deploy.sh:</strong> Changesets versioning/tagging,
              packaged skill &amp; plugin release zips, WAL-safe SQLite backups via{' '}
              <code>better-sqlite3</code> <code>.backup()</code>, health-check polling, and
              automatic rollback.
            </p>
          </CardContent>
        </Card>
      </section>
    </GuideShell>
  );
}
