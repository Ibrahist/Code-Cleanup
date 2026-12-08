#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const ROOT = path.resolve(import.meta.dirname, '..');
const WEB_DIR = path.join(ROOT, 'apps', 'web');
const DIST_NODE_MODULES = path.join(WEB_DIR, 'dist', 'node_modules');
const SCANNER_DIR = path.join(ROOT, 'packages', 'scanner');

const WORKER_PACKAGES = ['drizzle-orm', 'zod', 'better-sqlite3'];
const SKIP_BUILD_ONLY_DEPS = new Set(['node-addon-api']);

function resolvePackageRoot(pkgName, fromDir) {
  let dir = path.resolve(fromDir);
  for (let i = 0; i < 12; i++) {
    const candidate = path.join(dir, 'node_modules', ...pkgName.split('/'));
    if (fs.existsSync(path.join(candidate, 'package.json'))) {
      return fs.realpathSync(candidate);
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  const req = createRequire(path.join(fromDir, 'package.json'));
  let resolved = path.dirname(req.resolve(pkgName));
  for (let i = 0; i < 12; i++) {
    const pkgPath = path.join(resolved, 'package.json');
    if (fs.existsSync(pkgPath)) {
      const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
      if (parsed.name === pkgName) return fs.realpathSync(resolved);
    }
    const parent = path.dirname(resolved);
    if (parent === resolved) break;
    resolved = parent;
  }
  throw new Error(`Unable to locate package "${pkgName}" from ${fromDir}`);
}

function copyPackageTree(pkgName, fromDir, targetNodeModules, visited) {
  if (visited.has(pkgName)) return;
  visited.add(pkgName);

  const pkgRoot = resolvePackageRoot(pkgName, fromDir);
  const pkgJsonPath = path.join(pkgRoot, 'package.json');
  const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));

  const dest = path.join(targetNodeModules, ...pkgName.split('/'));
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.cpSync(pkgRoot, dest, {
    recursive: true,
    dereference: true,
    filter: (src) => {
      const base = path.basename(src);
      return base !== 'node_modules' && base !== '.git';
    },
  });

  const deps = pkgJson.dependencies ?? {};
  for (const depName of Object.keys(deps)) {
    if (SKIP_BUILD_ONLY_DEPS.has(depName)) continue;
    copyPackageTree(depName, pkgRoot, targetNodeModules, visited);
  }
}

function stageScanner(targetNodeModules) {
  const scannerDist = path.join(SCANNER_DIR, 'dist');
  if (!fs.existsSync(path.join(scannerDist, 'index.js'))) {
    throw new Error(
      'packages/scanner/dist/index.js not found. Build @code-cleanup/scanner before staging worker dependencies.',
    );
  }
  const dest = path.join(targetNodeModules, '@code-cleanup', 'scanner');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  fs.copyFileSync(path.join(SCANNER_DIR, 'package.json'), path.join(dest, 'package.json'));
  fs.cpSync(scannerDist, path.join(dest, 'dist'), { recursive: true, dereference: true });
}

fs.mkdirSync(DIST_NODE_MODULES, { recursive: true });
stageScanner(DIST_NODE_MODULES);

const visited = new Set();
for (const pkg of WORKER_PACKAGES) {
  copyPackageTree(pkg, WEB_DIR, DIST_NODE_MODULES, visited);
}

console.log(
  `Staged standalone worker dependencies in ${path.relative(ROOT, DIST_NODE_MODULES)} (@code-cleanup/scanner, ${Array.from(visited).join(', ')})`,
);
