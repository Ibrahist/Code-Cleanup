import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');

describe('multi-agent plugin packs and skill validation', () => {
  it('passes sync-plugins.mjs --check across all nine packs', () => {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, 'scripts', 'sync-plugins.mjs'), '--check'],
      {
        cwd: ROOT,
        encoding: 'utf8',
      },
    );
    expect(out).toContain('Plugin sync check passed');
  });

  it('passes validate-plugins.mjs across all nine packs', () => {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, 'scripts', 'validate-plugins.mjs')],
      {
        cwd: ROOT,
        encoding: 'utf8',
      },
    );
    expect(out).toContain('Validated all 9 plugin packs');
  });

  it('keeps SKILL.md under 500 lines and scripts runnable with --help', () => {
    const skillMd = fs.readFileSync(path.join(ROOT, 'skill', 'code-cleanup', 'SKILL.md'), 'utf8');
    expect(skillMd.split(/\r?\n/).length).toBeLessThan(500);

    for (const script of ['detect-stack.mjs', 'check-clean-tree.mjs', 'run-scan.mjs']) {
      const out = execFileSync(
        process.execPath,
        [path.join(ROOT, 'skill', 'code-cleanup', 'scripts', script), '--help'],
        { cwd: ROOT, encoding: 'utf8' },
      );
      expect(out).toContain('Usage:');
    }
  });
});
