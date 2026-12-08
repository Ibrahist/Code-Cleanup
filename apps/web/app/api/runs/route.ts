import crypto from 'node:crypto';
import { desc, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { logJson } from '@/lib/logger';
import { scanQueue } from '@/lib/queue';
import { validateRequestSecurity } from '@/lib/request-security';
import { projects, runs } from '@/lib/schema';
import { startRunSchema } from '@/lib/zod-schemas';

export async function GET(req: Request) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const db = getDb();
  const url = new URL(req.url);
  const projectId = url.searchParams.get('projectId');

  const runRows = projectId
    ? db
        .select()
        .from(runs)
        .where(eq(runs.projectId, projectId))
        .orderBy(desc(runs.startedAt))
        .all()
    : db.select().from(runs).orderBy(desc(runs.startedAt)).all();

  const projectRows = db.select().from(projects).all();
  const projectMap = new Map(projectRows.map((p) => [p.id, p]));

  const enriched = runRows.map((r) => ({
    ...r,
    projectName: projectMap.get(r.projectId)?.name ?? 'Unknown',
    projectPath: projectMap.get(r.projectId)?.path ?? '',
  }));

  return NextResponse.json({ runs: enriched });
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

  const parsed = startRunSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const project = db.select().from(projects).where(eq(projects.id, parsed.data.projectId)).get();
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  const runId = crypto.randomUUID();
  const record = {
    id: runId,
    projectId: project.id,
    status: 'queued',
    branch: null,
    baselineJson: null,
    finalJson: null,
    healthScore: 100,
    healthBreakdownJson: null,
    toolSummariesJson: null,
    reportMarkdown: null,
    logsJson: JSON.stringify([
      {
        stage: 'init',
        message: 'Scan queued',
        progress: 0,
        timestamp: new Date().toISOString(),
      },
    ]),
    error: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  };

  db.insert(runs).values(record).run();

  const queueInfo = scanQueue.enqueue({
    runId,
    dryRun: parsed.data.dryRun,
    skipBaseline: !parsed.data.runBaseline,
  });

  logJson('info', 'Enqueued scan run', {
    runId,
    projectId: project.id,
    queued: queueInfo.queued,
    position: queueInfo.position,
  });

  return NextResponse.json({ run: record, queue: queueInfo }, { status: 201 });
}
