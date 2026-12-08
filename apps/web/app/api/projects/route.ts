import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execCommand, resolveSafeProjectPath } from '@code-cleanup/scanner';
import { desc } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { validateRequestSecurity } from '@/lib/request-security';
import { projects } from '@/lib/schema';
import { createProjectSchema } from '@/lib/zod-schemas';

export async function GET(req: Request) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const db = getDb();
  const rows = db.select().from(projects).orderBy(desc(projects.createdAt)).all();
  return NextResponse.json({ projects: rows });
}

export async function POST(req: Request) {
  const rejected = validateRequestSecurity(req, { requireJsonBody: true });
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = createProjectSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const env = getEnv();
  const id = crypto.randomUUID();
  let finalPath: string;

  if (parsed.data.gitUrl) {
    const cloneRoot = path.join(os.tmpdir(), 'code-cleanup-clones');
    fs.mkdirSync(cloneRoot, { recursive: true });
    const dest = path.join(cloneRoot, id);
    const cloneRes = execCommand('git', ['clone', '--depth', '1', '--', parsed.data.gitUrl, dest], {
      cwd: cloneRoot,
      timeoutMs: 60_000,
    });
    if (cloneRes.exitCode !== 0) {
      return NextResponse.json(
        { error: `Failed to clone repository: ${cloneRes.stderr.trim() || 'git clone failed'}` },
        { status: 400 },
      );
    }
    finalPath = fs.realpathSync(dest);
  } else {
    try {
      finalPath = resolveSafeProjectPath(parsed.data.path ?? '', env.resolvedAllowedRoot);
    } catch (err) {
      return NextResponse.json(
        { error: err instanceof Error ? err.message : 'Invalid project path' },
        { status: 400 },
      );
    }
  }

  const record = {
    id,
    name: parsed.data.name,
    path: finalPath,
    gitUrl: parsed.data.gitUrl ?? null,
    createdAt: new Date().toISOString(),
  };

  const db = getDb();
  db.insert(projects).values(record).run();

  return NextResponse.json({ project: record }, { status: 201 });
}
