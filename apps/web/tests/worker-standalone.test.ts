import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { getDb, resetDbForTests } from '../lib/db';
import { resetEnvCache } from '../lib/env';
import { findings, projects, runs } from '../lib/schema';

const WEB_DIR = path.resolve(import.meta.dirname, '..');
const REPO_ROOT = path.resolve(WEB_DIR, '../..');
const WORKER_DIST = path.join(WEB_DIR, 'dist');

const tempDirs: string[] = [];

function ensureWorkerBuiltAndStaged(): void {
  const tscBin = path.join(REPO_ROOT, 'node_modules', 'typescript', 'bin', 'tsc');
  const stageScript = path.join(REPO_ROOT, 'scripts', 'stage-worker-deps.mjs');
  if (
    !fs.existsSync(path.join(WORKER_DIST, 'worker', 'scan-worker.js')) ||
    !fs.existsSync(path.join(WORKER_DIST, 'worker', 'apply-worker.js'))
  ) {
    const buildRes = spawnSync(
      process.execPath,
      [tscBin, '-p', path.join(WEB_DIR, 'tsconfig.worker.json')],
      {
        cwd: WEB_DIR,
        encoding: 'utf8',
      },
    );
    if (buildRes.status !== 0) {
      throw new Error(`Failed to build worker: ${buildRes.stderr || buildRes.stdout}`);
    }
  }
  if (!fs.existsSync(path.join(WORKER_DIST, 'node_modules', '@code-cleanup', 'scanner'))) {
    const stageRes = spawnSync(process.execPath, [stageScript], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    if (stageRes.status !== 0) {
      throw new Error(`Failed to stage worker deps: ${stageRes.stderr || stageRes.stdout}`);
    }
  }
}

afterEach(() => {
  resetDbForTests();
  resetEnvCache();
  while (tempDirs.length > 0) {
    const d = tempDirs.pop();
    if (d) fs.rmSync(d, { recursive: true, force: true });
  }
});

describe('standalone scan worker (Docker runner simulation)', () => {
  it('completes a real scan when dist/ is copied outside the monorepo without parent node_modules', () => {
    ensureWorkerBuiltAndStaged();
    expect(fs.existsSync(path.join(WORKER_DIST, 'worker', 'scan-worker.js'))).toBe(true);
    expect(fs.existsSync(path.join(WORKER_DIST, 'worker', 'apply-worker.js'))).toBe(true);

    const isolatedRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'worker-standalone-'));
    tempDirs.push(isolatedRoot);

    const isolatedDist = path.join(isolatedRoot, 'apps', 'web', 'dist');
    fs.cpSync(WORKER_DIST, isolatedDist, { recursive: true, dereference: true });

    const allowedRoot = path.join(isolatedRoot, 'projects');
    const repoDir = path.join(allowedRoot, 'sample-app');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'sample-app', scripts: { test: 'node -e "process.exit(0)"' } }),
      'utf8',
    );
    fs.writeFileSync(path.join(repoDir, 'index.js'), 'const x = 1;\nconsole.log(x);\n', 'utf8');

    const dbPath = path.join(isolatedRoot, 'data', 'standalone.db');
    process.env.DATABASE_URL = dbPath;
    process.env.ALLOWED_SCAN_ROOT = allowedRoot;
    process.env.CODE_CLEANUP_MODE = 'local';
    resetEnvCache();
    resetDbForTests();

    const db = getDb();
    const projectId = 'proj-standalone-1';
    const runId = 'run-standalone-1';
    const now = new Date().toISOString();

    db.insert(projects)
      .values({
        id: projectId,
        name: 'sample-app',
        path: repoDir,
        gitUrl: null,
        createdAt: now,
      })
      .run();

    db.insert(runs)
      .values({
        id: runId,
        projectId,
        status: 'queued',
        healthScore: 100,
        startedAt: now,
      })
      .run();

    // Close DB handle before spawning worker so WAL writes are cleanly visible
    resetDbForTests();

    const workerScript = path.join(isolatedDist, 'worker', 'scan-worker.js');
    const res = spawnSync(process.execPath, [workerScript, runId, '--dry-run', '--skip-baseline'], {
      cwd: isolatedRoot,
      env: {
        ...process.env,
        DATABASE_URL: dbPath,
        ALLOWED_SCAN_ROOT: allowedRoot,
        CODE_CLEANUP_MODE: 'local',
      },
      encoding: 'utf8',
      timeout: 30_000,
    });

    expect(res.stderr).not.toContain('ERR_MODULE_NOT_FOUND');
    expect(res.status).toBe(0);

    const dbAfter = getDb();
    const runRow = dbAfter.select().from(runs).where(eq(runs.id, runId)).get();
    expect(runRow?.status).toBe('completed');
    expect(runRow?.reportMarkdown).toContain('# Code Cleanup Report');
    const runFindings = dbAfter.select().from(findings).where(eq(findings.runId, runId)).all();
    expect(Array.isArray(runFindings)).toBe(true);
  }, 30_000);

  it('forwards saved settings as --config-json in Docker sandbox mode and applies them in run-scan.mjs', async () => {
    const sandboxMod = await import('../lib/docker-sandbox');
    const overrides = {
      maxFilesPerCommit: 7,
      maxDepth: 2,
      tools: {
        eslint: false,
        prettier: true,
        knip: false,
        depcheck: false,
        madge: false,
        tsc: false,
        jscpd: false,
        ruff: false,
        gofmt: false,
        'golangci-lint': false,
        'cargo-fmt': false,
        'cargo-clippy': false,
      },
    };
    const dockerArgs = sandboxMod.buildDockerSandboxArgs({
      projectPath: '/projects/demo',
      image: 'code-cleanup-sandbox:latest',
      dryRun: true,
      skipBaseline: true,
      configOverrides: overrides,
    });
    const cfgIdx = dockerArgs.indexOf('--config-json');
    expect(cfgIdx).toBeGreaterThan(-1);
    expect(JSON.parse(dockerArgs[cfgIdx + 1]!)).toEqual(overrides);

    // Run real skill/code-cleanup/scripts/run-scan.mjs with --config-json and verify configOverrides took effect
    const tmpProject = fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-cfg-'));
    tempDirs.push(tmpProject);
    fs.writeFileSync(
      path.join(tmpProject, 'package.json'),
      JSON.stringify({ name: 'cfg-test' }),
      'utf8',
    );
    fs.writeFileSync(path.join(tmpProject, 'index.js'), 'const a = 1;\n', 'utf8');

    const runScanScript = path.join(REPO_ROOT, 'skill', 'code-cleanup', 'scripts', 'run-scan.mjs');
    const res = spawnSync(
      process.execPath,
      [
        runScanScript,
        '--project',
        tmpProject,
        '--dry-run',
        '--skip-baseline',
        '--json',
        '--config-json',
        JSON.stringify(overrides),
      ],
      { cwd: REPO_ROOT, encoding: 'utf8', timeout: 20_000 },
    );
    expect(res.status).toBe(0);
    const parsed = JSON.parse(res.stdout) as {
      scan: { config: { maxFilesPerCommit: number; maxDepth: number; tools: { eslint: boolean } } };
    };
    expect(parsed.scan.config.maxFilesPerCommit).toBe(7);
    expect(parsed.scan.config.maxDepth).toBe(2);
    expect(parsed.scan.config.tools.eslint).toBe(false);
  }, 30_000);
});
