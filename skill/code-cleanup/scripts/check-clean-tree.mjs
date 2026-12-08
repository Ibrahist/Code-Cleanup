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
  let createBranch = false;
  let branchName;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') help = true;
    else if ((arg === '--project' || arg === '-p') && argv[i + 1]) {
      project = argv[++i];
    } else if (arg === '--create-branch') {
      createBranch = true;
    } else if (arg === '--branch' && argv[i + 1]) {
      branchName = argv[++i];
    }
  }
  return { project, createBranch, branchName, help };
}

const { project, createBranch, branchName, help } = parseArgs(process.argv.slice(2));

if (help) {
  console.log(
    'Usage: node check-clean-tree.mjs [--project <path>] [--create-branch] [--branch <name>]',
  );
  console.log(
    'Verify git clean working tree and optionally create/checkout cleanup/<date> branch.',
  );
  process.exit(0);
}

const scanner = await loadScanner();
const safePath = scanner.resolveSafeProjectPath(project);
const tree = scanner.checkCleanTree(safePath);

if (createBranch) {
  if (!tree.isGitRepo || !tree.isClean) {
    console.error(JSON.stringify({ ...tree, branchCreated: false }, null, 2));
    process.exit(1);
  }
  const branchResult = scanner.ensureCleanupBranch(safePath, branchName);
  console.log(JSON.stringify({ ...tree, ...branchResult }, null, 2));
  process.exit(branchResult.error ? 1 : 0);
}

console.log(JSON.stringify(tree, null, 2));
if (!tree.isGitRepo || !tree.isClean) {
  process.exitCode = 2;
}
