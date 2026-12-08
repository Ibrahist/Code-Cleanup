---
name: code-cleanup-scan
description: Read-only Code Cleanup scan (--dry-run). Detects stack, runs linters/formatters/dead-code/duplication tools, triages findings, and writes CLEANUP_REPORT.md without editing files.
---

<!-- generated, do not edit -->

# Code Cleanup Scan (Read-Only)

Run the deterministic Code Cleanup audit in `--dry-run` mode without modifying any files.

## Hard Rules (Non-Negotiable)

1. **Never change behavior.** Report potential bugs and type errors; never silently alter runtime logic.
2. **Never run edits on a dirty git tree.** Run `check-clean-tree.mjs` first; if uncommitted changes exist, stop and ask the user before making edits.
3. **Always work on a new branch `cleanup/<date>`.** Never commit cleanup changes directly to `main` or `master`.
4. **Baseline tests and build BEFORE editing.** Run the project's tests and build first. If tests are absent or failing, restrict edits strictly to formatting and safe lint auto-fixes (`SAFE` bucket only).
5. **One small commit per category.** Apply one category at a time (e.g., `formatting`, `lint-imports`, `lint`). Re-run tests after each commit; immediately revert (`git reset --hard HEAD~1`) and report if tests or build break.
6. **Never touch generated, vendored, or ignored files.** Skip `node_modules`, `dist`, `build`, `.next`, `coverage`, `migrations`, lockfiles, `*.generated.*`, `*.d.ts`, vendored code, and anything in `.gitignore`.
7. **Never delete "unused" code without checking dynamic usage.** Verify `import()`, `require(variable)`, string lookups, public package exports, Next.js file-based routes, Express handlers, NestJS decorators, React `lazy()` components, and test fixtures. See `references/dead_code_pitfalls.md`. When unsure, report instead of deleting.
8. **Stop if one commit touches more than ~30 files** (`maxFilesPerCommit` in `.cleanup.json`).

## Commands

```bash
node ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/detect-stack.mjs --project .
node ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/check-clean-tree.mjs --project .
node ${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md
```
