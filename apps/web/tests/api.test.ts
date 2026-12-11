import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { POST as postApply } from '../app/api/runs/[id]/apply/route';
import { GET as getRunEvents } from '../app/api/runs/[id]/events/route';
import { POST as postExplain } from '../app/api/explain/route';
import { GET as getHealth } from '../app/api/health/route';
import { POST as postProject, GET as getProjects } from '../app/api/projects/route';
import { GET as getSettings, PUT as putSettings } from '../app/api/settings/route';
import { getDb, resetDbForTests } from '../lib/db';
import { getEnv, resetEnvCache } from '../lib/env';
import { resetRateLimitsForTests } from '../lib/rate-limit';
import { findings as findingsTable, runs as runsTable } from '../lib/schema';
import { createUnifiedDiff, execCommand } from '@code-cleanup/scanner';

let tmpRoot = '';

beforeEach(() => {
  tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'web-api-test-'));
  process.env.DATABASE_URL = path.join(tmpRoot, 'test.db');
  process.env.ALLOWED_SCAN_ROOT = path.join(tmpRoot, 'allowed');
  process.env.CODE_CLEANUP_MODE = 'local';
  delete process.env.ANTHROPIC_API_KEY;
  fs.mkdirSync(process.env.ALLOWED_SCAN_ROOT, { recursive: true });
  resetEnvCache();
  resetDbForTests();
  resetRateLimitsForTests();
});

afterEach(() => {
  resetDbForTests();
  resetEnvCache();
  if (tmpRoot) fs.rmSync(tmpRoot, { recursive: true, force: true });
});

describe('API route handlers', () => {
  it('returns healthy status from /api/health', async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; db: string };
    expect(body.status).toBe('ok');
    expect(body.db).toBe('connected');
  });

  it('rejects path traversal and paths outside ALLOWED_SCAN_ROOT on POST /api/projects', async () => {
    const outsideDir = path.join(tmpRoot, 'outside');
    fs.mkdirSync(outsideDir);

    const reqOutside = new Request('http://localhost/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'bad', path: outsideDir }),
    });
    const resOutside = await postProject(reqOutside);
    expect(resOutside.status).toBe(400);

    const reqTraversal = new Request('http://localhost/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'bad2', path: '../outside' }),
    });
    const resTraversal = await postProject(reqTraversal);
    expect(resTraversal.status).toBe(400);
  });

  it('registers and lists a valid project within ALLOWED_SCAN_ROOT', async () => {
    const repoDir = path.join(process.env.ALLOWED_SCAN_ROOT!, 'valid-repo');
    fs.mkdirSync(repoDir);

    const createReq = new Request('http://localhost/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'valid-repo', path: repoDir }),
    });
    const createRes = await postProject(createReq);
    expect(createRes.status).toBe(201);

    const listRes = await getProjects(new Request('http://localhost/api/projects'));
    const listBody = (await listRes.json()) as { projects: Array<{ name: string }> };
    expect(listBody.projects.some((p) => p.name === 'valid-repo')).toBe(true);
  });

  it('updates and reads global settings with Zod validation', async () => {
    const getRes = await getSettings(new Request('http://localhost/api/settings'));
    expect(getRes.status).toBe(200);
    const initial = (await getRes.json()) as { config: Record<string, unknown> };

    const putRes = await putSettings(
      new Request('http://localhost/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: {
            ...initial.config,
            maxFilesPerCommit: 12,
          },
        }),
      }),
    );
    expect(putRes.status).toBe(200);
    const updated = (await putRes.json()) as { config: { maxFilesPerCommit: number } };
    expect(updated.config.maxFilesPerCommit).toBe(12);
  });

  it('returns disabled message on /api/explain when ANTHROPIC_API_KEY is unset and enforces rate limit', async () => {
    const req = new Request('http://localhost/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '127.0.0.1' },
      body: JSON.stringify({ runId: 'r1', findingId: 'f1' }),
    });
    const res = await postExplain(req);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { enabled: boolean };
    expect(body.enabled).toBe(false);

    for (let i = 0; i < 15; i++) {
      await postExplain(
        new Request('http://localhost/api/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
          body: JSON.stringify({ runId: 'r1', findingId: 'f1' }),
        }),
      );
    }
    const limited = await postExplain(
      new Request('http://localhost/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
        body: JSON.stringify({ runId: 'r1', findingId: 'f1' }),
      }),
    );
    expect(limited.status).toBe(429);
  });

  it('rejects non-JSON Content-Type, cross-site Origin, and unexpected Host in local mode', async () => {
    const repoDir = path.join(process.env.ALLOWED_SCAN_ROOT!, 'csrf-repo');
    fs.mkdirSync(repoDir);

    // 1. text/plain Content-Type must be rejected
    const plainRes = await postProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain',
          Host: 'localhost:3000',
          Origin: 'http://localhost:3000',
        },
        body: JSON.stringify({ name: 'plain-attack', path: repoDir }),
      }),
    );
    expect(plainRes.status).toBe(415);

    // 2. Cross-site Origin must be rejected
    const evilOriginRes = await postProject(
      new Request('http://localhost:3000/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Host: 'localhost:3000',
          Origin: 'http://evil.example',
        },
        body: JSON.stringify({ name: 'origin-attack', path: repoDir }),
      }),
    );
    expect(evilOriginRes.status).toBe(403);

    // 3. Unexpected Host header (DNS rebinding) must be rejected on GET and POST
    const evilHostPost = await postProject(
      new Request('http://evil.example/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Host: 'evil.example',
        },
        body: JSON.stringify({ name: 'host-attack', path: repoDir }),
      }),
    );
    expect(evilHostPost.status).toBe(403);

    const evilHostGet = await getProjects(
      new Request('http://evil.example/api/projects', {
        headers: { Host: 'evil.example' },
      }),
    );
    expect(evilHostGet.status).toBe(403);

    // 4. Same-origin loopback JSON request still succeeds
    const validRes = await postProject(
      new Request('http://127.0.0.1:3000/api/projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Host: '127.0.0.1:3000',
          Origin: 'http://127.0.0.1:3000',
        },
        body: JSON.stringify({ name: 'safe-local', path: repoDir }),
      }),
    );
    expect(validRes.status).toBe(201);
  });

  it('refuses to start in hosted mode without strong AUTH_SECRET and GitHub OAuth credentials, and denies non-allowlisted users by default', async () => {
    const prevMode = process.env.CODE_CLEANUP_MODE;
    const prevSecret = process.env.AUTH_SECRET;
    const prevGhId = process.env.AUTH_GITHUB_ID;
    const prevGhSecret = process.env.AUTH_GITHUB_SECRET;
    const prevAllowed = process.env.AUTH_ALLOWED_USERS;

    try {
      process.env.CODE_CLEANUP_MODE = 'hosted';
      delete process.env.AUTH_SECRET;
      delete process.env.AUTH_GITHUB_ID;
      delete process.env.AUTH_GITHUB_SECRET;
      delete process.env.AUTH_ALLOWED_USERS;
      resetEnvCache();

      // Missing AUTH_SECRET must throw
      expect(() => getEnv()).toThrow(/AUTH_SECRET/i);

      // Missing GitHub OAuth credentials must throw
      process.env.AUTH_SECRET = 'a-strong-random-hosted-secret-value-123456';
      resetEnvCache();
      expect(() => getEnv()).toThrow(/AUTH_GITHUB_ID|AUTH_GITHUB_SECRET/i);

      // Complete hosted config loads and parses allow-list
      process.env.AUTH_GITHUB_ID = 'gh-client-id';
      process.env.AUTH_GITHUB_SECRET = 'gh-client-secret';
      resetEnvCache();
      const envEmptyList = getEnv();
      expect(envEmptyList.CODE_CLEANUP_MODE).toBe('hosted');

      const { isUserAllowed } = await import('../lib/auth');
      // Deny by default when AUTH_ALLOWED_USERS is empty
      expect(isUserAllowed({ email: 'anyone@example.com', login: 'randomuser' }, [])).toBe(false);
      // Deny non-listed user
      expect(
        isUserAllowed({ email: 'other@example.com', login: 'other' }, ['alice', 'bob@corp.com']),
      ).toBe(false);
      // Allow listed login or email (case-insensitive)
      expect(isUserAllowed({ login: 'Alice' }, ['alice', 'bob@corp.com'])).toBe(true);
      expect(isUserAllowed({ email: 'BOB@CORP.COM' }, ['alice', 'bob@corp.com'])).toBe(true);
    } finally {
      if (prevMode === undefined) delete process.env.CODE_CLEANUP_MODE;
      else process.env.CODE_CLEANUP_MODE = prevMode;
      if (prevSecret === undefined) delete process.env.AUTH_SECRET;
      else process.env.AUTH_SECRET = prevSecret;
      if (prevGhId === undefined) delete process.env.AUTH_GITHUB_ID;
      else process.env.AUTH_GITHUB_ID = prevGhId;
      if (prevGhSecret === undefined) delete process.env.AUTH_GITHUB_SECRET;
      else process.env.AUTH_GITHUB_SECRET = prevGhSecret;
      if (prevAllowed === undefined) delete process.env.AUTH_ALLOWED_USERS;
      else process.env.AUTH_ALLOWED_USERS = prevAllowed;
      resetEnvCache();
    }
  });

  it('keeps project settings in DB without dirtying git tree and passes saved configOverrides on apply', async () => {
    const repoDir = path.join(process.env.ALLOWED_SCAN_ROOT!, 'settings-apply-repo');
    fs.mkdirSync(repoDir, { recursive: true });
    execCommand('git', ['init', '-b', 'main'], { cwd: repoDir });
    execCommand('git', ['config', 'core.autocrlf', 'false'], { cwd: repoDir });
    execCommand('git', ['config', 'user.email', 'test@example.com'], { cwd: repoDir });
    execCommand('git', ['config', 'user.name', 'Test User'], { cwd: repoDir });
    fs.writeFileSync(
      path.join(repoDir, 'package.json'),
      JSON.stringify({ name: 'settings-apply', scripts: { test: 'node -e "process.exit(0)"' } }),
      'utf8',
    );
    fs.mkdirSync(path.join(repoDir, 'src'), { recursive: true });
    const before = 'const a = 1;\n';
    const after = 'const a = 2;\n';
    fs.writeFileSync(path.join(repoDir, 'src', 'a.js'), before, 'utf8');
    fs.writeFileSync(path.join(repoDir, 'src', 'b.js'), before, 'utf8');
    execCommand('git', ['add', '.'], { cwd: repoDir });
    execCommand('git', ['commit', '-m', 'init'], { cwd: repoDir });

    // Register project
    const projRes = await postProject(
      new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'settings-apply', path: repoDir }),
      }),
    );
    expect(projRes.status).toBe(201);
    const { project } = (await projRes.json()) as { project: { id: string } };

    // Read default settings, then save project settings with maxFilesPerCommit=1
    const getRes = await getSettings(
      new Request(`http://localhost/api/settings?projectId=${project.id}`),
    );
    const initial = (await getRes.json()) as { config: Record<string, unknown> };

    const putRes = await putSettings(
      new Request('http://localhost/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: project.id,
          config: { ...initial.config, maxFilesPerCommit: 1 },
        }),
      }),
    );
    expect(putRes.status).toBe(200);
    // Must NOT write .cleanup.json into the git working tree
    expect(fs.existsSync(path.join(repoDir, '.cleanup.json'))).toBe(false);

    // Seed a completed run with 2 findings (2 files) so maxFilesPerCommit=1 from DB is exercised
    const db = getDb();
    const runId = 'run-settings-apply-1';
    db.insert(runsTable)
      .values({
        id: runId,
        projectId: project.id,
        status: 'completed',
        healthScore: 90,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      })
      .run();

    const diffA = createUnifiedDiff('src/a.js', before, after);
    const diffB = createUnifiedDiff('src/b.js', before, after);
    for (const [fid, file, diff] of [
      ['f-a', 'src/a.js', diffA],
      ['f-b', 'src/b.js', diffB],
    ] as const) {
      db.insert(findingsTable)
        .values({
          id: fid,
          runId,
          tool: 'eslint',
          category: 'lint',
          file,
          line: 1,
          rule: 'prefer-const',
          message: 'test',
          severity: 'warning',
          bucket: 'SAFE',
          autoFixable: true,
          status: 'approved',
          diff,
        })
        .run();
    }

    const applyRes = await postApply(
      new Request(`http://localhost/api/runs/${runId}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findingIds: ['f-a', 'f-b'] }),
      }),
      { params: Promise.resolve({ id: runId }) },
    );
    expect(applyRes.status).toBe(200);
    const applyBody = (await applyRes.json()) as {
      result: { skippedIds: string[]; commits: Array<{ message: string }> };
    };
    // Saved DB setting maxFilesPerCommit=1 must be passed as configOverrides and enforced
    expect(applyBody.result.skippedIds).toEqual(['f-a', 'f-b']);
    expect(applyBody.result.commits[0]?.message).toContain('limit 1');

    // Concurrent apply on the same project while lock is held must return 409 Conflict
    const { tryAcquireProjectLock } = await import('../lib/project-lock');
    const holdLock = tryAcquireProjectLock(repoDir);
    expect(holdLock).not.toBeNull();
    try {
      const concurrentRes = await postApply(
        new Request(`http://localhost/api/runs/${runId}/apply`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ findingIds: ['f-a'] }),
        }),
        { params: Promise.resolve({ id: runId }) },
      );
      expect(concurrentRes.status).toBe(409);
      const concurrentBody = (await concurrentRes.json()) as { error: string };
      expect(concurrentBody.error).toMatch(/already in progress/i);
    } finally {
      holdLock?.();
    }
  });

  it('does not duplicate progress events on SSE /api/runs/[id]/events', async () => {
    const repoDir = path.join(process.env.ALLOWED_SCAN_ROOT!, 'sse-repo');
    fs.mkdirSync(repoDir, { recursive: true });
    const projRes = await postProject(
      new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'sse-repo', path: repoDir }),
      }),
    );
    const { project } = (await projRes.json()) as { project: { id: string } };

    const db = getDb();
    const runId = 'run-sse-dedup';
    const ev1 = {
      stage: 'init',
      message: 'Scan queued',
      progress: 0,
      timestamp: '2026-01-01T00:00:00Z',
    };
    const ev2 = {
      stage: 'scan',
      message: 'Running ESLint',
      progress: 35,
      timestamp: '2026-01-01T00:00:01Z',
    };

    db.insert(runsTable)
      .values({
        id: runId,
        projectId: project.id,
        status: 'running',
        healthScore: 100,
        logsJson: JSON.stringify([ev1]),
        startedAt: new Date().toISOString(),
      })
      .run();

    const { eq } = await import('drizzle-orm');
    const { scanQueue } = await import('../lib/queue');

    const res = await getRunEvents(new Request(`http://localhost/api/runs/${runId}/events`), {
      params: Promise.resolve({ id: runId }),
    });
    expect(res.status).toBe(200);

    // Simulate worker appending ev2 to DB AND emitting it on the live queue emitter
    setTimeout(() => {
      db.update(runsTable)
        .set({
          logsJson: JSON.stringify([ev1, ev2]),
          status: 'completed',
          finishedAt: new Date().toISOString(),
        })
        .where(eq(runsTable.id, runId))
        .run();
      // Emit via internal emitter just like scan-worker stdout does
      (scanQueue as unknown as { emitter: { emit: (k: string, v: unknown) => void } }).emitter.emit(
        `progress:${runId}`,
        ev2,
      );
    }, 50);

    const streamText = await res.text();
    const progressPayloads = streamText
      .split('\n\n')
      .filter((chunk) => chunk.startsWith('event: progress\n'))
      .map((chunk) => JSON.parse(chunk.split('\ndata: ')[1]!) as { message: string });

    const eslintEvents = progressPayloads.filter((e) => e.message === 'Running ESLint');
    expect(eslintEvents.length).toBe(1);
    expect(progressPayloads.map((e) => e.message)).toEqual(['Scan queued', 'Running ESLint']);
  });

  it('defaults ANTHROPIC_MODEL to claude-sonnet-5-5 and catches Anthropic API errors in /api/explain', async () => {
    delete process.env.ANTHROPIC_MODEL;
    resetEnvCache();
    expect(getEnv().ANTHROPIC_MODEL).toBe('claude-sonnet-5-5');

    const repoDir = path.join(process.env.ALLOWED_SCAN_ROOT!, 'explain-err-repo');
    fs.mkdirSync(repoDir, { recursive: true });
    fs.writeFileSync(path.join(repoDir, 'index.js'), 'const a = 1;\n', 'utf8');
    const projRes = await postProject(
      new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'explain-err', path: repoDir }),
      }),
    );
    const { project } = (await projRes.json()) as { project: { id: string } };

    const db = getDb();
    const runId = 'run-explain-err';
    db.insert(runsTable)
      .values({
        id: runId,
        projectId: project.id,
        status: 'completed',
        healthScore: 95,
        startedAt: new Date().toISOString(),
        finishedAt: new Date().toISOString(),
      })
      .run();
    db.insert(findingsTable)
      .values({
        id: 'f-explain-1',
        runId,
        tool: 'eslint',
        category: 'lint',
        file: 'index.js',
        line: 1,
        rule: 'no-unused-vars',
        message: 'a is unused',
        severity: 'warning',
        bucket: 'SAFE',
        autoFixable: false,
        status: 'pending',
      })
      .run();

    process.env.ANTHROPIC_API_KEY = 'sk-ant-invalid-test-key';
    resetEnvCache();

    // Calling explain with an invalid key / unreachable API must return a handled JSON error (not throw)
    const res = await postExplain(
      new Request('http://localhost/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId, findingId: 'f-explain-1' }),
      }),
    );
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(res.status).toBeLessThan(600);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBeTruthy();
  });

  it('marks orphaned, missing-worker, and crashed-worker runs as failed', async () => {
    const repoDir = path.join(process.env.ALLOWED_SCAN_ROOT!, 'queue-fail-repo');
    fs.mkdirSync(repoDir, { recursive: true });
    const projRes = await postProject(
      new Request('http://localhost/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'queue-fail', path: repoDir }),
      }),
    );
    const { project } = (await projRes.json()) as { project: { id: string } };
    const db = getDb();
    const { eq } = await import('drizzle-orm');

    // 1. Simulate leftover queued & running runs from before a server restart
    const orphanedQueued = 'run-orphan-queued';
    const orphanedRunning = 'run-orphan-running';
    for (const [rid, st] of [
      [orphanedQueued, 'queued'],
      [orphanedRunning, 'running'],
    ] as const) {
      db.insert(runsTable)
        .values({
          id: rid,
          projectId: project.id,
          status: st,
          healthScore: 100,
          startedAt: new Date().toISOString(),
        })
        .run();
    }

    const queueMod = await import('../lib/queue');
    expect(typeof queueMod.recoverOrphanedRuns).toBe('function');
    const recovered = queueMod.recoverOrphanedRuns();
    expect(recovered).toBeGreaterThanOrEqual(2);
    expect(db.select().from(runsTable).where(eq(runsTable.id, orphanedQueued)).get()?.status).toBe(
      'failed',
    );
    expect(db.select().from(runsTable).where(eq(runsTable.id, orphanedRunning)).get()?.status).toBe(
      'failed',
    );

    // 2. Simulate missing worker entrypoint -> run must be marked failed immediately
    const missingRunId = 'run-missing-worker';
    db.insert(runsTable)
      .values({
        id: missingRunId,
        projectId: project.id,
        status: 'queued',
        healthScore: 100,
        startedAt: new Date().toISOString(),
      })
      .run();
    const missingQueue = new queueMod.ScanQueue(() => {
      throw new Error('Compiled scan worker not found');
    });
    missingQueue.enqueue({ runId: missingRunId, dryRun: true, skipBaseline: true });
    const missingRow = db.select().from(runsTable).where(eq(runsTable.id, missingRunId)).get();
    expect(missingRow?.status).toBe('failed');
    expect(missingRow?.error).toContain('Compiled scan worker not found');

    // 3. Simulate crashing worker process (exits 1 without updating DB) -> run must be marked failed
    const crashScript = path.join(tmpRoot, 'crash-worker.cjs');
    fs.writeFileSync(crashScript, 'console.error("boom crash"); process.exit(1);\n', 'utf8');
    const crashRunId = 'run-crashed-worker';
    db.insert(runsTable)
      .values({
        id: crashRunId,
        projectId: project.id,
        status: 'running',
        healthScore: 100,
        startedAt: new Date().toISOString(),
      })
      .run();
    const crashQueue = new queueMod.ScanQueue(() => crashScript);
    crashQueue.enqueue({ runId: crashRunId, dryRun: true, skipBaseline: true });

    // Wait briefly for the tiny crash script to exit
    for (let i = 0; i < 40; i++) {
      const row = db.select().from(runsTable).where(eq(runsTable.id, crashRunId)).get();
      if (row?.status === 'failed') break;
      await new Promise((r) => setTimeout(r, 50));
    }
    const crashRow = db.select().from(runsTable).where(eq(runsTable.id, crashRunId)).get();
    expect(crashRow?.status).toBe('failed');
    expect(crashRow?.error).toMatch(/boom crash|exited/i);
  });

  it('ignores spoofed x-forwarded-for on /api/explain rate limit and blocks prefix/symlink escapes in readCodeExcerpt', async () => {
    // Rotating x-forwarded-for must NOT bypass the 15 req/min limit
    for (let i = 0; i < 15; i++) {
      const r = await postExplain(
        new Request('http://localhost/api/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': `203.0.113.${i + 1}` },
          body: JSON.stringify({ runId: 'r1', findingId: 'f1' }),
        }),
      );
      expect(r.status).toBe(200);
    }
    const blocked = await postExplain(
      new Request('http://localhost/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.99' },
        body: JSON.stringify({ runId: 'r1', findingId: 'f1' }),
      }),
    );
    expect(blocked.status).toBe(429);

    // Sibling prefix escape (e.g. "proj" vs "proj-secret") must be rejected
    const { readCodeExcerpt } = await import('../lib/code-excerpt');
    expect(typeof readCodeExcerpt).toBe('function');

    const projDir = path.join(tmpRoot, 'proj');
    const siblingDir = path.join(tmpRoot, 'proj-secret');
    fs.mkdirSync(projDir, { recursive: true });
    fs.mkdirSync(siblingDir, { recursive: true });
    const secretFile = path.join(siblingDir, 'keys.txt');
    fs.writeFileSync(secretFile, 'TOP_SECRET_VALUE\n', 'utf8');

    expect(readCodeExcerpt(projDir, '../proj-secret/keys.txt', 1)).toBe('');

    // Symlink inside project pointing outside must also be rejected (if OS allows symlinks)
    const linkPath = path.join(projDir, 'escape-link.txt');
    let symlinkCreated = false;
    try {
      fs.symlinkSync(secretFile, linkPath);
      symlinkCreated = true;
    } catch {
      // Windows without Developer Mode may disallow file symlinks
    }
    if (symlinkCreated) {
      expect(readCodeExcerpt(projDir, 'escape-link.txt', 1)).toBe('');
    }
  });
});
