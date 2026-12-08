import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { GET as getHealth } from '../app/api/health/route';
import { POST as postProject, GET as getProjects } from '../app/api/projects/route';
import { POST as postExplain } from '../app/api/explain/route';
import { GET as getSettings, PUT as putSettings } from '../app/api/settings/route';
import { resetDbForTests } from '../lib/db';
import { getEnv, resetEnvCache } from '../lib/env';
import { resetRateLimitsForTests } from '../lib/rate-limit';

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
});
