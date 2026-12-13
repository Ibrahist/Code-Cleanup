export interface GuideNavItem {
  href: string;
  label: string;
  shortLabel: string;
  description: string;
}

export const GUIDE_NAV_ITEMS: GuideNavItem[] = [
  {
    href: '/',
    label: 'Overview',
    shortLabel: 'Overview',
    description: 'High-level tour of Code Cleanup, its 6-step safe pipeline, and where to start.',
  },
  {
    href: '/guides/quickstart',
    label: 'Quickstart',
    shortLabel: 'Quickstart',
    description: 'Install Node 22+, run your first read-only audit, and safely apply fixes.',
  },
  {
    href: '/guides/cli',
    label: 'CLI & Scripts',
    shortLabel: 'CLI',
    description: 'Complete reference for detect-stack, check-clean-tree, and run-scan flags.',
  },
  {
    href: '/guides/plugins',
    label: '9 Agent Plugins',
    shortLabel: 'Plugins',
    description:
      'Install and invoke Code Cleanup in Claude Code, Codex, Cursor, Antigravity, and 5 more.',
  },
  {
    href: '/guides/safety',
    label: 'Safety & Tools',
    shortLabel: 'Safety',
    description: '8 hard rules, triage buckets, protected paths, tool matrix, and health scoring.',
  },
  {
    href: '/guides/configuration',
    label: 'Configuration',
    shortLabel: 'Config',
    description: '.cleanup.json options, rule overrides, sandbox isolation, env vars, and CI/CD.',
  },
];

export const WORKFLOW_STEPS = [
  {
    num: '01',
    step: 'Detect Stack',
    fn: 'detectStack()',
    detail:
      'Inspects package.json, lockfiles (pnpm, npm, yarn, bun.lock / bun.lockb), tsconfig.json, pyproject.toml, go.mod, and Cargo.toml to detect languages, frameworks, test/build scripts (requiring an actual test suite before assuming pytest), and installed binaries.',
  },
  {
    num: '02',
    step: 'Clean Tree & Branch',
    fn: 'checkCleanTree() / ensureCleanupBranch()',
    detail:
      'Refuses to apply fixes on a dirty git working tree. Creates a fresh cleanup/YYYY-MM-DD branch (automatically suffixing -2, -3, ... if an older branch points to a stale commit) so main/master is never modified directly.',
  },
  {
    num: '03',
    step: 'Baseline Verification',
    fn: 'runBaselineChecks()',
    detail:
      'Runs the repository’s own test and build commands before editing. If baseline was skipped during scanning, applySafeFixes() runs it before the first commit; if no test or build check exists to verify safety, applying is refused unless --allow-unverified is explicitly passed.',
  },
  {
    num: '04',
    step: 'Deterministic Scan',
    fn: 'runScan()',
    detail:
      'Runs enabled static tools via spawnSync argument arrays with a minimal allow-listed environment (never leaking server secrets). Uses two-pass ESLint (messages without --fix-dry-run, then isolated per-finding diffs), Prettier in-memory diffs, Knip v5, Madge with TypeScript extensions, Ruff, golangci-lint v1/v2, and Cargo fmt/clippy.',
  },
  {
    num: '05',
    step: 'Triage & Pitfall Guard',
    fn: 'triage()',
    detail:
      'Buckets every finding into SAFE, REVIEW, or REPORT_ONLY. Protects generated/vendored/lockfile paths and .gitignore rules via git check-ignore, downgrades dead-code candidates when dynamic import(), require(var), string lookups, or framework routes are present, and flags crashed tools so the health score is marked incomplete.',
  },
  {
    num: '06',
    step: 'Selective Apply & Auto-Revert',
    fn: 'applySafeFixes()',
    detail:
      'Applies only explicitly approved findings (using ESLint fix ranges and Ruff --select + per-location checks instead of blanket --fix), commits one category at a time ignoring untracked build artifacts (enforcing maxFilesPerCommit, default 30), re-runs tests & build after each commit, reverts + runs git clean -fd on regression, and writes CLEANUP_REPORT.md.',
  },
];

export const HARD_RULES = [
  'Never change behavior: report potential bugs and type errors instead of silently altering runtime logic.',
  'Never edit on a dirty git tree: check-clean-tree stops and reports uncommitted files first.',
  'Always work on a fresh cleanup/<date> branch — never commit cleanup edits directly to main or reuse a stale branch.',
  'Verify with baseline tests and/or build BEFORE editing; if no check can verify safety, refuse to apply unless explicitly opted in.',
  'One small commit per category, applying only approved findings; re-run tests/build after each commit and auto-revert + clean untracked files on regression.',
  'Never touch generated, vendored, lockfiles, node_modules, dist, build, .next, coverage, migrations, or .gitignore paths (verified via git check-ignore).',
  'Never delete "unused" code without checking dynamic import(), require(variable), string lookups, public exports, Next.js routes, Express/NestJS handlers, React.lazy(), or test fixtures.',
  'Stop any commit touching more than maxFilesPerCommit (~30 files).',
];

export const TOOL_MATRIX = [
  {
    tool: 'prettier',
    scope: 'JS / TS / JSON / MD',
    checks: 'Formatting differences (--list-different & in-memory unified diff)',
    bucket: 'SAFE',
    autoFix: 'Yes (--write on approved files)',
  },
  {
    tool: 'eslint',
    scope: 'JS / TS',
    checks:
      'Two-pass scan: full message pass + isolated per-finding diffs; forwards maxDepth, maxComplexity, maxLinesPerFunction via --rule',
    bucket: 'SAFE / REVIEW / REPORT_ONLY',
    autoFix: 'Selective approved fix.range edits only',
  },
  {
    tool: 'tsc',
    scope: 'TypeScript',
    checks: 'Type errors via tsc --noEmit --pretty false (crash detection enabled)',
    bucket: 'REPORT_ONLY',
    autoFix: 'No',
  },
  {
    tool: 'knip',
    scope: 'JS / TS',
    checks:
      'Unused files (v5 issues[].files), exports, types, dependencies, devDependencies, and duplicates (--reporter json)',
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
    checks: 'Circular import cycles (--circular --json --extensions ts,tsx,js,jsx,mjs,cjs)',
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
    autoFix: 'Selective --select + per-location isolation',
  },
  {
    tool: 'gofmt / golangci-lint',
    scope: 'Go (if installed)',
    checks:
      'Go formatting (gofmt -l) and static linters (auto-detects v2 --output.json.path stdout vs v1 --out-format json)',
    bucket: 'SAFE / REVIEW',
    autoFix: 'gofmt -w',
  },
  {
    tool: 'cargo fmt / clippy',
    scope: 'Rust (if installed)',
    checks:
      'Rust formatting (cargo fmt --check) and Clippy JSON diagnostics (cargo clippy --message-format=json)',
    bucket: 'SAFE / REVIEW / REPORT_ONLY',
    autoFix: 'cargo fmt / rustfmt on approved files',
  },
];

export interface PluginPackGuide {
  tool: string;
  folder: string;
  install: string;
  invoke: string;
  notes: string;
  status: 'Verified' | 'Experimental';
}

export const PLUGIN_PACKS: PluginPackGuide[] = [
  {
    tool: 'Claude Code',
    folder: '.claude-plugin/ + root skills/, commands/',
    install: 'claude --plugin-dir .',
    invoke: '/code-cleanup or /code-cleanup-scan',
    notes:
      'Manifests (plugin.json, marketplace.json) live in .claude-plugin/; skills/ and commands/ sit at the plugin root and invoke ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/*.mjs.',
    status: 'Verified',
  },
  {
    tool: 'OpenAI Codex',
    folder: '.codex-plugin/',
    install: 'cp -r .codex-plugin/skills/* ~/.codex/skills/',
    invoke: '$code-cleanup or $code-cleanup-scan',
    notes:
      'Load .codex-plugin/ directly in Codex or copy its skills/ directory into .agents/skills/ or ~/.codex/skills/. Ships bundled scanner scripts.',
    status: 'Verified',
  },
  {
    tool: 'Cursor',
    folder: '.cursor-plugin/',
    install: 'Copy .cursor-plugin/commands/ & skills/ into .cursor/',
    invoke: '/code-cleanup or /code-cleanup-scan',
    notes:
      'Includes plugin.json, rules/code-cleanup.mdc, commands/, and skills/ with the bundled zero-dep scanner.',
    status: 'Verified',
  },
  {
    tool: 'Google Antigravity',
    folder: '.antigravity-plugin/',
    install: 'cp -r .antigravity-plugin ~/.gemini/config/plugins/code-cleanup',
    invoke: 'Use code-cleanup skill or agent prompts',
    notes:
      'Includes strict plugin.json manifest, skills/, agents/, and always-active rules/AGENTS.md.',
    status: 'Verified',
  },
  {
    tool: 'Devin',
    folder: '.devin-plugin/',
    install: 'devin plugins install ./.devin-plugin',
    invoke: '/code-cleanup:code-cleanup or /code-cleanup:code-cleanup-scan',
    notes:
      'Add via Devin Plugins (Personal, Org, or Enterprise scope). Includes AGENTS.md and bundled skills/.',
    status: 'Verified',
  },
  {
    tool: 'Hermes Agent',
    folder: '.hermes-plugin/',
    install:
      'cp -r .hermes-plugin ~/.hermes/plugins/code-cleanup && hermes plugins enable code-cleanup',
    invoke: 'code-cleanup / code-cleanup-scan registered via ctx.register_skill',
    notes: 'Verify installation with hermes plugins doctor code-cleanup --ci.',
    status: 'Verified',
  },
  {
    tool: 'Kimi Code CLI',
    folder: '.kimi-plugin/',
    install: 'kimi plugin install ./.kimi-plugin',
    invoke: '/code-cleanup or /code-cleanup-scan',
    notes: 'Install via /plugins in Kimi Code CLI or the CLI command above.',
    status: 'Verified',
  },
  {
    tool: 'Muse Code',
    folder: '.muse-plugin/',
    install: 'MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins install ./.muse-plugin --scope user',
    invoke: 'Approve with MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins approve code-cleanup',
    notes:
      'Muse Code plugin support is currently experimental and uses a minimal plugin.json alongside portable SKILL.md files.',
    status: 'Experimental',
  },
  {
    tool: 'OpenCode',
    folder: '.opencode/',
    install: 'cp -r .opencode ~/.config/opencode',
    invoke: '/code-cleanup or /code-cleanup-scan in the OpenCode TUI',
    notes:
      'Can also be placed at the target repository root; includes commands/, agents/, plugins/code-cleanup.ts, and bundled skills/.',
    status: 'Verified',
  },
];

export const RUN_SCAN_FLAGS = [
  {
    flag: '--project, -p <path>',
    defaultValue: 'Current directory (cwd)',
    purpose: 'Target repository directory to inspect or clean.',
  },
  {
    flag: '--dry-run',
    defaultValue: 'true (default)',
    purpose: 'Read-only audit mode. Computes diffs in memory without modifying any files.',
  },
  {
    flag: '--apply-safe',
    defaultValue: 'false',
    purpose:
      'Apply approved SAFE auto-fixable findings on a fresh cleanup/<date> branch with per-commit verification.',
  },
  {
    flag: '--skip-baseline',
    defaultValue: 'false',
    purpose:
      'Skip baseline test/build execution during dry-run. When paired with --apply-safe, baseline checks still run before the first commit.',
  },
  {
    flag: '--allow-unverified',
    defaultValue: 'false',
    purpose:
      'Explicit opt-in required to apply fixes when a repository has no passing test or build script to verify regressions.',
  },
  {
    flag: '--config-json <json>',
    defaultValue: '(unset)',
    purpose: 'Pass inline JSON config overrides (merged over defaults and .cleanup.json).',
  },
  {
    flag: '--config-file <path>',
    defaultValue: '(unset)',
    purpose: 'Load JSON config overrides from a file path.',
  },
  {
    flag: '--allowed-root <dir>',
    defaultValue: '(unset)',
    purpose: 'Enforce realpath containment so --project cannot escape the allowed root directory.',
  },
  {
    flag: '--report <file>',
    defaultValue: '(unset)',
    purpose: 'Write CLEANUP_REPORT.md relative to the target project.',
  },
  {
    flag: '--json',
    defaultValue: 'false',
    purpose: 'Emit structured JSON ({ scan, apply }) to stdout instead of Markdown.',
  },
];

export const CLEANUP_CONFIG_EXAMPLE = `{
  "ignorePaths": ["generated-sdk", "fixtures"],
  "maxFilesPerCommit": 30,
  "maxDepth": 4,
  "maxComplexity": 12,
  "maxLinesPerFunction": 80,
  "minDuplicationTokens": 50,
  "ruleOverrides": {
    "no-console": "off",
    "prefer-const": "error",
    "no-unused-vars": "warn"
  },
  "tools": {
    "eslint": true,
    "prettier": true,
    "knip": true,
    "depcheck": true,
    "madge": true,
    "tsc": true,
    "jscpd": true,
    "ruff": true,
    "gofmt": true,
    "golangci-lint": true,
    "cargo-fmt": true,
    "cargo-clippy": true
  }
}`;

export const ENV_VARS = [
  {
    name: 'CODE_CLEANUP_MODE',
    def: 'local',
    desc: 'local (loopback-bound, Origin/Host/JSON guarded) or hosted (Auth.js GitHub OAuth required).',
  },
  {
    name: 'ALLOWED_SCAN_ROOT',
    def: './samples',
    desc: 'Root boundary enforced by resolveSafeProjectPath() to block .. traversal & symlink escapes.',
  },
  {
    name: 'ALLOWED_HOSTS',
    def: '127.0.0.1,localhost',
    desc: 'Comma-separated Host/Origin allow-list enforced by request security middleware.',
  },
  {
    name: 'SCAN_SANDBOX_MODE',
    def: 'host',
    desc: 'host or docker (runs untrusted repos in Dockerfile.sandbox with --network none & --read-only, forwarding settings via --config-json).',
  },
  {
    name: 'SCAN_SANDBOX_IMAGE',
    def: 'code-cleanup-sandbox:latest',
    desc: 'Docker image used when SCAN_SANDBOX_MODE=docker.',
  },
  {
    name: 'DATABASE_URL',
    def: './data/code-cleanup.db',
    desc: 'SQLite database path (WAL mode; backed up safely via better-sqlite3 .backup() in scripts/deploy.sh).',
  },
  {
    name: 'MAX_CONCURRENT_SCANS',
    def: '2',
    desc: 'Maximum simultaneous scan-worker child processes; orphaned/crashed runs are marked failed automatically.',
  },
  {
    name: 'ANTHROPIC_API_KEY / ANTHROPIC_MODEL',
    def: '(unset) / claude-sonnet-5-5',
    desc: 'Optional server-only Anthropic key and model used for single-finding explanations (never inherited by scanner child processes).',
  },
  {
    name: 'AUTH_SECRET / AUTH_GITHUB_* / AUTH_ALLOWED_USERS',
    def: '(unset)',
    desc: 'Required in hosted mode (refuses startup if missing/placeholder; AUTH_ALLOWED_USERS is deny-by-default).',
  },
];

export const HEALTH_WEIGHTS = [
  { category: 'Type Errors (tsc)', penalty: '-5 pts each' },
  { category: 'Lint Errors', penalty: '-4 pts each' },
  { category: 'Circular Dependencies (madge)', penalty: '-4 pts each' },
  { category: 'Duplication Blocks (jscpd)', penalty: '-3 pts each' },
  { category: 'Complexity Hotspots', penalty: '-3 pts each' },
  { category: 'Dead Code / Unused Deps (knip / depcheck)', penalty: '-2 pts each' },
  { category: 'Lint Warnings', penalty: '-1.5 pts each' },
  { category: 'Formatting Differences', penalty: '-1 pt each' },
];
