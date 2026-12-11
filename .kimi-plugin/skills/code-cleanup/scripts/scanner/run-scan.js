import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { checkCleanTree } from './check-clean-tree.js';
import { getGitIgnoredFiles, isProtectedFile, loadCleanupConfig, loadGitignorePatterns, resolveSafeProjectPath, } from './config.js';
import { detectStack } from './detect-stack.js';
import { createUnifiedDiff } from './diff.js';
import { execCommand, resolveJsToolCommand, resolveLocalBin, resolvePathBin } from './exec.js';
import { deduplicateFindingIds, normalizeCargoClippyOutput, normalizeCargoFmtOutput, normalizeDepcheckOutput, normalizeEslintOutput, normalizeGofmtOutput, normalizeGolangciOutput, normalizeJscpdOutput, normalizeKnipOutput, normalizeMadgeOutput, normalizePrettierOutput, normalizeRuffOutput, normalizeTscOutput, toRelativeFile, } from './normalize.js';
import { calculateHealthScore, generateCleanupReport, triage } from './triage.js';
function emit(onProgress, stage, message, progress, tool) {
    onProgress?.({
        stage,
        message,
        progress,
        tool,
        timestamp: new Date().toISOString(),
    });
}
export function runBaselineChecks(projectPath, stack) {
    let ranTests = false;
    let testsPassed = false;
    let testExitCode = null;
    let testOutput = '';
    if (stack.testCommand && stack.testCommand.length > 0) {
        ranTests = true;
        const [cmd, ...args] = stack.testCommand;
        const bin = process.platform === 'win32' && (cmd === 'pnpm' || cmd === 'npm' || cmd === 'yarn')
            ? `${cmd}.cmd`
            : cmd;
        const res = execCommand(bin, args, { cwd: projectPath, timeoutMs: 180_000 });
        testExitCode = res.exitCode;
        testsPassed = !res.missingBinary && !res.timedOut && res.exitCode === 0;
        testOutput = `${res.stdout}\n${res.stderr}`.trim().slice(0, 8000);
    }
    let ranBuild = false;
    let buildPassed = false;
    let buildExitCode = null;
    let buildOutput = '';
    if (stack.buildCommand && stack.buildCommand.length > 0) {
        ranBuild = true;
        const [cmd, ...args] = stack.buildCommand;
        const bin = process.platform === 'win32' && (cmd === 'pnpm' || cmd === 'npm' || cmd === 'yarn')
            ? `${cmd}.cmd`
            : cmd;
        const res = execCommand(bin, args, { cwd: projectPath, timeoutMs: 180_000 });
        buildExitCode = res.exitCode;
        buildPassed = !res.missingBinary && !res.timedOut && res.exitCode === 0;
        buildOutput = `${res.stdout}\n${res.stderr}`.trim().slice(0, 8000);
    }
    return {
        ranTests,
        testsPassed,
        testExitCode,
        testOutput,
        ranBuild,
        buildPassed,
        buildExitCode,
        buildOutput,
        skipped: false,
    };
}
function isToolAvailableInStack(stack, tool) {
    const entry = stack.tools.find((t) => t.name === tool);
    return Boolean(entry?.installed);
}
function tryParseJson(raw, expected) {
    const trimmed = raw.trim();
    if (!trimmed) {
        return { ok: false, error: 'Empty output (expected JSON)' };
    }
    try {
        const parsed = JSON.parse(trimmed);
        if (expected === 'array' && !Array.isArray(parsed)) {
            return { ok: false, error: 'Expected JSON array output' };
        }
        if (expected === 'object' &&
            (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed))) {
            return { ok: false, error: 'Expected JSON object output' };
        }
        return { ok: true, value: parsed };
    }
    catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : 'Invalid JSON output' };
    }
}
function resolveToolBinary(cwd, binName, options) {
    if (options.allowLocalBinaries !== false) {
        const local = resolveLocalBin(cwd, binName);
        if (local)
            return local;
    }
    return resolvePathBin(binName) ?? binName;
}
function isGolangciLintV2(stack) {
    const version = stack.tools.find((t) => t.name === 'golangci-lint')?.version ?? '';
    const match = /\b(?:version\s+v?|v)?(\d+)\.\d+/i.exec(version);
    if (!match?.[1])
        return false;
    return Number.parseInt(match[1], 10) >= 2;
}
function buildEslintComplexityRuleArgs(config) {
    const args = [];
    const rules = [
        ['complexity', config.maxComplexity],
        ['max-depth', config.maxDepth],
        ['max-lines-per-function', config.maxLinesPerFunction],
    ];
    for (const [ruleName, threshold] of rules) {
        const override = config.ruleOverrides[ruleName];
        if (override === 'off')
            continue;
        const level = override === 'error' ? 'error' : 'warn';
        args.push('--rule', `${ruleName}: [${level}, ${threshold}]`);
    }
    return args;
}
function extractFailureMessage(stderr, stdout, fallback) {
    const errText = stderr.trim() || stdout.trim();
    return errText ? errText.slice(0, 300) : fallback;
}
/**
 * Run deterministic static analysis tools against a repository without modifying files.
 */
export async function runScan(options) {
    const safePath = resolveSafeProjectPath(options.projectPath, options.allowedRoot);
    emit(options.onProgress, 'init', `Validating project path ${safePath}`, 5);
    const config = loadCleanupConfig(safePath, options.configOverrides);
    const gitignorePatterns = loadGitignorePatterns(safePath);
    const binOpts = { allowLocalBinaries: options.allowLocalBinaries };
    emit(options.onProgress, 'detect', 'Detecting project stack and installed tools', 12);
    const stack = detectStack(safePath, binOpts);
    const cleanTree = checkCleanTree(safePath);
    let baseline = {
        ranTests: false,
        testsPassed: false,
        testExitCode: null,
        testOutput: '',
        ranBuild: false,
        buildPassed: false,
        buildExitCode: null,
        buildOutput: '',
        skipped: options.runBaseline === false,
    };
    if (options.runBaseline !== false) {
        emit(options.onProgress, 'baseline', 'Running baseline tests and build', 22);
        baseline = runBaselineChecks(safePath, stack);
    }
    const toolSummaries = [];
    const rawFindings = [];
    const isJsOrTs = stack.languages.includes('javascript') || stack.languages.includes('typescript');
    const recordSkipped = (tool, status, message) => {
        toolSummaries.push({
            tool,
            status,
            durationMs: 0,
            findingsCount: 0,
            message,
        });
    };
    // 1. ESLint
    if (!isJsOrTs) {
        recordSkipped('eslint', 'skipped-stack', 'Not a JS/TS project');
    }
    else if (!config.tools.eslint) {
        recordSkipped('eslint', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'eslint')) {
        recordSkipped('eslint', 'skipped-missing', 'eslint not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Running ESLint', 35, 'eslint');
        const complexityRuleArgs = buildEslintComplexityRuleArgs(config);
        const inv = resolveJsToolCommand(safePath, 'eslint', ['.', '--format', 'json', '--no-error-on-unmatched-pattern', ...complexityRuleArgs], binOpts);
        const res = execCommand(inv.command, inv.args, { cwd: safePath });
        if (res.missingBinary) {
            recordSkipped('eslint', 'skipped-missing', 'eslint binary not found');
        }
        else if ((res.exitCode !== 0 && res.exitCode !== 1) || !res.stdout.trim().startsWith('[')) {
            toolSummaries.push({
                tool: 'eslint',
                status: 'failed',
                durationMs: res.durationMs,
                findingsCount: 0,
                message: res.stderr.trim().slice(0, 300) || 'ESLint produced non-JSON output',
            });
        }
        else {
            let parsed = [];
            let parseOk = true;
            try {
                const rawParsed = JSON.parse(res.stdout);
                if (Array.isArray(rawParsed)) {
                    parsed = rawParsed;
                }
                else {
                    parseOk = false;
                }
            }
            catch {
                parseOk = false;
            }
            if (!parseOk) {
                toolSummaries.push({
                    tool: 'eslint',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: res.stderr.trim().slice(0, 300) || 'ESLint produced invalid JSON output',
                });
            }
            else {
                const diffMap = new Map();
                const fileContents = new Map();
                let totalDurationMs = res.durationMs;
                for (const entry of parsed) {
                    if (fs.existsSync(entry.filePath)) {
                        const rel = toRelativeFile(safePath, entry.filePath);
                        const hasEntryFixable = typeof entry.output === 'string' ||
                            (entry.messages ?? []).some((m) => Boolean(m.fix));
                        if (hasEntryFixable) {
                            const original = fs.readFileSync(entry.filePath, 'utf8');
                            fileContents.set(rel, original);
                            if (typeof entry.output === 'string') {
                                const diff = createUnifiedDiff(rel, original, entry.output);
                                if (diff)
                                    diffMap.set(rel, diff);
                            }
                        }
                    }
                }
                const hasFixable = parsed.some((entry) => (entry.messages ?? []).some((m) => Boolean(m.fix)));
                if (hasFixable) {
                    emit(options.onProgress, 'diff', 'Generating ESLint fix preview diffs', 38, 'eslint');
                    const dryInv = resolveJsToolCommand(safePath, 'eslint', ['.', '--format', 'json', '--fix-dry-run', '--no-error-on-unmatched-pattern'], binOpts);
                    const dryRes = execCommand(dryInv.command, dryInv.args, { cwd: safePath });
                    totalDurationMs += dryRes.durationMs;
                    if (!dryRes.missingBinary && dryRes.stdout.trim().startsWith('[')) {
                        try {
                            const dryParsed = JSON.parse(dryRes.stdout);
                            if (Array.isArray(dryParsed)) {
                                for (const entry of dryParsed) {
                                    if (typeof entry.output === 'string' && fs.existsSync(entry.filePath)) {
                                        const rel = toRelativeFile(safePath, entry.filePath);
                                        const original = fileContents.get(rel) ?? fs.readFileSync(entry.filePath, 'utf8');
                                        fileContents.set(rel, original);
                                        const diff = createUnifiedDiff(rel, original, entry.output);
                                        if (diff)
                                            diffMap.set(rel, diff);
                                    }
                                }
                            }
                        }
                        catch {
                            // ignore dry-run diff parse failure
                        }
                    }
                }
                const normalized = normalizeEslintOutput(safePath, res.stdout, diffMap, fileContents);
                rawFindings.push(...normalized);
                toolSummaries.push({
                    tool: 'eslint',
                    status: 'ran',
                    durationMs: totalDurationMs,
                    findingsCount: normalized.length,
                });
            }
        }
    }
    // 2. Prettier
    if (!isJsOrTs) {
        recordSkipped('prettier', 'skipped-stack', 'Not a JS/TS project');
    }
    else if (!config.tools.prettier) {
        recordSkipped('prettier', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'prettier')) {
        recordSkipped('prettier', 'skipped-missing', 'prettier not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Checking formatting with Prettier', 45, 'prettier');
        const inv = resolveJsToolCommand(safePath, 'prettier', ['--list-different', '.'], binOpts);
        const res = execCommand(inv.command, inv.args, { cwd: safePath });
        if (res.missingBinary) {
            recordSkipped('prettier', 'skipped-missing', 'prettier binary not found');
        }
        else if (res.exitCode !== 0 && res.exitCode !== 1) {
            toolSummaries.push({
                tool: 'prettier',
                status: 'failed',
                durationMs: res.durationMs,
                findingsCount: 0,
                message: res.stderr.trim().slice(0, 300) || 'Prettier failed',
            });
        }
        else {
            const rawFiles = res.stdout
                .split(/\r?\n/)
                .map((f) => f.trim())
                .filter((f) => f.length > 0);
            const prettierGitIgnored = getGitIgnoredFiles(safePath, rawFiles);
            const prettierFallbackPatterns = prettierGitIgnored === null ? gitignorePatterns : [];
            const files = rawFiles.filter((f) => !isProtectedFile(f, config.ignorePaths, prettierFallbackPatterns, safePath, prettierGitIgnored));
            const diffMap = new Map();
            for (const file of files.slice(0, 50)) {
                const abs = path.resolve(safePath, file);
                if (!fs.existsSync(abs))
                    continue;
                const original = fs.readFileSync(abs, 'utf8');
                const fmtInv = resolveJsToolCommand(safePath, 'prettier', ['--stdin-filepath', file], binOpts);
                const fmtRes = execCommand(fmtInv.command, fmtInv.args, {
                    cwd: safePath,
                    input: original,
                    timeoutMs: 15_000,
                });
                if (fmtRes.exitCode === 0 && fmtRes.stdout !== original) {
                    const rel = toRelativeFile(safePath, abs);
                    const diff = createUnifiedDiff(rel, original, fmtRes.stdout);
                    if (diff)
                        diffMap.set(rel, diff);
                }
            }
            const normalized = normalizePrettierOutput(safePath, files, diffMap);
            rawFindings.push(...normalized);
            toolSummaries.push({
                tool: 'prettier',
                status: 'ran',
                durationMs: res.durationMs,
                findingsCount: normalized.length,
            });
        }
    }
    // 3. TypeScript compiler
    if (!stack.hasTypeScript) {
        recordSkipped('tsc', 'skipped-stack', 'TypeScript not detected');
    }
    else if (!config.tools.tsc) {
        recordSkipped('tsc', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'tsc')) {
        recordSkipped('tsc', 'skipped-missing', 'tsc not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Typechecking with tsc --noEmit', 55, 'tsc');
        const inv = resolveJsToolCommand(safePath, 'tsc', ['--noEmit', '--pretty', 'false'], binOpts);
        const res = execCommand(inv.command, inv.args, { cwd: safePath });
        if (res.missingBinary) {
            recordSkipped('tsc', 'skipped-missing', 'tsc binary not found');
        }
        else if (res.timedOut) {
            toolSummaries.push({
                tool: 'tsc',
                status: 'failed',
                durationMs: res.durationMs,
                findingsCount: 0,
                message: 'tsc timed out',
            });
        }
        else {
            const combined = `${res.stdout}\n${res.stderr}`;
            const normalized = normalizeTscOutput(safePath, combined);
            const hasConfigCrash = res.exitCode !== 0 &&
                (normalized.length === 0 ||
                    /(?:^|\n)error TS5\d{3}:/.test(combined) ||
                    normalized.every((f) => f.file.toLowerCase().endsWith('tsconfig.json')));
            if (hasConfigCrash) {
                toolSummaries.push({
                    tool: 'tsc',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: extractFailureMessage(res.stderr, res.stdout, `tsc exited with code ${res.exitCode}`),
                });
            }
            else {
                rawFindings.push(...normalized);
                toolSummaries.push({
                    tool: 'tsc',
                    status: 'ran',
                    durationMs: res.durationMs,
                    findingsCount: normalized.length,
                });
            }
        }
    }
    // 4. Knip
    if (!isJsOrTs) {
        recordSkipped('knip', 'skipped-stack', 'Not a JS/TS project');
    }
    else if (!config.tools.knip) {
        recordSkipped('knip', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'knip')) {
        recordSkipped('knip', 'skipped-missing', 'knip not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Detecting dead code with knip', 63, 'knip');
        const inv = resolveJsToolCommand(safePath, 'knip', ['--reporter', 'json'], binOpts);
        const res = execCommand(inv.command, inv.args, { cwd: safePath });
        if (res.missingBinary) {
            recordSkipped('knip', 'skipped-missing', 'knip binary not found');
        }
        else if (res.timedOut) {
            toolSummaries.push({
                tool: 'knip',
                status: 'failed',
                durationMs: res.durationMs,
                findingsCount: 0,
                message: 'knip timed out',
            });
        }
        else {
            const parsed = tryParseJson(res.stdout, 'object');
            if ((res.exitCode !== 0 && res.exitCode !== 1) || !parsed.ok) {
                toolSummaries.push({
                    tool: 'knip',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: extractFailureMessage(res.stderr, res.stdout, parsed.ok
                        ? `knip exited with code ${res.exitCode}`
                        : `knip JSON error: ${parsed.error}`),
                });
            }
            else {
                const normalized = normalizeKnipOutput(safePath, res.stdout);
                rawFindings.push(...normalized);
                toolSummaries.push({
                    tool: 'knip',
                    status: 'ran',
                    durationMs: res.durationMs,
                    findingsCount: normalized.length,
                });
            }
        }
    }
    // 5. Depcheck
    if (!isJsOrTs) {
        recordSkipped('depcheck', 'skipped-stack', 'Not a JS/TS project');
    }
    else if (!config.tools.depcheck) {
        recordSkipped('depcheck', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'depcheck')) {
        recordSkipped('depcheck', 'skipped-missing', 'depcheck not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Checking unused dependencies with depcheck', 70, 'depcheck');
        const inv = resolveJsToolCommand(safePath, 'depcheck', ['--json'], binOpts);
        const res = execCommand(inv.command, inv.args, { cwd: safePath });
        if (res.missingBinary) {
            recordSkipped('depcheck', 'skipped-missing', 'depcheck binary not found');
        }
        else if (res.timedOut) {
            toolSummaries.push({
                tool: 'depcheck',
                status: 'failed',
                durationMs: res.durationMs,
                findingsCount: 0,
                message: 'depcheck timed out',
            });
        }
        else {
            const parsed = tryParseJson(res.stdout, 'object');
            if (!parsed.ok) {
                toolSummaries.push({
                    tool: 'depcheck',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: extractFailureMessage(res.stderr, res.stdout, `depcheck failed (exit ${res.exitCode}): ${parsed.error}`),
                });
            }
            else {
                const normalized = normalizeDepcheckOutput(safePath, res.stdout);
                rawFindings.push(...normalized);
                toolSummaries.push({
                    tool: 'depcheck',
                    status: 'ran',
                    durationMs: res.durationMs,
                    findingsCount: normalized.length,
                });
            }
        }
    }
    // 6. Madge
    if (!isJsOrTs) {
        recordSkipped('madge', 'skipped-stack', 'Not a JS/TS project');
    }
    else if (!config.tools.madge) {
        recordSkipped('madge', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'madge')) {
        recordSkipped('madge', 'skipped-missing', 'madge not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Checking circular dependencies with madge', 76, 'madge');
        const inv = resolveJsToolCommand(safePath, 'madge', ['--circular', '--extensions', 'ts,tsx,js,jsx,mjs,cjs', '--json', '.'], binOpts);
        const res = execCommand(inv.command, inv.args, { cwd: safePath });
        if (res.missingBinary) {
            recordSkipped('madge', 'skipped-missing', 'madge binary not found');
        }
        else if (res.timedOut) {
            toolSummaries.push({
                tool: 'madge',
                status: 'failed',
                durationMs: res.durationMs,
                findingsCount: 0,
                message: 'madge timed out',
            });
        }
        else {
            const parsed = tryParseJson(res.stdout, 'array');
            if ((res.exitCode !== 0 && res.exitCode !== 1) || !parsed.ok) {
                toolSummaries.push({
                    tool: 'madge',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: extractFailureMessage(res.stderr, res.stdout, parsed.ok
                        ? `madge exited with code ${res.exitCode}`
                        : `madge JSON error: ${parsed.error}`),
                });
            }
            else {
                const normalized = normalizeMadgeOutput(safePath, res.stdout);
                rawFindings.push(...normalized);
                toolSummaries.push({
                    tool: 'madge',
                    status: 'ran',
                    durationMs: res.durationMs,
                    findingsCount: normalized.length,
                });
            }
        }
    }
    // 7. jscpd
    if (!isJsOrTs) {
        recordSkipped('jscpd', 'skipped-stack', 'Not a JS/TS project');
    }
    else if (!config.tools.jscpd) {
        recordSkipped('jscpd', 'skipped-disabled', 'Disabled in settings');
    }
    else if (!isToolAvailableInStack(stack, 'jscpd')) {
        recordSkipped('jscpd', 'skipped-missing', 'jscpd not installed in project or PATH');
    }
    else {
        emit(options.onProgress, 'scan', 'Checking code duplication with jscpd', 82, 'jscpd');
        const tmpOut = fs.mkdtempSync(path.join(os.tmpdir(), 'code-cleanup-jscpd-'));
        try {
            const inv = resolveJsToolCommand(safePath, 'jscpd', [
                '--reporters',
                'json',
                '--output',
                tmpOut,
                '--min-tokens',
                String(config.minDuplicationTokens),
                '--silent',
                '.',
            ], binOpts);
            const res = execCommand(inv.command, inv.args, { cwd: safePath });
            if (res.missingBinary) {
                recordSkipped('jscpd', 'skipped-missing', 'jscpd binary not found');
            }
            else if (res.timedOut) {
                toolSummaries.push({
                    tool: 'jscpd',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: 'jscpd timed out',
                });
            }
            else {
                const reportFile = path.join(tmpOut, 'jscpd-report.json');
                const reportRaw = fs.existsSync(reportFile) ? fs.readFileSync(reportFile, 'utf8') : '';
                const parsed = tryParseJson(reportRaw, 'object');
                if ((res.exitCode !== 0 && res.exitCode !== 1) || !parsed.ok) {
                    toolSummaries.push({
                        tool: 'jscpd',
                        status: 'failed',
                        durationMs: res.durationMs,
                        findingsCount: 0,
                        message: extractFailureMessage(res.stderr, res.stdout, parsed.ok
                            ? `jscpd exited with code ${res.exitCode}`
                            : `jscpd report error: ${parsed.error}`),
                    });
                }
                else {
                    const normalized = normalizeJscpdOutput(safePath, reportRaw);
                    rawFindings.push(...normalized);
                    toolSummaries.push({
                        tool: 'jscpd',
                        status: 'ran',
                        durationMs: res.durationMs,
                        findingsCount: normalized.length,
                    });
                }
            }
        }
        finally {
            fs.rmSync(tmpOut, { recursive: true, force: true });
        }
    }
    // 8. Python Ruff
    if (stack.languages.includes('python') && config.tools.ruff) {
        if (isToolAvailableInStack(stack, 'ruff')) {
            emit(options.onProgress, 'scan', 'Running Ruff on Python files', 86, 'ruff');
            const ruffBin = resolveToolBinary(safePath, 'ruff', binOpts);
            const res = execCommand(ruffBin, ['check', '--output-format', 'json', '.'], {
                cwd: safePath,
            });
            if (res.missingBinary) {
                recordSkipped('ruff', 'skipped-missing', 'ruff binary not found');
            }
            else if (res.timedOut) {
                toolSummaries.push({
                    tool: 'ruff',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: 'ruff timed out',
                });
            }
            else {
                const parsed = tryParseJson(res.stdout, 'array');
                if ((res.exitCode !== 0 && res.exitCode !== 1) || !parsed.ok) {
                    toolSummaries.push({
                        tool: 'ruff',
                        status: 'failed',
                        durationMs: res.durationMs,
                        findingsCount: 0,
                        message: extractFailureMessage(res.stderr, res.stdout, parsed.ok
                            ? `ruff exited with code ${res.exitCode}`
                            : `ruff JSON error: ${parsed.error}`),
                    });
                }
                else {
                    const normalized = normalizeRuffOutput(safePath, res.stdout);
                    rawFindings.push(...normalized);
                    toolSummaries.push({
                        tool: 'ruff',
                        status: 'ran',
                        durationMs: res.durationMs,
                        findingsCount: normalized.length,
                    });
                }
            }
        }
        else {
            recordSkipped('ruff', 'skipped-missing', 'ruff not installed');
        }
    }
    // 9. Go tools
    if (stack.languages.includes('go')) {
        if (config.tools.gofmt && isToolAvailableInStack(stack, 'gofmt')) {
            const gofmtBin = resolveToolBinary(safePath, 'gofmt', binOpts);
            const res = execCommand(gofmtBin, ['-l', '.'], { cwd: safePath });
            if (res.missingBinary) {
                recordSkipped('gofmt', 'skipped-missing', 'gofmt binary not found');
            }
            else if (res.timedOut || res.exitCode !== 0) {
                toolSummaries.push({
                    tool: 'gofmt',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: extractFailureMessage(res.stderr, res.stdout, `gofmt exited with code ${res.exitCode}`),
                });
            }
            else {
                const normalized = normalizeGofmtOutput(safePath, res.stdout);
                rawFindings.push(...normalized);
                toolSummaries.push({
                    tool: 'gofmt',
                    status: 'ran',
                    durationMs: res.durationMs,
                    findingsCount: normalized.length,
                });
            }
        }
        if (config.tools['golangci-lint'] && isToolAvailableInStack(stack, 'golangci-lint')) {
            const golangciBin = resolveToolBinary(safePath, 'golangci-lint', binOpts);
            const goLintArgs = isGolangciLintV2(stack)
                ? ['run', '--output.json.path', 'stdout']
                : ['run', '--out-format', 'json'];
            const res = execCommand(golangciBin, goLintArgs, {
                cwd: safePath,
            });
            if (res.missingBinary) {
                recordSkipped('golangci-lint', 'skipped-missing', 'golangci-lint binary not found');
            }
            else if (res.timedOut) {
                toolSummaries.push({
                    tool: 'golangci-lint',
                    status: 'failed',
                    durationMs: res.durationMs,
                    findingsCount: 0,
                    message: 'golangci-lint timed out',
                });
            }
            else {
                const parsed = tryParseJson(res.stdout, 'object');
                if ((res.exitCode !== 0 && res.exitCode !== 1) || !parsed.ok) {
                    toolSummaries.push({
                        tool: 'golangci-lint',
                        status: 'failed',
                        durationMs: res.durationMs,
                        findingsCount: 0,
                        message: extractFailureMessage(res.stderr, res.stdout, parsed.ok
                            ? `golangci-lint exited with code ${res.exitCode}`
                            : `golangci-lint JSON error: ${parsed.error}`),
                    });
                }
                else {
                    const normalized = normalizeGolangciOutput(safePath, res.stdout);
                    rawFindings.push(...normalized);
                    toolSummaries.push({
                        tool: 'golangci-lint',
                        status: 'ran',
                        durationMs: res.durationMs,
                        findingsCount: normalized.length,
                    });
                }
            }
        }
    }
    // 10. Rust tools (cargo fmt + cargo clippy)
    if (stack.languages.includes('rust')) {
        const cargoBin = resolveToolBinary(safePath, 'cargo', binOpts);
        if (config.tools['cargo-fmt']) {
            if (isToolAvailableInStack(stack, 'cargo-fmt')) {
                emit(options.onProgress, 'scan', 'Checking Rust formatting with cargo fmt', 88, 'cargo-fmt');
                const res = execCommand(cargoBin, ['fmt', '--', '--check', '-l'], { cwd: safePath });
                if (res.missingBinary) {
                    recordSkipped('cargo-fmt', 'skipped-missing', 'cargo binary not found');
                }
                else if (res.timedOut || (res.exitCode !== 0 && res.exitCode !== 1)) {
                    toolSummaries.push({
                        tool: 'cargo-fmt',
                        status: 'failed',
                        durationMs: res.durationMs,
                        findingsCount: 0,
                        message: extractFailureMessage(res.stderr, res.stdout, `cargo fmt exited with code ${res.exitCode}`),
                    });
                }
                else {
                    const normalized = normalizeCargoFmtOutput(safePath, res.stdout);
                    rawFindings.push(...normalized);
                    toolSummaries.push({
                        tool: 'cargo-fmt',
                        status: 'ran',
                        durationMs: res.durationMs,
                        findingsCount: normalized.length,
                    });
                }
            }
            else {
                recordSkipped('cargo-fmt', 'skipped-missing', 'cargo not installed');
            }
        }
        if (config.tools['cargo-clippy']) {
            if (isToolAvailableInStack(stack, 'cargo-clippy')) {
                emit(options.onProgress, 'scan', 'Running Rust lints with cargo clippy', 89, 'cargo-clippy');
                const res = execCommand(cargoBin, ['clippy', '--message-format=json', '--no-deps'], {
                    cwd: safePath,
                });
                if (res.missingBinary) {
                    recordSkipped('cargo-clippy', 'skipped-missing', 'cargo binary not found');
                }
                else if (res.timedOut) {
                    toolSummaries.push({
                        tool: 'cargo-clippy',
                        status: 'failed',
                        durationMs: res.durationMs,
                        findingsCount: 0,
                        message: 'cargo clippy timed out',
                    });
                }
                else {
                    const normalized = normalizeCargoClippyOutput(safePath, res.stdout);
                    const hasJsonLines = res.stdout.split(/\r?\n/).some((l) => l.trim().startsWith('{'));
                    if (res.exitCode !== 0 && !hasJsonLines) {
                        toolSummaries.push({
                            tool: 'cargo-clippy',
                            status: 'failed',
                            durationMs: res.durationMs,
                            findingsCount: 0,
                            message: extractFailureMessage(res.stderr, res.stdout, `cargo clippy exited with code ${res.exitCode}`),
                        });
                    }
                    else {
                        rawFindings.push(...normalized);
                        toolSummaries.push({
                            tool: 'cargo-clippy',
                            status: 'ran',
                            durationMs: res.durationMs,
                            findingsCount: normalized.length,
                        });
                    }
                }
            }
            else {
                recordSkipped('cargo-clippy', 'skipped-missing', 'cargo not installed');
            }
        }
    }
    emit(options.onProgress, 'triage', 'Triaging findings into SAFE / REVIEW / REPORT_ONLY', 90);
    const uniqueRaw = deduplicateFindingIds(rawFindings);
    const filtered = uniqueRaw.filter((f) => config.ruleOverrides[f.rule] !== 'off');
    const findings = triage(filtered, {
        projectPath: safePath,
        config,
        baseline,
    });
    const health = calculateHealthScore(findings, toolSummaries);
    const scannedAt = new Date().toISOString();
    emit(options.onProgress, 'report', 'Generating CLEANUP_REPORT.md', 96);
    const partialResult = {
        projectPath: safePath,
        stack,
        cleanTree,
        config,
        baseline,
        toolSummaries,
        findings,
        health,
        scannedAt,
    };
    const reportMarkdown = generateCleanupReport(partialResult);
    emit(options.onProgress, 'done', `Scan complete (health score ${health.score}/100${health.incomplete ? ', incomplete' : ''})`, 100);
    return {
        ...partialResult,
        reportMarkdown,
    };
}
//# sourceMappingURL=run-scan.js.map