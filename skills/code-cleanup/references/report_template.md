# Code Cleanup Report Template

```markdown
# Code Cleanup Report

- **Project:** `<path>`
- **Branch:** `cleanup/<YYYY-MM-DD>`
- **Health Score:** `<before>/100 -> <after>/100`

## Baseline vs Final Verification

| Check | Baseline               | Final                  |
| ----- | ---------------------- | ---------------------- |
| Tests | PASSED / FAILED / NONE | PASSED / FAILED / NONE |
| Build | PASSED / FAILED / NONE | PASSED / FAILED / NONE |

## Changes Applied (One Commit per Category)

- `<sha>` `chore(cleanup): apply formatting fixes` (N files)
- `<sha>` `chore(cleanup): apply lint-imports fixes` (N files)

## Skipped or Reverted Items

- Item, bucket, and exact reason.

## Findings Requiring Human Decision

### REVIEW

- Dead code candidates, unused dependencies, and duplication blocks (3+ copies).

### REPORT_ONLY

- Type errors (`tsc`), circular dependencies (`madge`), complexity hotspots, dynamic-usage false positives, and protected files.
```
