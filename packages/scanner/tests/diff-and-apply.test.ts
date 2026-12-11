import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applySafeFixes, applyUnifiedDiffText } from '../src/apply-fixes.js';
import { ensureCleanupBranch } from '../src/check-clean-tree.js';
import { createUnifiedDiff } from '../src/diff.js';
import { execCommand } from '../src/exec.js';
import { runScan } from '../src/run-scan.js';
import type { Finding } from '../src/types.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const REAL_ESLINT_BIN = path.join(REPO_ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');

function linkRealBin(projectDir: string, binName: string, entryScript: string): void {
  const binDir = path.join(projectDir, 'node_modules', '.bin');
  fs.mkdirSync(binDir, { recursive: true });
  if (process.platform === 'win32') {
    fs.writeFileSync(
      path.join(binDir, `${binName}.cmd`),
      `@echo off\r\n"${process.execPath}" "${entryScript}" %*\r\n`,
      'utf8',
    );
  } else {
    const shPath = path.join(binDir, binName);
    fs.writeFileSync(
      shPath,
      `#!/usr/bin/env sh\nexec "${process.execPath}" "${entryScript}" "$@"\n`,
      'utf8',
    );
    fs.chmodSync(shPath, 0o755);
  }
}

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

  it('round-trips diffs containing -- , ++ , @@ lines and final-newline variations without corruption', () => {
    const trickyCases: Array<[string, string]> = [
      ['-- old SQL comment\nkeep\n', '++ added prefix\nkeep\n'],
      ['--- already dashes\nline2\n', '+++ already pluses\nline2\n'],
      ['@@ -1,1 +1,1 @@ fake header\nbody\n', '@@ -2,2 +2,2 @@ updated\nbody\n'],
      ['line1\nline2\n', 'line1\nline2'],
      ['line1\nline2', 'line1\nline2\n'],
      ['line1\nline2', 'line1\nline3'],
      ['-- single line without newline', '++ replaced without newline'],
    ];

    for (const [before, after] of trickyCases) {
      const diff = createUnifiedDiff('src/tricky.txt', before, after);
      const patched = applyUnifiedDiffText(before, diff);
      expect(patched).toBe(after);
    }

    // Seeded deterministic pseudo-random round-trip fuzzing with -- / ++ / @@ prefixes
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    const alphabet = [
      '-- sql comment',
      '++ increment',
      '--- divider',
      '+++ header',
      '@@ -1,2 +1,2 @@',
      'const x = 1;',
      '',
      '  indented',
    ];
    const makeDoc = () => {
      const len = 1 + Math.floor(rand() * 14);
      const lines = Array.from(
        { length: len },
        () => alphabet[Math.floor(rand() * alphabet.length)]!,
      );
      return lines.join('\n') + (rand() > 0.5 ? '\n' : '');
    };

    for (let trial = 0; trial < 300; trial++) {
      const before = makeDoc();
      const after = makeDoc();
      if (before === after) continue;
      const diff = createUnifiedDiff('src/fuzz.txt', before, after);
      const patched = applyUnifiedDiffText(before, diff);
      expect(patched, `round-trip failed on trial ${trial}`).toBe(after);
    }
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

  it('applies only the approved ESLint finding without fixing unapproved rules in the same file', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-selective-eslint-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'selective-eslint-fixture',
        type: 'module',
        scripts: { test: 'node -e "process.exit(0)"' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'eslint.config.mjs'),
      `export default [
  {
    rules: {
      'prefer-const': 'error',
      'no-extra-boolean-cast': 'error',
      quotes: ['error', 'single'],
    },
  },
];
`,
      'utf8',
    );
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    const initialSource = `let greeting = "hello";
let second = "world";
if (!!greeting) {
  console.log(greeting, second);
}
`;
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'src', 'bad.js'), initialSource, 'utf8');
    linkRealBin(dir, 'eslint', REAL_ESLINT_BIN);

    execCommand('git', ['add', '.gitignore', 'package.json', 'eslint.config.mjs', 'src/bad.js'], {
      cwd: dir,
    });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const scan = await runScan({
      projectPath: dir,
      dryRun: true,
      runBaseline: true,
      configOverrides: {
        tools: {
          eslint: true,
          prettier: false,
          knip: false,
          depcheck: false,
          madge: false,
          tsc: false,
          jscpd: false,
          ruff: false,
          gofmt: false,
          'golangci-lint': false,
          'cargo-fmt': false,
          'cargo-clippy': false,
        },
      },
    });

    const preferConstLine1 = scan.findings.find(
      (f) => f.tool === 'eslint' && f.rule === 'prefer-const' && f.line === 1,
    );
    expect(preferConstLine1).toBeDefined();
    // Per-finding diff should only reflect line 1, not unrelated rules
    expect(preferConstLine1?.diff).toContain('-let greeting = "hello";');
    expect(preferConstLine1?.diff).toContain('+const greeting = "hello";');
    expect(preferConstLine1?.diff).not.toContain("'hello'");
    expect(preferConstLine1?.diff).not.toContain('if (greeting)');

    const applyRes = applySafeFixes({
      projectPath: dir,
      findings: scan.findings,
      approvedIds: [preferConstLine1!.id],
      baseline: scan.baseline,
      branchName: 'cleanup/selective-eslint',
    });

    expect(applyRes.error).toBeUndefined();
    expect(applyRes.appliedIds).toEqual([preferConstLine1!.id]);

    const after = fs.readFileSync(path.join(dir, 'src', 'bad.js'), 'utf8').replace(/\r\n/g, '\n');
    expect(after).toBe(`const greeting = "hello";
let second = "world";
if (!!greeting) {
  console.log(greeting, second);
}
`);
  }, 30_000);

  it('applies only the approved Ruff finding when multiple fixable Ruff issues exist in one file', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-selective-ruff-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'ruff-fixture', scripts: { test: 'node -e "process.exit(0)"' } }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, '.gitignore'), 'node_modules/\n', 'utf8');
    const pySource = 'import os\nimport sys\nprint("ok")\n';
    fs.writeFileSync(path.join(dir, 'app.py'), pySource, 'utf8');

    // Create a local ruff shim that behaves like real ruff JSON output and fails if --fix is invoked blindly
    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    const appPath = path.join(dir, 'app.py').replace(/\\/g, '\\\\');
    const ruffImpl = path.join(binDir, 'ruff-impl.cjs');
    fs.writeFileSync(
      ruffImpl,
      `const fs = require('fs');
if (process.argv.includes('--version')) { console.log('ruff 0.9.0'); process.exit(0); }
if (process.argv.includes('--fix')) {
  // Simulate blanket ruff --fix removing BOTH imports if invoked without isolation
  fs.writeFileSync('${appPath}', 'print("ok")\\n', 'utf8');
  process.exit(0);
}
const items = [
  {
    code: 'F401',
    message: '\`os\` imported but unused',
    filename: '${appPath}',
    location: { row: 1, column: 8 },
    fix: {
      applicability: 'safe',
      edits: [{ content: '', location: { row: 1, column: 1 }, end_location: { row: 2, column: 1 } }],
    },
  },
  {
    code: 'F401',
    message: '\`sys\` imported but unused',
    filename: '${appPath}',
    location: { row: 2, column: 8 },
    fix: {
      applicability: 'safe',
      edits: [{ content: '', location: { row: 2, column: 1 }, end_location: { row: 3, column: 1 } }],
    },
  },
];
console.log(JSON.stringify(items));
process.exit(1);
`,
      'utf8',
    );
    linkRealBin(dir, 'ruff', ruffImpl);

    execCommand('git', ['add', '.gitignore', 'package.json', 'app.py'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const findings: Finding[] = [
      {
        id: 'ruff-1',
        tool: 'ruff',
        category: 'lint-imports',
        file: 'app.py',
        line: 1,
        column: 8,
        rule: 'F401',
        message: '`os` imported but unused',
        severity: 'warning',
        bucket: 'SAFE',
        autoFixable: true,
        status: 'approved',
      },
      {
        id: 'ruff-2',
        tool: 'ruff',
        category: 'lint-imports',
        file: 'app.py',
        line: 2,
        column: 8,
        rule: 'F401',
        message: '`sys` imported but unused',
        severity: 'warning',
        bucket: 'SAFE',
        autoFixable: true,
        status: 'pending',
      },
    ];

    const res = applySafeFixes({
      projectPath: dir,
      findings,
      approvedIds: ['ruff-1'],
      branchName: 'cleanup/selective-ruff',
    });

    expect(res.error).toBeUndefined();
    expect(res.appliedIds).toEqual(['ruff-1']);
    const after = fs.readFileSync(path.join(dir, 'app.py'), 'utf8').replace(/\r\n/g, '\n');
    expect(after).toBe('import sys\nprint("ok")\n');
  });

  it('reverts a breaking commit even when a skipped/empty baseline is passed in', () => {
    const dir = createTempGitProject(
      'const fs=require("fs"); if(!fs.readFileSync("src/index.js","utf8").includes("const a = 1;")) process.exit(1);',
    );
    const before = fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8');
    const after = 'const a = 2;\nconsole.log(a);\n';
    const diff = createUnifiedDiff('src/index.js', before, after);

    const finding: Finding = {
      id: 'f-break-skip-baseline',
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
      approvedIds: ['f-break-skip-baseline'],
      branchName: 'cleanup/skip-baseline-check',
      baseline: {
        ranTests: false,
        testsPassed: false,
        testExitCode: null,
        testOutput: '',
        ranBuild: false,
        buildPassed: false,
        buildExitCode: null,
        buildOutput: '',
      },
    });

    expect(res.revertedIds).toEqual(['f-break-skip-baseline']);
    expect(res.commits[0]?.status).toBe('reverted');
    expect(fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      before.replace(/\r\n/g, '\n'),
    );
  });

  it('verifies and reverts when a build-only project breaks its build', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-build-only-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'build-only-fixture',
        scripts: { build: 'node build.js' },
      }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'build.js'),
      'const fs=require("fs"); if(!fs.readFileSync("src/index.js","utf8").includes("const a = 1;")) process.exit(1);',
      'utf8',
    );
    fs.mkdirSync(path.join(dir, 'src'));
    const before = 'const a = 1;\nconsole.log(a);\n';
    fs.writeFileSync(path.join(dir, 'src', 'index.js'), before, 'utf8');
    execCommand('git', ['add', '.'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const after = 'const a = 2;\nconsole.log(a);\n';
    const diff = createUnifiedDiff('src/index.js', before, after);
    const finding: Finding = {
      id: 'f-build-break',
      tool: 'eslint',
      category: 'lint',
      file: 'src/index.js',
      line: 1,
      rule: 'prefer-const',
      message: 'breaks build',
      severity: 'warning',
      bucket: 'SAFE',
      autoFixable: true,
      status: 'approved',
      diff,
    };

    const res = applySafeFixes({
      projectPath: dir,
      findings: [finding],
      approvedIds: ['f-build-break'],
      branchName: 'cleanup/build-only-check',
    });

    expect(res.revertedIds).toEqual(['f-build-break']);
    expect(res.commits[0]?.status).toBe('reverted');
    expect(fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      before,
    );
  });

  it('refuses unverified apply when no test or build check can verify, unless allowUnverified is set', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-no-checks-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'no-checks-fixture' }),
      'utf8',
    );
    fs.mkdirSync(path.join(dir, 'src'));
    const before = 'const a = 1;\nconsole.log(a);\n';
    fs.writeFileSync(path.join(dir, 'src', 'index.js'), before, 'utf8');
    execCommand('git', ['add', '.'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const after = 'const a = 2;\nconsole.log(a);\n';
    const diff = createUnifiedDiff('src/index.js', before, after);
    const finding: Finding = {
      id: 'f-unverified',
      tool: 'eslint',
      category: 'lint',
      file: 'src/index.js',
      line: 1,
      rule: 'prefer-const',
      message: 'unverified change',
      severity: 'warning',
      bucket: 'SAFE',
      autoFixable: true,
      status: 'approved',
      diff,
    };

    const refused = applySafeFixes({
      projectPath: dir,
      findings: [finding],
      approvedIds: ['f-unverified'],
      branchName: 'cleanup/unverified-refused',
    });
    expect(refused.error).toMatch(/without verification|allowUnverified/i);
    expect(refused.appliedIds).toEqual([]);
    expect(fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      before,
    );

    const optedIn = applySafeFixes({
      projectPath: dir,
      findings: [finding],
      approvedIds: ['f-unverified'],
      branchName: 'cleanup/unverified-optin',
      allowUnverified: true,
    });
    expect(optedIn.error).toBeUndefined();
    expect(optedIn.appliedIds).toEqual(['f-unverified']);
    expect(fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8').replace(/\r\n/g, '\n')).toBe(
      after,
    );
  });

  it('does not commit untracked files produced by tests/build and cleans untracked files on rollback', () => {
    // Baseline/test script creates an untracked artifact file every time it runs
    const dir = createTempGitProject(
      `const fs=require("fs");
fs.writeFileSync("test-artifact.tmp", "generated-during-test\\n");
if(!fs.readFileSync("src/index.js","utf8").includes("const a = 1;")) process.exit(1);`,
    );
    const before = fs.readFileSync(path.join(dir, 'src', 'index.js'), 'utf8');
    const after = 'const a = 2;\nconsole.log(a);\n';
    const diff = createUnifiedDiff('src/index.js', before, after);

    const finding: Finding = {
      id: 'f-untracked-rollback',
      tool: 'eslint',
      category: 'lint',
      file: 'src/index.js',
      line: 1,
      rule: 'prefer-const',
      message: 'breaks test and leaves untracked file',
      severity: 'warning',
      bucket: 'SAFE',
      autoFixable: true,
      status: 'approved',
      diff,
    };

    const res = applySafeFixes({
      projectPath: dir,
      findings: [finding],
      approvedIds: ['f-untracked-rollback'],
      branchName: 'cleanup/untracked-check',
    });

    expect(res.revertedIds).toEqual(['f-untracked-rollback']);
    // Untracked artifact must NOT have been committed or left behind in the working tree
    const logFiles = execCommand('git', ['ls-files'], { cwd: dir }).stdout;
    expect(logFiles).not.toContain('test-artifact.tmp');
    expect(fs.existsSync(path.join(dir, 'test-artifact.tmp'))).toBe(false);
  });

  it('creates a new suffixed branch instead of reusing a stale cleanup/<date> branch from an older commit', () => {
    const dir = createTempGitProject();
    // Create default cleanup branch at initial commit
    const first = ensureCleanupBranch(dir);
    expect(first.created).toBe(true);
    const oldBranch = first.branch;

    // Go back to main and advance main with a new commit
    execCommand('git', ['checkout', 'main'], { cwd: dir });
    fs.writeFileSync(path.join(dir, 'new-feature.js'), 'export const n = 1;\n', 'utf8');
    execCommand('git', ['add', 'new-feature.js'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'newer commit on main'], { cwd: dir });

    // Calling ensureCleanupBranch without an explicit branch must NOT jump back to stale oldBranch
    const second = ensureCleanupBranch(dir);
    expect(second.error).toBeUndefined();
    expect(second.created).toBe(true);
    expect(second.branch).toBe(`${oldBranch}-2`);
    expect(fs.existsSync(path.join(dir, 'new-feature.js'))).toBe(true);
  });
});
