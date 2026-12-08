import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_CONFIG, loadCleanupConfig, resolveSafeProjectPath } from '@code-cleanup/scanner';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { validateRequestSecurity } from '@/lib/request-security';
import { projects, settings } from '@/lib/schema';
import { updateSettingsSchema } from '@/lib/zod-schemas';

export async function GET(req: Request) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const url = new URL(req.url);
  const projectId = url.searchParams.get('projectId');
  const db = getDb();

  if (projectId) {
    const project = db.select().from(projects).where(eq(projects.id, projectId)).get();
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }
    const row = db.select().from(settings).where(eq(settings.projectId, projectId)).get();
    const config = row ? JSON.parse(row.configJson) : loadCleanupConfig(project.path);
    return NextResponse.json({ projectId, config });
  }

  const globalRow = db.select().from(settings).where(eq(settings.id, 'global')).get();
  const config = globalRow ? JSON.parse(globalRow.configJson) : DEFAULT_CONFIG;
  return NextResponse.json({ projectId: null, config });
}

export async function PUT(req: Request) {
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

  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const env = getEnv();
  const configJson = JSON.stringify(parsed.data.config, null, 2);

  if (parsed.data.projectId) {
    const project = db.select().from(projects).where(eq(projects.id, parsed.data.projectId)).get();
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    }

    const existing = db.select().from(settings).where(eq(settings.projectId, project.id)).get();
    if (existing) {
      db.update(settings).set({ configJson }).where(eq(settings.id, existing.id)).run();
    } else {
      db.insert(settings).values({ id: project.id, projectId: project.id, configJson }).run();
    }

    // Also persist .cleanup.json into the project directory if path is within allowed root
    const safePath = resolveSafeProjectPath(
      project.path,
      project.gitUrl ? undefined : env.resolvedAllowedRoot,
    );
    fs.writeFileSync(path.join(safePath, '.cleanup.json'), configJson + '\n', 'utf8');

    return NextResponse.json({ ok: true, projectId: project.id, config: parsed.data.config });
  }

  const globalExisting = db.select().from(settings).where(eq(settings.id, 'global')).get();
  if (globalExisting) {
    db.update(settings).set({ configJson }).where(eq(settings.id, 'global')).run();
  } else {
    db.insert(settings).values({ id: 'global', projectId: null, configJson }).run();
  }

  return NextResponse.json({ ok: true, projectId: null, config: parsed.data.config });
}
