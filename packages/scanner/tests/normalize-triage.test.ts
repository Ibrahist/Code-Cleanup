import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../src/config.js';
import {
  normalizeDepcheckOutput,
  normalizeEslintOutput,
  normalizeFindings,
  normalizeGofmtOutput,
  normalizeJscpdOutput,
  normalizeKnipOutput,
  normalizeMadgeOutput,
  normalizePrettierOutput,
  normalizeRuffOutput,
  normalizeTscOutput,
} from '../src/normalize.js';
import { calculateHealthScore, generateCleanupReport, triage } from '../src/triage.js';
import type { BaselineResult } from '../src/types.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-triage-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

const greenBaseline: BaselineResult = {
  ranTests: true,
  testsPassed: true,
  testExitCode: 0,
  testOutput: 'ok',
  ranBuild: true,
  buildPassed: true,
  buildExitCode: 0,
  buildOutput: 'ok',
};

describe('normalize and triage', () => {
  it('normalizes outputs across supported tools', () => {
    const dir = makeTempDir();
    const findings = normalizeFindings({
      projectPath: dir,
      eslintJson: JSON.stringify([
        {
          filePath: path.join(dir, 'src/a.ts'),
          messages: [
            {
              ruleId: 'no-unused-vars',
              severity: 2,
              message: 'x is unused',
              line: 3,
              fix: { range: [0, 1], text: '' },
            },
            {
              ruleId: 'complexity',
              severity: 1,
              message: 'complexity 15',
              line: 10,
            },
          ],
        },
      ]),
      prettierFiles: ['src/a.ts'],
      knipJson: JSON.stringify({
        files: ['src/unused.ts'],
        issues: [{ file: 'src/b.ts', exports: [{ name: 'deadFn', line: 5 }] }],
      }),
      depcheckJson: JSON.stringify({ dependencies: ['left-pad'] }),
      madgeJson: JSON.stringify([['src/a.ts', 'src/b.ts']]),
      tscText: 'src/a.ts(4,2): error TS2322: Type string is not assignable to number.',
      jscpdJson: JSON.stringify({
        duplicates: [
          {
            lines: 12,
            tokens: 80,
            firstFile: { name: 'src/a.ts', startLoc: { line: 1 } },
            secondFile: { name: 'src/b.ts', startLoc: { line: 1 } },
          },
        ],
      }),
      ruffJson: JSON.stringify([
        {
          code: 'F401',
          message: 'unused import',
          filename: 'app.py',
          location: { row: 1, column: 1 },
          fix: { applicability: 'safe' },
        },
      ]),
      gofmtText: 'main.go\n',
    });

    expect(findings.length).toBe(11);
    expect(normalizeDepcheckOutput(dir, '').length).toBe(0);
    expect(normalizeEslintOutput(dir, '').length).toBe(0);
    expect(normalizeKnipOutput(dir, '').length).toBe(0);
    expect(normalizeMadgeOutput(dir, '').length).toBe(0);
    expect(normalizeTscOutput(dir, '').length).toBe(0);
    expect(normalizeJscpdOutput(dir, '').length).toBe(0);
    expect(normalizePrettierOutput(dir, []).length).toBe(0);
    expect(normalizeRuffOutput(dir, '').length).toBe(0);
    expect(normalizeGofmtOutput(dir, '').length).toBe(0);
  });

  it('flags dynamic import usage and protected files as REPORT_ONLY', () => {
    const dir = makeTempDir();
    fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
    fs.writeFileSync(
      path.join(dir, 'src/loader.ts'),
      'export async function load() { return import("./pluginModule"); }\n',
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'src/pluginModule.ts'), 'export const p = 1;\n', 'utf8');

    const raw = normalizeFindings({
      projectPath: dir,
      knipJson: JSON.stringify({
        files: ['src/pluginModule.ts', 'src/actuallyDead.ts'],
      }),
      prettierFiles: ['dist/bundle.js', 'src/loader.ts'],
    });

    const triaged = triage(raw, {
      projectPath: dir,
      config: DEFAULT_CONFIG,
      baseline: greenBaseline,
    });

    const pluginFinding = triaged.find((f) => f.file === 'src/pluginModule.ts');
    expect(pluginFinding?.bucket).toBe('REPORT_ONLY');
    expect(pluginFinding?.dynamicUsageDetected).toBe(true);

    const deadFinding = triaged.find((f) => f.file === 'src/actuallyDead.ts');
    expect(deadFinding?.bucket).toBe('REVIEW');

    const distFinding = triaged.find((f) => f.file === 'dist/bundle.js');
    expect(distFinding?.bucket).toBe('REPORT_ONLY');

    const prettierSrc = triaged.find((f) => f.file === 'src/loader.ts');
    expect(prettierSrc?.bucket).toBe('SAFE');

    const health = calculateHealthScore(triaged);
    expect(health.score).toBeLessThan(100);
    expect(health.deadCodeCount).toBe(2);

    const report = generateCleanupReport({
      projectPath: dir,
      stack: {
        rootPath: dir,
        languages: ['typescript'],
        packageManager: 'pnpm',
        isMonorepo: false,
        frameworks: [],
        hasTypeScript: true,
        hasTests: true,
        hasBuild: false,
        testCommand: ['pnpm', 'run', 'test'],
        buildCommand: null,
        tools: [],
      },
      cleanTree: { isGitRepo: true, isClean: true, currentBranch: 'main', dirtyFiles: [] },
      config: DEFAULT_CONFIG,
      baseline: greenBaseline,
      toolSummaries: [{ tool: 'knip', status: 'ran', durationMs: 12, findingsCount: 2 }],
      findings: triaged,
      health,
      scannedAt: '2026-12-02T00:00:00Z',
    });
    expect(report).toContain('# Code Cleanup Report');
    expect(report).toContain('SAFE Findings');
  });

  it('restricts dead code removal when baseline tests fail or are missing', () => {
    const dir = makeTempDir();
    const raw = normalizeFindings({
      projectPath: dir,
      knipJson: JSON.stringify({ files: ['src/orphan.ts'] }),
    });
    const triaged = triage(raw, {
      projectPath: dir,
      config: DEFAULT_CONFIG,
      baseline: { ...greenBaseline, ranTests: false, testsPassed: false },
    });
    expect(triaged[0]?.bucket).toBe('REPORT_ONLY');
  });

  it('generates unique finding IDs when identical messages share a line or even column', () => {
    const dir = makeTempDir();
    const findings = normalizeEslintOutput(
      dir,
      JSON.stringify([
        {
          filePath: path.join(dir, 'src/a.js'),
          messages: [
            { ruleId: 'no-undef', severity: 2, message: "'q' is not defined.", line: 1, column: 1 },
            { ruleId: 'no-undef', severity: 2, message: "'q' is not defined.", line: 1, column: 5 },
            { ruleId: 'no-undef', severity: 2, message: "'q' is not defined.", line: 1, column: 5 },
          ],
        },
      ]),
    );
    expect(findings.length).toBe(3);
    const ids = new Set(findings.map((f) => f.id));
    expect(ids.size).toBe(3);
  });
});
