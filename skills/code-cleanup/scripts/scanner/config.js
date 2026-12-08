import fs from 'node:fs';
import path from 'node:path';
import { execCommand } from './exec.js';
export const DEFAULT_PROTECTED_PATHS = [
    'node_modules',
    '.git',
    'dist',
    'build',
    '.next',
    'out',
    'coverage',
    'migrations',
    'drizzle',
    'vendor',
    '.venv',
    'venv',
    'target',
    '__pycache__',
];
export const DEFAULT_PROTECTED_FILES = [
    'package-lock.json',
    'pnpm-lock.yaml',
    'yarn.lock',
    'bun.lock',
    'bun.lockb',
    'Cargo.lock',
    'go.sum',
    'poetry.lock',
    'uv.lock',
];
export const DEFAULT_TOOLS = {
    eslint: true,
    prettier: true,
    knip: true,
    depcheck: true,
    madge: true,
    tsc: true,
    jscpd: true,
    ruff: true,
    gofmt: true,
    'golangci-lint': true,
    'cargo-fmt': true,
    'cargo-clippy': true,
};
export const DEFAULT_CONFIG = {
    ignorePaths: [...DEFAULT_PROTECTED_PATHS],
    maxFilesPerCommit: 30,
    maxDepth: 4,
    maxComplexity: 12,
    maxLinesPerFunction: 80,
    minDuplicationTokens: 50,
    ruleOverrides: {},
    tools: { ...DEFAULT_TOOLS },
};
/**
 * Validate and resolve a project path against an optional allowed root directory.
 * Prevents '..' traversal segments and symlink escapes outside allowedRoot.
 */
export function resolveSafeProjectPath(projectPath, allowedRoot) {
    if (!projectPath || projectPath.trim() === '') {
        throw new Error('Project path cannot be empty');
    }
    const normalizedInput = projectPath.replace(/\\/g, '/');
    const rawSegments = normalizedInput.split('/');
    if (rawSegments.includes('..')) {
        throw new Error('Path traversal ("..") is not permitted in project path');
    }
    const resolved = path.resolve(projectPath);
    if (!fs.existsSync(resolved)) {
        throw new Error(`Project path does not exist: ${resolved}`);
    }
    const realProject = fs.realpathSync(resolved);
    const stat = fs.statSync(realProject);
    if (!stat.isDirectory()) {
        throw new Error(`Project path is not a directory: ${realProject}`);
    }
    if (allowedRoot && allowedRoot.trim() !== '') {
        const resolvedRoot = path.resolve(allowedRoot);
        if (!fs.existsSync(resolvedRoot)) {
            throw new Error(`Allowed root does not exist: ${resolvedRoot}`);
        }
        const realRoot = fs.realpathSync(resolvedRoot);
        const rel = path.relative(realRoot, realProject);
        const escapes = rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
        if (escapes) {
            throw new Error(`Project path "${realProject}" is outside allowed root "${realRoot}"`);
        }
    }
    return realProject;
}
/**
 * Parse .gitignore patterns (including negations) for non-git fallback filtering.
 */
export function loadGitignorePatterns(projectRoot) {
    const gitignorePath = path.join(projectRoot, '.gitignore');
    if (!fs.existsSync(gitignorePath))
        return [];
    try {
        const content = fs.readFileSync(gitignorePath, 'utf8');
        return content
            .split(/\r?\n/)
            .map((line) => line.trim())
            .filter((line) => line.length > 0 && !line.startsWith('#'))
            .map((line) => {
            if (line.startsWith('!')) {
                return `!${line.slice(1).replace(/^\/+/, '').replace(/\/+$/, '')}`;
            }
            return line.replace(/^\/+/, '').replace(/\/+$/, '');
        });
    }
    catch {
        return [];
    }
}
function globToRegExp(pattern) {
    let re = '';
    let i = 0;
    while (i < pattern.length) {
        const ch = pattern[i];
        if (ch === '*' && pattern[i + 1] === '*') {
            if (pattern[i + 2] === '/') {
                re += '(?:.*/)?';
                i += 3;
            }
            else {
                re += '.*';
                i += 2;
            }
        }
        else if (ch === '*') {
            re += '[^/]*';
            i++;
        }
        else if (ch === '?') {
            re += '[^/]';
            i++;
        }
        else {
            re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
            i++;
        }
    }
    return new RegExp(`^${re}$`);
}
function matchesSinglePattern(normPath, rawPattern) {
    const trimmed = rawPattern.trim().replace(/\/+$/, '');
    if (!trimmed)
        return false;
    const anchored = trimmed.startsWith('/');
    const clean = anchored ? trimmed.replace(/^\/+/, '') : trimmed;
    if (!clean)
        return false;
    const hasGlob = /[*?]/.test(clean);
    const hasSlash = clean.includes('/');
    const parts = normPath.split('/');
    if (!hasGlob) {
        if (anchored || hasSlash) {
            return normPath === clean || normPath.startsWith(`${clean}/`);
        }
        return parts.includes(clean);
    }
    const re = globToRegExp(clean);
    if (anchored || hasSlash) {
        return re.test(normPath) || re.test(normPath.split('/').slice(0, -1).join('/'));
    }
    // Unanchored glob without slash matches any path segment (including filename) or full path
    return parts.some((part) => re.test(part)) || re.test(normPath);
}
function matchesPatternList(normPath, patterns) {
    let matched = false;
    for (const raw of patterns) {
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('#'))
            continue;
        if (trimmed.startsWith('!')) {
            if (matchesSinglePattern(normPath, trimmed.slice(1))) {
                matched = false;
            }
        }
        else if (matchesSinglePattern(normPath, trimmed)) {
            matched = true;
        }
    }
    return matched;
}
/**
 * Use `git check-ignore --no-index --stdin -z` to determine which relative paths are ignored by git
 * (including nested .gitignore files and negations). Returns null if projectRoot is not a git repo.
 */
export function getGitIgnoredFiles(projectRoot, relativeFiles) {
    if (relativeFiles.length === 0)
        return new Set();
    const normalized = relativeFiles.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, ''));
    const res = execCommand('git', ['check-ignore', '--no-index', '--stdin', '-z'], {
        cwd: projectRoot,
        input: `${normalized.join('\0')}\0`,
        timeoutMs: 10_000,
    });
    // git check-ignore exits 0 if at least one path is ignored, 1 if none are ignored, 128 if not a git repo
    if (res.missingBinary || (res.exitCode !== 0 && res.exitCode !== 1)) {
        return null;
    }
    const ignored = new Set();
    for (const entry of res.stdout.split('\0')) {
        const clean = entry.replace(/\\/g, '/').replace(/^\.\//, '');
        if (clean)
            ignored.add(clean);
    }
    return ignored;
}
/**
 * Check if a relative file path is generated, vendored, lockfile, or ignored.
 * When `projectRoot` is provided inside a git repository, delegates `.gitignore` evaluation
 * to `git check-ignore` (supporting globs, negations, and nested `.gitignore` files).
 */
export function isProtectedFile(relativeFile, ignorePaths = [], gitignorePatterns = [], projectRoot, precomputedGitIgnored) {
    const norm = relativeFile.replace(/\\/g, '/').replace(/^\.\//, '');
    if (!norm)
        return false;
    const parts = norm.split('/');
    const baseName = parts[parts.length - 1] ?? '';
    if (DEFAULT_PROTECTED_FILES.includes(baseName))
        return true;
    if (baseName.endsWith('.min.js') ||
        baseName.endsWith('.min.css') ||
        baseName.endsWith('.d.ts') ||
        baseName.endsWith('.generated.ts') ||
        baseName.endsWith('.generated.js') ||
        baseName.endsWith('.g.ts') ||
        baseName.includes('.pb.')) {
        return true;
    }
    if (matchesPatternList(norm, [...DEFAULT_PROTECTED_PATHS, ...ignorePaths])) {
        return true;
    }
    if (precomputedGitIgnored !== undefined && precomputedGitIgnored !== null) {
        if (precomputedGitIgnored.has(norm))
            return true;
        // Also check any explicitly passed gitignorePatterns if provided
        if (gitignorePatterns.length > 0 && matchesPatternList(norm, gitignorePatterns))
            return true;
        return false;
    }
    if (projectRoot) {
        const gitIgnored = getGitIgnoredFiles(projectRoot, [norm]);
        if (gitIgnored !== null) {
            if (gitIgnored.has(norm))
                return true;
            if (gitignorePatterns.length > 0 && matchesPatternList(norm, gitignorePatterns))
                return true;
            return false;
        }
    }
    if (gitignorePatterns.length > 0 && matchesPatternList(norm, gitignorePatterns)) {
        return true;
    }
    return false;
}
/**
 * Load optional .cleanup.json from a project root and merge with defaults and overrides.
 */
export function loadCleanupConfig(projectRoot, overrides) {
    const configFile = path.join(projectRoot, '.cleanup.json');
    let diskConfig = {};
    if (fs.existsSync(configFile)) {
        try {
            const realRoot = fs.realpathSync(projectRoot);
            const realConfig = fs.realpathSync(configFile);
            const rel = path.relative(realRoot, realConfig);
            const escapes = rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
            if (!escapes) {
                const raw = fs.readFileSync(realConfig, 'utf8');
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    diskConfig = parsed;
                }
            }
        }
        catch {
            // Ignore unreadable or malformed .cleanup.json and fall back to defaults
        }
    }
    const mergedIgnore = Array.from(new Set([
        ...DEFAULT_CONFIG.ignorePaths,
        ...(Array.isArray(diskConfig.ignorePaths) ? diskConfig.ignorePaths : []),
        ...(Array.isArray(overrides?.ignorePaths) ? overrides.ignorePaths : []),
    ]));
    return {
        ignorePaths: mergedIgnore,
        maxFilesPerCommit: overrides?.maxFilesPerCommit ??
            diskConfig.maxFilesPerCommit ??
            DEFAULT_CONFIG.maxFilesPerCommit,
        maxDepth: overrides?.maxDepth ?? diskConfig.maxDepth ?? DEFAULT_CONFIG.maxDepth,
        maxComplexity: overrides?.maxComplexity ?? diskConfig.maxComplexity ?? DEFAULT_CONFIG.maxComplexity,
        maxLinesPerFunction: overrides?.maxLinesPerFunction ??
            diskConfig.maxLinesPerFunction ??
            DEFAULT_CONFIG.maxLinesPerFunction,
        minDuplicationTokens: overrides?.minDuplicationTokens ??
            diskConfig.minDuplicationTokens ??
            DEFAULT_CONFIG.minDuplicationTokens,
        ruleOverrides: {
            ...DEFAULT_CONFIG.ruleOverrides,
            ...(diskConfig.ruleOverrides ?? {}),
            ...(overrides?.ruleOverrides ?? {}),
        },
        tools: {
            ...DEFAULT_TOOLS,
            ...(diskConfig.tools ?? {}),
            ...(overrides?.tools ?? {}),
        },
    };
}
//# sourceMappingURL=config.js.map