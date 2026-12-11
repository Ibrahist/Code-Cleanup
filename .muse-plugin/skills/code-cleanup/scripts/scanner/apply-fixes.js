import fs from 'node:fs';
import path from 'node:path';
import { checkCleanTree, ensureCleanupBranch } from './check-clean-tree.js';
import { getGitIgnoredFiles, isProtectedFile, loadCleanupConfig, loadGitignorePatterns, resolveSafeProjectPath, } from './config.js';
import { detectStack } from './detect-stack.js';
import { checkBinaryInstalled, execCommand, resolveJsToolCommand, resolveLocalBin, } from './exec.js';
import { toRelativeFile } from './normalize.js';
import { runBaselineChecks } from './run-scan.js';
function applyNonOverlappingEdits(original, edits) {
    const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end);
    let out = '';
    let cursor = 0;
    for (const edit of sorted) {
        if (edit.start < cursor ||
            edit.start < 0 ||
            edit.end > original.length ||
            edit.start > edit.end) {
            continue;
        }
        out += original.slice(cursor, edit.start) + edit.text;
        cursor = edit.end;
    }
    out += original.slice(cursor);
    return out;
}
function computeLineStarts(text) {
    const starts = [0];
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '\n') {
            starts.push(i + 1);
        }
    }
    return starts;
}
function rowColToOffset(text, lineStarts, row, col) {
    const lineIdx = Math.max(0, row - 1);
    if (lineIdx >= lineStarts.length) {
        return text.length;
    }
    const lineStart = lineStarts[lineIdx];
    const lineEnd = lineIdx + 1 < lineStarts.length ? lineStarts[lineIdx + 1] : text.length;
    const lineText = text.slice(lineStart, lineEnd);
    const chars = Array.from(lineText);
    const targetChars = Math.max(0, Math.min(chars.length, col - 1));
    let offset = lineStart;
    for (let i = 0; i < targetChars; i++) {
        offset += chars[i].length;
    }
    return offset;
}
function consumeMatchingFinding(remaining, rule, line, column, message) {
    const matchers = [
        (f) => f.rule === rule &&
            f.line === line &&
            (f.column == null || column == null || f.column === column) &&
            f.message === message,
        (f) => f.rule === rule &&
            f.line === line &&
            (f.column == null || column == null || f.column === column),
        (f) => f.rule === rule && f.line === line,
    ];
    for (const matcher of matchers) {
        const idx = remaining.findIndex(matcher);
        if (idx !== -1) {
            remaining.splice(idx, 1);
            return true;
        }
    }
    return false;
}
function applySelectiveEslintFixes(projectPath, eslintFindings) {
    const eslintFiles = Array.from(new Set(eslintFindings.map((f) => f.file)));
    const inv = resolveJsToolCommand(projectPath, 'eslint', [
        '--format',
        'json',
        '--no-error-on-unmatched-pattern',
        ...eslintFiles,
    ]);
    const res = execCommand(inv.command, inv.args, { cwd: projectPath });
    if (res.missingBinary) {
        return { ok: false, message: 'eslint binary not found' };
    }
    // ESLint returns exit code 1 when lint errors exist
    if ((res.exitCode !== 0 && res.exitCode !== 1) || !res.stdout.trim().startsWith('[')) {
        return { ok: false, message: res.stderr.trim() || 'eslint inspection failed before apply' };
    }
    let parsed;
    try {
        const raw = JSON.parse(res.stdout);
        if (!Array.isArray(raw)) {
            return { ok: false, message: 'eslint returned non-array JSON output' };
        }
        parsed = raw;
    }
    catch {
        return { ok: false, message: 'Failed to parse ESLint JSON output' };
    }
    for (const entry of parsed) {
        const rel = toRelativeFile(projectPath, entry.filePath);
        const remaining = eslintFindings.filter((f) => f.file === rel);
        if (remaining.length === 0)
            continue;
        const abs = path.isAbsolute(entry.filePath)
            ? entry.filePath
            : path.resolve(projectPath, entry.filePath);
        if (!fs.existsSync(abs))
            continue;
        const original = fs.readFileSync(abs, 'utf8');
        const edits = [];
        for (const msg of entry.messages ?? []) {
            if (!msg.fix || !Array.isArray(msg.fix.range) || msg.fix.range.length !== 2)
                continue;
            const rule = msg.ruleId ?? 'eslint/syntax';
            const matched = consumeMatchingFinding(remaining, rule, msg.line ?? null, msg.column ?? null, msg.message);
            if (matched) {
                edits.push({
                    start: msg.fix.range[0],
                    end: msg.fix.range[1],
                    text: msg.fix.text,
                });
            }
        }
        if (edits.length > 0) {
            const updated = applyNonOverlappingEdits(original, edits);
            if (updated !== original) {
                fs.writeFileSync(abs, updated, 'utf8');
            }
        }
    }
    return { ok: true };
}
function applySelectiveRuffFixes(projectPath, ruffFindings) {
    const ruffBin = resolveLocalBin(projectPath, 'ruff') ?? 'ruff';
    const ruffFiles = Array.from(new Set(ruffFindings.map((f) => f.file)));
    const ruleCodes = Array.from(new Set(ruffFindings.map((f) => f.rule).filter((r) => Boolean(r) && r !== 'ruff')));
    const checkArgs = [
        'check',
        '--output-format',
        'json',
        ...(ruleCodes.length > 0 ? ['--select', ruleCodes.join(',')] : []),
        ...ruffFiles,
    ];
    const res = execCommand(ruffBin, checkArgs, { cwd: projectPath });
    if (res.missingBinary) {
        return { ok: false, message: 'ruff binary not found' };
    }
    if (res.exitCode !== 0 && res.exitCode !== 1) {
        return { ok: false, message: res.stderr.trim() || 'ruff check failed before apply' };
    }
    let entries;
    try {
        const raw = JSON.parse(res.stdout || '[]');
        if (!Array.isArray(raw)) {
            return { ok: false, message: 'ruff returned non-array JSON output' };
        }
        entries = raw;
    }
    catch {
        return { ok: false, message: 'Failed to parse ruff JSON output' };
    }
    const byFile = new Map();
    for (const item of entries) {
        if (!item.filename)
            continue;
        const rel = toRelativeFile(projectPath, item.filename);
        const list = byFile.get(rel) ?? [];
        list.push(item);
        byFile.set(rel, list);
    }
    for (const file of ruffFiles) {
        const fileEntries = byFile.get(file) ?? [];
        const remaining = ruffFindings.filter((f) => f.file === file);
        if (remaining.length === 0)
            continue;
        const matchedEntries = [];
        let unapprovedFixableCount = 0;
        for (const item of fileEntries) {
            if (!item.fix)
                continue;
            const rule = item.code ?? 'ruff';
            const line = item.location?.row ?? null;
            const column = item.location?.column ?? null;
            const message = item.message ?? 'Ruff lint finding';
            if (consumeMatchingFinding(remaining, rule, line, column, message)) {
                matchedEntries.push(item);
            }
            else {
                unapprovedFixableCount++;
            }
        }
        if (matchedEntries.length === 0)
            continue;
        const allHaveEdits = matchedEntries.every((item) => Array.isArray(item.fix?.edits) && (item.fix?.edits?.length ?? 0) > 0);
        if (allHaveEdits) {
            const abs = path.resolve(projectPath, file);
            if (!fs.existsSync(abs))
                continue;
            const original = fs.readFileSync(abs, 'utf8');
            const lineStarts = computeLineStarts(original);
            const edits = [];
            for (const item of matchedEntries) {
                for (const edit of item.fix?.edits ?? []) {
                    if (!edit.location?.row ||
                        !edit.location?.column ||
                        !edit.end_location?.row ||
                        !edit.end_location?.column) {
                        continue;
                    }
                    const start = rowColToOffset(original, lineStarts, edit.location.row, edit.location.column);
                    const end = rowColToOffset(original, lineStarts, edit.end_location.row, edit.end_location.column);
                    edits.push({ start, end, text: edit.content ?? '' });
                }
            }
            if (edits.length > 0) {
                const updated = applyNonOverlappingEdits(original, edits);
                if (updated !== original) {
                    fs.writeFileSync(abs, updated, 'utf8');
                }
            }
        }
        else if (unapprovedFixableCount === 0) {
            const fileRules = Array.from(new Set(matchedEntries.map((m) => m.code).filter((c) => Boolean(c))));
            const fixRes = execCommand(ruffBin, [
                'check',
                '--fix',
                ...(fileRules.length > 0 ? ['--select', fileRules.join(',')] : []),
                file,
            ], { cwd: projectPath });
            if (fixRes.exitCode !== 0 && fixRes.exitCode !== 1) {
                return { ok: false, message: fixRes.stderr.trim() || 'ruff check --fix failed' };
            }
        }
        else {
            return {
                ok: false,
                message: `Cannot isolate approved Ruff fixes in ${file}: ${unapprovedFixableCount} unapproved fixable finding(s) share the selected rules and ruff did not provide edit ranges`,
            };
        }
    }
    return { ok: true };
}
/**
 * Apply a single unified diff to file text in memory using the line counts in each @@ header.
 * Returns null if hunks do not match cleanly or are truncated.
 */
export function applyUnifiedDiffText(original, diffText) {
    const lines = original.split(/\r?\n/);
    const diffLines = diffText.split(/\r?\n/);
    const hunkHeaderRe = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
    const result = [];
    let srcIdx = 0;
    let i = 0;
    while (i < diffLines.length) {
        const line = diffLines[i] ?? '';
        const match = hunkHeaderRe.exec(line);
        if (!match) {
            i++;
            continue;
        }
        const oldStart = Number.parseInt(match[1] ?? '1', 10);
        const oldCount = match[2] !== undefined ? Number.parseInt(match[2], 10) : 1;
        const newCount = match[4] !== undefined ? Number.parseInt(match[4], 10) : 1;
        const hunkStartOld = oldCount === 0 ? Math.max(0, oldStart) : Math.max(0, oldStart - 1);
        if (hunkStartOld < srcIdx || hunkStartOld > lines.length) {
            return null;
        }
        while (srcIdx < hunkStartOld && srcIdx < lines.length) {
            result.push(lines[srcIdx]);
            srcIdx++;
        }
        let oldRemaining = oldCount;
        let newRemaining = newCount;
        i++;
        while (oldRemaining > 0 || newRemaining > 0) {
            if (i >= diffLines.length) {
                return null;
            }
            const hLine = diffLines[i] ?? '';
            if (hLine.startsWith('\\')) {
                // Metadata line such as "\ No newline at end of file"
                i++;
                continue;
            }
            if (hLine.startsWith(' ')) {
                if (oldRemaining <= 0 || newRemaining <= 0)
                    return null;
                const expected = hLine.slice(1);
                if (lines[srcIdx] !== expected) {
                    return null;
                }
                result.push(lines[srcIdx]);
                srcIdx++;
                oldRemaining--;
                newRemaining--;
            }
            else if (hLine.startsWith('-')) {
                if (oldRemaining <= 0)
                    return null;
                const expected = hLine.slice(1);
                if (lines[srcIdx] !== expected) {
                    return null;
                }
                srcIdx++;
                oldRemaining--;
            }
            else if (hLine.startsWith('+')) {
                if (newRemaining <= 0)
                    return null;
                result.push(hLine.slice(1));
                newRemaining--;
            }
            else {
                return null;
            }
            i++;
        }
    }
    while (srcIdx < lines.length) {
        result.push(lines[srcIdx]);
        srcIdx++;
    }
    const lineEnding = original.includes('\r\n') ? '\r\n' : '\n';
    return result.join(lineEnding);
}
function getModifiedFilesFromGit(projectPath) {
    // --untracked-files=no prevents build/test artifacts from being staged or committed;
    // -z outputs NUL-separated unquoted paths and handles renames/copies unambiguously.
    const status = execCommand('git', ['status', '--porcelain', '-z', '--untracked-files=no'], {
        cwd: projectPath,
    });
    if (status.exitCode !== 0 || !status.stdout)
        return [];
    const tokens = status.stdout.split('\0');
    const files = [];
    for (let i = 0; i < tokens.length; i++) {
        const entry = tokens[i];
        if (!entry || entry.length < 4)
            continue;
        const xy = entry.slice(0, 2);
        const filePath = entry.slice(3);
        if (filePath)
            files.push(filePath);
        // In porcelain -z mode, renames (R) and copies (C) are followed by the original path token
        if (xy.includes('R') || xy.includes('C')) {
            const origPath = tokens[i + 1];
            if (origPath)
                files.push(origPath);
            i++;
        }
    }
    return Array.from(new Set(files));
}
function cleanWorkingTree(projectPath) {
    execCommand('git', ['checkout', '--', '.'], { cwd: projectPath });
    execCommand('git', ['clean', '-fd'], { cwd: projectPath });
}
function runToolFixesForGroup(projectPath, category, groupFindings, files) {
    const tools = new Set(groupFindings.map((f) => f.tool));
    if (tools.has('prettier') && checkBinaryInstalled(projectPath, 'prettier').installed) {
        const prettierFiles = groupFindings.filter((f) => f.tool === 'prettier').map((f) => f.file);
        const inv = resolveJsToolCommand(projectPath, 'prettier', ['--write', ...prettierFiles]);
        const res = execCommand(inv.command, inv.args, { cwd: projectPath });
        if (res.missingBinary) {
            return { ok: false, message: 'prettier binary not found' };
        }
        if (res.exitCode !== 0) {
            return { ok: false, message: res.stderr.trim() || 'prettier --write failed' };
        }
    }
    if (tools.has('eslint') && checkBinaryInstalled(projectPath, 'eslint').installed) {
        const eslintFindings = groupFindings.filter((f) => f.tool === 'eslint');
        const eslintRes = applySelectiveEslintFixes(projectPath, eslintFindings);
        if (!eslintRes.ok) {
            return eslintRes;
        }
    }
    if (tools.has('gofmt') && checkBinaryInstalled(projectPath, 'gofmt', ['-h']).installed) {
        const goFiles = groupFindings.filter((f) => f.tool === 'gofmt').map((f) => f.file);
        const res = execCommand('gofmt', ['-w', ...goFiles], { cwd: projectPath });
        if (res.exitCode !== 0)
            return { ok: false, message: res.stderr.trim() };
    }
    if (tools.has('ruff') && checkBinaryInstalled(projectPath, 'ruff').installed) {
        const ruffFindings = groupFindings.filter((f) => f.tool === 'ruff');
        const ruffRes = applySelectiveRuffFixes(projectPath, ruffFindings);
        if (!ruffRes.ok) {
            return ruffRes;
        }
    }
    if (tools.has('cargo-fmt') && checkBinaryInstalled(projectPath, 'cargo').installed) {
        const rustFiles = Array.from(new Set(groupFindings.filter((f) => f.tool === 'cargo-fmt').map((f) => f.file)));
        const rustfmtBin = resolveLocalBin(projectPath, 'rustfmt') ?? 'rustfmt';
        const res = execCommand(rustfmtBin, rustFiles, { cwd: projectPath });
        if (res.missingBinary) {
            const cargoBin = resolveLocalBin(projectPath, 'cargo') ?? 'cargo';
            const fallback = execCommand(cargoBin, ['fmt', '--', ...rustFiles], { cwd: projectPath });
            if (fallback.exitCode !== 0) {
                return { ok: false, message: fallback.stderr.trim() || 'cargo fmt failed' };
            }
        }
        else if (res.exitCode !== 0) {
            return { ok: false, message: res.stderr.trim() || 'rustfmt failed' };
        }
    }
    // Fallback for approved findings with explicit diffs if no files changed yet
    if (getModifiedFilesFromGit(projectPath).length === 0) {
        for (const f of groupFindings) {
            if (!f.diff)
                continue;
            if (!files.includes(f.file))
                continue;
            const abs = path.resolve(projectPath, f.file);
            if (!fs.existsSync(abs))
                continue;
            const original = fs.readFileSync(abs, 'utf8');
            const patched = applyUnifiedDiffText(original, f.diff);
            if (patched !== null && patched !== original) {
                fs.writeFileSync(abs, patched, 'utf8');
            }
        }
    }
    return { ok: true, message: `Applied ${category} fixes` };
}
/**
 * Safely apply approved fixes one category per commit on a dedicated cleanup/<date> branch.
 * Refuses to run on a dirty tree, refuses commits exceeding maxFilesPerCommit,
 * and reverts any commit that breaks tests or build.
 */
export function applySafeFixes(options) {
    const safePath = resolveSafeProjectPath(options.projectPath, options.allowedRoot);
    const config = loadCleanupConfig(safePath, options.configOverrides);
    const gitignorePatterns = loadGitignorePatterns(safePath);
    const cleanCheck = checkCleanTree(safePath);
    if (!cleanCheck.isGitRepo) {
        return {
            branch: cleanCheck.currentBranch ?? 'unknown',
            commits: [],
            appliedIds: [],
            revertedIds: [],
            skippedIds: options.approvedIds,
            baseline: options.baseline ?? null,
            final: null,
            error: cleanCheck.error ?? 'Target project is not a git repository',
        };
    }
    if (!cleanCheck.isClean) {
        return {
            branch: cleanCheck.currentBranch ?? 'unknown',
            commits: [],
            appliedIds: [],
            revertedIds: [],
            skippedIds: options.approvedIds,
            baseline: options.baseline ?? null,
            final: null,
            error: `Refusing to apply fixes on a dirty git tree (${cleanCheck.dirtyFiles.length} uncommitted changes)`,
        };
    }
    const approvedSet = new Set(options.approvedIds);
    const selected = options.findings.filter((f) => approvedSet.has(f.id));
    const selectedGitIgnored = getGitIgnoredFiles(safePath, Array.from(new Set(selected.map((f) => f.file))));
    const fallbackPatterns = selectedGitIgnored === null ? gitignorePatterns : [];
    const eligible = [];
    const skippedIds = [];
    for (const f of selected) {
        if (f.bucket === 'REPORT_ONLY' ||
            !f.autoFixable ||
            isProtectedFile(f.file, config.ignorePaths, fallbackPatterns, safePath, selectedGitIgnored)) {
            skippedIds.push(f.id);
            continue;
        }
        eligible.push(f);
    }
    if (options.dryRun) {
        return {
            branch: cleanCheck.currentBranch ?? 'HEAD',
            commits: [],
            appliedIds: [],
            revertedIds: [],
            skippedIds: [...skippedIds, ...eligible.map((e) => e.id)],
            baseline: options.baseline ?? null,
            final: null,
        };
    }
    const stack = detectStack(safePath);
    const hasRecordedBaseline = Boolean(options.baseline &&
        !options.baseline.skipped &&
        (options.baseline.ranTests || options.baseline.ranBuild));
    const baseline = hasRecordedBaseline ? options.baseline : runBaselineChecks(safePath, stack);
    if (!hasRecordedBaseline) {
        // Clean any untracked artifacts created by baseline test/build commands (tree was verified clean)
        cleanWorkingTree(safePath);
    }
    const canVerifyTests = baseline.ranTests && baseline.testsPassed;
    const canVerifyBuild = baseline.ranBuild && baseline.buildPassed;
    const canVerify = canVerifyTests || canVerifyBuild;
    if (!canVerify && !options.allowUnverified) {
        const reason = !baseline.ranTests && !baseline.ranBuild
            ? 'Refusing to apply fixes without verification: no test or build script detected. Pass allowUnverified (or --allow-unverified) to opt in explicitly.'
            : 'Refusing to apply fixes without verification: baseline tests/build did not pass. Fix baseline checks first or pass allowUnverified (or --allow-unverified) to opt in explicitly.';
        return {
            branch: cleanCheck.currentBranch ?? 'unknown',
            commits: [],
            appliedIds: [],
            revertedIds: [],
            skippedIds: options.approvedIds,
            baseline,
            final: null,
            error: reason,
        };
    }
    const branchRes = ensureCleanupBranch(safePath, options.branchName);
    if (branchRes.error) {
        return {
            branch: cleanCheck.currentBranch ?? 'unknown',
            commits: [],
            appliedIds: [],
            revertedIds: [],
            skippedIds: options.approvedIds,
            baseline,
            final: null,
            error: branchRes.error,
        };
    }
    // Group findings by category so each category gets one dedicated small commit
    const byCategory = new Map();
    for (const f of eligible) {
        const group = byCategory.get(f.category) ?? [];
        group.push(f);
        byCategory.set(f.category, group);
    }
    const commits = [];
    const appliedIds = [];
    const revertedIds = [];
    for (const [category, groupFindings] of byCategory.entries()) {
        const uniqueFiles = Array.from(new Set(groupFindings.map((f) => f.file)));
        const groupIds = groupFindings.map((f) => f.id);
        if (uniqueFiles.length > config.maxFilesPerCommit) {
            skippedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: null,
                files: uniqueFiles,
                findingIds: groupIds,
                status: 'skipped',
                testPassed: true,
                message: `Skipped category "${category}": touches ${uniqueFiles.length} files (limit ${config.maxFilesPerCommit})`,
            });
            continue;
        }
        const runRes = runToolFixesForGroup(safePath, category, groupFindings, uniqueFiles);
        if (!runRes.ok) {
            cleanWorkingTree(safePath);
            skippedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: null,
                files: uniqueFiles,
                findingIds: groupIds,
                status: 'skipped',
                testPassed: true,
                message: runRes.message ?? `Failed to run tool for ${category}`,
            });
            continue;
        }
        const rawModified = getModifiedFilesFromGit(safePath);
        const modifiedGitIgnored = getGitIgnoredFiles(safePath, rawModified);
        const modifiedFallbackPatterns = modifiedGitIgnored === null ? gitignorePatterns : [];
        const modified = rawModified.filter((file) => !isProtectedFile(file, config.ignorePaths, modifiedFallbackPatterns, safePath, modifiedGitIgnored));
        if (modified.length === 0) {
            skippedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: null,
                files: [],
                findingIds: groupIds,
                status: 'skipped',
                testPassed: true,
                message: `No file changes produced for ${category}`,
            });
            continue;
        }
        if (modified.length > config.maxFilesPerCommit) {
            cleanWorkingTree(safePath);
            skippedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: null,
                files: modified,
                findingIds: groupIds,
                status: 'skipped',
                testPassed: true,
                message: `Reverted working changes: ${modified.length} files modified exceeds maxFilesPerCommit (${config.maxFilesPerCommit})`,
            });
            continue;
        }
        execCommand('git', ['add', '--', ...modified], { cwd: safePath });
        const commitMsg = `chore(cleanup): apply ${category} fixes`;
        const commitRes = execCommand('git', ['commit', '-m', commitMsg], {
            cwd: safePath,
        });
        if (commitRes.exitCode !== 0) {
            execCommand('git', ['reset', '--hard', 'HEAD'], { cwd: safePath });
            execCommand('git', ['clean', '-fd'], { cwd: safePath });
            skippedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: null,
                files: modified,
                findingIds: groupIds,
                status: 'skipped',
                testPassed: true,
                message: commitRes.stderr.trim() || 'git commit failed',
            });
            continue;
        }
        const shaRes = execCommand('git', ['rev-parse', '--short', 'HEAD'], { cwd: safePath });
        const sha = shaRes.exitCode === 0 ? shaRes.stdout.trim() : null;
        // Re-run tests/build after commit whenever any baseline check passed beforehand
        let verificationPassed = true;
        if (canVerify) {
            const checkAfter = runBaselineChecks(safePath, stack);
            const testsFailed = canVerifyTests && !checkAfter.testsPassed;
            const buildFailed = canVerifyBuild && !checkAfter.buildPassed;
            if (testsFailed || buildFailed) {
                verificationPassed = false;
            }
        }
        if (!verificationPassed) {
            execCommand('git', ['reset', '--hard', 'HEAD~1'], { cwd: safePath });
            execCommand('git', ['clean', '-fd'], { cwd: safePath });
            revertedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: sha,
                files: modified,
                findingIds: groupIds,
                status: 'reverted',
                testPassed: false,
                message: `Reverted commit ${sha ?? ''} because post-fix verification failed`,
            });
        }
        else {
            appliedIds.push(...groupIds);
            commits.push({
                category,
                commitSha: sha,
                files: modified,
                findingIds: groupIds,
                status: 'applied',
                testPassed: true,
                message: `Committed ${modified.length} file(s) for ${category}`,
            });
        }
    }
    const final = runBaselineChecks(safePath, stack);
    // Remove any untracked test/build outputs produced during final verification
    execCommand('git', ['clean', '-fd'], { cwd: safePath });
    return {
        branch: branchRes.branch,
        commits,
        appliedIds,
        revertedIds,
        skippedIds,
        baseline,
        final,
    };
}
//# sourceMappingURL=apply-fixes.js.map