import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  isProtectedFile,
  loadCleanupConfig,
  loadGitignorePatterns,
  resolveSafeProjectPath,
} from '../src/config.js';
import { execCommand } from '../src/exec.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-config-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('config and path safety', () => {
  it('rejects empty paths and .. traversal', () => {
    expect(() => resolveSafeProjectPath('')).toThrow();
    expect(() => resolveSafeProjectPath('../outside')).toThrow(/Path traversal/);
  });

  it('rejects paths outside allowedRoot', () => {
    const root = makeTempDir();
    const allowed = path.join(root, 'allowed');
    const outside = path.join(root, 'outside');
    fs.mkdirSync(allowed);
    fs.mkdirSync(outside);

    expect(() => resolveSafeProjectPath(outside, allowed)).toThrow(/outside allowed root/);
    const sub = path.join(allowed, 'repo');
    fs.mkdirSync(sub);
    expect(resolveSafeProjectPath(sub, allowed)).toBe(fs.realpathSync(sub));
  });

  it('protects generated, vendored, lockfiles, and gitignored paths', () => {
    expect(isProtectedFile('dist/index.js')).toBe(true);
    expect(isProtectedFile('node_modules/pkg/index.js')).toBe(true);
    expect(isProtectedFile('pnpm-lock.yaml')).toBe(true);
    expect(isProtectedFile('src/schema.generated.ts')).toBe(true);
    expect(isProtectedFile('src/custom-gen/out.ts', ['src/custom-gen'])).toBe(true);
    expect(isProtectedFile('tmp-output/log.txt', [], ['tmp-output'])).toBe(true);
    expect(isProtectedFile('src/app.ts')).toBe(false);
  });

  it('loads .cleanup.json and .gitignore', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, '.cleanup.json'),
      JSON.stringify({
        maxFilesPerCommit: 15,
        ignorePaths: ['generated-sdk'],
        tools: { madge: false },
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, '.gitignore'), '# comment\n.cache/\ncustom-out\n', 'utf8');

    const cfg = loadCleanupConfig(dir);
    expect(cfg.maxFilesPerCommit).toBe(15);
    expect(cfg.ignorePaths).toContain('generated-sdk');
    expect(cfg.tools.madge).toBe(false);
    expect(cfg.tools.eslint).toBe(true);

    const patterns = loadGitignorePatterns(dir);
    expect(patterns).toEqual(['.cache', 'custom-out']);
  });

  it('matches .gitignore glob patterns and uses git check-ignore for negations and nested ignores', () => {
    // Pure pattern-list glob matching (without git repo)
    expect(isProtectedFile('app.log', [], ['*.log'])).toBe(true);
    expect(isProtectedFile('logs/debug.log', [], ['*.log'])).toBe(true);
    expect(isProtectedFile('secret-key.js', [], ['secret-*'])).toBe(true);
    expect(isProtectedFile('src/secret-token.ts', [], ['secret-*'])).toBe(true);
    expect(isProtectedFile('important.log', [], ['*.log', '!important.log'])).toBe(false);

    // Real git repository with root + nested .gitignore and negation
    const dir = makeTempDir();
    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    fs.writeFileSync(path.join(dir, '.gitignore'), '*.log\n!important.log\nsecret-*\n', 'utf8');
    fs.mkdirSync(path.join(dir, 'sub'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'sub', '.gitignore'), '*.tmp\n', 'utf8');

    expect(isProtectedFile('app.log', [], [], dir)).toBe(true);
    expect(isProtectedFile('nested/app.log', [], [], dir)).toBe(true);
    expect(isProtectedFile('secret-key.js', [], [], dir)).toBe(true);
    expect(isProtectedFile('sub/cache.tmp', [], [], dir)).toBe(true);
    expect(isProtectedFile('other/cache.tmp', [], [], dir)).toBe(false);
    expect(isProtectedFile('important.log', [], [], dir)).toBe(false);
  });
});
