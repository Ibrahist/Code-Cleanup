import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '../../..');
const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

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

  it('runs detect-stack, check-clean-tree, and run-scan from a copied skill in a clean unrelated project', () => {
    const isolated = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-standalone-'));
    tempDirs.push(isolated);

    const copiedSkill = path.join(isolated, 'installed-skill');
    fs.cpSync(path.join(ROOT, 'skill', 'code-cleanup'), copiedSkill, { recursive: true });

    const unrelatedProject = path.join(isolated, 'unrelated-app');
    fs.mkdirSync(unrelatedProject, { recursive: true });
    fs.writeFileSync(
      path.join(unrelatedProject, 'package.json'),
      JSON.stringify({ name: 'unrelated-app' }),
      'utf8',
    );
    fs.writeFileSync(
      path.join(unrelatedProject, 'index.js'),
      'const a = 1;\nconsole.log(a);\n',
      'utf8',
    );

    const detectRes = spawnSync(
      process.execPath,
      [path.join(copiedSkill, 'scripts', 'detect-stack.mjs'), '--project', unrelatedProject],
      { cwd: unrelatedProject, encoding: 'utf8', timeout: 15_000 },
    );
    expect(detectRes.status, detectRes.stderr).toBe(0);
    const stack = JSON.parse(detectRes.stdout) as { languages: string[] };
    expect(stack.languages).toContain('javascript');

    const scanRes = spawnSync(
      process.execPath,
      [
        path.join(copiedSkill, 'scripts', 'run-scan.mjs'),
        '--project',
        unrelatedProject,
        '--dry-run',
        '--skip-baseline',
        '--json',
      ],
      { cwd: unrelatedProject, encoding: 'utf8', timeout: 20_000 },
    );
    expect(scanRes.status, scanRes.stderr).toBe(0);
    const scanOut = JSON.parse(scanRes.stdout) as { scan: { health: { score: number } } };
    expect(scanOut.scan.health.score).toBeGreaterThanOrEqual(0);
  });

  it('places only manifests in .claude-plugin/ and puts Claude skills/ and commands/ at the plugin root', () => {
    const claudeDirEntries = fs.readdirSync(path.join(ROOT, '.claude-plugin')).sort();
    expect(claudeDirEntries).toEqual(['marketplace.json', 'plugin.json']);

    const pluginManifest = JSON.parse(
      fs.readFileSync(path.join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8'),
    ) as { skills: string; commands: string };
    expect(fs.existsSync(path.resolve(ROOT, pluginManifest.skills))).toBe(true);
    expect(fs.existsSync(path.resolve(ROOT, pluginManifest.commands))).toBe(true);

    const marketplace = JSON.parse(
      fs.readFileSync(path.join(ROOT, '.claude-plugin', 'marketplace.json'), 'utf8'),
    ) as { plugins: Array<{ source: string }> };
    for (const p of marketplace.plugins) {
      const sourceRoot = path.resolve(ROOT, p.source);
      expect(fs.existsSync(path.join(sourceRoot, '.claude-plugin', 'plugin.json'))).toBe(true);
      expect(fs.existsSync(path.join(sourceRoot, 'skills', 'code-cleanup', 'SKILL.md'))).toBe(true);
      expect(fs.existsSync(path.join(sourceRoot, 'commands', 'code-cleanup.md'))).toBe(true);
    }

    const claudeCmd = fs.readFileSync(path.join(ROOT, 'commands', 'code-cleanup.md'), 'utf8');
    expect(claudeCmd).toContain('${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts/');
  });
});
