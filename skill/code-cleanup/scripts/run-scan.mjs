#!/usr/bin/env node
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

async function loadScanner() {
  const bundled = path.resolve(import.meta.dirname, './scanner/index.js');
  if (fs.existsSync(bundled)) {
    return await import(pathToFileURL(bundled).href);
  }
  try {
    return await import('@code-cleanup/scanner');
  } catch {
    const localDist = path.resolve(import.meta.dirname, '../../../packages/scanner/dist/index.js');
    if (fs.existsSync(localDist)) {
      return await import(pathToFileURL(localDist).href);
    }
    throw new Error(
      'Unable to load @code-cleanup/scanner. Run "pnpm --filter @code-cleanup/scanner build && pnpm sync:plugins" first.',
    );
  }
}

function parseArgs(argv) {
  let project = process.cwd();
  let dryRun = true;
  let applySafe = false;
  let skipBaseline = false;
  let allowUnverified = false;
  let json = false;
  let reportPath = null;
  let allowedRoot;
  let configJson = null;
  let configFile = null;
  let help = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') help = true;
    else if ((arg === '--project' || arg === '-p') && argv[i + 1]) project = argv[++i];
    else if (arg === '--allowed-root' && argv[i + 1]) allowedRoot = argv[++i];
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--apply-safe') {
      dryRun = false;
      applySafe = true;
    } else if (arg === '--skip-baseline') skipBaseline = true;
    else if (arg === '--allow-unverified') allowUnverified = true;
    else if (arg === '--json') json = true;
    else if (arg === '--report' && argv[i + 1]) reportPath = argv[++i];
    else if (arg === '--config-json' && argv[i + 1]) configJson = argv[++i];
    else if (arg === '--config-file' && argv[i + 1]) configFile = argv[++i];
  }
  return {
    project,
    dryRun,
    applySafe,
    skipBaseline,
    allowUnverified,
    json,
    reportPath,
    allowedRoot,
    configJson,
    configFile,
    help,
  };
}

const args = parseArgs(process.argv.slice(2));

if (args.help) {
  console.log(
    'Usage: node run-scan.mjs [--project <path>] [--dry-run] [--apply-safe] [--skip-baseline] [--allow-unverified] [--config-json <json>] [--config-file <path>] [--json] [--report <file>] [--allowed-root <dir>]',
  );
  console.log(
    'Run deterministic cleanup scan (and optionally apply SAFE fixes on a cleanup branch).',
  );
  process.exit(0);
}

let configOverrides;
if (args.configFile) {
  configOverrides = JSON.parse(fs.readFileSync(args.configFile, 'utf8'));
} else if (args.configJson) {
  configOverrides = JSON.parse(args.configJson);
}

const scanner = await loadScanner();
const scanResult = await scanner.runScan({
  projectPath: args.project,
  allowedRoot: args.allowedRoot,
  dryRun: args.dryRun,
  runBaseline: !args.skipBaseline,
  configOverrides,
  onProgress: args.json
    ? undefined
    : (ev) => {
        console.error(`[${ev.stage}] ${ev.message}`);
      },
});

let applyResult = null;
if (args.applySafe && !args.dryRun) {
  const safeIds = scanResult.findings
    .filter((f) => f.bucket === 'SAFE' && f.autoFixable)
    .map((f) => f.id);
  applyResult = scanner.applySafeFixes({
    projectPath: scanResult.projectPath,
    allowedRoot: args.allowedRoot,
    findings: scanResult.findings,
    approvedIds: safeIds,
    baseline: args.skipBaseline ? undefined : scanResult.baseline,
    configOverrides,
    allowUnverified: args.allowUnverified,
  });
}

if (args.reportPath) {
  const outPath = path.resolve(scanResult.projectPath, args.reportPath);
  fs.writeFileSync(outPath, scanResult.reportMarkdown, 'utf8');
}

if (args.json) {
  console.log(JSON.stringify({ scan: scanResult, apply: applyResult }, null, 2));
} else {
  console.log(scanResult.reportMarkdown);
  if (applyResult) {
    console.log('\n## Apply Results\n');
    console.log(JSON.stringify(applyResult, null, 2));
  }
}
