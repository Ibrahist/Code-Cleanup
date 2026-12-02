import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applySafeFixes, applyUnifiedDiffText } from '../src/apply-fixes.js';
import { createUnifiedDiff } from '../src/diff.js';
import { execCommand } from '../src/exec.js';
import type { Finding } from '../src/types.js';

const tempDirs: string[] = [];

function createTempGitProject(testScriptContent = 'process.exit(0)'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-apply-test-'));
  tempDirs.push(dir);

  execCommand('git', ['init', '-b', 'main'], { cwd: dir });
  execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
  execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
  execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

  fs.writeFileSync(
    path.join(dir, 'package.json'),
    JSON.stringify({
      name: 'fixture',
      scripts: { test: 'node test.js' },
    }),
    'utf8',
  );
  fs.writeFileSync(path.join(dir, 'test.js'), testScriptContent, 'utf8');
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'index.js'), 'const a = 1;\nconsole.log(a);\n', 'utf8');

  execCommand('git', ['add', '.'], { cwd: dir });
  execCommand('git', ['commit', '-m', 'initial'], { cwd: dir });
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('diff generation and applySafeFixes', () => {
  it('generates and applies a unified diff cleanly', () => {
    const before = 'const a = 1;\nconst b = 2;\n';
    const after = 'const a = 10;\nconst b = 2;\n';
    const diff = createUnifiedDiff('src/index.js', before, after);
    expect(diff).toContain('-const a = 1;');
    expect(diff).toContain('+const a = 10;');

    const applied = applyUnifiedDiffText(before, diff);
    expect(applied).toBe(after);
  });

  it('refuses to run on a dirty git tree', () => {
    const dir = createTempGitProject();
    fs.writeFileSync(path.join(dir, 'dirty.txt'), 'uncommitted\n', 'utf8');

    const result = applySafeFixes({
      projectPath: dir,
      findings: [],
      approvedIds: [],
    });

    expect(result.error).toContain('dirty git tree');
  });

  it('commits approved diff on cleanup branch and verifies tests', () => {
    const dir = createTempGitProject(
      'const fs=require("fs"); if(!fs.readFileSync("src/index.js","utf8").includes("const a = 2")) process.exit(0);',
    );
    const before = fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8');
    const after = 'const a = 2;\nconsole.log(a);\n';
    const diff = createUnifiedDiff('src/index.js', before, after);

    const finding: Finding = {
      id: 'f-1',
      tool: 'eslint',
      category: 'lint',
      file: 'src/index.js',
      line: 1,
      rule: 'prefer-const',
      message: 'test patch',
      severity: 'warning',
      bucket: 'SAFE',
      autoFixable: true,
      status: 'approved',
      diff,
    };

    const res = applySafeFixes({
      projectPath: dir,
      findings: [finding],
      approvedIds: ['f-1'],
      branchName: 'cleanup/2026-12-02',
    });

    expect(res.error).toBeUndefined();
    expect(res.branch).toBe('cleanup/2026-12-02');
    expect(res.appliedIds).toEqual(['f-1']);
    expect(res.commits[0]?.status).toBe('applied');
  });

  it('reverts commit automatically if tests fail after applying fix', () => {
    // Test passes when src/index.js contains "const a = 1;" and fails if changed to "const a = 2;"
    const dir = createTempGitProject(
      'const fs=require("fs"); if(!fs.readFileSync("src/index.js","utf8").includes("const a = 1;")) process.exit(1);',
    );
    const before = fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8');
    const after = 'const a = 2;\nconsole.log(a);\n';
    const diff = createUnifiedDiff('src/index.js', before, after);

    const finding: Finding = {
      id: 'f-break',
      tool: 'eslint',
      category: 'lint',
      file: 'src/index.js',
      line: 1,
      rule: 'prefer-const',
      message: 'breaking change',
      severity: 'warning',
      bucket: 'SAFE',
      autoFixable: true,
      status: 'approved',
      diff,
    };

    const res = applySafeFixes({
      projectPath: dir,
      findings: [finding],
      approvedIds: ['f-break'],
      branchName: 'cleanup/2026-12-02',
    });

    expect(res.revertedIds).toEqual(['f-break']);
    expect(res.commits[0]?.status).toBe('reverted');
    expect(fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      before.replace(/\r\n/g, '\n'),
    );
  });

  it('skips categories exceeding maxFilesPerCommit', () => {
    const dir = createTempGitProject();
    const findings: Finding[] = [1, 2, 3].map((n) => ({
      id: `f-${n}`,
      tool: 'prettier',
      category: 'formatting',
      file: `src/file${n}.js`,
      line: 1,
      rule: 'prettier/format',
      message: 'format',
      severity: 'info',
      bucket: 'SAFE',
      autoFixable: true,
      status: 'approved',
    }));

    const res = applySafeFixes({
      projectPath: dir,
      findings,
      approvedIds: ['f-1', 'f-2', 'f-3'],
      configOverrides: { maxFilesPerCommit: 2 },
    });

    expect(res.skippedIds).toEqual(['f-1', 'f-2', 'f-3']);
    expect(res.commits[0]?.message).toContain('limit 2');
  });
});
