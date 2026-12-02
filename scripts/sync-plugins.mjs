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
  for (const file of fs.readdirSync(refDir)) {
    refs[file] = readText(path.posix.join('skill/code-cleanup/references', file));
  }

  const out = new Map();
  const addFile = (relPath, content) => {
    out.set(relPath.replace(/\\/g, '/'), content.replace(/\r\n/g, '\n'));
  };

  const scanSkillMd = [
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
    'node skill/code-cleanup/scripts/detect-stack.mjs --project .',
    'node skill/code-cleanup/scripts/check-clean-tree.mjs --project .',
    'node skill/code-cleanup/scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md',
    '```',
    '',
  ].join('\n');

  const fullCommandMd = (extraFrontmatter = []) =>
    [
      '---',
      ...extraFrontmatter,
      `description: ${cfg.commands[0].description}`,
      '---',
      '',
      '<!-- generated, do not edit -->',
      '',
      skillBody,
      '',
    ].join('\n');

  const scanCommandMd = (extraFrontmatter = []) =>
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
      '1. `node skill/code-cleanup/scripts/detect-stack.mjs --project .`',
      '2. `node skill/code-cleanup/scripts/check-clean-tree.mjs --project .`',
      '3. `node skill/code-cleanup/scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md`',
      '',
    ].join('\n');

  const syncSkillCopy = (packRoot) => {
    addFile(`${packRoot}/skills/code-cleanup/SKILL.md`, skillMd);
    addFile(`${packRoot}/skills/code-cleanup-scan/SKILL.md`, scanSkillMd);
    for (const [refName, refContent] of Object.entries(refs)) {
      addFile(`${packRoot}/skills/code-cleanup/references/${refName}`, refContent);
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
    `<!-- generated, do not edit -->\n\n# Code Cleanup Rules\n\n${hardRules}\n\nAlways invoke the shared scanner scripts via \`node skill/code-cleanup/scripts/detect-stack.mjs\`, \`node skill/code-cleanup/scripts/check-clean-tree.mjs\`, and \`node skill/code-cleanup/scripts/run-scan.mjs\`.\n`,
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

  // 2. .claude-plugin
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
            source: '.',
            license: cfg.license,
            keywords: cfg.keywords,
          },
        ],
      },
      null,
      2,
    ) + '\n',
  );
  syncSkillCopy('.claude-plugin');
  addFile('.claude-plugin/commands/code-cleanup.md', fullCommandMd(['name: code-cleanup']));
  addFile(
    '.claude-plugin/commands/code-cleanup-scan.md',
    scanCommandMd(['name: code-cleanup-scan']),
  );
  addFile(
    '.claude-plugin/README.md',
    makeReadme(
      'Claude Code',
      'claude --plugin-dir ./.claude-plugin',
      '- Run `/code-cleanup` for full workflow or `/code-cleanup-scan` for dry-run scan.',
      'claude plugin uninstall code-cleanup',
    ),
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
      skillBody,
      '',
    ].join('\n'),
  );
  addFile(
    '.opencode/plugins/code-cleanup.ts',
    [
      '// generated, do not edit',
      `export const PLUGIN_NAME = '${cfg.name}';`,
      `export const PLUGIN_VERSION = '${version}';`,
      '',
      'export const CODE_CLEANUP_COMMANDS = {',
      "  full: 'node skill/code-cleanup/scripts/run-scan.mjs --project . --apply-safe --report CLEANUP_REPORT.md',",
      "  scan: 'node skill/code-cleanup/scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md',",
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

if (CHECK_MODE) {
  const errors = [];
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
  for (const [relPath, content] of expectedFiles.entries()) {
    const absPath = path.join(ROOT, relPath);
    fs.mkdirSync(path.dirname(absPath), { recursive: true });
    fs.writeFileSync(absPath, content, 'utf8');
  }
  console.log(`Synced ${expectedFiles.size} plugin files across 9 packs.`);
}
