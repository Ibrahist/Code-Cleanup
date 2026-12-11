import crypto from 'node:crypto';
import path from 'node:path';
import { createUnifiedDiff } from './diff.js';
function makeFindingId(tool, file, line, column, rule, message, occurrence = 0) {
    const suffix = occurrence > 0 ? `#${occurrence}` : '';
    const hash = crypto
        .createHash('sha1')
        .update(`${tool}|${file}|${line ?? 0}|${column ?? 0}|${rule}|${message}${suffix}`)
        .digest('hex')
        .slice(0, 12);
    return `${tool}-${hash}`;
}
export function deduplicateFindingIds(findings) {
    const seen = new Map();
    return findings.map((f) => {
        const baseKey = `${f.tool}|${f.file}|${f.line ?? 0}|${f.column ?? 0}|${f.rule}|${f.message}`;
        const count = seen.get(baseKey) ?? 0;
        seen.set(baseKey, count + 1);
        if (count === 0) {
            return f;
        }
        return {
            ...f,
            id: makeFindingId(f.tool, f.file, f.line, f.column ?? null, f.rule, f.message, count),
        };
    });
}
export function toRelativeFile(projectPath, filePath) {
    const abs = path.isAbsolute(filePath) ? filePath : path.resolve(projectPath, filePath);
    const rel = path.relative(path.resolve(projectPath), abs);
    return rel.replace(/\\/g, '/') || filePath.replace(/\\/g, '/');
}
export function normalizeEslintOutput(projectPath, rawJson, fileDiffs = new Map(), fileContents = new Map()) {
    if (!rawJson.trim())
        return [];
    let parsed;
    try {
        parsed = JSON.parse(rawJson);
    }
    catch {
        return [];
    }
    if (!Array.isArray(parsed))
        return [];
    const findings = [];
    for (const fileEntry of parsed) {
        const rel = toRelativeFile(projectPath, fileEntry.filePath);
        const fileDiff = fileDiffs.get(rel);
        const originalContent = fileContents.get(rel);
        const messages = fileEntry.messages ?? [];
        const fixableCount = messages.filter((m) => Boolean(m.fix)).length;
        for (const msg of messages) {
            const rule = msg.ruleId ?? 'eslint/syntax';
            const severity = msg.severity === 2 ? 'error' : 'warning';
            const isComplexityRule = rule === 'complexity' || rule === 'max-depth' || rule === 'max-lines-per-function';
            const isImportRule = rule.includes('unused') || rule.includes('import');
            const category = isComplexityRule ? 'complexity' : isImportRule ? 'lint-imports' : 'lint';
            let findingDiff;
            if (msg.fix) {
                if (fixableCount > 1 &&
                    typeof originalContent === 'string' &&
                    Array.isArray(msg.fix.range) &&
                    msg.fix.range.length === 2) {
                    const [start, end] = msg.fix.range;
                    if (start >= 0 && end <= originalContent.length && start <= end) {
                        const singleFixed = originalContent.slice(0, start) + msg.fix.text + originalContent.slice(end);
                        const isolatedDiff = createUnifiedDiff(rel, originalContent, singleFixed);
                        findingDiff = isolatedDiff || fileDiff;
                    }
                    else {
                        findingDiff = fileDiff;
                    }
                }
                else {
                    findingDiff = fileDiff;
                }
            }
            findings.push({
                id: makeFindingId('eslint', rel, msg.line ?? null, msg.column ?? null, rule, msg.message),
                tool: 'eslint',
                category,
                file: rel,
                line: msg.line ?? null,
                column: msg.column ?? null,
                rule,
                message: msg.message,
                severity,
                bucket: 'REVIEW',
                autoFixable: Boolean(msg.fix),
                status: 'pending',
                diff: findingDiff,
            });
        }
    }
    return deduplicateFindingIds(findings);
}
export function normalizePrettierOutput(projectPath, files, fileDiffs = new Map()) {
    const findings = [];
    for (const rawFile of files) {
        const trimmed = rawFile.trim();
        if (!trimmed)
            continue;
        const rel = toRelativeFile(projectPath, trimmed);
        const rule = 'prettier/format';
        const message = 'File formatting differs from Prettier configuration';
        findings.push({
            id: makeFindingId('prettier', rel, 1, null, rule, message),
            tool: 'prettier',
            category: 'formatting',
            file: rel,
            line: 1,
            rule,
            message,
            severity: 'info',
            bucket: 'SAFE',
            autoFixable: true,
            status: 'pending',
            diff: fileDiffs.get(rel),
        });
    }
    return deduplicateFindingIds(findings);
}
export function normalizeKnipOutput(projectPath, rawJson) {
    if (!rawJson.trim())
        return [];
    let parsed;
    try {
        parsed = JSON.parse(rawJson);
    }
    catch {
        return [];
    }
    const findings = [];
    const seenUnusedFiles = new Set();
    const addUnusedFile = (rawFilePath) => {
        const rel = toRelativeFile(projectPath, rawFilePath);
        if (seenUnusedFiles.has(rel))
            return;
        seenUnusedFiles.add(rel);
        const message = `Potentially unused file: ${rel}`;
        findings.push({
            id: makeFindingId('knip', rel, null, null, 'knip/unused-file', message),
            tool: 'knip',
            category: 'dead-code',
            file: rel,
            line: null,
            rule: 'knip/unused-file',
            message,
            severity: 'warning',
            bucket: 'REVIEW',
            autoFixable: false,
            status: 'pending',
        });
    };
    for (const unusedFile of parsed.files ?? []) {
        if (typeof unusedFile === 'string' && unusedFile.trim()) {
            addUnusedFile(unusedFile);
        }
    }
    for (const entry of parsed.issues ?? []) {
        const rel = toRelativeFile(projectPath, entry.file);
        for (const fileItem of entry.files ?? []) {
            const candidate = typeof fileItem === 'string'
                ? fileItem
                : (fileItem.filePath ?? fileItem.name ?? entry.file);
            if (candidate && candidate.trim()) {
                addUnusedFile(candidate);
            }
        }
        for (const exp of entry.exports ?? []) {
            const message = `Unused export "${exp.name}"`;
            findings.push({
                id: makeFindingId('knip', rel, exp.line ?? null, exp.col ?? null, 'knip/unused-export', message),
                tool: 'knip',
                category: 'dead-code',
                file: rel,
                line: exp.line ?? null,
                column: exp.col ?? null,
                rule: 'knip/unused-export',
                message,
                severity: 'warning',
                bucket: 'REVIEW',
                autoFixable: false,
                status: 'pending',
            });
        }
        for (const typ of entry.types ?? []) {
            const message = `Unused exported type "${typ.name}"`;
            findings.push({
                id: makeFindingId('knip', rel, typ.line ?? null, typ.col ?? null, 'knip/unused-type', message),
                tool: 'knip',
                category: 'dead-code',
                file: rel,
                line: typ.line ?? null,
                column: typ.col ?? null,
                rule: 'knip/unused-type',
                message,
                severity: 'warning',
                bucket: 'REVIEW',
                autoFixable: false,
                status: 'pending',
            });
        }
        for (const dep of entry.dependencies ?? []) {
            const message = `Unused dependency "${dep.name}"`;
            findings.push({
                id: makeFindingId('knip', rel, dep.line ?? null, dep.col ?? null, 'knip/unused-dependency', message),
                tool: 'knip',
                category: 'unused-dependencies',
                file: rel,
                line: dep.line ?? null,
                column: dep.col ?? null,
                rule: 'knip/unused-dependency',
                message,
                severity: 'warning',
                bucket: 'REVIEW',
                autoFixable: false,
                status: 'pending',
            });
        }
        for (const dep of entry.devDependencies ?? []) {
            const message = `Unused devDependency "${dep.name}"`;
            findings.push({
                id: makeFindingId('knip', rel, dep.line ?? null, dep.col ?? null, 'knip/unused-dev-dependency', message),
                tool: 'knip',
                category: 'unused-dependencies',
                file: rel,
                line: dep.line ?? null,
                column: dep.col ?? null,
                rule: 'knip/unused-dev-dependency',
                message,
                severity: 'info',
                bucket: 'REVIEW',
                autoFixable: false,
                status: 'pending',
            });
        }
        for (const dupGroup of entry.duplicates ?? []) {
            if (!Array.isArray(dupGroup) || dupGroup.length === 0)
                continue;
            const names = dupGroup.map((s) => s.name).filter(Boolean);
            const first = dupGroup[0];
            const message = `Duplicate exports in ${rel}: ${names.join(', ')}`;
            findings.push({
                id: makeFindingId('knip', rel, first?.line ?? null, first?.col ?? null, 'knip/duplicate-export', message),
                tool: 'knip',
                category: 'dead-code',
                file: rel,
                line: first?.line ?? null,
                column: first?.col ?? null,
                rule: 'knip/duplicate-export',
                message,
                severity: 'warning',
                bucket: 'REVIEW',
                autoFixable: false,
                status: 'pending',
            });
        }
    }
    return deduplicateFindingIds(findings);
}
export function normalizeDepcheckOutput(projectPath, rawJson) {
    if (!rawJson.trim())
        return [];
    let parsed;
    try {
        parsed = JSON.parse(rawJson);
    }
    catch {
        return [];
    }
    const findings = [];
    const pkgFile = toRelativeFile(projectPath, path.join(projectPath, 'package.json'));
    for (const dep of parsed.dependencies ?? []) {
        const message = `Unused dependency "${dep}" in package.json`;
        findings.push({
            id: makeFindingId('depcheck', pkgFile, 1, null, 'depcheck/unused-dependency', message),
            tool: 'depcheck',
            category: 'unused-dependencies',
            file: pkgFile,
            line: 1,
            rule: 'depcheck/unused-dependency',
            message,
            severity: 'warning',
            bucket: 'REVIEW',
            autoFixable: false,
            status: 'pending',
        });
    }
    for (const dep of parsed.devDependencies ?? []) {
        const message = `Unused devDependency "${dep}" in package.json`;
        findings.push({
            id: makeFindingId('depcheck', pkgFile, 1, null, 'depcheck/unused-dev-dependency', message),
            tool: 'depcheck',
            category: 'unused-dependencies',
            file: pkgFile,
            line: 1,
            rule: 'depcheck/unused-dev-dependency',
            message,
            severity: 'info',
            bucket: 'REVIEW',
            autoFixable: false,
            status: 'pending',
        });
    }
    return deduplicateFindingIds(findings);
}
export function normalizeMadgeOutput(projectPath, rawJson) {
    if (!rawJson.trim())
        return [];
    let cycles;
    try {
        cycles = JSON.parse(rawJson);
    }
    catch {
        return [];
    }
    if (!Array.isArray(cycles))
        return [];
    return deduplicateFindingIds(cycles.map((cycle) => {
        const first = toRelativeFile(projectPath, cycle[0] ?? 'unknown');
        const chain = cycle.map((c) => toRelativeFile(projectPath, c)).join(' -> ');
        const message = `Circular dependency detected: ${chain}`;
        return {
            id: makeFindingId('madge', first, 1, null, 'madge/circular-dependency', message),
            tool: 'madge',
            category: 'architecture',
            file: first,
            line: 1,
            rule: 'madge/circular-dependency',
            message,
            severity: 'warning',
            bucket: 'REPORT_ONLY',
            autoFixable: false,
            status: 'pending',
        };
    }));
}
const TSC_LINE_RE = /^(.+?)\((\d+),(\d+)\):\s+(error|warning)\s+(TS\d+):\s+(.+)$/;
export function normalizeTscOutput(projectPath, rawText) {
    if (!rawText.trim())
        return [];
    const findings = [];
    for (const line of rawText.split(/\r?\n/)) {
        const match = TSC_LINE_RE.exec(line.trim());
        if (!match)
            continue;
        const [, filePart, lineStr, colStr, level, code, msg] = match;
        if (!filePart || !lineStr || !code || !msg)
            continue;
        const rel = toRelativeFile(projectPath, filePart);
        const lineNum = Number.parseInt(lineStr, 10);
        const colNum = colStr ? Number.parseInt(colStr, 10) : null;
        findings.push({
            id: makeFindingId('tsc', rel, lineNum, colNum, code, msg),
            tool: 'tsc',
            category: 'types',
            file: rel,
            line: lineNum,
            column: colNum,
            rule: code,
            message: msg,
            severity: level === 'error' ? 'error' : 'warning',
            bucket: 'REPORT_ONLY',
            autoFixable: false,
            status: 'pending',
        });
    }
    return deduplicateFindingIds(findings);
}
export function normalizeJscpdOutput(projectPath, rawJson) {
    if (!rawJson.trim())
        return [];
    let parsed;
    try {
        parsed = JSON.parse(rawJson);
    }
    catch {
        return [];
    }
    const findings = [];
    for (const dup of parsed.duplicates ?? []) {
        const fileA = toRelativeFile(projectPath, dup.firstFile?.name ?? 'unknown');
        const fileB = toRelativeFile(projectPath, dup.secondFile?.name ?? 'unknown');
        const lineA = dup.firstFile?.startLoc?.line ?? null;
        const lineB = dup.secondFile?.startLoc?.line ?? 1;
        const message = `Duplicated block (${dup.lines ?? '?'} lines, ${dup.tokens ?? '?'} tokens) also found in ${fileB}:${lineB}`;
        findings.push({
            id: makeFindingId('jscpd', fileA, lineA, null, 'jscpd/duplication', message),
            tool: 'jscpd',
            category: 'duplication',
            file: fileA,
            line: lineA,
            rule: 'jscpd/duplication',
            message,
            severity: 'warning',
            bucket: 'REVIEW',
            autoFixable: false,
            status: 'pending',
        });
    }
    return deduplicateFindingIds(findings);
}
export function normalizeRuffOutput(projectPath, rawJson) {
    if (!rawJson.trim())
        return [];
    let parsed;
    try {
        parsed = JSON.parse(rawJson);
    }
    catch {
        return [];
    }
    if (!Array.isArray(parsed))
        return [];
    return deduplicateFindingIds(parsed.map((item) => {
        const rel = toRelativeFile(projectPath, item.filename ?? 'unknown');
        const line = item.location?.row ?? null;
        const column = item.location?.column ?? null;
        const rule = item.code ?? 'ruff';
        const message = item.message ?? 'Ruff lint finding';
        const safeFix = item.fix?.applicability === 'safe';
        return {
            id: makeFindingId('ruff', rel, line, column, rule, message),
            tool: 'ruff',
            category: safeFix ? 'lint-imports' : 'lint',
            file: rel,
            line,
            column,
            rule,
            message,
            severity: 'warning',
            bucket: safeFix ? 'SAFE' : 'REVIEW',
            autoFixable: Boolean(item.fix),
            status: 'pending',
        };
    }));
}
export function normalizeGofmtOutput(projectPath, stdout) {
    return deduplicateFindingIds(stdout
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
        .map((file) => {
        const rel = toRelativeFile(projectPath, file);
        const message = 'Go file formatting differs from gofmt';
        return {
            id: makeFindingId('gofmt', rel, 1, null, 'gofmt/format', message),
            tool: 'gofmt',
            category: 'formatting',
            file: rel,
            line: 1,
            rule: 'gofmt/format',
            message,
            severity: 'info',
            bucket: 'SAFE',
            autoFixable: true,
            status: 'pending',
        };
    }));
}
export function normalizeGolangciOutput(projectPath, rawJson) {
    if (!rawJson.trim())
        return [];
    try {
        const parsed = JSON.parse(rawJson);
        return deduplicateFindingIds((parsed.Issues ?? []).map((issue) => {
            const rel = toRelativeFile(projectPath, issue.Pos?.Filename ?? 'unknown');
            const line = issue.Pos?.Line ?? null;
            const column = issue.Pos?.Column ?? null;
            const rule = issue.FromLinter ?? 'golangci-lint';
            const message = issue.Text ?? 'Go lint finding';
            return {
                id: makeFindingId('golangci-lint', rel, line, column, rule, message),
                tool: 'golangci-lint',
                category: 'lint',
                file: rel,
                line,
                column,
                rule,
                message,
                severity: 'warning',
                bucket: 'REVIEW',
                autoFixable: false,
                status: 'pending',
            };
        }));
    }
    catch {
        return [];
    }
}
export function normalizeCargoFmtOutput(projectPath, stdout) {
    const seen = new Set();
    const findings = [];
    for (const rawLine of stdout.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line)
            continue;
        const diffMatch = /^Diff in (.+?) at line \d+/.exec(line);
        const candidate = diffMatch?.[1] ?? (line.endsWith('.rs') ? line : null);
        if (!candidate)
            continue;
        const rel = toRelativeFile(projectPath, candidate);
        if (seen.has(rel))
            continue;
        seen.add(rel);
        const message = 'Rust file formatting differs from rustfmt';
        findings.push({
            id: makeFindingId('cargo-fmt', rel, 1, null, 'cargo-fmt/format', message),
            tool: 'cargo-fmt',
            category: 'formatting',
            file: rel,
            line: 1,
            rule: 'cargo-fmt/format',
            message,
            severity: 'info',
            bucket: 'SAFE',
            autoFixable: true,
            status: 'pending',
        });
    }
    return deduplicateFindingIds(findings);
}
export function normalizeCargoClippyOutput(projectPath, ndjson) {
    if (!ndjson.trim())
        return [];
    const findings = [];
    for (const rawLine of ndjson.split(/\r?\n/)) {
        const trimmed = rawLine.trim();
        if (!trimmed.startsWith('{'))
            continue;
        let record;
        try {
            record = JSON.parse(trimmed);
        }
        catch {
            continue;
        }
        if (record.reason !== 'compiler-message' || !record.message)
            continue;
        const level = record.message.level;
        if (level !== 'warning' && level !== 'error')
            continue;
        const primarySpan = record.message.spans?.find((s) => s.is_primary) ?? record.message.spans?.[0];
        if (!primarySpan?.file_name)
            continue;
        const rel = toRelativeFile(projectPath, primarySpan.file_name);
        const line = primarySpan.line_start ?? null;
        const column = primarySpan.column_start ?? null;
        const rule = record.message.code?.code ?? 'cargo-clippy';
        const message = record.message.message ?? 'Clippy lint finding';
        findings.push({
            id: makeFindingId('cargo-clippy', rel, line, column, rule, message),
            tool: 'cargo-clippy',
            category: 'lint',
            file: rel,
            line,
            column,
            rule,
            message,
            severity: level === 'error' ? 'error' : 'warning',
            bucket: 'REPORT_ONLY',
            autoFixable: false,
            status: 'pending',
        });
    }
    return deduplicateFindingIds(findings);
}
export function normalizeFindings(params) {
    const all = [];
    if (params.eslintJson) {
        all.push(...normalizeEslintOutput(params.projectPath, params.eslintJson, params.eslintDiffs));
    }
    if (params.prettierFiles?.length) {
        all.push(...normalizePrettierOutput(params.projectPath, params.prettierFiles, params.prettierDiffs));
    }
    if (params.knipJson) {
        all.push(...normalizeKnipOutput(params.projectPath, params.knipJson));
    }
    if (params.depcheckJson) {
        all.push(...normalizeDepcheckOutput(params.projectPath, params.depcheckJson));
    }
    if (params.madgeJson) {
        all.push(...normalizeMadgeOutput(params.projectPath, params.madgeJson));
    }
    if (params.tscText) {
        all.push(...normalizeTscOutput(params.projectPath, params.tscText));
    }
    if (params.jscpdJson) {
        all.push(...normalizeJscpdOutput(params.projectPath, params.jscpdJson));
    }
    if (params.ruffJson) {
        all.push(...normalizeRuffOutput(params.projectPath, params.ruffJson));
    }
    if (params.gofmtText) {
        all.push(...normalizeGofmtOutput(params.projectPath, params.gofmtText));
    }
    if (params.golangciJson) {
        all.push(...normalizeGolangciOutput(params.projectPath, params.golangciJson));
    }
    if (params.cargoFmtText) {
        all.push(...normalizeCargoFmtOutput(params.projectPath, params.cargoFmtText));
    }
    if (params.cargoClippyNdjson) {
        all.push(...normalizeCargoClippyOutput(params.projectPath, params.cargoClippyNdjson));
    }
    return deduplicateFindingIds(all);
}
//# sourceMappingURL=normalize.js.map