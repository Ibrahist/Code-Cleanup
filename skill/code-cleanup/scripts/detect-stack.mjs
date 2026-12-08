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
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') help = true;
    else if ((arg === '--project' || arg === '-p') && argv[i + 1]) {
      project = argv[++i];
    }
  }
  return { project, help };
}

const { project, help } = parseArgs(process.argv.slice(2));

if (help) {
  console.log('Usage: node detect-stack.mjs [--project <path>]');
  console.log(
    'Detect project languages, package manager, test/build scripts, and installed scan tools.',
  );
  process.exit(0);
}

const scanner = await loadScanner();
const safePath = scanner.resolveSafeProjectPath(project);
const stack = scanner.detectStack(safePath);
console.log(JSON.stringify(stack, null, 2));
