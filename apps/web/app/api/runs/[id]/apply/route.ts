import {
  applySafeFixes,
  type BaselineResult,
  type Bucket,
  type CleanupConfig,
  type Finding,
  type FindingStatus,
  type Severity,
  type ToolName,
} from '@code-cleanup/scanner';
import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { logJson } from '@/lib/logger';
import { validateRequestSecurity } from '@/lib/request-security';
import { findings, projects, runs, settings } from '@/lib/schema';
import { applyFixesSchema, cleanupConfigSchema } from '@/lib/zod-schemas';

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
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
    return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
  }

  const parsed = applyFixesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const run = db.select().from(runs).where(eq(runs.id, id)).get();
  if (!run) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 });
  }

  const project = db.select().from(projects).where(eq(projects.id, run.projectId)).get();
  if (!project) {
    return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  }

  const dbFindings = db.select().from(findings).where(eq(findings.runId, id)).all();

  const scannerFindings: Finding[] = dbFindings.map((f) => ({
    id: f.id,
    tool: f.tool as ToolName,
    category: f.category,
    file: f.file,
    line: f.line,
    rule: f.rule,
    message: f.message,
    severity: f.severity as Severity,
    bucket: f.bucket as Bucket,
    autoFixable: f.autoFixable,
    status: f.status as FindingStatus,
    diff: f.diff ?? undefined,
    reason: f.reason ?? undefined,
    dynamicUsageDetected: f.dynamicUsageDetected,
  }));

  const storedBaseline = run.baselineJson
    ? (JSON.parse(run.baselineJson) as BaselineResult)
    : undefined;
  const baseline =
    storedBaseline &&
    !storedBaseline.skipped &&
    (storedBaseline.ranTests || storedBaseline.ranBuild)
      ? storedBaseline
      : undefined;

  const settingsRow =
    db.select().from(settings).where(eq(settings.projectId, project.id)).get() ??
    db.select().from(settings).where(eq(settings.id, 'global')).get();
  let configOverrides: Partial<CleanupConfig> | undefined;
  if (settingsRow) {
    try {
      const parsedCfg = cleanupConfigSchema.safeParse(JSON.parse(settingsRow.configJson));
      if (parsedCfg.success) {
        configOverrides = parsedCfg.data;
      }
    } catch {
      // ignore malformed stored settings JSON
    }
  }

  const env = getEnv();
  const result = applySafeFixes({
    projectPath: project.path,
    allowedRoot: project.gitUrl ? undefined : env.resolvedAllowedRoot,
    findings: scannerFindings,
    approvedIds: parsed.data.findingIds,
    branchName: parsed.data.branchName,
    baseline,
    configOverrides,
    allowUnverified: parsed.data.allowUnverified,
  });

  if (result.error) {
    return NextResponse.json({ error: result.error, result }, { status: 409 });
  }

  for (const appliedId of result.appliedIds) {
    db.update(findings).set({ status: 'applied' }).where(eq(findings.id, appliedId)).run();
  }
  for (const revertedId of result.revertedIds) {
    db.update(findings).set({ status: 'reverted' }).where(eq(findings.id, revertedId)).run();
  }

  db.update(runs)
    .set({
      branch: result.branch,
      finalJson: result.final ? JSON.stringify(result.final) : null,
    })
    .where(eq(runs.id, id))
    .run();

  logJson('info', 'Applied fixes for run', {
    runId: id,
    branch: result.branch,
    applied: result.appliedIds.length,
    reverted: result.revertedIds.length,
    skipped: result.skippedIds.length,
  });

  return NextResponse.json({ result });
}
