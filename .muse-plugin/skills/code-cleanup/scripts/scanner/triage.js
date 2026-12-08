import fs from 'node:fs';
import path from 'node:path';
import { getGitIgnoredFiles, isProtectedFile, loadGitignorePatterns } from './config.js';
const SAFE_ESLINT_RULES = new Set([
    'no-unused-vars',
    '@typescript-eslint/no-unused-vars',
    'unused-imports/no-unused-imports',
    'prefer-const',
    'no-extra-semi',
    'semi',
    'quotes',
    'eol-last',
    'no-trailing-spaces',
    'sort-imports',
    'object-shorthand',
]);
const DYNAMIC_USAGE_PATTERNS = [
    /\bimport\s*\(/,
    /\brequire\s*\(\s*[^'"`]/,
    /React\.lazy\s*\(/,
    /@(Controller|Injectable|Module|Resolver|Get|Post|Put|Delete)\s*\(/,
    /\bexport\s+(default\s+)?async\s+function\s+(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS|metadata|generateMetadata)\b/,
];
const FRAMEWORK_ENTRY_PATTERNS = [
    /(^|\/)(app|pages)\/.*(page|layout|route|loading|error|not-found|middleware)\.(t|j)sx?$/,
    /(^|\/)(routes?|controllers?|handlers?|fixtures?|__fixtures__|__tests__|tests?)\//,
    /\.config\.(t|j|mj|cj)s$/,
];
function collectSourceText(projectPath) {
    const chunks = [];
    const walk = (dir, depth) => {
        if (depth > 4 || chunks.length > 250)
            return;
        let entries;
        try {
            entries = fs.readdirSync(dir, { withFileTypes: true });
        }
        catch {
            return;
        }
        for (const entry of entries) {
            if (entry.name === 'node_modules' ||
                entry.name === '.git' ||
                entry.name === 'dist' ||
                entry.name === '.next' ||
                entry.name === 'coverage') {
                continue;
            }
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
                walk(full, depth + 1);
            }
            else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
                try {
                    chunks.push(fs.readFileSync(full, 'utf8'));
                }
                catch {
                    // ignore unreadable file
                }
            }
        }
    };
    walk(projectPath, 0);
    return chunks.join('\n');
}
function extractSymbolOrModuleName(finding) {
    const quoted = /"([^"]+)"/.exec(finding.message);
    if (quoted?.[1])
        return quoted[1];
    const base = path.basename(finding.file, path.extname(finding.file));
    return base || null;
}
/**
 * Check if a dead-code finding may actually be dynamically loaded or a framework entrypoint.
 */
export function hasDynamicUsageRisk(finding, projectCorpus) {
    const normFile = finding.file.replace(/\\/g, '/');
    for (const pat of FRAMEWORK_ENTRY_PATTERNS) {
        if (pat.test(normFile)) {
            return {
                risky: true,
                reason: 'Matches framework route, handler, config, or test fixture convention',
            };
        }
    }
    const symbol = extractSymbolOrModuleName(finding);
    if (symbol) {
        const escaped = symbol.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const dynamicImportRe = new RegExp(`import\\s*\\([^)]*${escaped}[^)]*\\)`);
        const dynamicRequireRe = new RegExp(`require\\s*\\([^)]*${escaped}[^)]*\\)`);
        const stringLookupRe = new RegExp(`\\[\\s*['"\`]${escaped}['"\`]\\s*\\]`);
        if (dynamicImportRe.test(projectCorpus) ||
            dynamicRequireRe.test(projectCorpus) ||
            stringLookupRe.test(projectCorpus)) {
            return {
                risky: true,
                reason: `Referenced dynamically via import(), require(), or string lookup for "${symbol}"`,
            };
        }
    }
    if (DYNAMIC_USAGE_PATTERNS.some((re) => re.test(projectCorpus)) &&
        finding.rule === 'knip/unused-file') {
        const base = path.basename(normFile, path.extname(normFile));
        if (base && projectCorpus.includes(base)) {
            return {
                risky: true,
                reason: `Module name "${base}" appears alongside dynamic import/framework patterns`,
            };
        }
    }
    return { risky: false };
}
/**
 * Classify normalized findings into SAFE, REVIEW, and REPORT_ONLY buckets.
 */
export function triage(findings, options) {
    const gitIgnored = getGitIgnoredFiles(options.projectPath, Array.from(new Set(findings.map((f) => f.file))));
    const gitignorePatterns = gitIgnored === null ? loadGitignorePatterns(options.projectPath) : [];
    const needsDynamicCheck = findings.some((f) => f.tool === 'knip' || f.tool === 'depcheck');
    const corpus = needsDynamicCheck ? collectSourceText(options.projectPath) : '';
    const baselineBroken = !options.baseline.ranTests || !options.baseline.testsPassed;
    return findings.map((finding) => {
        if (isProtectedFile(finding.file, options.config.ignorePaths, gitignorePatterns, options.projectPath, gitIgnored)) {
            return {
                ...finding,
                bucket: 'REPORT_ONLY',
                autoFixable: false,
                reason: 'Protected, generated, vendored, lockfile, or gitignored path',
            };
        }
        // Rule override to 'off' should have been filtered, but respect here too;
        // 'warn' and 'error' override the finding's severity.
        const override = options.config.ruleOverrides[finding.rule];
        if (override === 'off') {
            return {
                ...finding,
                bucket: 'REPORT_ONLY',
                status: 'skipped',
                reason: 'Disabled via .cleanup.json ruleOverrides',
            };
        }
        const effectiveFinding = override === 'error'
            ? { ...finding, severity: 'error' }
            : override === 'warn'
                ? { ...finding, severity: 'warning' }
                : finding;
        if (effectiveFinding.tool === 'prettier' ||
            effectiveFinding.tool === 'gofmt' ||
            effectiveFinding.tool === 'cargo-fmt') {
            return {
                ...effectiveFinding,
                bucket: 'SAFE',
                reason: 'Deterministic formatting change with no behavioral impact',
            };
        }
        if (effectiveFinding.tool === 'madge' || effectiveFinding.tool === 'tsc') {
            return {
                ...effectiveFinding,
                bucket: 'REPORT_ONLY',
                autoFixable: false,
                reason: effectiveFinding.tool === 'madge'
                    ? 'Circular dependency requires architectural refactoring'
                    : 'Type error requires human review',
            };
        }
        if (effectiveFinding.tool === 'eslint') {
            if (effectiveFinding.rule === 'complexity' ||
                effectiveFinding.rule === 'max-depth' ||
                effectiveFinding.rule === 'max-lines-per-function') {
                return {
                    ...effectiveFinding,
                    bucket: 'REPORT_ONLY',
                    autoFixable: false,
                    reason: 'Complexity hotspot reported for manual refactoring',
                };
            }
            if (effectiveFinding.autoFixable && SAFE_ESLINT_RULES.has(effectiveFinding.rule)) {
                return {
                    ...effectiveFinding,
                    bucket: 'SAFE',
                    reason: 'Safe deterministic ESLint auto-fix (unused import/var or style)',
                };
            }
            if (effectiveFinding.autoFixable && !baselineBroken) {
                return {
                    ...effectiveFinding,
                    bucket: 'REVIEW',
                    reason: 'Auto-fixable ESLint rule requiring diff review',
                };
            }
            return {
                ...effectiveFinding,
                bucket: 'REPORT_ONLY',
                autoFixable: false,
                reason: baselineBroken
                    ? 'Restricted to formatting and safe lint auto-fixes because baseline tests are absent or failing'
                    : 'Not safely auto-fixable; requires manual fix',
            };
        }
        if (effectiveFinding.tool === 'knip' || effectiveFinding.tool === 'depcheck') {
            const risk = hasDynamicUsageRisk(effectiveFinding, corpus);
            if (risk.risky) {
                return {
                    ...effectiveFinding,
                    bucket: 'REPORT_ONLY',
                    autoFixable: false,
                    dynamicUsageDetected: true,
                    reason: `Possible false positive: ${risk.reason}`,
                };
            }
            if (baselineBroken) {
                return {
                    ...effectiveFinding,
                    bucket: 'REPORT_ONLY',
                    autoFixable: false,
                    reason: 'Dead-code removal disabled because baseline tests are absent or failing',
                };
            }
            return {
                ...effectiveFinding,
                bucket: 'REVIEW',
                reason: 'Unused export/dependency candidate; verify before deleting',
            };
        }
        if (effectiveFinding.tool === 'jscpd') {
            return {
                ...effectiveFinding,
                bucket: 'REVIEW',
                autoFixable: false,
                reason: 'Code duplication detected; consider extracting helper if 3+ copies exist',
            };
        }
        if (effectiveFinding.tool === 'ruff') {
            if (effectiveFinding.autoFixable && effectiveFinding.bucket === 'SAFE') {
                return {
                    ...effectiveFinding,
                    bucket: 'SAFE',
                    reason: 'Ruff safe auto-fix',
                };
            }
            return {
                ...effectiveFinding,
                bucket: baselineBroken ? 'REPORT_ONLY' : 'REVIEW',
                reason: 'Ruff finding requiring review',
            };
        }
        return {
            ...effectiveFinding,
            bucket: 'REPORT_ONLY',
            reason: effectiveFinding.reason ?? 'Requires human review',
        };
    });
}
/**
 * Compute an overall 0-100 project health score from triaged findings.
 */
export function calculateHealthScore(findings, toolSummaries = []) {
    let lintErrors = 0;
    let lintWarnings = 0;
    let formattingIssues = 0;
    let deadCodeCount = 0;
    let duplicationCount = 0;
    let complexityHotspots = 0;
    let typeErrors = 0;
    let circularDeps = 0;
    for (const f of findings) {
        if (f.status === 'skipped' || f.status === 'applied')
            continue;
        if (f.tool === 'prettier' || f.tool === 'gofmt' || f.tool === 'cargo-fmt') {
            formattingIssues++;
        }
        else if (f.tool === 'knip' || f.tool === 'depcheck') {
            deadCodeCount++;
        }
        else if (f.tool === 'jscpd') {
            duplicationCount++;
        }
        else if (f.tool === 'tsc') {
            typeErrors++;
        }
        else if (f.tool === 'madge') {
            circularDeps++;
        }
        else if (f.category === 'complexity') {
            complexityHotspots++;
        }
        else if (f.severity === 'error') {
            lintErrors++;
        }
        else {
            lintWarnings++;
        }
    }
    const penalty = lintErrors * 4 +
        lintWarnings * 1.5 +
        formattingIssues * 1 +
        deadCodeCount * 2 +
        duplicationCount * 3 +
        complexityHotspots * 3 +
        typeErrors * 5 +
        circularDeps * 4;
    const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
    const failedTools = toolSummaries.filter((t) => t.status === 'failed').map((t) => t.tool);
    const incomplete = failedTools.length > 0;
    return {
        score,
        incomplete,
        failedTools,
        lintErrors,
        lintWarnings,
        formattingIssues,
        deadCodeCount,
        duplicationCount,
        complexityHotspots,
        typeErrors,
        circularDeps,
    };
}
/**
 * Render CLEANUP_REPORT.md summarizing stack, baseline, health score, and triaged findings.
 */
export function generateCleanupReport(scan) {
    const safe = scan.findings.filter((f) => f.bucket === 'SAFE');
    const review = scan.findings.filter((f) => f.bucket === 'REVIEW');
    const reportOnly = scan.findings.filter((f) => f.bucket === 'REPORT_ONLY');
    const formatRows = (items) => {
        if (items.length === 0)
            return '_None._\n';
        const header = '| Tool | File | Line | Rule | Message |\n| --- | --- | --- | --- | --- |\n';
        const rows = items
            .slice(0, 100)
            .map((f) => `| \`${f.tool}\` | \`${f.file}\` | ${f.line ?? '-'} | \`${f.rule}\` | ${f.message.replace(/\|/g, '\\|')} |`)
            .join('\n');
        const suffix = items.length > 100 ? `\n\n_...and ${items.length - 100} more items._\n` : '\n';
        return `${header}${rows}${suffix}`;
    };
    return [
        '# Code Cleanup Report',
        '',
        `- **Project:** \`${scan.projectPath}\``,
        `- **Scanned At:** ${scan.scannedAt}`,
        `- **Languages:** ${scan.stack.languages.join(', ') || 'none detected'}`,
        `- **Package Manager:** ${scan.stack.packageManager}`,
        `- **Health Score:** **${scan.health.score}/100**${scan.health.incomplete
            ? ` _(incomplete — failed tools: ${(scan.health.failedTools ?? []).join(', ')})_`
            : ''}`,
        `- **Git Clean Tree:** ${scan.cleanTree.isGitRepo ? (scan.cleanTree.isClean ? 'Yes' : `Dirty (${scan.cleanTree.dirtyFiles.length} files)`) : 'Not a git repo'}`,
        '',
        '## Baseline Verification',
        '',
        `- **Tests:** ${scan.baseline.ranTests ? (scan.baseline.testsPassed ? 'PASSED' : `FAILED (exit ${scan.baseline.testExitCode})`) : 'Not configured / skipped'}`,
        `- **Build:** ${scan.baseline.ranBuild ? (scan.baseline.buildPassed ? 'PASSED' : `FAILED (exit ${scan.baseline.buildExitCode})`) : 'Not configured / skipped'}`,
        '',
        '## Summary by Bucket',
        '',
        `| Bucket | Count | Policy |`,
        `| --- | ---: | --- |`,
        `| SAFE | ${safe.length} | Deterministic formatting & safe lint auto-fixes |`,
        `| REVIEW | ${review.length} | Requires diff review and human approval |`,
        `| REPORT_ONLY | ${reportOnly.length} | Manual refactoring, dynamic-usage risk, or protected files |`,
        '',
        '## Tool Execution Summary',
        '',
        '| Tool | Status | Findings | Duration (ms) | Notes |',
        '| --- | --- | ---: | ---: | --- |',
        ...scan.toolSummaries.map((t) => `| \`${t.tool}\` | ${t.status} | ${t.findingsCount} | ${t.durationMs} | ${t.message ?? ''} |`),
        '',
        '## SAFE Findings',
        '',
        formatRows(safe),
        '## REVIEW Findings',
        '',
        formatRows(review),
        '## REPORT_ONLY Findings',
        '',
        formatRows(reportOnly),
    ].join('\n');
}
//# sourceMappingURL=triage.js.map