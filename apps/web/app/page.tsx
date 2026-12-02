import Link from 'next/link';
import {
  FiActivity,
  FiArrowRight,
  FiCheckCircle,
  FiCode,
  FiCpu,
  FiFolderPlus,
  FiGitBranch,
  FiLayout,
  FiLock,
  FiPackage,
  FiSettings,
  FiShield,
  FiTerminal,
  FiTool,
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

const WORKFLOW_STEPS = [
  {
    num: '01',
    step: 'Detect Stack',
    fn: 'detectStack()',
    detail:
      'Inspects package.json, lockfiles, tsconfig.json, pyproject.toml, go.mod, and Cargo.toml to detect languages, package manager (pnpm/npm/yarn/bun), monorepo workspaces, frameworks (Next.js, React, Express, NestJS, Vite), test/build scripts, and installed binaries.',
  },
  {
    num: '02',
    step: 'Clean Tree & Branch',
    fn: 'checkCleanTree() / ensureCleanupBranch()',
    detail:
      'Refuses to apply fixes on a dirty git working tree. Before any edit is made, creates or checks out a dedicated branch named cleanup/YYYY-MM-DD so main/master is never touched directly.',
  },
  {
    num: '03',
    step: 'Baseline Verification',
    fn: 'runBaselineChecks()',
    detail:
      'Runs the repository’s own test and build commands before editing. If tests are absent or failing, edits are restricted strictly to SAFE formatting and safe lint auto-fixes.',
  },
  {
    num: '04',
    step: 'Deterministic Scan',
    fn: 'runScan()',
    detail:
      'Runs enabled static tools via spawnSync argument arrays (never shell string interpolation) in read-only mode, generating unified before/after diffs in memory via ESLint --fix-dry-run and Prettier --stdin-filepath.',
  },
  {
    num: '05',
    step: 'Triage & Pitfall Guard',
    fn: 'triage()',
    detail:
      'Buckets every finding into SAFE, REVIEW, or REPORT_ONLY. Protects generated/vendored/lockfile/gitignored paths and downgrades dead-code candidates when dynamic import(), require(var), string lookups, or framework routes are present.',
  },
  {
    num: '06',
    step: 'Commit & Auto-Revert',
    fn: 'applySafeFixes()',
    detail:
      'Applies approved fixes one category per commit (enforcing maxFilesPerCommit, default 30), re-runs baseline tests & build after each commit, automatically runs git reset --hard HEAD~1 if tests break, and writes CLEANUP_REPORT.md.',
  },
];

const HARD_RULES = [
  'Never change behavior: report potential bugs and type errors instead of silently altering runtime logic.',
  'Never edit on a dirty git tree: check-clean-tree stops and reports uncommitted files first.',
  'Always work on a dedicated cleanup/<date> branch — never commit cleanup edits directly to main.',
  'Run baseline tests and build BEFORE editing; if absent or failing, allow only SAFE formatting and safe lint fixes.',
  'One small commit per category; re-run tests after each commit and revert immediately if anything regresses.',
  'Never touch generated, vendored, lockfiles, node_modules, dist, build, .next, coverage, migrations, or .gitignore entries.',
  'Never delete "unused" code without checking dynamic import(), require(variable), string lookups, public exports, Next.js routes, Express/NestJS handlers, React.lazy(), or test fixtures.',
  'Stop any commit touching more than maxFilesPerCommit (~30 files).',
];

const TOOL_MATRIX = [
  {
    tool: 'prettier',
    scope: 'JS / TS / JSON / MD',
    checks: 'Formatting differences (--list-different & in-memory diff)',
    bucket: 'SAFE',
    autoFix: 'Yes (--write)',
  },
  {
    tool: 'eslint',
    scope: 'JS / TS',
    checks: 'Unused imports/vars, lint rules, complexity / max-depth / max-lines-per-function',
    bucket: 'SAFE / REVIEW / REPORT_ONLY',
    autoFix: 'Safe rules only',
  },
  {
    tool: 'tsc',
    scope: 'TypeScript',
    checks: 'Type errors via tsc --noEmit --pretty false',
    bucket: 'REPORT_ONLY',
    autoFix: 'No',
  },
  {
    tool: 'knip',
    scope: 'JS / TS',
    checks: 'Unused files, exports, types, and dependencies (--reporter json)',
    bucket: 'REVIEW (or REPORT_ONLY if dynamic)',
    autoFix: 'Manual review',
  },
  {
    tool: 'depcheck',
    scope: 'JS / TS',
    checks: 'Unused package.json dependencies & devDependencies (--json)',
    bucket: 'REVIEW (or REPORT_ONLY if dynamic)',
    autoFix: 'Manual review',
  },
  {
    tool: 'madge',
    scope: 'JS / TS',
    checks: 'Circular import cycles (--circular --json)',
    bucket: 'REPORT_ONLY',
    autoFix: 'No',
  },
  {
    tool: 'jscpd',
    scope: 'JS / TS',
    checks: 'Copy-pasted blocks above minDuplicationTokens',
    bucket: 'REVIEW',
    autoFix: 'Extract at 3+ copies',
  },
  {
    tool: 'ruff',
    scope: 'Python (if installed)',
    checks: 'Python lint & safe fixes (ruff check --output-format json)',
    bucket: 'SAFE / REVIEW',
    autoFix: 'Safe fixes only',
  },
  {
    tool: 'gofmt / golangci-lint',
    scope: 'Go (if installed)',
    checks: 'Go formatting (gofmt -l) and static linters',
    bucket: 'SAFE / REVIEW',
    autoFix: 'gofmt -w',
  },
  {
    tool: 'cargo fmt / clippy',
    scope: 'Rust (if installed)',
    checks: 'Rust formatting and Clippy lints',
    bucket: 'SAFE / REPORT_ONLY',
    autoFix: 'cargo fmt',
  },
];

const PLUGIN_PACKS = [
  {
    tool: 'Claude Code',
    folder: '.claude-plugin/',
    install: 'claude --plugin-dir ./.claude-plugin',
    status: 'Verified',
  },
  {
    tool: 'OpenAI Codex',
    folder: '.codex-plugin/',
    install: 'cp -r .codex-plugin/skills/* ~/.codex/skills/',
    status: 'Verified',
  },
  {
    tool: 'Cursor',
    folder: '.cursor-plugin/',
    install: 'Copy commands/ & skills/ into .cursor/',
    status: 'Verified',
  },
  {
    tool: 'Google Antigravity',
    folder: '.antigravity-plugin/',
    install: 'cp -r .antigravity-plugin ~/.gemini/config/plugins/code-cleanup',
    status: 'Verified',
  },
  {
    tool: 'Devin',
    folder: '.devin-plugin/',
    install: 'devin plugins install ./.devin-plugin',
    status: 'Verified',
  },
  {
    tool: 'Hermes Agent',
    folder: '.hermes-plugin/',
    install:
      'cp -r .hermes-plugin ~/.hermes/plugins/code-cleanup && hermes plugins enable code-cleanup',
    status: 'Verified',
  },
  {
    tool: 'Kimi Code CLI',
    folder: '.kimi-plugin/',
    install: 'kimi plugin install ./.kimi-plugin',
    status: 'Verified',
  },
  {
    tool: 'Muse Code',
    folder: '.muse-plugin/',
    install: 'MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins install ./.muse-plugin --scope user',
    status: 'Experimental',
  },
  {
    tool: 'OpenCode',
    folder: '.opencode/',
    install: 'cp -r .opencode ~/.config/opencode',
    status: 'Verified',
  },
];

const API_ROUTES = [
  {
    route: 'GET /api/health',
    desc: 'Checks SQLite connection and returns { status, version, db }.',
  },
  {
    route: 'GET, POST /api/projects',
    desc: 'Lists registered projects or registers a local directory (validated against ALLOWED_SCAN_ROOT) or shallow Git clone.',
  },
  {
    route: 'GET, POST /api/runs',
    desc: 'Lists scan runs or creates a queued run and dispatches worker/scan-worker.ts off the request thread.',
  },
  {
    route: 'GET, PATCH /api/runs/[id]',
    desc: 'Returns run details, baseline/final test results, findings, and updates individual finding approval status.',
  },
  {
    route: 'GET /api/runs/[id]/events',
    desc: 'Server-Sent Events (SSE) stream forwarding live worker progress stages (init, detect, baseline, scan, triage, report, done).',
  },
  {
    route: 'POST /api/runs/[id]/apply',
    desc: 'Applies only explicitly approved finding IDs via applySafeFixes() on a cleanup/<date> branch with per-commit verification.',
  },
  {
    route: 'GET /api/runs/[id]/report',
    desc: 'Exports CLEANUP_REPORT.md (?format=md) or a generated PDF report (?format=pdf).',
  },
  {
    route: 'POST /api/explain',
    desc: 'Rate-limited optional Anthropic SDK explanation using only the finding metadata and a +/-12-line file excerpt.',
  },
  {
    route: 'GET, PUT /api/settings',
    desc: 'Reads or updates Zod-validated global defaults or per-project .cleanup.json thresholds and tool toggles.',
  },
  {
    route: 'GET, POST /api/auth/[...nextauth]',
    desc: 'Auth.js GitHub OAuth handler active only when CODE_CLEANUP_MODE=hosted.',
  },
];

const ENV_VARS = [
  {
    name: 'CODE_CLEANUP_MODE',
    def: 'local',
    desc: 'local (no login required) or hosted (Auth.js session required).',
  },
  {
    name: 'ALLOWED_SCAN_ROOT',
    def: '../../samples',
    desc: 'Root boundary enforced by resolveSafeProjectPath() to block .. traversal & symlink escapes.',
  },
  {
    name: 'DATABASE_URL',
    def: './data/code-cleanup.db',
    desc: 'SQLite database path managed by Drizzle ORM (projects, runs, findings, settings).',
  },
  {
    name: 'MAX_CONCURRENT_SCANS',
    def: '2',
    desc: 'Maximum simultaneous scan-worker child processes; extra runs stay queued.',
  },
  {
    name: 'SCAN_SANDBOX_MODE',
    def: 'host',
    desc: 'host or docker (runs untrusted repos in Dockerfile.sandbox with --network none & --read-only).',
  },
  {
    name: 'ANTHROPIC_API_KEY',
    def: '(unset)',
    desc: 'Optional server-only key enabling "Explain this" on findings; never exposed to browser.',
  },
  {
    name: 'AUTH_SECRET / AUTH_GITHUB_*',
    def: '(unset)',
    desc: 'Auth.js secret and GitHub OAuth credentials required only in hosted mode.',
  },
];

const SECTION_LINKS = [
  { href: '#how-it-works', label: 'How It Works' },
  { href: '#hard-rules', label: 'Hard Rules' },
  { href: '#tools-triage', label: 'Tools & Triage' },
  { href: '#web-architecture', label: 'Web & API' },
  { href: '#skill-plugins', label: 'Skill & 9 Plugins' },
  { href: '#security-cicd', label: 'Security & CI/CD' },
  { href: '#configuration', label: 'CLI & Config' },
];

export default function HomeGuidePage() {
  return (
    <div className="space-y-10 pb-12 sm:space-y-14">
      {/* Editorial Terminal-First Hero (no logo banner) */}
      <section className="rounded-lg border bg-card/90 p-5 sm:p-8 lg:p-10">
        <div className="grid gap-8 lg:grid-cols-12 lg:items-center">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2 font-mono text-xs uppercase tracking-widest text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-foreground">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
                v0.1.0
              </span>
              <span>Zero-dep engine</span>
              <span aria-hidden="true">/</span>
              <span>9 agent packs</span>
              <span aria-hidden="true">/</span>
              <span>Diff-approved edits</span>
            </div>

            <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl lg:text-5xl lg:leading-[1.08]">
              One deterministic engine to audit, triage, and clean code safely.
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
              Real static tools (linters, formatters, dead-code detectors, duplication scanners,
              typecheckers, and your own test suite) do every check. Nothing is edited without
              explicit diff approval, a dedicated <code>cleanup/&lt;date&gt;</code> branch, and
              per-commit test verification with automatic rollback.
            </p>

            <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
              <Link href="/projects/new" className="w-full sm:w-auto">
                <Button size="lg" type="button" className="w-full sm:w-auto">
                  <FiFolderPlus className="mr-2 h-4 w-4" aria-hidden="true" />
                  Scan a Project
                  <FiArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
              <Link href="/dashboard" className="w-full sm:w-auto">
                <Button variant="outline" size="lg" type="button" className="w-full sm:w-auto">
                  <FiLayout className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Workspace Dashboard
                </Button>
              </Link>
              <Link href="/settings" className="w-full sm:w-auto">
                <Button variant="ghost" size="lg" type="button" className="w-full sm:w-auto">
                  <FiSettings className="mr-2 h-4 w-4" aria-hidden="true" />
                  Settings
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
                  Buckets
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold">SAFE / REVIEW</div>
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
                    node skill/code-cleanup/scripts/run-scan.mjs --project . --dry-run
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
                  <span>prettier · eslint (--fix-dry-run) · tsc · knip · madge</span>
                  {'\n'}
                  <span className="text-zinc-400">[triage]</span>{' '}
                  <span className="text-emerald-400">SAFE: 4</span> ·{' '}
                  <span className="text-amber-300">REVIEW: 2</span> ·{' '}
                  <span className="text-rose-400">REPORT_ONLY: 1</span>
                  {'\n'}
                  <span className="text-zinc-400">[guard]</span>{' '}
                  <span>skipped *.generated.ts, dynamic import() candidate</span>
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

        <nav
          aria-label="Guide sections"
          className="mt-7 flex flex-wrap gap-2 border-t pt-4 font-mono text-xs"
        >
          {SECTION_LINKS.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="rounded border bg-background px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
            >
              {link.label}
            </a>
          ))}
        </nav>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="space-y-4 scroll-mt-20">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">Workflow</div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FiGitBranch className="h-5 w-5 text-primary" aria-hidden="true" />
            How Code Cleanup Works (6-Step Pipeline)
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Both the CLI skill scripts and the Next.js web app import the exact same TypeScript
            engine (<code>@code-cleanup/scanner</code>) so behavior is identical everywhere.
          </p>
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
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">Guardrails</div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <HiOutlineShieldExclamation className="h-5 w-5 text-primary" aria-hidden="true" />
            Non-Negotiable Safety Rules
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Enforced by the scanner engine, API handlers, and every generated agent plugin pack.
          </p>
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

      {/* Deterministic Tools & Triage Buckets */}
      <section id="tools-triage" className="space-y-4 scroll-mt-20">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">Checks</div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FiTool className="h-5 w-5 text-primary" aria-hidden="true" />
            Deterministic Tools, Triage Buckets &amp; Health Score
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Tools run via local <code>node_modules/.bin</code> or <code>npx --no-install</code> (or
            native binaries when detected and installed). Missing tools are cleanly skipped and
            reported without failing the scan.
          </p>
        </div>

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
              rules (unused imports/vars, <code>prefer-const</code>, quotes, semicolons).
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
              Dead files/exports (<code>knip</code>), unused packages (<code>depcheck</code>),
              duplication blocks (<code>jscpd</code>), and non-trivial fixable lint rules. Blocked
              if baseline tests are absent or failing.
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
              <code>max-lines-per-function</code>), dynamic-usage false positives, and protected
              paths.
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Tool Coverage Matrix</CardTitle>
            <CardDescription>
              Health score starts at 100 and deducts weighted penalties for lint errors, warnings,
              formatting issues, dead code, duplication, complexity hotspots, type errors, and
              circular dependencies.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="Supported static analysis tools">
              <TableHeader>
                <TableRow>
                  <TableHead>Tool</TableHead>
                  <TableHead>Language Scope</TableHead>
                  <TableHead>What It Checks</TableHead>
                  <TableHead>Triage Bucket</TableHead>
                  <TableHead>Auto-Fix</TableHead>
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

      {/* Web App & API Architecture */}
      <section id="web-architecture" className="space-y-4 scroll-mt-20">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">Platform</div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FiActivity className="h-5 w-5 text-primary" aria-hidden="true" />
            Web Dashboard, Worker Queue, Persistence &amp; API
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Built with Next.js App Router, Tailwind CSS, shadcn/ui, TanStack Query &amp; Table,
            Recharts, <code>diff2html</code>, Zod, and Drizzle ORM + SQLite.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiLayout className="h-4 w-4 text-primary" aria-hidden="true" />
                Dashboard (/dashboard)
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Lists registered projects and past runs with health scores, status badges, project
              filtering, and a Recharts trend chart across runs.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiFolderPlus className="h-4 w-4 text-primary" aria-hidden="true" />
                New Project (/projects/new)
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Register a local directory inside <code>ALLOWED_SCAN_ROOT</code> or clone an{' '}
              <code>http(s)</code> Git repository into a temporary workspace and trigger a scan.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiCpu className="h-4 w-4 text-primary" aria-hidden="true" />
                Run View (/runs/[id])
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Live SSE progress log, TanStack Table filtered by bucket/tool/severity/file, batch
              apply flow with baseline vs final results, and Markdown/PDF report export.
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiCode className="h-4 w-4 text-primary" aria-hidden="true" />
                Diff &amp; Explain (/diff/[id])
              </CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Side-by-side <code>diff2html</code> before/after preview (<code>line-by-line</code> on
              mobile), Approve/Skip buttons, and optional server-side Anthropic SDK explanation.
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Route Handlers &amp; Drizzle SQLite Schema</CardTitle>
            <CardDescription>
              Every request body and scanner payload is validated with Zod; long scans execute in{' '}
              <code>worker/scan-worker.ts</code> up to <code>MAX_CONCURRENT_SCANS</code>. Data is
              stored in <code>projects</code>, <code>runs</code>, <code>findings</code>, and{' '}
              <code>settings</code>.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table aria-label="API endpoints">
              <TableHeader>
                <TableRow>
                  <TableHead>Endpoint</TableHead>
                  <TableHead>Responsibility</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {API_ROUTES.map((item) => (
                  <TableRow key={item.route}>
                    <TableCell className="font-mono text-xs font-semibold">{item.route}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{item.desc}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </section>

      {/* Skill & Nine Plugin Packs */}
      <section id="skill-plugins" className="space-y-4 scroll-mt-20">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">
            Multi-Agent
          </div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <HiOutlineCpuChip className="h-5 w-5 text-primary" aria-hidden="true" />
            Reusable Skill &amp; Nine Multi-Agent Plugin Packs
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            <code>skill/code-cleanup/SKILL.md</code> is the single source of truth.{' '}
            <code>scripts/sync-plugins.mjs</code> generates manifests, commands, rules, and synced
            skills for all nine coding tools from <code>plugin.config.json</code>, and{' '}
            <code>scripts/validate-plugins.mjs</code> verifies version parity, existing paths, and
            zero secret/local-path leakage.
          </p>
        </div>

        <Card>
          <CardContent className="pt-5">
            <Table aria-label="Nine agent plugin packs">
              <TableHeader>
                <TableRow>
                  <TableHead>AI Tool</TableHead>
                  <TableHead>Folder</TableHead>
                  <TableHead>Install Command</TableHead>
                  <TableHead>Docs Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {PLUGIN_PACKS.map((pack) => (
                  <TableRow key={pack.folder}>
                    <TableCell className="font-medium">{pack.tool}</TableCell>
                    <TableCell className="font-mono text-xs">{pack.folder}</TableCell>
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

      {/* Security, Sandbox & CI/CD */}
      <section id="security-cicd" className="space-y-4 scroll-mt-20">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">Delivery</div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FiLock className="h-5 w-5 text-primary" aria-hidden="true" />
            Security, Docker Sandbox &amp; CI/CD Delivery
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Designed for long-running container hosts (Docker Compose, VPS, Fly.io, Railway, Render)
            with staged promotion and automatic health-check rollback.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiShield className="h-4 w-4 text-primary" aria-hidden="true" />
                Runtime Security Guardrails
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>
                <strong>Path Safety:</strong> <code>resolveSafeProjectPath()</code> rejects{' '}
                <code>..</code> segments and verifies realpath containment inside{' '}
                <code>ALLOWED_SCAN_ROOT</code>.
              </p>
              <p>
                <strong>No Shell Interpolation:</strong> Every tool runs via <code>spawnSync</code>{' '}
                / <code>spawn</code> with explicit argument arrays.
              </p>
              <p>
                <strong>Untrusted Sandbox:</strong> Setting <code>SCAN_SANDBOX_MODE=docker</code>{' '}
                runs scans inside <code>docker/Dockerfile.sandbox</code> with{' '}
                <code>--network none --read-only --memory 1g --cpus 1</code>.
              </p>
              <p>
                <strong>Protected Files:</strong> Never touches <code>node_modules</code>,{' '}
                <code>dist</code>, <code>build</code>, <code>.next</code>, <code>coverage</code>,{' '}
                <code>migrations</code>, lockfiles, <code>*.generated.*</code>, or{' '}
                <code>.gitignore</code> targets.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FiPackage className="h-4 w-4 text-primary" aria-hidden="true" />
                GitHub Actions, Releases &amp; Rollback
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p>
                <strong>ci.yml:</strong> Node 20/22 matrix running lint, typecheck, Prettier check,
                Vitest (&ge;80% scanner coverage), Next.js + worker build, skill &amp; plugin
                validation, Playwright E2E, and Docker build.
              </p>
              <p>
                <strong>security.yml &amp; cleanup-scan.yml:</strong> CodeQL, gitleaks,{' '}
                <code>pnpm audit --prod</code>, Trivy SARIF scan, Dependabot, and PR dry-run dogfood
                comments.
              </p>
              <p>
                <strong>release.yml &amp; deploy-production.yml:</strong> Changesets version PRs,
                release zip artifacts, GHCR staging image promotion without rebuilding,{' '}
                <code>production</code> manual approval, DB backup, <code>/api/health</code>{' '}
                polling, and automatic rollback via <code>scripts/deploy.sh</code>.
              </p>
            </CardContent>
          </Card>
        </div>
      </section>

      {/* CLI & Configuration Reference */}
      <section id="configuration" className="space-y-4 scroll-mt-20">
        <div>
          <div className="font-mono text-xs uppercase tracking-widest text-primary">Reference</div>
          <h2 className="mt-1 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <FiTerminal className="h-5 w-5 text-primary" aria-hidden="true" />
            CLI Usage &amp; Environment Reference
          </h2>
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Skill &amp; Plugin CLI Commands</CardTitle>
              <CardDescription>
                Shared entry points invoked by Claude Code and all nine plugin packs
              </CardDescription>
            </CardHeader>
            <CardContent>
              <pre className="overflow-x-auto rounded-md border bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-200">
                {[
                  '# 1. Detect project stack & installed tools',
                  'node skill/code-cleanup/scripts/detect-stack.mjs --project .',
                  '',
                  '# 2. Check clean git tree (optionally create cleanup/<date> branch)',
                  'node skill/code-cleanup/scripts/check-clean-tree.mjs --project . --create-branch',
                  '',
                  '# 3. Read-only scan (--dry-run) with JSON or CLEANUP_REPORT.md output',
                  'node skill/code-cleanup/scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md',
                  '',
                  '# 4. Sync & validate all nine plugin packs',
                  'node scripts/sync-plugins.mjs --check && node scripts/validate-plugins.mjs',
                ].join('\n')}
              </pre>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Environment Variables (.env.example)</CardTitle>
              <CardDescription>Validated at startup with Zod</CardDescription>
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
        </div>
      </section>
    </div>
  );
}
