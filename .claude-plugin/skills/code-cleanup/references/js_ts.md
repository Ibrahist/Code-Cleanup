# JS / TS Cleanup Reference

## Tools Used (via local `node_modules/.bin` or `npx --no-install`)

- **Prettier** (`--list-different` / `--write`): Formatting only (`SAFE` bucket).
- **ESLint** (`--format json --fix-dry-run`): Unused imports/variables (`SAFE`), style rules (`SAFE`/`REVIEW`), complexity hotspots (`complexity`, `max-depth`, `max-lines-per-function` -> `REPORT_ONLY`).
- **TypeScript** (`tsc --noEmit --pretty false`): Type errors (`REPORT_ONLY`). Never suppress errors with `as any` or `@ts-ignore`.
- **knip** (`--reporter json`): Unused files, exports, types, dependencies (`REVIEW`, downgraded to `REPORT_ONLY` if dynamic usage is detected).
- **depcheck** (`--json`): Unused dependencies in `package.json` (`REVIEW`). Verify CLI/peer/config plugins (e.g. Tailwind, PostCSS, ESLint plugins) before removing.
- **madge** (`--circular --json .`): Circular dependency cycles (`REPORT_ONLY`).
- **jscpd** (`--reporters json`): Copy-pasted blocks (`REVIEW`). Extract shared helpers only when 3+ copies exist.

## Protected Files

Never modify `node_modules`, `dist`, `build`, `.next`, `coverage`, `migrations`, `*.d.ts`, `*.generated.*`, `package-lock.json`, `pnpm-lock.yaml`, `yarn.lock`, or `.gitignore` entries.
