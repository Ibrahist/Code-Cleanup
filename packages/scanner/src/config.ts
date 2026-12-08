import fs from 'node:fs';
import path from 'node:path';
import type { CleanupConfig, ToolToggles } from './types.js';

export const DEFAULT_PROTECTED_PATHS: readonly string[] = [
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

export const DEFAULT_PROTECTED_FILES: readonly string[] = [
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

export const DEFAULT_TOOLS: ToolToggles = {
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

export const DEFAULT_CONFIG: CleanupConfig = {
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
export function resolveSafeProjectPath(projectPath: string, allowedRoot?: string): string {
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
 * Parse .gitignore patterns (simple line-based prefixes/globs) for path filtering.
 */
export function loadGitignorePatterns(projectRoot: string): string[] {
  const gitignorePath = path.join(projectRoot, '.gitignore');
  if (!fs.existsSync(gitignorePath)) return [];
  try {
    const content = fs.readFileSync(gitignorePath, 'utf8');
    return content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#') && !line.startsWith('!'))
      .map((line) => line.replace(/^\/+/, '').replace(/\/+$/, ''));
  } catch {
    return [];
  }
}

/**
 * Check if a relative file path is generated, vendored, lockfile, or ignored.
 */
export function isProtectedFile(
  relativeFile: string,
  ignorePaths: string[] = [],
  gitignorePatterns: string[] = [],
): boolean {
  const norm = relativeFile.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!norm) return false;
  const parts = norm.split('/');
  const baseName = parts[parts.length - 1] ?? '';

  if (DEFAULT_PROTECTED_FILES.includes(baseName)) return true;
  if (
    baseName.endsWith('.min.js') ||
    baseName.endsWith('.min.css') ||
    baseName.endsWith('.d.ts') ||
    baseName.endsWith('.generated.ts') ||
    baseName.endsWith('.generated.js') ||
    baseName.endsWith('.g.ts') ||
    baseName.includes('.pb.')
  ) {
    return true;
  }

  const allDirs = new Set([...DEFAULT_PROTECTED_PATHS, ...ignorePaths, ...gitignorePatterns]);
  for (const part of parts) {
    if (allDirs.has(part)) return true;
  }
  for (const pattern of allDirs) {
    const clean = pattern.replace(/\*+/g, '').replace(/\/+$/, '');
    if (!clean) continue;
    if (norm === clean || norm.startsWith(`${clean}/`)) return true;
  }

  return false;
}

/**
 * Load optional .cleanup.json from a project root and merge with defaults and overrides.
 */
export function loadCleanupConfig(
  projectRoot: string,
  overrides?: Partial<CleanupConfig>,
): CleanupConfig {
  const configFile = path.join(projectRoot, '.cleanup.json');
  let diskConfig: Partial<CleanupConfig> = {};

  if (fs.existsSync(configFile)) {
    try {
      const raw = fs.readFileSync(configFile, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CleanupConfig>;
      if (parsed && typeof parsed === 'object') {
        diskConfig = parsed;
      }
    } catch {
      // Ignore malformed .cleanup.json and fall back to defaults
    }
  }

  const mergedIgnore = Array.from(
    new Set([
      ...DEFAULT_CONFIG.ignorePaths,
      ...(Array.isArray(diskConfig.ignorePaths) ? diskConfig.ignorePaths : []),
      ...(Array.isArray(overrides?.ignorePaths) ? overrides.ignorePaths : []),
    ]),
  );

  return {
    ignorePaths: mergedIgnore,
    maxFilesPerCommit:
      overrides?.maxFilesPerCommit ??
      diskConfig.maxFilesPerCommit ??
      DEFAULT_CONFIG.maxFilesPerCommit,
    maxDepth: overrides?.maxDepth ?? diskConfig.maxDepth ?? DEFAULT_CONFIG.maxDepth,
    maxComplexity:
      overrides?.maxComplexity ?? diskConfig.maxComplexity ?? DEFAULT_CONFIG.maxComplexity,
    maxLinesPerFunction:
      overrides?.maxLinesPerFunction ??
      diskConfig.maxLinesPerFunction ??
      DEFAULT_CONFIG.maxLinesPerFunction,
    minDuplicationTokens:
      overrides?.minDuplicationTokens ??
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
