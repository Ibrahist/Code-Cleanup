#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SAMPLES_DIR = path.join(ROOT, 'samples');

function initGitRepo(repoDir) {
  execFileSync('git', ['init', '-b', 'main'], { cwd: repoDir });
  execFileSync('git', ['config', 'core.autocrlf', 'false'], { cwd: repoDir });
  execFileSync('git', ['config', 'user.email', 'sample@example.com'], { cwd: repoDir });
  execFileSync('git', ['config', 'user.name', 'Sample Bot'], { cwd: repoDir });
  execFileSync('git', ['add', '.'], { cwd: repoDir });
  execFileSync('git', ['commit', '-m', 'Initial messy sample commit'], { cwd: repoDir });
}

function writeFiles(baseDir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(baseDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, 'utf8');
  }
}

function createPlainJsRepo() {
  const dir = path.join(SAMPLES_DIR, 'plain-js');
  fs.rmSync(dir, { recursive: true, force: true });
  writeFiles(dir, {
    '.gitignore': 'coverage/\n',
    'package.json': JSON.stringify(
      {
        name: 'sample-plain-js',
        version: '1.0.0',
        dependencies: {
          'unused-helper-pkg': '^1.0.0',
        },
        scripts: {
          test: 'node test.js',
        },
      },
      null,
      2,
    ),
    'src/index.js': [
      "const path = require('node:path');",
      "const { cycleA } = require('./cycle-a');",
      '',
      'function   messyGreet(  name  ){',
      'const greeting="hello "+name;',
      'return greeting;',
      '}',
      '',
      'function deadExportedHelper(x) {',
      '  return x * 42;',
      '}',
      '',
      'function copyBlockOne(items) {',
      '  const out = [];',
      '  for (let i = 0; i < items.length; i++) {',
      '    const val = items[i];',
      '    if (val > 0) out.push(val * 2 + 1);',
      '  }',
      '  return out;',
      '}',
      '',
      'function copyBlockTwo(items) {',
      '  const out = [];',
      '  for (let i = 0; i < items.length; i++) {',
      '    const val = items[i];',
      '    if (val > 0) out.push(val * 2 + 1);',
      '  }',
      '  return out;',
      '}',
      '',
      'async function loadDynamic(name) {',
      '  return import(`./${name}.js`);',
      '}',
      '',
      'module.exports = { messyGreet, deadExportedHelper, copyBlockOne, copyBlockTwo, loadDynamic, cycleA };',
      '',
    ].join('\n'),
    'src/dynamic-plugin.js': 'module.exports = { pluginReady: true };\n',
    'src/cycle-a.js':
      "const { cycleB } = require('./cycle-b');\nexports.cycleA = () => cycleB();\n",
    'src/cycle-b.js':
      "const { cycleA } = require('./cycle-a');\nexports.cycleB = () => typeof cycleA;\n",
    'src/schema.generated.js': '// DO NOT TOUCH GENERATED\nexports.GENERATED=   1  ;\n',
    'test.js': [
      "const assert = require('node:assert');",
      "const { messyGreet } = require('./src/index');",
      "assert.strictEqual(messyGreet('world'), 'hello world');",
      "console.log('plain-js tests passed');",
      '',
    ].join('\n'),
  });
  initGitRepo(dir);
}

function createTsReactRepo() {
  const dir = path.join(SAMPLES_DIR, 'ts-react');
  fs.rmSync(dir, { recursive: true, force: true });
  writeFiles(dir, {
    'package.json': JSON.stringify(
      {
        name: 'sample-ts-react',
        version: '1.0.0',
        dependencies: {
          react: '^19.0.0',
          'unused-ui-dep': '^1.0.0',
        },
        devDependencies: {
          typescript: '^5.8.0',
        },
        scripts: {
          test: 'node -e "console.log(\'ts-react ok\')"',
        },
      },
      null,
      2,
    ),
    'tsconfig.json': JSON.stringify(
      {
        compilerOptions: { target: 'ES2022', module: 'ESNext', jsx: 'react-jsx', strict: true },
      },
      null,
      2,
    ),
    'src/App.tsx': [
      "import React, { useMemo, useState } from 'react';",
      '',
      'export function deadButtonHelper() { return "unused"; }',
      '',
      'export function App(  ){',
      '  const [count, setCount] = useState(0);',
      '  return <button onClick={()=>setCount(count+1)}>{count}</button>;',
      '}',
      '',
    ].join('\n'),
    'src/dynamic-panel.tsx': 'export default function DynamicPanel() { return null; }\n',
    'src/loader.ts': 'export const loadPanel = () => import("./dynamic-panel");\n',
    'src/api.generated.ts': 'export const GEN_VERSION=  1;\n',
  });
  initGitRepo(dir);
}

function createExpressApiRepo() {
  const dir = path.join(SAMPLES_DIR, 'express-api');
  fs.rmSync(dir, { recursive: true, force: true });
  writeFiles(dir, {
    'package.json': JSON.stringify(
      {
        name: 'sample-express-api',
        version: '1.0.0',
        dependencies: {
          express: '^4.21.0',
          'unused-express-plugin': '^1.0.0',
        },
        scripts: {
          test: 'node test.js',
        },
      },
      null,
      2,
    ),
    'src/server.js': [
      "const { ping } = require('./routes/health');",
      'function createApp(){',
      '  return { ping };',
      '}',
      'module.exports = { createApp };',
      '',
    ].join('\n'),
    'src/routes/health.js': 'exports.ping = () => ({ ok: true });\n',
    'src/dynamic-handler.js': 'exports.handle = () => "dynamic";\n',
    'src/registry.js': 'exports.loadHandler = (name) => import(`./${name}.js`);\n',
    'src/routes.generated.js': 'exports.RAW_ROUTES = [   1,2,3 ];\n',
    'test.js': [
      "const assert = require('node:assert');",
      "const { createApp } = require('./src/server');",
      'assert.deepStrictEqual(createApp().ping(), { ok: true });',
      "console.log('express-api tests passed');",
      '',
    ].join('\n'),
  });
  initGitRepo(dir);
}

fs.mkdirSync(SAMPLES_DIR, { recursive: true });
createPlainJsRepo();
createTsReactRepo();
createExpressApiRepo();
console.log('Created 3 sample git repositories in samples/: plain-js, ts-react, express-api');
