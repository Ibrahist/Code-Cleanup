import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { detectStack } from '../src/detect-stack.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-stack-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('detectStack across fixture project types', () => {
  it('detects a plain npm JavaScript project', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'plain-npm',
        scripts: { test: 'node --test' },
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'package-lock.json'), '{}', 'utf8');
    fs.writeFileSync(path.join(dir, 'index.js'), 'console.log(1);\n', 'utf8');

    const stack = detectStack(dir);
    expect(stack.packageManager).toBe('npm');
    expect(stack.isMonorepo).toBe(false);
    expect(stack.languages).toContain('javascript');
    expect(stack.hasTypeScript).toBe(false);
    expect(stack.hasTests).toBe(true);
    expect(stack.testCommand).toEqual(['npm', 'run', 'test']);
  });

  it('detects a pnpm monorepo', () => {
    const dir = makeTempDir();
    fs.writeFileSync(path.join(dir, 'pnpm-workspace.yaml'), 'packages:\n  - apps/*\n', 'utf8');
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({ name: 'mono', scripts: { test: 'vitest run', build: 'tsc' } }),
      'utf8',
    );

    const stack = detectStack(dir);
    expect(stack.packageManager).toBe('pnpm');
    expect(stack.isMonorepo).toBe(true);
    expect(stack.testCommand).toEqual(['pnpm', 'run', 'test']);
    expect(stack.buildCommand).toEqual(['pnpm', 'run', 'build']);
  });

  it('detects a TypeScript + React project', () => {
    const dir = makeTempDir();
    fs.writeFileSync(
      path.join(dir, 'package.json'),
      JSON.stringify({
        name: 'ts-react',
        dependencies: { react: '^19.0.0' },
        devDependencies: { typescript: '^5.8.0' },
      }),
      'utf8',
    );
    fs.writeFileSync(path.join(dir, 'tsconfig.json'), '{}', 'utf8');
    fs.mkdirSync(path.join(dir, 'src'));
    fs.writeFileSync(path.join(dir, 'src', 'App.tsx'), 'export const App = () => null;\n', 'utf8');

    const stack = detectStack(dir);
    expect(stack.hasTypeScript).toBe(true);
    expect(stack.languages).toContain('typescript');
    expect(stack.frameworks).toContain('react');
  });

  it('detects bun.lock and does not infer pytest from a standalone .py file', () => {
    const bunDir = makeTempDir();
    fs.writeFileSync(
      path.join(bunDir, 'package.json'),
      JSON.stringify({ name: 'bun-app' }),
      'utf8',
    );
    fs.writeFileSync(path.join(bunDir, 'bun.lock'), '{}\n', 'utf8');
    expect(detectStack(bunDir).packageManager).toBe('bun');

    const pyScriptDir = makeTempDir();
    fs.writeFileSync(path.join(pyScriptDir, 'script.py'), 'print("hello")\n', 'utf8');
    const pyScriptStack = detectStack(pyScriptDir);
    expect(pyScriptStack.languages).toContain('python');
    expect(pyScriptStack.hasTests).toBe(false);
    expect(pyScriptStack.testCommand).toBeNull();

    const pytestDir = makeTempDir();
    fs.mkdirSync(path.join(pytestDir, 'tests'), { recursive: true });
    fs.writeFileSync(
      path.join(pytestDir, 'tests', 'test_main.py'),
      'def test_ok(): assert True\n',
      'utf8',
    );
    const pytestStack = detectStack(pytestDir);
    expect(pytestStack.hasTests).toBe(true);
    expect(pytestStack.testCommand).toEqual(['pytest']);
  });
});
