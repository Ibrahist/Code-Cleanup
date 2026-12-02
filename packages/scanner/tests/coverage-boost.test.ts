import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applySafeFixes, applyUnifiedDiffText } from '../src/apply-fixes.js';
import { checkCleanTree, ensureCleanupBranch } from '../src/check-clean-tree.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import { detectStack } from '../src/detect-stack.js';
import { createUnifiedDiff } from '../src/diff.js';
import { execCommand } from '../src/exec.js';
import { normalizeGolangciOutput } from '../src/normalize.js';
import { runScan } from '../src/run-scan.js';
import { triage } from '../src/triage.js';
import type { BaselineResult, Finding } from '../src/types.js';

const tempDirs: string[] = [];

function makeTempDir(prefix = 'scanner-cov-'): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function writeBinShim(binDir: string, name: string, jsBody: string): void {
  const scriptPath = path.join(binDir, `${name}-impl.cjs`);
  fs.writeFileSync(scriptPath, jsBody, 'utf8');
  if (process.platform === 'win32') {
    fs.writeFileSync(
      path.join(binDir, `${name}.cmd`),
      `@echo off\r\n"${process.execPath}" "${scriptPath}" %*\r\n`,
      'utf8',
    );
  } else {
    const shPath = path.join(binDir, name);
    fs.writeFileSync(
      shPath,
      `#!/usr/bin/env sh\nexec "${process.execPath}" "${scriptPath}" "$@"\n`,
      'utf8',
    );
    fs.chmodSync(shPath, 0o755);
  }
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('scanner full tool pipeline and edge cases', () => {
  it('runs all JS/TS tools when local shims exist and generates diffs', async () => {
    const dir = makeTempDir();
    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });

    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'shim-repo',
        dependencies: { next: '15.0.0', express: '4.0.0', '@nestjs/core': '10.0.0', vite: '6.0.0' },
        scripts: { test: 'node -e "process.exit(0)"', build: 'node -e "process.exit(0)"' },
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{}', 'utf8');
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'src', 'app.ts'), 'const   x=1\n', 'utf8');

    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });

    const appFile = path.join(dir, 'src', 'app.ts').replace(/\\/g, '\\\\');
    writeBinShim(
      binDir,
      'eslint',
      `if(process.argv.includes('--version')){console.log('9.0.0');process.exit(0);}
       if(process.argv.includes('--fix')){process.exit(0);}
       console.log(JSON.stringify([{filePath:'${appFile}',output:'const x = 1;\\n',messages:[{ruleId:'prefer-const',severity:1,message:'use const',line:1,fix:{range:[0,1],text:'const'}},{ruleId:'complexity',severity:1,message:'too complex',line:1}]}]));`,
    );
    writeBinShim(
      binDir,
      'prettier',
      `if(process.argv.includes('--version')){console.log('3.5.0');process.exit(0);}
       if(process.argv.includes('--list-different')){console.log('src/app.ts');process.exit(1);}
       if(process.argv.includes('--stdin-filepath')){console.log('const x = 1;\\n');process.exit(0);}
       process.exit(0);`,
    );
    writeBinShim(
      binDir,
      'tsc',
      `if(process.argv.includes('--version')){console.log('5.8.0');process.exit(0);}
       console.log('src/app.ts(1,1): error TS1005: semicolon expected'); process.exit(1);`,
    );
    writeBinShim(
      binDir,
      'knip',
      `if(process.argv.includes('--version')){console.log('5.0.0');process.exit(0);}
       console.log(JSON.stringify({files:['src/dead.ts'],issues:[{file:'src/app.ts',exports:[{name:'unusedExp',line:1}],types:[{name:'UnusedType',line:1}],dependencies:[{name:'foo',line:1}]}]}));`,
    );
    writeBinShim(
      binDir,
      'depcheck',
      `if(process.argv.includes('--version')){console.log('1.4.7');process.exit(0);}
       console.log(JSON.stringify({dependencies:['unused-dep'],devDependencies:['unused-dev']}));`,
    );
    writeBinShim(
      binDir,
      'madge',
      `if(process.argv.includes('--version')){console.log('8.0.0');process.exit(0);}
       console.log(JSON.stringify([['src/a.ts','src/b.ts']]));`,
    );
    writeBinShim(
      binDir,
      'jscpd',
      `const fs=require('fs'),path=require('path');
       if(process.argv.includes('--version')){console.log('4.0.0');process.exit(0);}
       const outIdx=process.argv.indexOf('--output');
       if(outIdx!==-1){const outDir=process.argv[outIdx+1];fs.mkdirSync(outDir,{recursive:true});fs.writeFileSync(path.join(outDir,'jscpd-report.json'),JSON.stringify({duplicates:[{lines:6,tokens:55,firstFile:{name:'src/app.ts',startLoc:{line:1}},secondFile:{name:'src/b.ts',startLoc:{line:1}}}]}));}`,
    );

    execCommand('git', ['add', '.'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    const res = await runScan({ projectPath: dir, dryRun: true });
    expect(res.stack.frameworks).toEqual(
      expect.arrayContaining(['nextjs', 'express', 'nestjs', 'vite']),
    );
    expect(res.findings.some((f) => f.tool === 'eslint')).toBe(true);
    expect(res.findings.some((f) => f.tool === 'prettier' && Boolean(f.diff))).toBe(true);
    expect(res.findings.some((f) => f.tool === 'tsc')).toBe(true);
    expect(res.findings.some((f) => f.tool === 'knip')).toBe(true);
    expect(res.findings.some((f) => f.tool === 'depcheck')).toBe(true);
    expect(res.findings.some((f) => f.tool === 'madge')).toBe(true);
    expect(res.findings.some((f) => f.tool === 'jscpd')).toBe(true);
    expect(res.health.score).toBeLessThan(100);
  });

  it('detects Python, Go, Rust stacks and normalizes golangci output', () => {
    const pyDir = makeTempDir('py-');
    fs.writeFileSync(pyDir + '/pyproject.toml', '[project]\nname="py"\n', 'utf8');
    expect(detectStack(pyDir).languages).toContain('python');

    const goDir = makeTempDir('go-');
    fs.writeFileSync(goDir + '/go.mod', 'module example.com/app\n', 'utf8');
    expect(detectStack(goDir).languages).toContain('go');

    const rsDir = makeTempDir('rs-');
    fs.writeFileSync(rsDir + '/Cargo.toml', '[package]\nname="rs"\n', 'utf8');
    expect(detectStack(rsDir).languages).toContain('rust');

    const goIssues = normalizeGolangciOutput(
      goDir,
      JSON.stringify({
        Issues: [
          { FromLinter: 'govet', Text: 'unreachable', Pos: { Filename: 'main.go', Line: 4 } },
        ],
      }),
    );
    expect(goIssues.length).toBe(1);
    expect(goIssues[0]?.tool).toBe('golangci-lint');
  });

  it('covers diff edge cases, triage branches, dryRun apply, and existing cleanup branch checkout', () => {
    const dir = makeTempDir('edge-');
    execCommand('git', ['init', '-b', 'main'], { cwd: dir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: dir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: dir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: dir });
    fs.writeFileSync(path.join(dir, 'a.ts'), 'export const a = 1;\n', 'utf8');
    execCommand('git', ['add', '.'], { cwd: dir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: dir });

    expect(ensureCleanupBranch(dir, 'cleanup/2026-12-02').created).toBe(true);
    expect(ensureCleanupBranch(dir, 'cleanup/2026-12-02').created).toBe(false);
    execCommand('git', ['checkout', 'main'], { cwd: dir });
    expect(ensureCleanupBranch(dir, 'cleanup/2026-12-02').created).toBe(false);
    expect(checkCleanTree(dir).currentBranch).toBe('cleanup/2026-12-02');

    expect(createUnifiedDiff('a.ts', 'same', 'same')).toBe('');
    const bigA = Array.from({ length: 600 }, (_, i) => `line-${i}`).join('\n');
    const bigB = Array.from({ length: 600 }, (_, i) => `changed-${i}`).join('\n');
    expect(createUnifiedDiff('big.ts', bigA, bigB)).toContain('@@');

    expect(applyUnifiedDiffText('alpha', '@@ -1,1 +1,1 @@\n-mismatch\n+beta')).toBeNull();

    const baseline: BaselineResult = {
      ranTests: true,
      testsPassed: true,
      testExitCode: 0,
      testOutput: '',
      ranBuild: false,
      buildPassed: false,
      buildExitCode: null,
      buildOutput: '',
    };
    const sampleFindings: Finding[] = [
      {
        id: '1',
        tool: 'eslint',
        category: 'lint',
        file: 'a.ts',
        line: 1,
        rule: 'custom/off-rule',
        message: 'off',
        severity: 'warning',
        bucket: 'REVIEW',
        autoFixable: true,
        status: 'pending',
      },
      {
        id: '2',
        tool: 'eslint',
        category: 'lint',
        file: 'a.ts',
        line: 1,
        rule: 'custom/fixable',
        message: 'fix',
        severity: 'warning',
        bucket: 'REVIEW',
        autoFixable: true,
        status: 'pending',
      },
      {
        id: '3',
        tool: 'ruff',
        category: 'lint-imports',
        file: 'a.py',
        line: 1,
        rule: 'F401',
        message: 'unused',
        severity: 'warning',
        bucket: 'SAFE',
        autoFixable: true,
        status: 'pending',
      },
      {
        id: '4',
        tool: 'golangci-lint',
        category: 'lint',
        file: 'a.go',
        line: 1,
        rule: 'govet',
        message: 'msg',
        severity: 'warning',
        bucket: 'REVIEW',
        autoFixable: false,
        status: 'pending',
      },
    ];
    const triaged = triage(sampleFindings, {
      projectPath: dir,
      config: { ...DEFAULT_CONFIG, ruleOverrides: { 'custom/off-rule': 'off' } },
      baseline,
    });
    expect(triaged[0]?.status).toBe('skipped');
    expect(triaged[1]?.bucket).toBe('REVIEW');
    expect(triaged[2]?.bucket).toBe('SAFE');
    expect(triaged[3]?.bucket).toBe('REPORT_ONLY');

    const dryApply = applySafeFixes({
      projectPath: dir,
      findings: triaged,
      approvedIds: ['2'],
      dryRun: true,
    });
    expect(dryApply.appliedIds).toEqual([]);
  });
});
