import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface ExecResult {
  command: string;
  args: string[];
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  missingBinary: boolean;
  durationMs: number;
}

export interface ExecOptions {
  cwd: string;
  timeoutMs?: number;
  env?: Record<string, string | undefined>;
  input?: string;
}

const DEFAULT_TIMEOUT_MS = 120_000;

/**
 * Minimal allow-list of non-secret OS and toolchain environment variables passed to child processes.
 * Secrets such as ANTHROPIC_API_KEY, AUTH_SECRET, OAuth credentials, and DATABASE_URL are never forwarded.
 */
const ALLOWED_CHILD_ENV_KEYS = new Set<string>([
  'PATH',
  'PATHEXT',
  'HOME',
  'USER',
  'LOGNAME',
  'SHELL',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TERM',
  'TZ',
  'TMPDIR',
  'TMP',
  'TEMP',
  'NODE_ENV',
  'NO_COLOR',
  'FORCE_COLOR',
  'CI',
  'XDG_CACHE_HOME',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'GIT_AUTHOR_NAME',
  'GIT_AUTHOR_EMAIL',
  'GIT_COMMITTER_NAME',
  'GIT_COMMITTER_EMAIL',
  'GIT_TERMINAL_PROMPT',
  'GOPATH',
  'GOROOT',
  'GOMODCACHE',
  'GOCACHE',
  'CARGO_HOME',
  'RUSTUP_HOME',
  'VIRTUAL_ENV',
  'PYTHONPATH',
  'NPM_CONFIG_CACHE',
  'PNPM_HOME',
  'COREPACK_HOME',
  // Windows runtime / shell essentials
  'COMSPEC',
  'SYSTEMROOT',
  'WINDIR',
  'USERPROFILE',
  'APPDATA',
  'LOCALAPPDATA',
  'HOMEDRIVE',
  'HOMEPATH',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'PROGRAMDATA',
  'OS',
  'NUMBER_OF_PROCESSORS',
  'PROCESSOR_ARCHITECTURE',
  'SYSTEMDRIVE',
  'ALLUSERSPROFILE',
]);

/**
 * Construct a minimal allow-listed environment for spawned tool/test child processes.
 */
export function buildSafeChildEnv(
  overrides?: Record<string, string | undefined>,
): NodeJS.ProcessEnv {
  const safe: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value === undefined) continue;
    if (ALLOWED_CHILD_ENV_KEYS.has(key.toUpperCase())) {
      safe[key] = value;
    }
  }
  if (overrides) {
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) {
        delete safe[key];
      } else {
        safe[key] = value;
      }
    }
  }
  safe.CI = 'true';
  safe.NO_COLOR = '1';
  return safe;
}

/**
 * Resolve a local project binary in node_modules/.bin if present.
 */
export function resolveLocalBin(cwd: string, binName: string): string | null {
  const candidates =
    process.platform === 'win32' ? [`${binName}.cmd`, `${binName}.exe`, binName] : [binName];

  let dir = path.resolve(cwd);
  for (let i = 0; i < 6; i++) {
    const binDir = path.join(dir, 'node_modules', '.bin');
    for (const candidate of candidates) {
      const fullPath = path.join(binDir, candidate);
      if (fs.existsSync(fullPath)) {
        return fullPath;
      }
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/**
 * Find a binary on process.env.PATH in pure Node without spawning a subprocess.
 */
export function resolvePathBin(binName: string): string | null {
  const rawPath = process.env.PATH ?? process.env.Path ?? '';
  if (!rawPath) return null;
  const dirs = rawPath.split(path.delimiter).filter(Boolean);
  const candidates =
    process.platform === 'win32'
      ? [binName, `${binName}.exe`, `${binName}.cmd`, `${binName}.bat`]
      : [binName];

  for (const dir of dirs) {
    for (const candidate of candidates) {
      const full = path.join(dir, candidate);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) {
          return full;
        }
      } catch {
        // ignore inaccessible PATH directory
      }
    }
  }
  return null;
}

/**
 * Execute a binary with an explicit argument array (never shell string interpolation).
 * Handles timeouts and missing binaries gracefully.
 */
export function execCommand(command: string, args: string[], options: ExecOptions): ExecResult {
  const start = Date.now();
  const isWindowsBatch = process.platform === 'win32' && /\.(cmd|bat)$/i.test(command);

  const mergedEnv: NodeJS.ProcessEnv = buildSafeChildEnv(options.env);

  const spawnTarget = isWindowsBatch ? (process.env.ComSpec ?? 'cmd.exe') : command;
  const quoteCmdArg = (arg: string): string =>
    /[\s"&|<>^()]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
  const spawnArgs = isWindowsBatch
    ? ['/d', '/s', '/c', `"${[quoteCmdArg(command), ...args.map(quoteCmdArg)].join(' ')}"`]
    : args;

  const result = spawnSync(spawnTarget, spawnArgs, {
    cwd: options.cwd,
    encoding: 'utf8',
    timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxBuffer: 25 * 1024 * 1024,
    windowsHide: true,
    windowsVerbatimArguments: isWindowsBatch,
    shell: false,
    env: mergedEnv,
    input: options.input,
  });

  const durationMs = Date.now() - start;
  const errCode =
    result.error && 'code' in result.error
      ? String((result.error as NodeJS.ErrnoException).code)
      : undefined;

  const missingBinary = errCode === 'ENOENT';
  const timedOut = errCode === 'ETIMEDOUT' || result.signal === 'SIGTERM';

  return {
    command,
    args,
    exitCode: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? (result.error ? result.error.message : ''),
    timedOut,
    missingBinary,
    durationMs,
  };
}

/**
 * Resolve a JS/TS tool invocation: prefer local node_modules/.bin (when allowed), then global PATH or npx --no-install.
 */
export function resolveJsToolCommand(
  cwd: string,
  binName: string,
  toolArgs: string[],
  options: { allowLocalBinaries?: boolean } = {},
): { command: string; args: string[]; source: 'local-bin' | 'global-path' | 'npx' } {
  const allowLocal = options.allowLocalBinaries !== false;
  if (allowLocal) {
    const local = resolveLocalBin(cwd, binName);
    if (local) {
      return { command: local, args: toolArgs, source: 'local-bin' };
    }
  }
  const globalBin = resolvePathBin(binName);
  if (globalBin) {
    return { command: globalBin, args: toolArgs, source: 'global-path' };
  }
  if (!allowLocal) {
    return { command: binName, args: toolArgs, source: 'global-path' };
  }
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return {
    command: npxBin,
    args: ['--no-install', binName, ...toolArgs],
    source: 'npx',
  };
}

/**
 * Check if a binary exists in local node_modules/.bin (when allowed) or on PATH without slow failed spawns.
 */
export function checkBinaryInstalled(
  cwd: string,
  binName: string,
  versionArgs: string[] = ['--version'],
  options: { allowLocalBinaries?: boolean } = {},
): { installed: boolean; source: 'local-bin' | 'global-path' | 'missing'; version?: string } {
  const allowLocal = options.allowLocalBinaries !== false;
  if (allowLocal) {
    const local = resolveLocalBin(cwd, binName);
    if (local) {
      const res = execCommand(local, versionArgs, { cwd, timeoutMs: 8_000 });
      return {
        installed: !res.missingBinary && res.exitCode === 0,
        source: 'local-bin',
        version: res.stdout.trim().split('\n')[0]?.slice(0, 64),
      };
    }
  }

  const globalResolved = resolvePathBin(binName);
  if (!globalResolved) {
    return { installed: false, source: 'missing' };
  }

  const res = execCommand(globalResolved, versionArgs, { cwd, timeoutMs: 8_000 });
  if (!res.missingBinary && res.exitCode === 0) {
    return {
      installed: true,
      source: 'global-path',
      version: res.stdout.trim().split('\n')[0]?.slice(0, 64),
    };
  }

  return { installed: false, source: 'missing' };
}
