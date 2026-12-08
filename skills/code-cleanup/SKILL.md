---
name: code-cleanup
description: Audit and safely clean up messy code, formatting, lint errors, dead code, unused dependencies, complexity hotspots, and duplication in any project without changing behavior. Use whenever the user asks to clean up, refactor, tidy, lint, format, find dead code, remove unused imports/exports, deduplicate code, or improve code quality.
---

# Code Cleanup

Audit and clean repositories using real deterministic tools (`eslint`, `prettier`, `knip`, `depcheck`, `madge`, `tsc`, `jscpd`, `ruff`, `gofmt`, `golangci-lint`, `cargo fmt`/`clippy`, and the project's own tests). Never guess what a tool can verify.

## Hard Rules (Non-Negotiable)

1. **Never change behavior.** Report potential bugs and type errors; never silently alter runtime logic.
2. **Never run edits on a dirty git tree.** Run `check-clean-tree.mjs` first; if uncommitted changes exist, stop and ask the user before making edits.
3. **Always work on a new branch `cleanup/<date>`.** Never commit cleanup changes directly to `main` or `master`.
4. **Baseline tests and build BEFORE editing.** Run the project's tests and build first. If tests are absent or failing, restrict edits strictly to formatting and safe lint auto-fixes (`SAFE` bucket only).
5. **One small commit per category.** Apply one category at a time (e.g., `formatting`, `lint-imports`, `lint`). Re-run tests after each commit; immediately revert (`git reset --hard HEAD~1`) and report if tests or build break.
6. **Never touch generated, vendored, or ignored files.** Skip `node_modules`, `dist`, `build`, `.next`, `coverage`, `migrations`, lockfiles, `*.generated.*`, `*.d.ts`, vendored code, and anything in `.gitignore`.
7. **Never delete "unused" code without checking dynamic usage.** Verify `import()`, `require(variable)`, string lookups, public package exports, Next.js file-based routes, Express handlers, NestJS decorators, React `lazy()` components, and test fixtures. See `references/dead_code_pitfalls.md`. When unsure, report instead of deleting.
8. **Stop if one commit touches more than ~30 files** (`maxFilesPerCommit` in `.cleanup.json`).

## Workflow

Run the bundled scripts shipped in this skill's `scripts/` directory (resolve paths relative to the installed skill directory):

1. **Detect Stack**
   Run:

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/detect-stack.mjs --project .
   ```

   Confirm detected languages, package manager, test/build commands, and installed tools.

2. **Check Git Clean Tree & Branch**
   Run:

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/check-clean-tree.mjs --project .
   ```

   If `isClean` is false (and you are not doing `--dry-run`), stop and ask the user to commit or stash first. Otherwise create/checkout `cleanup/YYYY-MM-DD`.

3. **Run Baseline + Deterministic Scan (Read-Only)**
   Run:

   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/run-scan.mjs --project . --dry-run
   ```

   Add `--json` for machine-readable output or `--report CLEANUP_REPORT.md` to write the report.
   Load language notes from `references/js_ts.md` or `references/python.md` as needed.

4. **Triage Findings**
   - **SAFE:** Formatting (`prettier`, `gofmt`, `cargo fmt`) and safe deterministic lint auto-fixes (`no-unused-vars` / unused imports, `prefer-const`).
   - **REVIEW:** Auto-fixable lint rules requiring review, dead exports/files/dependencies (after checking `references/dead_code_pitfalls.md`), duplication (extract only at 3+ copies).
   - **REPORT_ONLY:** Type errors (`tsc`), circular dependencies (`madge`), complexity hotspots (`complexity`, `max-depth`, `max-lines-per-function`), dynamic-usage candidates, protected/generated files.

5. **Fix & Verify (Skip in `--dry-run`)**
   - Apply `SAFE` categories first, one commit per category.
   - Apply approved `REVIEW` items one at a time, showing the diff and asking confirmation for removals.
   - Re-run tests and build after every commit; revert and report immediately if any check regresses.

6. **Write `CLEANUP_REPORT.md`**
   Use the structure in `references/report_template.md` (or output from `run-scan.mjs`).

## Style Guardrails

- Prefer small, single-purpose named functions with shallow nesting and early returns.
- Extract duplicated logic only when 3+ non-trivial copies exist.
- Rename symbols only when clearly more accurate; preserve public APIs.
- Match the repository's existing conventions; never add new dependencies without asking.

## Required Final Output

Provide:

1. Short summary of what changed (commits and files touched).
2. What was skipped and why (including any missing tools or dynamic-usage false positives).
3. Baseline vs final test and build results.
4. `REVIEW` / `REPORT_ONLY` items requiring human decision.
