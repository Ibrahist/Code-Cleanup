#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHECK_MODE = process.argv.includes('--check');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

function readJson(relPath) {
  return JSON.parse(readText(relPath));
}

function extractHardRules(skillMd) {
  const start = skillMd.indexOf('## Hard Rules');
  const end = skillMd.indexOf('## Workflow');
  if (start === -1 || end === -1 || end <= start) {
    throw new Error('Could not locate "## Hard Rules" ... "## Workflow" section in SKILL.md');
  }
  return skillMd.slice(start, end).trim();
}

function stripFrontmatter(md) {
  if (!md.startsWith('---')) return md;
  const end = md.indexOf('\n---', 3);
  if (end === -1) return md;
  return md.slice(end + 4).trim();
}

function buildGeneratedFiles() {
  const rootPkg = readJson('package.json');
  const cfg = readJson('plugin.config.json');
  const version = rootPkg.version;
  const skillMd = readText('skill/code-cleanup/SKILL.md');
  const hardRules = extractHardRules(skillMd);
  const skillBody = stripFrontmatter(skillMd);

  const refs = {};
  const refDir = path.join(ROOT, 'skill', 'code-cleanup', 'references');
  for (const file of fs.readdirSync(refDir).sort()) {
    refs[file] = readText(path.posix.join('skill/code-cleanup/references', file));
  }

  const scripts = {};
  const scriptsDir = path.join(ROOT, 'skill', 'code-cleanup', 'scripts');
  for (const file of fs.readdirSync(scriptsDir).sort()) {
    if (file.endsWith('.mjs')) {
      scripts[file] = readText(path.posix.join('skill/code-cleanup/scripts', file));
    }
  }

  // Bundle compiled zero-dependency @code-cleanup/scanner ESM modules into skill + every pack
  const scannerDistDir = path.join(ROOT, 'packages', 'scanner', 'dist');
  const bundledScannerDir = path.join(scriptsDir, 'scanner');
  const scannerBundleFiles = {};
  if (fs.existsSync(path.join(scannerDistDir, 'index.js'))) {
    scannerBundleFiles['package.json'] = JSON.stringify({ type: 'module' }, null, 2) + '\n';
    for (const file of fs.readdirSync(scannerDistDir).sort()) {
      if (file.endsWith('.js')) {
        scannerBundleFiles[file] = fs
          .readFileSync(path.join(scannerDistDir, file), 'utf8')
          .replace(/\r\n/g, '\n');
      }
    }
  } else if (fs.existsSync(path.join(bundledScannerDir, 'index.js'))) {
    for (const file of fs.readdirSync(bundledScannerDir).sort()) {
      if (file.endsWith('.js') || file === 'package.json') {
        scannerBundleFiles[file] = fs
          .readFileSync(path.join(bundledScannerDir, file), 'utf8')
          .replace(/\r\n/g, '\n');
      }
    }
  } else {
    throw new Error(
      'packages/scanner/dist/index.js not found. Build @code-cleanup/scanner before running sync-plugins.mjs.',
    );
  }

  const out = new Map();
  const addFile = (relPath, content) => {
    out.set(relPath.replace(/\\/g, '/'), content.replace(/\r\n/g, '\n'));
  };

  for (const [bundleFile, bundleContent] of Object.entries(scannerBundleFiles)) {
    addFile(`skill/code-cleanup/scripts/scanner/${bundleFile}`, bundleContent);
  }

  const rewriteScriptPrefix = (md, scriptPrefix) =>
    md
      .replace(/node scripts\/detect-stack\.mjs/g, `node ${scriptPrefix}/detect-stack.mjs`)
      .replace(/node scripts\/check-clean-tree\.mjs/g, `node ${scriptPrefix}/check-clean-tree.mjs`)
      .replace(/node scripts\/run-scan\.mjs/g, `node ${scriptPrefix}/run-scan.mjs`);

  const makeScanSkillMd = (scriptPrefix) =>
    [
      '---',
      'name: code-cleanup-scan',
      'description: Read-only Code Cleanup scan (--dry-run). Detects stack, runs linters/formatters/dead-code/duplication tools, triages findings, and writes CLEANUP_REPORT.md without editing files.',
      '---',
      '',
      '<!-- generated, do not edit -->',
      '',
      '# Code Cleanup Scan (Read-Only)',
      '',
      'Run the deterministic Code Cleanup audit in `--dry-run` mode without modifying any files.',
      '',
      hardRules,
      '',
      '## Commands',
      '',
      '```bash',
      `node ${scriptPrefix}/detect-stack.mjs --project .`,
      `node ${scriptPrefix}/check-clean-tree.mjs --project .`,
      `node ${scriptPrefix}/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md`,
      '```',
      '',
    ].join('\n');

  const fullCommandMd = (extraFrontmatter = [], scriptPrefix = 'skills/code-cleanup/scripts') =>
    [
      '---',
      ...extraFrontmatter,
      `description: ${cfg.commands[0].description}`,
      '---',
      '',
      '<!-- generated, do not edit -->',
      '',
      rewriteScriptPrefix(skillBody, scriptPrefix),
      '',
    ].join('\n');

  const scanCommandMd = (extraFrontmatter = [], scriptPrefix = 'skills/code-cleanup/scripts') =>
    [
      '---',
      ...extraFrontmatter,
      `description: ${cfg.commands[1].description}`,
      '---',
      '',
      '<!-- generated, do not edit -->',
      '',
      '# Code Cleanup Scan (Read-Only / Dry Run)',
      '',
      'Never edit files during this command. Only inspect, run deterministic tools, and report.',
      '',
      hardRules,
      '',
      '## Execution',
      '',
      `1. \`node ${scriptPrefix}/detect-stack.mjs --project .\``,
      `2. \`node ${scriptPrefix}/check-clean-tree.mjs --project .\``,
      `3. \`node ${scriptPrefix}/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md\``,
      '',
    ].join('\n');

  const syncSkillCopy = (
    packRoot,
    { skillScriptPrefix = 'scripts', scanScriptPrefix = '../code-cleanup/scripts' } = {},
  ) => {
    const prefix = packRoot ? `${packRoot}/` : '';
    addFile(
      `${prefix}skills/code-cleanup/SKILL.md`,
      rewriteScriptPrefix(skillMd, skillScriptPrefix),
    );
    addFile(`${prefix}skills/code-cleanup-scan/SKILL.md`, makeScanSkillMd(scanScriptPrefix));
    for (const [refName, refContent] of Object.entries(refs)) {
      addFile(`${prefix}skills/code-cleanup/references/${refName}`, refContent);
    }
    for (const [scriptName, scriptContent] of Object.entries(scripts)) {
      addFile(`${prefix}skills/code-cleanup/scripts/${scriptName}`, scriptContent);
    }
    for (const [bundleFile, bundleContent] of Object.entries(scannerBundleFiles)) {
      addFile(`${prefix}skills/code-cleanup/scripts/scanner/${bundleFile}`, bundleContent);
    }
  };

  const makeReadme = (toolName, installCmd, runCmd, uninstallCmd, extraNote = '') =>
    [
      '<!-- generated, do not edit -->',
      '',
      `# Code Cleanup for ${toolName}`,
      '',
      `Version: \`${version}\``,
      '',
      '## Install',
      '',
      '```bash',
      installCmd,
      '```',
      '',
      '## Run',
      '',
      runCmd,
      '',
      '## Uninstall',
      '',
      '```bash',
      uninstallCmd,
      '```',
      ...(extraNote ? ['', extraNote] : []),
      '',
    ].join('\n');

  // 1. .antigravity-plugin (strict top-level keys per Antigravity plugin/SKILL.md)
  addFile(
    '.antigravity-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        displayName: cfg.displayName,
        version,
        description: cfg.description,
        author: cfg.author,
        repository: cfg.repository,
        suggestedPrompts: cfg.suggestedPrompts,
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.antigravity-plugin');
  addFile(
    '.antigravity-plugin/rules/AGENTS.md',
    `<!-- generated, do not edit -->\n\n# Code Cleanup Rules\n\n${hardRules}\n\nAlways invoke the bundled scanner scripts from this plugin's \`skills/code-cleanup/scripts/\` directory (\`detect-stack.mjs\`, \`check-clean-tree.mjs\`, and \`run-scan.mjs\`).\n`,
  );
  addFile('.antigravity-plugin/agents/code-cleanup.md', fullCommandMd(['name: code-cleanup']));
  addFile(
    '.antigravity-plugin/agents/code-cleanup-scan.md',
    scanCommandMd(['name: code-cleanup-scan']),
  );
  addFile(
    '.antigravity-plugin/README.md',
    makeReadme(
      'Google Antigravity',
      'cp -r .antigravity-plugin ~/.gemini/config/plugins/code-cleanup',
      '- Use the `code-cleanup` or `code-cleanup-scan` skill/agent in Antigravity.',
      'rm -rf ~/.gemini/config/plugins/code-cleanup',
    ),
  );

  // 2. .claude-plugin (Claude Code spec: only manifests belong inside .claude-plugin/;
  //    skills/ and commands/ live at the plugin root referenced by marketplace.json source)
  addFile(
    '.claude-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        author: cfg.author,
        license: cfg.license,
        repository: cfg.repository,
        keywords: cfg.keywords,
        skills: './skills/',
        commands: './commands/',
      },
      null,
      2,
    ) + '\n',
  );
  addFile(
    '.claude-plugin/marketplace.json',
    JSON.stringify(
      {
        $schema: 'https://json.schemastore.org/claude-code-marketplace.json',
        name: cfg.name,
        version,
        description: cfg.description,
        owner: { name: cfg.author.name },
        plugins: [
          {
            name: cfg.name,
            version,
            description: cfg.description,
            source: './',
            license: cfg.license,
            keywords: cfg.keywords,
          },
        ],
      },
      null,
      2,
    ) + '\n',
  );
  const claudeScriptPrefix = '${CLAUDE_PLUGIN_ROOT}/skills/code-cleanup/scripts';
  syncSkillCopy('', {
    skillScriptPrefix: claudeScriptPrefix,
    scanScriptPrefix: claudeScriptPrefix,
  });
  addFile('commands/code-cleanup.md', fullCommandMd(['name: code-cleanup'], claudeScriptPrefix));
  addFile(
    'commands/code-cleanup-scan.md',
    scanCommandMd(['name: code-cleanup-scan'], claudeScriptPrefix),
  );

  // 3. .codex-plugin
  addFile(
    '.codex-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        author: cfg.author,
        skills: './skills/',
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.codex-plugin');
  addFile(
    '.codex-plugin/README.md',
    makeReadme(
      'OpenAI Codex',
      'cp -r .codex-plugin/skills/* ~/.codex/skills/',
      '- Invoke `$code-cleanup` or `$code-cleanup-scan` inside Codex.',
      'rm -rf ~/.codex/skills/code-cleanup ~/.codex/skills/code-cleanup-scan',
    ),
  );

  // 4. .cursor-plugin
  addFile(
    '.cursor-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        author: cfg.author,
        rules: './rules/',
        skills: './skills/',
        commands: './commands/',
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.cursor-plugin');
  addFile('.cursor-plugin/commands/code-cleanup.md', fullCommandMd(['name: code-cleanup']));
  addFile(
    '.cursor-plugin/commands/code-cleanup-scan.md',
    scanCommandMd(['name: code-cleanup-scan']),
  );
  addFile(
    '.cursor-plugin/rules/code-cleanup.mdc',
    [
      '---',
      `description: ${cfg.description}`,
      'alwaysApply: false',
      '---',
      '',
      '<!-- generated, do not edit -->',
      '',
      hardRules,
      '',
    ].join('\n'),
  );
  addFile(
    '.cursor-plugin/README.md',
    makeReadme(
      'Cursor',
      'cp -r .cursor-plugin/commands/* .cursor/commands/ && cp -r .cursor-plugin/skills/* .cursor/skills/',
      '- Run `/code-cleanup` or `/code-cleanup-scan` from the Cursor command palette.',
      'rm -rf .cursor/commands/code-cleanup*.md .cursor/skills/code-cleanup*',
    ),
  );

  // 5. .devin-plugin
  addFile(
    '.devin-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        author: cfg.author,
        license: cfg.license,
        repository: cfg.repository,
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.devin-plugin');
  addFile(
    '.devin-plugin/AGENTS.md',
    `<!-- generated, do not edit -->\n\n# Code Cleanup Guardrails\n\n${hardRules}\n`,
  );
  addFile(
    '.devin-plugin/README.md',
    makeReadme(
      'Devin',
      'devin plugins install ./.devin-plugin',
      '- Run `/code-cleanup:code-cleanup` or `/code-cleanup:code-cleanup-scan` in Devin.',
      'devin plugins uninstall code-cleanup',
    ),
  );

  // 6. .hermes-plugin
  addFile(
    '.hermes-plugin/plugin.yaml',
    [
      '# generated, do not edit',
      `name: ${cfg.name}`,
      `version: "${version}"`,
      `description: "${cfg.description.replace(/"/g, '\\"')}"`,
      `author: "${cfg.author.name}"`,
      `license: "${cfg.license}"`,
      '',
    ].join('\n'),
  );
  addFile(
    '.hermes-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        author: cfg.author,
        license: cfg.license,
      },
      null,
      2,
    ) + '\n',
  );
  addFile(
    '.hermes-plugin/__init__.py',
    [
      '# generated, do not edit',
      'from pathlib import Path',
      '',
      'SKILLS_DIR = Path(__file__).parent / "skills"',
      '',
      '',
      'def register(ctx) -> None:',
      '    """Register Code Cleanup skills with Hermes Agent."""',
      '    ctx.register_skill(',
      '        name="code-cleanup",',
      '        path=SKILLS_DIR / "code-cleanup" / "SKILL.md",',
      `        description="${cfg.commands[0].description}",`,
      '    )',
      '    ctx.register_skill(',
      '        name="code-cleanup-scan",',
      '        path=SKILLS_DIR / "code-cleanup-scan" / "SKILL.md",',
      `        description="${cfg.commands[1].description}",`,
      '    )',
      '',
    ].join('\n'),
  );
  syncSkillCopy('.hermes-plugin');
  addFile(
    '.hermes-plugin/README.md',
    makeReadme(
      'Hermes Agent',
      'cp -r .hermes-plugin ~/.hermes/plugins/code-cleanup && hermes plugins enable code-cleanup',
      '- Invoke `code-cleanup:code-cleanup` or `code-cleanup:code-cleanup-scan`.',
      'hermes plugins disable code-cleanup && rm -rf ~/.hermes/plugins/code-cleanup',
    ),
  );

  // 7. .kimi-plugin
  addFile(
    '.kimi-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        skills: './skills/',
        commands: './commands/',
        interface: {
          displayName: cfg.displayName,
          shortDescription: cfg.description,
          developerName: cfg.author.name,
        },
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.kimi-plugin');
  addFile('.kimi-plugin/commands/code-cleanup.md', fullCommandMd(['name: code-cleanup']));
  addFile('.kimi-plugin/commands/code-cleanup-scan.md', scanCommandMd(['name: code-cleanup-scan']));
  addFile(
    '.kimi-plugin/README.md',
    makeReadme(
      'Kimi Code CLI',
      'kimi plugin install ./.kimi-plugin',
      '- Run `/code-cleanup` or `/code-cleanup-scan` inside Kimi Code CLI.',
      'kimi plugin uninstall code-cleanup',
    ),
  );

  // 8. .muse-plugin (minimal verified fields + experimental note)
  addFile(
    '.muse-plugin/plugin.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        author: cfg.author,
        license: cfg.license,
        repository: cfg.repository,
        keywords: cfg.keywords,
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.muse-plugin');
  addFile(
    '.muse-plugin/README.md',
    makeReadme(
      'Muse Code',
      'MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins install ./.muse-plugin --scope user && MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins approve code-cleanup',
      '- Invoke `/code-cleanup` or `/code-cleanup-scan` in Muse Code.',
      'MUSE_EXPERIMENTAL_PLUGINS=1 muse plugins uninstall code-cleanup',
      '> Note: Format unverified beyond core manifest fields because Muse Code plugins are currently experimental (`MUSE_EXPERIMENTAL_PLUGINS=1`). See https://meta-models.github.io/muse-code-sdk/',
    ),
  );

  // 9. .opencode
  addFile(
    '.opencode/package.json',
    JSON.stringify(
      {
        name: cfg.name,
        version,
        description: cfg.description,
        license: cfg.license,
        main: './plugins/code-cleanup.ts',
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.opencode');
  addFile('.opencode/commands/code-cleanup.md', fullCommandMd(['agent: code-cleanup']));
  addFile(
    '.opencode/commands/code-cleanup-scan.md',
    scanCommandMd(['agent: code-cleanup', 'subtask: true']),
  );
  addFile(
    '.opencode/agents/code-cleanup.md',
    [
      '---',
      `description: ${cfg.description}`,
      'mode: subagent',
      '---',
      '',
      '<!-- generated, do not edit -->',
      '',
      rewriteScriptPrefix(skillBody, 'skills/code-cleanup/scripts'),
      '',
    ].join('\n'),
  );
  addFile(
    '.opencode/plugins/code-cleanup.ts',
    [
      '// generated, do not edit',
      "import path from 'node:path';",
      '',
      `export const PLUGIN_NAME = '${cfg.name}';`,
      `export const PLUGIN_VERSION = '${version}';`,
      "const RUN_SCAN_SCRIPT = path.resolve(import.meta.dirname, '../skills/code-cleanup/scripts/run-scan.mjs');",
      '',
      'export const CODE_CLEANUP_COMMANDS = {',
      '  full: `node "${RUN_SCAN_SCRIPT}" --project . --apply-safe --report CLEANUP_REPORT.md`,',
      '  scan: `node "${RUN_SCAN_SCRIPT}" --project . --dry-run --report CLEANUP_REPORT.md`,',
      '} as const;',
      '',
      'export default function codeCleanupPlugin() {',
      '  return {',
      '    name: PLUGIN_NAME,',
      '    version: PLUGIN_VERSION,',
      '    commands: CODE_CLEANUP_COMMANDS,',
      '  };',
      '}',
      '',
    ].join('\n'),
  );
  addFile(
    '.opencode/README.md',
    makeReadme(
      'OpenCode',
      'cp -r .opencode ~/.config/opencode',
      '- Run `/code-cleanup` or `/code-cleanup-scan` in the OpenCode TUI.',
      'rm -rf ~/.config/opencode/commands/code-cleanup*.md ~/.config/opencode/agents/code-cleanup.md ~/.config/opencode/plugins/code-cleanup.ts',
    ),
  );

  return out;
}

const expectedFiles = buildGeneratedFiles();
const OBSOLETE_CLAUDE_ENTRIES = [
  '.claude-plugin/skills',
  '.claude-plugin/commands',
  '.claude-plugin/README.md',
];

if (CHECK_MODE) {
  const errors = [];
  for (const stale of OBSOLETE_CLAUDE_ENTRIES) {
    if (fs.existsSync(path.join(ROOT, stale))) {
      errors.push(`Stale non-manifest path inside .claude-plugin/: ${stale}`);
    }
  }
  for (const [relPath, expectedContent] of expectedFiles.entries()) {
    const absPath = path.join(ROOT, relPath);
    if (!fs.existsSync(absPath)) {
      errors.push(`Missing generated file: ${relPath}`);
      continue;
    }
    const actualContent = fs.readFileSync(absPath, 'utf8').replace(/\r\n/g, '\n');
    if (actualContent !== expectedContent) {
      errors.push(`Out-of-date generated file: ${relPath}`);
    }
  }
  if (errors.length > 0) {
    console.error('Plugin sync check failed:');
    for (const err of errors) console.error(`  - ${err}`);
    process.exit(1);
  }
  console.log(`Plugin sync check passed (${expectedFiles.size} files up to date).`);
} else {
  for (const stale of OBSOLETE_CLAUDE_ENTRIES) {
    fs.rmSync(path.join(ROOT, stale), { recursive: true, force: true });
  }
  for (const [relPath, content] of expectedFiles.entries()) {
    const absPath = path.join(ROOT, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
  console.log(`Synced ${expectedFiles.size} plugin files across 9 packs.`);
}
