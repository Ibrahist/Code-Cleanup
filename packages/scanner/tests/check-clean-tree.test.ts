import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkCleanTree,
  ensureCleanupBranch,
  formatCleanupBranchName,
} from '../src/check-clean-tree.js';
import { execCommand } from '../src/exec.js';

const tempDirs: string[] = [];

function makeGitRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-git-test-'));
  tempDirs.push(dir);
  execCommand('git', ['init', '-b', 'main'], { cwd: dir });
  execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });
  fs.writeFileSync(path.join(dir, 'README.md'), '# test\n', 'utf8');
  execCommand('git', ['add', '.'], { cwd: dir });
  execCommand('git', ['commit', '-m', 'init'], { cwd: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('checkCleanTree and branch helper', () => {
  it('detects non-git directory', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-nongit-'));
    tempDirs.push(dir);
    const res = checkCleanTree(dir);
    expect(res.isGitRepo).toBe(false);
    expect(res.isClean).toBe(false);
  });

  it('detects clean vs dirty git repository', () => {
    const dir = makeGitRepo();
    const clean = checkCleanTree(dir);
    expect(clean.isGitRepo).toBe(true);
    expect(clean.isClean).toBe(true);
    expect(clean.currentBranch).toBe('main');

    fs.writeFileSync(path.join(dir, 'dirty.txt'), 'dirty\n', 'utf8');
    const dirty = checkCleanTree(dir);
    expect(dirty.isClean).toBe(false);
    expect(dirty.dirtyFiles).toContain('dirty.txt');
  });

  it('creates cleanup/<date> branch cleanly', () => {
    const dir = makeGitRepo();
    const name = formatCleanupBranchName(new Date('2026-12-02T00:00:00Z'));
    expect(name).toBe('cleanup/2026-12-02');

    const res = ensureCleanupBranch(dir, name);
    expect(res.branch).toBe('cleanup/2026-12-02');
    expect(res.created).toBe(true);
    expect(checkCleanTree(dir).currentBranch).toBe('cleanup/2026-12-02');
  });
});
