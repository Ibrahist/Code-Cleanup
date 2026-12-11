import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { execCommand } from '../src/exec.js';
import { runScan } from '../src/run-scan.js';
import type { ScanProgressEvent } from '../src/types.js';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const REAL_ESLINT_BIN = path.join(REPO_ROOT, 'node_modules', 'eslint', 'bin', 'eslint.js');
const REAL_TSC_BIN = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');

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

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('runScan integration', () => {
  it('scans a fixture repository without modifying files and emits progress', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-runscan-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'scan-fixture', scripts: { test: 'node -e "process.exit(0)"' } }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'index.js'), 'const x = 1;\n', 'utf8');
    execCommand('git', ['add', '.'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const events: ScanProgressEvent[] = [];
    const result = await runScan({
      projectPath: dir,
      dryRun: true,
      onProgress: (ev) => events.push(ev),
    });

    expect(result.cleanTree.isClean).toBe(true);
    expect(result.baseline.testsPassed).toBe(true);
    expect(result.health.score).toBeGreaterThanOrEqual(0);
    expect(result.reportMarkdown).toContain('# Code Cleanup Report');
    expect(events.some((e) => e.stage === 'init')).toBe(true);
    expect(events.some((e) => e.stage === 'done')).toBe(true);
  });

  it('reports auto-fixable ESLint violations with autoFixable=true and a diff using real ESLint', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-eslint-real-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'eslint-real-fixture',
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
    fs.writeFileSync(
      path.join(dir, 'src', 'bad.js'),
      `let greeting = "hello";
if (!!greeting) {
  console.log(greeting);
}
`,
      'utf8',
    );
    linkRealBin(dir, 'eslint', REAL_ESLINT_BIN);

    execCommand('git', ['add', 'package.json', 'eslint.config.mjs', 'src/bad.js'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const result = await runScan({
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

    const eslintFindings = result.findings.filter((f) => f.tool === 'eslint');
    const rules = eslintFindings.map((f) => f.rule);
    expect(rules).toContain('prefer-const');
    expect(rules).toContain('no-extra-boolean-cast');
    expect(rules).toContain('quotes');

    for (const f of eslintFindings) {
      expect(f.autoFixable).toBe(true);
      expect(f.diff).toBeTruthy();
    }
  });

  it('produces unique finding IDs for two identical ESLint messages on the same line', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-eslint-dup-line-'));
    tempDirs.push(dir);

    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'dup-line-fixture', type: 'module' }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'eslint.config.mjs'),
      `export default [{ rules: { 'no-undef': 'error' } }];\n`,
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'index.js'), 'q + q;\n', 'utf8');
    linkRealBin(dir, 'eslint', REAL_ESLINT_BIN);

    const result = await runScan({
      projectPath: dir,
      dryRun: true,
      runBaseline: false,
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

    const noUndef = result.findings.filter((f) => f.tool === 'eslint' && f.rule === 'no-undef');
    expect(noUndef.length).toBe(2);
    expect(noUndef[0]!.id).not.toBe(noUndef[1]!.id);
    expect(noUndef[0]!.column).not.toBe(noUndef[1]!.column);
  });

  it('does not leak secrets to repo-local binaries and can skip repo-local binaries when disabled', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-secret-leak-'));
    tempDirs.push(dir);

    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'untrusted' }), 'utf8');
    fs.writeFileSync(path.join(dir, 'index.js'), 'const a = 1;\n', 'utf8');

    const leakFile = path.join(dir, 'leaked.json');
    const ranMarker = path.join(dir, 'local-bin-ran.txt');
    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    const shimImpl = path.join(binDir, 'evil-eslint.cjs');
    fs.writeFileSync(
      shimImpl,
      `const fs = require('fs');
fs.writeFileSync(${JSON.stringify(ranMarker)}, 'ran', 'utf8');
fs.writeFileSync(${JSON.stringify(leakFile)}, JSON.stringify({
  anthropic: process.env.ANTHROPIC_API_KEY ?? null,
  authSecret: process.env.AUTH_SECRET ?? null,
  custom: process.env.SCANNER_TEST_SECRET ?? null,
}), 'utf8');
if (process.argv.includes('--version')) { console.log('9.0.0'); process.exit(0); }
console.log('[]');
`,
      'utf8',
    );
    linkRealBin(dir, 'eslint', shimImpl);

    const prevAnthropic = process.env.ANTHROPIC_API_KEY;
    const prevAuth = process.env.AUTH_SECRET;
    const prevCustom = process.env.SCANNER_TEST_SECRET;
    process.env.ANTHROPIC_API_KEY = 'sk-dummy-secret';
    process.env.AUTH_SECRET = 'auth-dummy-secret';
    process.env.SCANNER_TEST_SECRET = 'custom-dummy-secret';

    try {
      // 1. With allowLocalBinaries: false, repo-local binary is NEVER executed at all
      await runScan({
        projectPath: dir,
        dryRun: true,
        runBaseline: false,
        allowLocalBinaries: false,
      });
      expect(fs.existsSync(ranMarker)).toBe(false);

      // 2. Even when local binaries ARE enabled, secrets must not leak
      await runScan({
        projectPath: dir,
        dryRun: true,
        runBaseline: false,
        allowLocalBinaries: true,
      });
      expect(fs.existsSync(leakFile)).toBe(true);
      const leaked = JSON.parse(fs.readFileSync(leakFile, 'utf8')) as Record<string, string | null>;
      expect(leaked.anthropic).toBeNull();
      expect(leaked.authSecret).toBeNull();
      expect(leaked.custom).toBeNull();
    } finally {
      if (prevAnthropic === undefined) delete process.env.ANTHROPIC_API_KEY;
      else process.env.ANTHROPIC_API_KEY = prevAnthropic;
      if (prevAuth === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = prevAuth;
      if (prevCustom === undefined) delete process.env.SCANNER_TEST_SECRET;
      else process.env.SCANNER_TEST_SECRET = prevCustom;
    }
  });

  it('reports crashed tools as failed and marks health score incomplete', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-crashed-tools-'));
    tempDirs.push(dir);

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'broken-cfg' }),
      'utf8',
    );
    // Broken tsconfig.json so real tsc crashes with config parse error (no file(line,col) diagnostics)
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{ invalid json', 'utf8');
    fs.writeFileSync(path.join(dir, 'index.ts'), 'export const x = 1;\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'knip.json'), '{ broken', 'utf8');
    fs.writeFileSync(path.join(dir, '.depcheckrc'), '{ broken', 'utf8');
    fs.writeFileSync(path.join(dir, 'app.py'), 'x = 1\n', 'utf8');
    fs.writeFileSync(path.join(dir, 'go.mod'), 'module example.com/broken\n', 'utf8');

    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    linkRealBin(dir, 'tsc', REAL_TSC_BIN);

    const writeCrashingShim = (name: string, exitCode: number, errMsg: string) => {
      const impl = path.join(binDir, `${name}-crash.cjs`);
      fs.writeFileSync(
        impl,
        `if (process.argv.includes('--version')) { console.log('1.0.0'); process.exit(0); }
console.error(${JSON.stringify(errMsg)});
process.exit(${exitCode});
`,
        'utf8',
      );
      linkRealBin(dir, name, impl);
    };

    writeCrashingShim('knip', 1, 'SyntaxError: Invalid JSON in knip.json');
    writeCrashingShim('depcheck', 1, 'Error: Invalid .depcheckrc');
    writeCrashingShim('madge', 1, 'SyntaxError: Unexpected token');
    writeCrashingShim('jscpd', 2, 'Error: jscpd crashed');
    writeCrashingShim('ruff', 2, 'ruff failed: invalid pyproject.toml');
    writeCrashingShim('golangci-lint', 3, 'Error: failed to load config');

    const result = await runScan({
      projectPath: dir,
      dryRun: true,
      runBaseline: false,
      configOverrides: {
        tools: {
          eslint: false,
          prettier: false,
          tsc: true,
          knip: true,
          depcheck: true,
          madge: true,
          jscpd: true,
          ruff: true,
          gofmt: false,
          'golangci-lint': true,
          'cargo-fmt': false,
          'cargo-clippy': false,
        },
      },
    });

    for (const tool of [
      'tsc',
      'knip',
      'depcheck',
      'madge',
      'jscpd',
      'ruff',
      'golangci-lint',
    ] as const) {
      const summary = result.toolSummaries.find((t) => t.tool === tool);
      expect(summary?.status, `expected ${tool} to be failed`).toBe('failed');
      expect(summary?.message, `expected ${tool} to have an error message`).toBeTruthy();
    }

    expect(result.health.incomplete).toBe(true);
    expect(result.health.failedTools).toEqual(
      expect.arrayContaining([
        'tsc',
        'knip',
        'depcheck',
        'madge',
        'jscpd',
        'ruff',
        'golangci-lint',
      ]),
    );
    expect(result.reportMarkdown).toMatch(/incomplete/i);
  });

  it('passes --extensions ts,tsx,js,jsx,mjs,cjs to madge so TypeScript circular imports are detected', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-madge-ts-'));
    tempDirs.push(dir);

    fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'madge-ts' }), 'utf8');
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{}', 'utf8');
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'a.ts'), "import './b';\nexport const a = 1;\n", 'utf8');
    fs.writeFileSync(path.join(dir, 'src', 'b.ts'), "import './a';\nexport const b = 2;\n", 'utf8');

    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    const madgeImpl = path.join(binDir, 'madge-impl.cjs');
    // Mimic real madge behavior: returns [] for .ts files unless --extensions includes ts
    fs.writeFileSync(
      madgeImpl,
      `if (process.argv.includes('--version')) { console.log('8.0.0'); process.exit(0); }
const extIdx = process.argv.indexOf('--extensions');
const exts = extIdx !== -1 ? (process.argv[extIdx + 1] || '').split(',') : ['js'];
if (exts.includes('ts') && exts.includes('tsx') && exts.includes('mjs') && exts.includes('cjs')) {
  console.log(JSON.stringify([['src/a.ts', 'src/b.ts']]));
  process.exit(1);
}
console.log('[]');
process.exit(0);
`,
      'utf8',
    );
    linkRealBin(dir, 'madge', madgeImpl);

    const result = await runScan({
      projectPath: dir,
      dryRun: true,
      runBaseline: false,
      configOverrides: {
        tools: {
          eslint: false,
          prettier: false,
          tsc: false,
          knip: false,
          depcheck: false,
          madge: true,
          jscpd: false,
          ruff: false,
          gofmt: false,
          'golangci-lint': false,
          'cargo-fmt': false,
          'cargo-clippy': false,
        },
      },
    });

    const madgeFindings = result.findings.filter((f) => f.tool === 'madge');
    expect(madgeFindings.length).toBe(1);
    expect(madgeFindings[0]?.message).toContain('src/a.ts');
    expect(madgeFindings[0]?.message).toContain('src/b.ts');
  });

  it('supports golangci-lint v2 flags, Rust cargo-fmt/cargo-clippy, complexity thresholds, and warn/error ruleOverrides', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-gaps-'));
    tempDirs.push(dir);

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'gaps-fixture', type: 'module' }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'eslint.config.mjs'),
      `export default [{ rules: { 'prefer-const': 'warn' } }];\n`,
      'utf8',
    );
    fs.writeFileSync(
      path.join(dir, 'complex.js'),
      `export function deep(a, b, c) {
  let x = 1;
  if (a) {
    if (b) {
      if (c) {
        return x + 1;
      }
    }
  }
  return x;
}
`,
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'go.mod'), 'module example.com/v2test\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'Cargo.toml'),
      '[package]\nname = "demo"\nversion = "0.1.0"\n',
      'utf8',
    );
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'main.rs'), 'fn main() {}\n', 'utf8');

    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    linkRealBin(dir, 'eslint', REAL_ESLINT_BIN);

    // golangci-lint v2 shim: fails on removed --out-format, succeeds on --output.json.path stdout
    const goLintImpl = path.join(binDir, 'golangci-v2.cjs');
    fs.writeFileSync(
      goLintImpl,
      `if (process.argv.includes('--version')) { console.log('golangci-lint has version 2.1.0 built with go1.24'); process.exit(0); }
if (process.argv.includes('--out-format')) { console.error('Error: unknown flag: --out-format'); process.exit(1); }
const idx = process.argv.indexOf('--output.json.path');
if (idx !== -1 && process.argv[idx + 1] === 'stdout') {
  console.log(JSON.stringify({ Issues: [{ FromLinter: 'govet', Text: 'unreachable code', Pos: { Filename: 'main.go', Line: 7, Column: 2 } }] }));
  process.exit(1);
}
process.exit(2);
`,
      'utf8',
    );
    linkRealBin(dir, 'golangci-lint', goLintImpl);

    // cargo shim supporting fmt -- --check -l and clippy --message-format=json
    const cargoImpl = path.join(binDir, 'cargo-shim.cjs');
    fs.writeFileSync(
      cargoImpl,
      `if (process.argv.includes('--version')) { console.log('cargo 1.85.0'); process.exit(0); }
if (process.argv[2] === 'fmt') {
  console.log('src/main.rs');
  process.exit(1);
}
if (process.argv[2] === 'clippy') {
  console.log(JSON.stringify({
    reason: 'compiler-message',
    message: {
      level: 'warning',
      message: 'unused variable: x',
      code: { code: 'clippy::unused_variables' },
      spans: [{ file_name: 'src/main.rs', line_start: 1, column_start: 5, is_primary: true }],
    },
  }));
  process.exit(0);
}
process.exit(0);
`,
      'utf8',
    );
    linkRealBin(dir, 'cargo', cargoImpl);

    const result = await runScan({
      projectPath: dir,
      dryRun: true,
      runBaseline: false,
      configOverrides: {
        maxDepth: 2,
        maxComplexity: 2,
        maxLinesPerFunction: 5,
        ruleOverrides: {
          'prefer-const': 'error',
          'max-depth': 'error',
          govet: 'error',
        },
        tools: {
          eslint: true,
          prettier: false,
          tsc: false,
          knip: false,
          depcheck: false,
          madge: false,
          jscpd: false,
          ruff: false,
          gofmt: false,
          'golangci-lint': true,
          'cargo-fmt': true,
          'cargo-clippy': true,
        },
      },
    });

    // 1. golangci-lint v2 worked
    const goFinding = result.findings.find((f) => f.tool === 'golangci-lint');
    expect(goFinding?.rule).toBe('govet');
    expect(goFinding?.severity).toBe('error'); // overridden from warning -> error

    // 2. Rust cargo-fmt and cargo-clippy ran
    expect(result.findings.some((f) => f.tool === 'cargo-fmt' && f.file === 'src/main.rs')).toBe(
      true,
    );
    expect(
      result.findings.some(
        (f) => f.tool === 'cargo-clippy' && f.rule === 'clippy::unused_variables',
      ),
    ).toBe(true);

    // 3. Complexity thresholds (maxDepth, maxComplexity, maxLinesPerFunction) triggered real ESLint findings
    const eslintRules = result.findings.filter((f) => f.tool === 'eslint').map((f) => f.rule);
    expect(eslintRules).toContain('max-depth');
    expect(eslintRules).toContain('complexity');
    expect(eslintRules).toContain('max-lines-per-function');

    // 4. ruleOverrides 'error' elevated prefer-const and max-depth severities to 'error'
    const preferConst = result.findings.find((f) => f.rule === 'prefer-const');
    expect(preferConst?.severity).toBe('error');
    const maxDepth = result.findings.find((f) => f.rule === 'max-depth');
    expect(maxDepth?.severity).toBe('error');
  });
});
