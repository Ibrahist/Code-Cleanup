import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { execCommand } from '../src/exec.js';
import { runScan } from '../src/run-scan.js';
import type { ScanProgressEvent } from '../src/types.js';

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
});
