<p align="center">
  <img src="docs/assets/code-cleanup-logo-a-lockup.svg" alt="Code Cleanup" width="420" />
</p>

# Code Cleanup

**Live Website & Usage Guides:** [https://code-cleanup.netlify.app](https://code-cleanup.netlify.app)

Audit and safely clean up messy code across any repository using one shared deterministic scanning engine (`packages/scanner`), a reusable skill (`skill/code-cleanup`), nine synced multi-agent plugin packs, and a Next.js guides & review web app (`apps/web`).

## Table of Contents

- [Core Design Principle & Hard Rules](#core-design-principle--hard-rules)
- [Architecture](#architecture)
- [How It Works (6-Step Safe Pipeline)](#how-it-works-6-step-safe-pipeline)
- [Local Setup](#local-setup)
  - [Installing the Skill Directly](#installing-the-skill-directly)
- [Using the Web Dashboard](#using-the-web-dashboard)
- [Using the CLI & Skill Scripts](#using-the-cli--skill-scripts)
- [Configuring `.cleanup.json`](#configuring-cleanupjson)
- [Supported Tools & Triage Buckets](#supported-tools--triage-buckets)
- [Sample Repositories](#sample-repositories)
- [Install in Your Tool](#install-in-your-tool)
- [Environment Variables](#environment-variables)
- [API Reference](#api-reference)
- [Docker & Untrusted Repo Sandbox](#docker--untrusted-repo-sandbox)
- [Development, Testing & Plugin Sync](#development-testing--plugin-sync)
- [CI/CD Pipeline](#cicd-pipeline)
- [GitHub Branch Protection & Secrets Checklist](#github-branch-protection--secrets-checklist)

## Core Design Principle & Hard Rules

**The AI decides, explains, and proposes edits; real deterministic tools do the checking.** Never guess what a linter, formatter, typechecker, dead-code detector, or test suite can verify. The web app never edits files automatically—every change is shown as a diff and applied only after explicit approval.

1. **Never change behavior:** report potential bugs and type errors instead of silently changing runtime logic.
2. **Never apply edits on a dirty git tree:** uncommitted changes must be committed or stashed first.
3. **Always work on a dedicated `cleanup/<YYYY-MM-DD>` branch:** never commit cleanup changes directly to `main` or `master`.
4. **Run baseline tests and build before editing:** if tests are absent or failing, restrict edits strictly to formatting and safe lint auto-fixes (`SAFE` bucket).
5. **One small commit per category:** re-run baseline tests and build after every commit; revert (`git reset --hard HEAD~1`) and report immediately on regression.
6. **Never touch generated, vendored, or ignored files:** `node_modules`, `.git`, `dist`, `build`, `.next`, `out`, `coverage`, `migrations`, `drizzle`, `vendor`, `.venv`, `venv`, `target`, `__pycache__`, lockfiles (`package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, `bun.lockb`, `Cargo.lock`, `go.sum`, `poetry.lock`, `uv.lock`), `*.min.*`, `*.d.ts`, `*.generated.*`, `*.g.ts`, `*.pb.*`, and anything matched by `.gitignore`.
7. **Check dynamic usage before deleting "unused" code:** inspect for dynamic `import()`, `require(variable)`, string/bracket lookups, public `package.json` exports, Next.js file-based routes (`page`, `layout`, `route`, `middleware`), Express handlers, NestJS decorators, React `lazy()` components, and test fixtures.
8. **Enforce commit size limits:** stop any commit touching more than `maxFilesPerCommit` files (default `30`).

## Architecture

- **Shared Scanning Engine (`packages/scanner`)**: Zero-dependency TypeScript ESM library exposing `detectStack()`, `checkCleanTree()`, `runScan()`, `normalizeFindings()`, `triage()`, and `applySafeFixes()`.
- **Skill (`skill/code-cleanup`)**: Single source of truth for workflow, hard safety rules, thin `.mjs` CLI scripts, and references.
- **Nine Plugin Packs**: Generated from `plugin.config.json` and `skill/code-cleanup/` via `node scripts/sync-plugins.mjs`.
- **Web App (`apps/web`)**: Next.js App Router + Tailwind + shadcn/ui + TanStack Query & Table + `diff2html` + Recharts + Zod + SQLite (Drizzle ORM) + SSE worker queue.

## How It Works (6-Step Safe Pipeline)

1. **Detect Stack (`detectStack`)**: Inspects manifests (`package.json`, `pnpm-workspace.yaml`, `tsconfig.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`) to identify languages, package manager (`pnpm`, `npm`, `yarn`, `bun`), frameworks (`nextjs`, `react`, `express`, `nestjs`, `vite`), test/build scripts, and installed tools.
2. **Verify Clean Tree (`checkCleanTree`)**: Checks `git status --porcelain` and prepares branch `cleanup/<YYYY-MM-DD>`.
3. **Baseline Tests & Build (`runBaselineChecks`)**: Runs the project's `test` and `build` commands before any scan edits to establish a verified baseline.
4. **Read-Only Deterministic Scan (`runScan`)**: Executes enabled tools via `spawnSync` with explicit argument arrays (never shell string interpolation) and computes unified before/after diffs in memory (`eslint --fix-dry-run`, `prettier --stdin-filepath` + LCS diff) without modifying disk.
5. **Triage & False-Positive Guard (`triage`)**: Buckets findings into `SAFE`, `REVIEW`, and `REPORT_ONLY`, downgrading `knip`/`depcheck` findings to `REPORT_ONLY` if dynamic usage patterns are found.
6. **Approve, Commit per Category & Verify (`applySafeFixes`)**: Applies approved findings grouped by category, commits each category separately, re-runs tests/build after each commit, reverts on failure, and generates `CLEANUP_REPORT.md`.

## Local Setup

```bash
pnpm install
pnpm --filter @code-cleanup/scanner build
pnpm --filter @code-cleanup/web build:worker
cp .env.example .env
pnpm dev
```

Open `http://localhost:3000`.

### Installing the Skill Directly

- **Global:** copy `skill/code-cleanup` to `~/.claude/skills/code-cleanup/`
- **Project-local:** copy `skill/code-cleanup` to `.claude/skills/code-cleanup/`

## Using the Web Dashboard

1. **Guide Home (`/`)**: Overview of the 6-step pipeline, hard rules, supported tools, API routes, plugin install commands, and CLI usage.
2. **Workspace Dashboard (`/dashboard`)**: View registered projects, trigger one-click dry-run scans, inspect past run statuses, and track project health score trends with Recharts.
3. **Register a Project (`/projects/new`)**:
   - **Local Folder**: Enter a directory path inside `ALLOWED_SCAN_ROOT` (path traversal `..` and symlink escapes outside the root are blocked).
   - **Git URL**: Paste an `http(s)://` repository URL to shallow-clone into a temporary workspace and scan immediately.
4. **Inspect a Scan Run (`/runs/[id]`)**:
   - **Progress tab**: Watch real-time SSE worker progress (`init`, `detect`, `baseline`, `scan`, `triage`, `report`, `done`).
   - **Findings tab**: Filter findings by bucket (`SAFE`, `REVIEW`, `REPORT_ONLY`), tool, severity, or file/rule search; select fixable items with checkboxes and click **Apply approved fixes** to create commits on `cleanup/<date>` with baseline vs final test comparison.
   - **Report tab**: Preview `CLEANUP_REPORT.md` and export as **Markdown** (`.md`) or **PDF** (`.pdf`).
5. **Review Individual Diffs (`/runs/[id]/diff/[findingId]`)**: Inspect side-by-side (or line-by-line on mobile) before/after diffs with `diff2html`, click **Approve** or **Skip**, or click **Explain this** (when `ANTHROPIC_API_KEY` is configured on the server) for a concise explanation of that single finding and a +/-12-line excerpt.
6. **Configure Settings (`/settings`)**: Edit global defaults or a specific project's `.cleanup.json` (ignore paths, `maxFilesPerCommit`, rule overrides, and per-tool toggles).

## Using the CLI & Skill Scripts

All scripts delegate directly to `@code-cleanup/scanner` and support `--help`:

```bash
# 1. Detect languages, package manager, frameworks, and installed tools
node skill/code-cleanup/scripts/detect-stack.mjs --project /path/to/repo

# 2. Check whether git working tree is clean (exits 2 if dirty)
node skill/code-cleanup/scripts/check-clean-tree.mjs --project /path/to/repo

# 2b. Optionally create/checkout cleanup/YYYY-MM-DD when tree is clean
node skill/code-cleanup/scripts/check-clean-tree.mjs --project /path/to/repo --create-branch

# 3. Run a read-only dry-run scan and write CLEANUP_REPORT.md
node skill/code-cleanup/scripts/run-scan.mjs --project /path/to/repo --dry-run --report CLEANUP_REPORT.md

# 4. Output full structured JSON (stack, baseline, findings, health score, report)
node skill/code-cleanup/scripts/run-scan.mjs --project /path/to/repo --dry-run --json

# 5. Apply only SAFE auto-fixes on a cleanup/<date> branch with per-commit test checks
node skill/code-cleanup/scripts/run-scan.mjs --project /path/to/repo --apply-safe --report CLEANUP_REPORT.md
```

Available flags for `run-scan.mjs`:

- `--project, -p <path>`: Target repository path (defaults to current directory).
- `--allowed-root <dir>`: Enforce containment within an allowed root directory.
- `--dry-run`: Read-only audit mode (default).
- `--apply-safe`: Apply `SAFE` auto-fixable findings on `cleanup/<date>`.
- `--skip-baseline`: Skip running the repository's test/build commands before scanning.
- `--json`: Print full JSON output to stdout.
- `--report <file>`: Write `CLEANUP_REPORT.md` relative to the target project.

## Configuring `.cleanup.json`

Place an optional `.cleanup.json` in any repository root (or edit it via `/settings` in the web UI):

```json
{
  "ignorePaths": ["generated-sdk", "fixtures"],
  "maxFilesPerCommit": 30,
  "maxDepth": 4,
  "maxComplexity": 12,
  "maxLinesPerFunction": 80,
  "minDuplicationTokens": 50,
  "ruleOverrides": {
    "no-console": "off"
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
}
```

## Supported Tools & Triage Buckets

Tools are executed via local `node_modules/.bin` or `npx --no-install` (never bundled inside `@code-cleanup/scanner`). If a tool is not installed in the target project or on `PATH`, it is recorded as `skipped-missing` without failing the scan.

| Tool                   | Language / Scope      | Checks                                                         | Default Bucket                      |
| ---------------------- | --------------------- | -------------------------------------------------------------- | ----------------------------------- |
| `prettier`             | JS / TS / JSON / MD   | Formatting differences (`--list-different` + in-memory diff)   | `SAFE`                              |
| `eslint`               | JS / TS               | Safe auto-fixes, lint warnings/errors, complexity hotspots     | `SAFE` / `REVIEW` / `REPORT_ONLY`   |
| `tsc`                  | TypeScript            | Compiler type errors (`tsc --noEmit --pretty false`)           | `REPORT_ONLY`                       |
| `knip`                 | JS / TS               | Unused files, exports, types, dependencies (`--reporter json`) | `REVIEW` (or `REPORT_ONLY` dynamic) |
| `depcheck`             | JS / TS               | Unused `dependencies` / `devDependencies` (`--json`)           | `REVIEW` (or `REPORT_ONLY` dynamic) |
| `madge`                | JS / TS               | Circular dependency cycles (`--circular --json`)               | `REPORT_ONLY`                       |
| `jscpd`                | JS / TS               | Duplicated code blocks (`--reporters json`)                    | `REVIEW`                            |
| `ruff`                 | Python (if installed) | Lint and safe fixes (`ruff check --output-format json`)        | `SAFE` / `REVIEW`                   |
| `gofmt`                | Go (if installed)     | Go formatting (`gofmt -l .`)                                   | `SAFE`                              |
| `golangci-lint`        | Go (if installed)     | Go static analysis (`golangci-lint run --out-format json`)     | `REVIEW` / `REPORT_ONLY`            |
| `cargo fmt` / `clippy` | Rust (if installed)   | Detected in stack check for Rust repositories                  | `SAFE` / `REPORT_ONLY`              |

The health score starts at `100` and deducts penalties per remaining finding (`error`: 4, `warning`: 1.5, `formatting`: 1, `deadCode`: 2, `duplication`: 3, `complexity`: 3, `typeError`: 5, `circularDep`: 4).

## Sample Repositories

Generate three local sample git repositories with intentional code issues (formatting, unused imports, dead exports, unused dependencies, circular imports, a protected `*.generated.*` file, and a dynamically imported module) for local testing or E2E verification:

```bash
node scripts/create-samples.mjs
```

This creates:

- `samples/plain-js`
- `samples/ts-react`
- `samples/express-api`

## Install in Your Tool

| Tool               | Folder                                          | Install                                                                                     | Docs                                                       |
| ------------------ | ----------------------------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Claude Code        | `.claude-plugin/` + root `skills/`, `commands/` | `claude --plugin-dir .`                                                                     | [docs/plugins/claude.md](docs/plugins/claude.md)           |
| OpenAI Codex       | `.codex-plugin/`                                | `cp -r .codex-plugin/skills/* ~/.codex/skills/`                                             | [docs/plugins/codex.md](docs/plugins/codex.md)             |
| Cursor             | `.cursor-plugin/`                               | Copy `commands/` & `skills/` to `.cursor/`                                                  | [docs/plugins/cursor.md](docs/plugins/cursor.md)           |
| Google Antigravity | `.antigravity-plugin/`                          | `cp -r .antigravity-plugin ~/.gemini/config/plugins/code-cleanup`                           | [docs/plugins/antigravity.md](docs/plugins/antigravity.md) |
| Devin              | `.devin-plugin/`                                | `devin plugins install ./.devin-plugin`                                                     | [docs/plugins/devin.md](docs/plugins/devin.md)             |
| Hermes Agent       | `.hermes-plugin/`                               | `cp -r .hermes-plugin ~/.hermes/plugins/code-cleanup && hermes plugins enable code-cleanup` | [docs/plugins/hermes.md](docs/plugins/hermes.md)           |
| Kimi Code CLI      | `.kimi-plugin/`                                 | `kimi plugin install ./.kimi-plugin`                                                        | [docs/plugins/kimi.md](docs/plugins/kimi.md)               |
| Muse Code          | `.muse-plugin/`                                 | `MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins install ./.muse-plugin --scope user`              | [docs/plugins/muse.md](docs/plugins/muse.md)               |
| OpenCode           | `.opencode/`                                    | `cp -r .opencode ~/.config/opencode`                                                        | [docs/plugins/opencode.md](docs/plugins/opencode.md)       |

## Environment Variables

| Variable                    | Default                       | Description                                       |
| --------------------------- | ----------------------------- | ------------------------------------------------- |
| `CODE_CLEANUP_MODE`         | `local`                       | `local` (no login) or `hosted` (Auth.js required) |
| `ALLOWED_SCAN_ROOT`         | `../../samples`               | Allowed root directory for local project scans    |
| `DATABASE_URL`              | `./data/code-cleanup.db`      | SQLite database path                              |
| `MAX_CONCURRENT_SCANS`      | `2`                           | Maximum concurrent worker processes               |
| `SCAN_SANDBOX_MODE`         | `host`                        | `host` or `docker` (`--network none` container)   |
| `SCAN_SANDBOX_IMAGE`        | `code-cleanup-sandbox:latest` | Sandbox container image                           |
| `ANTHROPIC_API_KEY`         | _(unset)_                     | Optional server-side key for "Explain this"       |
| `AUTH_SECRET`               | _(unset)_                     | Auth.js secret for hosted mode                    |
| `AUTH_GITHUB_ID` / `SECRET` | _(unset)_                     | GitHub OAuth credentials for hosted mode          |
| `LOG_LEVEL`                 | `info`                        | `debug`, `info`, `warn`, `error`                  |

## API Reference

- `GET /api/health` — Returns `{ status, version, db }` after verifying SQLite connectivity.
- `GET, POST /api/projects` — List projects or register a local path (within `ALLOWED_SCAN_ROOT`) / `http(s)` Git URL.
- `GET, POST /api/runs` — List runs or enqueue a scan in `worker/scan-worker.ts`.
- `GET, PATCH /api/runs/[id]` — Fetch run details and findings, or update a finding's status (`pending` / `approved` / `skipped`).
- `GET /api/runs/[id]/events` — Server-Sent Events (SSE) progress stream for live runs.
- `POST /api/runs/[id]/apply` — Apply approved findings on a `cleanup/<date>` branch with per-commit test verification.
- `GET /api/runs/[id]/report?format=md|pdf` — Export `CLEANUP_REPORT.md` as Markdown or PDF.
- `POST /api/explain` — Optional rate-limited server-side AI explanation via Anthropic SDK (single finding + excerpt only).
- `GET, PUT /api/settings` — Read or update global defaults or project `.cleanup.json`.
- `GET, POST /api/auth/[...nextauth]` — Auth.js handler active when `CODE_CLEANUP_MODE=hosted`.

## Docker & Untrusted Repo Sandbox

- **Production Web + Worker Stack (`docker/docker-compose.yml`)**:

```bash
docker compose -f docker/docker-compose.yml up -d --build
```

- **Offline Sandbox Image (`docker/Dockerfile.sandbox`)**:

```bash
docker build -f docker/Dockerfile.sandbox -t code-cleanup-sandbox:latest .
```

When `SCAN_SANDBOX_MODE=docker`, `worker/scan-worker.ts` runs scans inside `code-cleanup-sandbox:latest` with `--network none`, `--memory 1g`, `--cpus 1`, `--read-only`, and `/workspace:ro`.

### Security & Code Execution Notice

Scanning a repository executes code from that repository (such as ESLint/Prettier/Knip configs and plugins, plus `test` and `build` scripts during baseline verification). To limit blast radius:

- Child processes spawned by `@code-cleanup/scanner` receive only a minimal allow-listed environment (`PATH`, locale, temp dirs, toolchain paths) and never inherit server secrets (`ANTHROPIC_API_KEY`, `AUTH_SECRET`, OAuth secrets, or `DATABASE_URL`).
- Remote Git-URL projects scanned without `SCAN_SANDBOX_MODE=docker` automatically disable baseline script execution and repository-local `node_modules/.bin` binaries; always use `SCAN_SANDBOX_MODE=docker` when scanning untrusted repositories.

## Development, Testing & Plugin Sync

```bash
pnpm lint                                  # ESLint across monorepo
pnpm -r typecheck                          # TypeScript checks
pnpm format:check                          # Prettier check
pnpm -r test                               # Vitest suites (scanner >=80% coverage + web API tests)
pnpm build                                 # Build scanner, scan-worker, and Next.js
pnpm --filter @code-cleanup/web test:e2e   # Playwright end-to-end tests
node scripts/sync-plugins.mjs --check      # Verify all 9 plugin packs match plugin.config.json & SKILL.md
node scripts/validate-plugins.mjs          # Validate manifests, paths, versions, and safety parity
node scripts/package-skill.mjs             # Build release zips under dist-releases/
```

## CI/CD Pipeline

```mermaid
flowchart LR
  PR["PR / Push to main"] --> Lint["lint-typecheck (Node 22)"]
  Lint --> Unit["unit (Vitest >=80% scanner coverage)"]
  Unit --> Build["build (scanner + web + worker)"]
  Build --> Skill["skill-validate"]
  Skill --> Plugins["plugins-validate (sync --check + validate)"]
  Plugins --> E2E["e2e (Playwright)"]
  E2E --> Docker["docker-build"]
  Docker --> Staging["deploy-staging (GHCR + deploy.sh + /api/health)"]
  Staging --> Release["release.yml (Changesets + skill/plugin zips)"]
  Release --> ProdApprove["GitHub Environment: production (Manual Approval)"]
  ProdApprove --> ProdDeploy["deploy-production (retag staging image + DB backup + /api/health or auto-rollback)"]
```

## GitHub Branch Protection & Secrets Checklist

- **Branch Protection (`main`)**: Require PR before merging, >= 1 approval, linear history, disallow force pushes, require passing checks: `lint-typecheck (22)`, `unit (22)`, `build`, `skill-validate`, `plugins-validate`, `e2e`, `docker-build`, `codeql`, `gitleaks`, `pnpm-audit`, `trivy`.
- **GitHub Environments**: `staging` and `production` (configure Required Reviewers on `production`).
- **Secrets**: `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `AUTH_SECRET`, `DATABASE_URL`, and optional `ANTHROPIC_API_KEY`, `NPM_TOKEN`.

See [docs/operations.md](docs/operations.md) for backup, restore, and rollback procedures.
