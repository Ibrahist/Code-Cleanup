import { spawnSync } from 'node:child_process';
import {
  resolveSafeProjectPath,
  runScan,
  type ScanProgressEvent,
  type ScanResult,
} from '@code-cleanup/scanner';
import { eq } from 'drizzle-orm';
import { getDb } from '../lib/db.js';
import { getEnv } from '../lib/env.js';
import { logJson } from '../lib/logger.js';
import { findings, projects, runs, settings } from '../lib/schema.js';
import { cleanupConfigSchema, scannerOutputSchema } from '../lib/zod-schemas.js';

function appendRunLog(runId: string, logs: ScanProgressEvent[], event: ScanProgressEvent): void {
  logs.push(event);
  const db = getDb();
  db.update(runs)
    .set({ logsJson: JSON.stringify(logs) })
    .where(eq(runs.id, runId))
    .run();
  process.stdout.write(`${JSON.stringify({ type: 'progress', runId, event })}\n`);
}

function runDockerSandboxScan(
  projectPath: string,
  image: string,
  dryRun: boolean,
  skipBaseline: boolean,
): ScanResult {
  const args = [
    'run',
    '--rm',
    '--network',
    'none',
    '--memory',
    '1g',
    '--cpus',
    '1',
    '--read-only',
    '--tmpfs',
    '/tmp:rw,noexec,nosuid,size=256m',
    '-v',
    `${projectPath}:/workspace:ro`,
    image,
    'node',
    '/app/skill/code-cleanup/scripts/run-scan.mjs',
    '--project',
    '/workspace',
    '--json',
    ...(dryRun ? ['--dry-run'] : []),
    ...(skipBaseline ? ['--skip-baseline'] : []),
  ];

  const res = spawnSync('docker', args, {
    encoding: 'utf8',
    timeout: 240_000,
    maxBuffer: 25 * 1024 * 1024,
  });

  if (res.status !== 0) {
    throw new Error(
      `Docker sandbox scan failed (exit ${res.status}): ${res.stderr?.trim() || res.stdout?.trim()}`,
    );
  }
  const parsed = JSON.parse(res.stdout) as { scan: ScanResult };
  return parsed.scan;
}

async function main(): Promise<void> {
  const runId = process.argv[2];
  const dryRun = process.argv.includes('--dry-run');
  const skipBaseline = process.argv.includes('--skip-baseline');

  if (!runId) {
    console.error('Usage: scan-worker.js <runId>');
    process.exit(1);
  }

  const env = getEnv();
  const db = getDb();
  const logs: ScanProgressEvent[] = [];

  const runRow = db.select().from(runs).where(eq(runs.id, runId)).get();
  if (!runRow) {
    logJson('error', 'Run not found in worker', { runId });
    process.exit(1);
  }

  const projectRow = db.select().from(projects).where(eq(projects.id, runRow.projectId)).get();
  if (!projectRow) {
    db.update(runs)
      .set({
        status: 'failed',
        error: 'Project record not found',
        finishedAt: new Date().toISOString(),
      })
      .where(eq(runs.id, runId))
      .run();
    process.exit(1);
  }

  db.update(runs).set({ status: 'running' }).where(eq(runs.id, runId)).run();

  logJson('info', 'Worker started scan', { runId, projectId: projectRow.id });

  try {
    const allowedRoot = projectRow.gitUrl ? undefined : env.resolvedAllowedRoot;
    const safeProjectPath = resolveSafeProjectPath(projectRow.path, allowedRoot);

    const settingsRow =
      db.select().from(settings).where(eq(settings.projectId, projectRow.id)).get() ??
      db.select().from(settings).where(eq(settings.id, 'global')).get();

    let configOverrides: Record<string, unknown> | undefined;
    if (settingsRow) {
      const parsedCfg = cleanupConfigSchema.safeParse(JSON.parse(settingsRow.configJson));
      if (parsedCfg.success) {
        configOverrides = parsedCfg.data;
      }
    }

    let result: ScanResult;
    if (env.SCAN_SANDBOX_MODE === 'docker') {
      appendRunLog(runId, logs, {
        stage: 'init',
        message: `Running scan inside Docker sandbox (${env.SCAN_SANDBOX_IMAGE}, --network none)`,
        progress: 10,
        timestamp: new Date().toISOString(),
      });
      result = runDockerSandboxScan(safeProjectPath, env.SCAN_SANDBOX_IMAGE, dryRun, skipBaseline);
      appendRunLog(runId, logs, {
        stage: 'done',
        message: `Sandbox scan finished (health score ${result.health.score}/100)`,
        progress: 100,
        timestamp: new Date().toISOString(),
      });
    } else {
      const isRemoteGitProject = Boolean(projectRow.gitUrl);
      const effectiveRunBaseline = isRemoteGitProject ? false : !skipBaseline;
      const allowLocalBinaries = !isRemoteGitProject;

      if (isRemoteGitProject) {
        appendRunLog(runId, logs, {
          stage: 'init',
          message:
            'Warning: Scanning a remote Git-URL repository outside Docker sandbox (SCAN_SANDBOX_MODE!=docker). Baseline test/build scripts and repository-local binaries are disabled for safety; enable SCAN_SANDBOX_MODE=docker for full isolated scans.',
          progress: 8,
          timestamp: new Date().toISOString(),
        });
      }

      result = await runScan({
        projectPath: safeProjectPath,
        allowedRoot,
        dryRun,
        runBaseline: effectiveRunBaseline,
        allowLocalBinaries,
        configOverrides,
        onProgress: (ev) => appendRunLog(runId, logs, ev),
      });
    }

    // Validate scanner output with Zod before persisting
    const validated = scannerOutputSchema.parse(result);

    db.transaction((tx) => {
      tx.delete(findings).where(eq(findings.runId, runId)).run();
      for (const f of result.findings) {
        tx.insert(findings)
          .values({
            id: `${runId}:${f.id}`,
            runId,
            tool: f.tool,
            category: f.category,
            file: f.file,
            line: f.line,
            rule: f.rule,
            message: f.message,
            severity: f.severity,
            bucket: f.bucket,
            autoFixable: f.autoFixable,
            status: f.status,
            diff: f.diff ?? null,
            reason: f.reason ?? null,
            dynamicUsageDetected: Boolean(f.dynamicUsageDetected),
          })
          .run();
      }

      tx.update(runs)
        .set({
          status: 'completed',
          branch: result.cleanTree.currentBranch,
          baselineJson: JSON.stringify(result.baseline),
          healthScore: validated.health.score,
          healthBreakdownJson: JSON.stringify(validated.health),
          toolSummariesJson: JSON.stringify(result.toolSummaries),
          reportMarkdown: validated.reportMarkdown,
          logsJson: JSON.stringify(logs),
          finishedAt: new Date().toISOString(),
        })
        .where(eq(runs.id, runId))
        .run();
    });

    logJson('info', 'Worker completed scan', {
      runId,
      healthScore: validated.health.score,
      findingsCount: validated.findings.length,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const errEvent: ScanProgressEvent = {
      stage: 'error',
      message: errMsg,
      progress: 100,
      timestamp: new Date().toISOString(),
    };
    appendRunLog(runId, logs, errEvent);
    db.update(runs)
      .set({
        status: 'failed',
        error: errMsg,
        logsJson: JSON.stringify(logs),
        finishedAt: new Date().toISOString(),
      })
      .where(eq(runs.id, runId))
      .run();
    logJson('error', 'Worker scan failed', { runId, error: errMsg });
    process.exitCode = 1;
  }
}

void main();
