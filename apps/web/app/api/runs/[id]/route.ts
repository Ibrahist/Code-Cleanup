import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { validateRequestSecurity } from '@/lib/request-security';
import { findings, projects, runs } from '@/lib/schema';
import { updateFindingStatusSchema } from '@/lib/zod-schemas';

function safeJsonParse<T>(raw: string | null): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  const db = getDb();

  const run = db.select().from(runs).where(eq(runs.id, id)).get();
  if (!run) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 });
  }

  const project = db.select().from(projects).where(eq(projects.id, run.projectId)).get();

  const findingRows = db.select().from(findings).where(eq(findings.runId, id)).all();

  return NextResponse.json({
    run: {
      ...run,
      baseline: safeJsonParse(run.baselineJson),
      final: safeJsonParse(run.finalJson),
      healthBreakdown: safeJsonParse(run.healthBreakdownJson),
      toolSummaries: safeJsonParse(run.toolSummariesJson) ?? [],
      logs: safeJsonParse(run.logsJson) ?? [],
    },
    project,
    findings: findingRows,
  });
}

export async function PATCH(req: Request, context: { params: Promise<{ id: string }> }) {
  const rejected = validateRequestSecurity(req, { requireJsonBody: true });
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = updateFindingStatusSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const updated = db
    .update(findings)
    .set({ status: parsed.data.status })
    .where(and(eq(findings.id, parsed.data.findingId), eq(findings.runId, id)))
    .run();

  if (updated.changes === 0) {
    return NextResponse.json({ error: 'Finding not found' }, { status: 404 });
  }

  return NextResponse.json({ ok: true });
}
