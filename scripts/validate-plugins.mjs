#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

const PLUGIN_PACKS = [
  {
    dir: '.antigravity-plugin',
    pluginRoot: '.antigravity-plugin',
    manifest: 'plugin.json',
    type: 'json',
  },
  {
    dir: '.claude-plugin',
    pluginRoot: '.',
    manifest: 'plugin.json',
    type: 'json',
    manifestsOnlyInDir: true,
  },
  { dir: '.codex-plugin', pluginRoot: '.codex-plugin', manifest: 'plugin.json', type: 'json' },
  { dir: '.cursor-plugin', pluginRoot: '.cursor-plugin', manifest: 'plugin.json', type: 'json' },
  { dir: '.devin-plugin', pluginRoot: '.devin-plugin', manifest: 'plugin.json', type: 'json' },
  { dir: '.hermes-plugin', pluginRoot: '.hermes-plugin', manifest: 'plugin.yaml', type: 'yaml' },
  { dir: '.kimi-plugin', pluginRoot: '.kimi-plugin', manifest: 'plugin.json', type: 'json' },
  { dir: '.muse-plugin', pluginRoot: '.muse-plugin', manifest: 'plugin.json', type: 'json' },
  { dir: '.opencode', pluginRoot: '.opencode', manifest: 'package.json', type: 'json' },
];

const FORBIDDEN_PATTERNS = [
  /sk-ant-[A-Za-z0-9_-]+/,
  /ghp_[A-Za-z0-9]+/,
  /AKIA[0-9A-Z]{16}/,
  /[A-Za-z]:\\Users\\/,
  /\/Users\/[a-zA-Z0-9._-]+\//,
];

function parseSimpleYaml(text) {
  const result = {};
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const colon = trimmed.indexOf(':');
    if (colon === -1) continue;
    const key = trimmed.slice(0, colon).trim();
    const rawVal = trimmed.slice(colon + 1).trim();
    result[key] = rawVal.replace(/^["']|["']$/g, '');
  }
  return result;
}

function collectFiles(dirPath) {
  const files = [];
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFiles(full));
    } else {
      files.push(full);
    }
  }
  return files;
}

function validateSkillFolder() {
  const errors = [];
  const skillPath = path.join(ROOT, 'skill', 'code-cleanup', 'SKILL.md');
  if (!fs.existsSync(skillPath)) {
    return ['Missing skill/code-cleanup/SKILL.md'];
  }
  const content = fs.readFileSync(skillPath, 'utf8');
  const lines = content.split(/\r?\n/);
  if (lines.length >= 500) {
    errors.push(`SKILL.md must be under 500 lines (found ${lines.length})`);
  }
  if (!/^---\r?\nname:\s*code-cleanup\r?\ndescription:\s*.+/m.test(content)) {
    errors.push('SKILL.md frontmatter must declare name: code-cleanup and description');
  }
  const refs = [
    'references/report_template.md',
    'references/js_ts.md',
    'references/python.md',
    'references/dead_code_pitfalls.md',
    'scripts/detect-stack.mjs',
    'scripts/check-clean-tree.mjs',
    'scripts/run-scan.mjs',
    'scripts/scanner/index.js',
    'scripts/scanner/package.json',
  ];
  for (const ref of refs) {
    const target = path.join(ROOT, 'skill', 'code-cleanup', ref);
    if (!fs.existsSync(target)) {
      errors.push(`Missing referenced skill asset: skill/code-cleanup/${ref}`);
    }
  }
  return errors;
}

function main() {
  const errors = [...validateSkillFolder()];
  const rootPkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const expectedVersion = rootPkg.version;

  for (const pack of PLUGIN_PACKS) {
    const packDir = path.join(ROOT, pack.dir);
    const pluginRootDir = path.join(ROOT, pack.pluginRoot);
    if (!fs.existsSync(packDir)) {
      errors.push(`Missing plugin folder: ${pack.dir}`);
      continue;
    }

    if (pack.manifestsOnlyInDir) {
      const entries = fs.readdirSync(packDir);
      for (const entry of entries) {
        if (entry !== 'plugin.json' && entry !== 'marketplace.json') {
          errors.push(
            `${pack.dir} must only contain manifests (found unexpected "${entry}"); skills/ and commands/ belong at the plugin root`,
          );
        }
      }
    }

    const manifestPath = path.join(packDir, pack.manifest);
    if (!fs.existsSync(manifestPath)) {
      errors.push(`Missing manifest: ${pack.dir}/${pack.manifest}`);
      continue;
    }

    let parsed;
    try {
      const raw = fs.readFileSync(manifestPath, 'utf8');
      parsed = pack.type === 'json' ? JSON.parse(raw) : parseSimpleYaml(raw);
    } catch (err) {
      errors.push(`Invalid ${pack.manifest} in ${pack.dir}: ${err.message}`);
      continue;
    }

    for (const reqField of ['name', 'version', 'description']) {
      if (!parsed[reqField]) {
        errors.push(`${pack.dir}/${pack.manifest} missing required field "${reqField}"`);
      }
    }
    if (parsed.version !== expectedVersion) {
      errors.push(
        `${pack.dir}/${pack.manifest} version "${parsed.version}" !== root version "${expectedVersion}"`,
      );
    }

    // Verify relative path references in JSON manifests exist relative to pluginRootDir
    for (const pathKey of ['skills', 'commands', 'rules', 'main']) {
      const val = parsed[pathKey];
      if (typeof val === 'string' && val.startsWith('./')) {
        const target = path.resolve(pluginRootDir, val);
        if (!fs.existsSync(target)) {
          errors.push(
            `${pack.dir}/${pack.manifest} references missing path "${val}" (resolved to ${path.relative(ROOT, target)})`,
          );
        }
      }
    }

    if (!pack.manifestsOnlyInDir && !fs.existsSync(path.join(packDir, 'README.md'))) {
      errors.push(`Missing README.md in ${pack.dir}`);
    }

    const fullSkill = path.join(pluginRootDir, 'skills', 'code-cleanup', 'SKILL.md');
    const scanSkill = path.join(pluginRootDir, 'skills', 'code-cleanup-scan', 'SKILL.md');
    if (!fs.existsSync(fullSkill)) {
      errors.push(`Missing skills/code-cleanup/SKILL.md in ${pack.pluginRoot}`);
    }
    if (!fs.existsSync(scanSkill)) {
      errors.push(`Missing skills/code-cleanup-scan/SKILL.md in ${pack.pluginRoot}`);
    }
    for (const reqScript of [
      'skills/code-cleanup/scripts/detect-stack.mjs',
      'skills/code-cleanup/scripts/check-clean-tree.mjs',
      'skills/code-cleanup/scripts/run-scan.mjs',
      'skills/code-cleanup/scripts/scanner/index.js',
    ]) {
      if (!fs.existsSync(path.join(pluginRootDir, reqScript))) {
        errors.push(`Missing bundled script ${reqScript} in ${pack.pluginRoot}`);
      }
    }

    // Check Claude marketplace.json if present
    if (pack.dir === '.claude-plugin') {
      const mktPath = path.join(packDir, 'marketplace.json');
      if (!fs.existsSync(mktPath)) {
        errors.push('Missing .claude-plugin/marketplace.json');
      } else {
        const mkt = JSON.parse(fs.readFileSync(mktPath, 'utf8'));
        if (mkt.version !== expectedVersion) {
          errors.push(`.claude-plugin/marketplace.json version mismatch`);
        }
        if (!Array.isArray(mkt.plugins) || mkt.plugins.length === 0) {
          errors.push('.claude-plugin/marketplace.json must declare at least one plugin');
        } else {
          for (const entry of mkt.plugins) {
            if (typeof entry.source !== 'string' || !entry.source.trim()) {
              errors.push('.claude-plugin/marketplace.json plugin entry missing "source"');
              continue;
            }
            const sourceRoot = path.resolve(ROOT, entry.source);
            if (!fs.existsSync(sourceRoot)) {
              errors.push(
                `.claude-plugin/marketplace.json source "${entry.source}" does not exist`,
              );
              continue;
            }
            for (const req of ['.claude-plugin/plugin.json', 'skills', 'commands']) {
              if (!fs.existsSync(path.join(sourceRoot, req))) {
                errors.push(
                  `.claude-plugin/marketplace.json source "${entry.source}" missing "${req}"`,
                );
              }
            }
          }
        }
      }
    }

    // Check OpenCode specific entries
    if (pack.dir === '.opencode') {
      for (const req of [
        'commands/code-cleanup.md',
        'commands/code-cleanup-scan.md',
        'agents/code-cleanup.md',
        'plugins/code-cleanup.ts',
      ]) {
        if (!fs.existsSync(path.join(packDir, req))) {
          errors.push(`Missing .opencode/${req}`);
        }
      }
    }

    // Check Hermès __init__.py
    if (pack.dir === '.hermes-plugin') {
      if (!fs.existsSync(path.join(packDir, '__init__.py'))) {
        errors.push('Missing .hermes-plugin/__init__.py');
      }
    }

    // Scan files inside pack for forbidden secrets/local paths, broken repo-only paths, and verify bundled script refs
    const filesToScan = pack.manifestsOnlyInDir
      ? [
          ...collectFiles(packDir),
          ...(fs.existsSync(path.join(pluginRootDir, 'skills'))
            ? collectFiles(path.join(pluginRootDir, 'skills'))
            : []),
          ...(fs.existsSync(path.join(pluginRootDir, 'commands'))
            ? collectFiles(path.join(pluginRootDir, 'commands'))
            : []),
        ]
      : collectFiles(packDir);
    let hasScriptRef = false;
    for (const file of filesToScan) {
      const text = fs.readFileSync(file, 'utf8');
      if (text.includes('run-scan.mjs') || text.includes('detect-stack.mjs')) {
        hasScriptRef = true;
      }
      if (text.includes('node skill/code-cleanup/scripts/')) {
        errors.push(`Hardcoded monorepo-only script path found in ${path.relative(ROOT, file)}`);
      }
      for (const pat of FORBIDDEN_PATTERNS) {
        if (pat.test(text)) {
          errors.push(`Forbidden secret/local path pattern found in ${path.relative(ROOT, file)}`);
        }
      }
    }
    if (!hasScriptRef) {
      errors.push(`${pack.dir} does not reference bundled cleanup scripts`);
    }
  }

  if (errors.length > 0) {
    console.error('Plugin validation failed:');
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }

  console.log(
    `Validated all ${PLUGIN_PACKS.length} plugin packs and skill/code-cleanup (v${expectedVersion}).`,
  );
}

main();
