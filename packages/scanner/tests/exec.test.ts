import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  checkBinaryInstalled,
  execCommand,
  resolveJsToolCommand,
  resolveLocalBin,
} from '../src/exec.js';

const tempDirs: string[] = [];

function makeTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'scanner-exec-test-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('execCommand and binary resolution', () => {
  it('executes node with argument arrays and captures stdout', () => {
    const dir = makeTempDir();
    const res = execCommand(process.execPath, ['-e', 'console.log("hello-scanner")'], {
      cwd: dir,
    });
    expect(res.missingBinary).toBe(false);
    expect(res.timedOut).toBe(false);
    expect(res.exitCode).toBe(0);
    expect(res.stdout.trim()).toBe('hello-scanner');
  });

  it('flags missing binaries cleanly without throwing', () => {
    const dir = makeTempDir();
    const res = execCommand('definitely-not-a-real-binary-xyz-123', ['--version'], {
      cwd: dir,
    });
    expect(res.missingBinary).toBe(true);
    expect(res.exitCode).toBeNull();
  });

  it('handles command timeouts gracefully', () => {
    const dir = makeTempDir();
    const res = execCommand(process.execPath, ['-e', 'setTimeout(() => {}, 5000)'], {
      cwd: dir,
      timeoutMs: 120,
    });
    expect(res.timedOut).toBe(true);
  });

  it('resolves local node_modules/.bin binaries when present', () => {
    const dir = makeTempDir();
    const binDir = path.join(dir, 'node_modules', '.bin');
    fs.mkdirSync(binDir, { recursive: true });
    const binName = process.platform === 'win32' ? 'fake-eslint.cmd' : 'fake-eslint';
    fs.writeFileSync(path.join(binDir, binName), '@echo off\necho 9.0.0\n', 'utf8');

    const resolved = resolveLocalBin(dir, 'fake-eslint');
    expect(resolved).toBe(path.join(binDir, binName));

    const inv = resolveJsToolCommand(dir, 'fake-eslint', ['--format', 'json']);
    expect(inv.source).toBe('local-bin');
    expect(inv.args).toEqual(['--format', 'json']);
  });

  it('reports missing binaries via checkBinaryInstalled', () => {
    const dir = makeTempDir();
    const res = checkBinaryInstalled(dir, 'nonexistent-tool-abc-999');
    expect(res.installed).toBe(false);
    expect(res.source).toBe('missing');
  });
});
