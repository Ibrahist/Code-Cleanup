<p align="left">
  <img src="docs/assets/code-cleanup-logo-a-lockup.svg" alt="Code Cleanup" width="420" />
</p>

# Code Cleanup

Audit and safely clean up messy code across any repository using one shared deterministic scanning engine (`packages/scanner`), a reusable skill (`skill/code-cleanup`), nine synced multi-agent plugin packs, and a Next.js review dashboard (`apps/web`).

## Architecture

- **Shared Scanning Engine (`packages/scanner`)**: Zero-dependency TypeScript ESM library exposing `detectStack()`, `checkCleanTree()`, `runScan()`, `normalizeFindings()`, `triage()`, and `applySafeFixes()`.
- **Skill (`skill/code-cleanup`)**: Single source of truth for workflow, hard safety rules, thin `.mjs` CLI scripts, and references.
- **Nine Plugin Packs**: Generated from `plugin.config.json` and `skill/code-cleanup/` via `node scripts/sync-plugins.mjs`.
- **Web App (`apps/web`)**: Next.js App Router + Tailwind + shadcn/ui + TanStack Query & Table + `diff2html` + Recharts + Zod + SQLite (Drizzle ORM) + SSE worker queue.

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

## Install in Your Tool

| Tool               | Folder                 | Install                                                                                     | Docs                                                       |
| ------------------ | ---------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| Claude Code        | `.claude-plugin/`      | `claude --plugin-dir ./.claude-plugin`                                                      | [docs/plugins/claude.md](docs/plugins/claude.md)           |
| OpenAI Codex       | `.codex-plugin/`       | `cp -r .codex-plugin/skills/* ~/.codex/skills/`                                             | [docs/plugins/codex.md](docs/plugins/codex.md)             |
| Cursor             | `.cursor-plugin/`      | Copy `commands/` & `skills/` to `.cursor/`                                                  | [docs/plugins/cursor.md](docs/plugins/cursor.md)           |
| Google Antigravity | `.antigravity-plugin/` | `cp -r .antigravity-plugin ~/.gemini/config/plugins/code-cleanup`                           | [docs/plugins/antigravity.md](docs/plugins/antigravity.md) |
| Devin              | `.devin-plugin/`       | `devin plugins install ./.devin-plugin`                                                     | [docs/plugins/devin.md](docs/plugins/devin.md)             |
| Hermes Agent       | `.hermes-plugin/`      | `cp -r .hermes-plugin ~/.hermes/plugins/code-cleanup && hermes plugins enable code-cleanup` | [docs/plugins/hermes.md](docs/plugins/hermes.md)           |
| Kimi Code CLI      | `.kimi-plugin/`        | `kimi plugin install ./.kimi-plugin`                                                        | [docs/plugins/kimi.md](docs/plugins/kimi.md)               |
| Muse Code          | `.muse-plugin/`        | `MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins install ./.muse-plugin --scope user`              | [docs/plugins/muse.md](docs/plugins/muse.md)               |
| OpenCode           | `.opencode/`           | `cp -r .opencode ~/.config/opencode`                                                        | [docs/plugins/opencode.md](docs/plugins/opencode.md)       |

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

## CI/CD Pipeline

```mermaid
flowchart LR
  PR["PR / Push to main"] --> Lint["lint-typecheck (Node 20 & 22)"]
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

- **Branch Protection (`main`)**: Require PR before merging, >= 1 approval, linear history, disallow force pushes, require passing checks: `lint-typecheck (20)`, `lint-typecheck (22)`, `unit (20)`, `unit (22)`, `build`, `skill-validate`, `plugins-validate`, `e2e`, `docker-build`, `codeql`, `gitleaks`, `pnpm-audit`, `trivy`.
- **GitHub Environments**: `staging` and `production` (configure Required Reviewers on `production`).
- **Secrets**: `DEPLOY_SSH_KEY`, `DEPLOY_HOST`, `AUTH_SECRET`, `DATABASE_URL`, and optional `ANTHROPIC_API_KEY`, `NPM_TOKEN`.

See [docs/operations.md](docs/operations.md) for backup, restore, and rollback procedures.
