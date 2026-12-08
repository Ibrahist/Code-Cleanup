import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { ScanProgressEvent } from '@code-cleanup/scanner';
import { eq, inArray } from 'drizzle-orm';
import { getDb } from './db.js';
import { getEnv } from './env.js';
import { logJson } from './logger.js';
import { runs } from './schema.js';

interface QueuedJob {
  runId: string;
  dryRun: boolean;
  skipBaseline: boolean;
}

function appendFailureToRun(
  runId: string,
  errorMessage: string,
  emitter?: EventEmitter,
): boolean {
  try {
    const db = getDb();
    const existing = db.select().from(runs).where(eq(runs.id, runId)).get();
    if (!existing || existing.status === 'completed' || existing.status === 'failed') {
      return false;
    }

    let logs: ScanProgressEvent[] = [];
    if (existing.logsJson) {
      try {
        const parsed = JSON.parse(existing.logsJson) as unknown;
        if (Array.isArray(parsed)) logs = parsed as ScanProgressEvent[];
      } catch {
        logs = [];
      }
    }

    const errEvent: ScanProgressEvent = {
      stage: 'error',
      message: errorMessage,
      progress: 100,
      timestamp: new Date().toISOString(),
    };
    logs.push(errEvent);

    db.update(runs)
      .set({
        status: 'failed',
        error: errorMessage,
        logsJson: JSON.stringify(logs),
        finishedAt: new Date().toISOString(),
      })
      .where(eq(runs.id, runId))
      .run();

    emitter?.emit(`progress:${runId}`, errEvent);
    return true;
  } catch (err) {
    logJson('error', 'Failed to mark run as failed in database', {
      runId,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

export class ScanQueue {
  private readonly emitter = new EventEmitter();
  private readonly pending: QueuedJob[] = [];
  private readonly activeRunIds = new Set<string>();
  private readonly workerEntryResolver: () => string;

  constructor(workerEntryResolver?: () => string) {
    this.workerEntryResolver = workerEntryResolver ?? (() => this.defaultResolveWorkerEntry());
  }

  enqueue(job: QueuedJob): { queued: boolean; position: number } {
    this.pending.push(job);
    const position = this.pending.length;
    this.drain();
    return { queued: this.activeRunIds.size >= getEnv().MAX_CONCURRENT_SCANS, position };
  }

  getActiveCount(): number {
    return this.activeRunIds.size;
  }

  getPendingCount(): number {
    return this.pending.length;
  }

  isTracked(runId: string): boolean {
    return this.activeRunIds.has(runId) || this.pending.some((j) => j.runId === runId);
  }

  subscribe(runId: string, handler: (ev: ScanProgressEvent) => void): () => void {
    const eventName = `progress:${runId}`;
    this.emitter.on(eventName, handler);
    return () => {
      this.emitter.off(eventName, handler);
    };
  }

  private defaultResolveWorkerEntry(): string {
    const builtWorker = path.resolve(process.cwd(), 'dist', 'worker', 'scan-worker.js');
    if (fs.existsSync(builtWorker)) return builtWorker;
    const altWorker = path.resolve(
      process.cwd(),
      'apps',
      'web',
      'dist',
      'worker',
      'scan-worker.js',
    );
    if (fs.existsSync(altWorker)) return altWorker;
    throw new Error(
      `Compiled scan worker not found at ${builtWorker}. Run "pnpm --filter @code-cleanup/web build:worker".`,
    );
  }

  private drain(): void {
    const maxConcurrent = getEnv().MAX_CONCURRENT_SCANS;
    while (this.activeRunIds.size < maxConcurrent && this.pending.length > 0) {
      const next = this.pending.shift();
      if (!next) break;
      this.startWorker(next);
    }
  }

  private startWorker(job: QueuedJob): void {
    let workerPath: string;
    try {
      workerPath = this.workerEntryResolver();
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      logJson('error', 'Failed to locate scan worker', {
        runId: job.runId,
        error: errMsg,
      });
      appendFailureToRun(job.runId, errMsg, this.emitter);
      this.drain();
      return;
    }

    this.activeRunIds.add(job.runId);
    const args = [
      workerPath,
      job.runId,
      ...(job.dryRun ? ['--dry-run'] : []),
      ...(job.skipBaseline ? ['--skip-baseline'] : []),
    ];

    let child;
    try {
      child = spawn(process.execPath, args, {
        cwd: process.cwd(),
        env: process.env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.activeRunIds.delete(job.runId);
      const errMsg = `Failed to spawn scan worker: ${err instanceof Error ? err.message : String(err)}`;
      logJson('error', errMsg, { runId: job.runId });
      appendFailureToRun(job.runId, errMsg, this.emitter);
      this.drain();
      return;
    }

    let buffer = '';
    let stderrTail = '';
    let finalized = false;

    const finalize = (code: number | null, signal: NodeJS.Signals | null, spawnErr?: Error) => {
      if (finalized) return;
      finalized = true;
      this.activeRunIds.delete(job.runId);

      if (spawnErr) {
        const msg = `Scan worker process error: ${spawnErr.message}`;
        logJson('error', msg, { runId: job.runId });
        appendFailureToRun(job.runId, msg, this.emitter);
      } else if (code !== 0 || signal) {
        const detail = stderrTail.trim().slice(0, 400);
        const msg = `Scan worker crashed (${signal ? `signal ${signal}` : `exit ${code}`})${detail ? `: ${detail}` : ''}`;
        logJson('error', 'Scan worker exited abnormally', {
          runId: job.runId,
          exitCode: code,
          signal,
        });
        appendFailureToRun(job.runId, msg, this.emitter);
      } else {
        logJson('info', 'Scan worker exited', { runId: job.runId, exitCode: code });
        // Guard against a worker exiting 0 without marking the run completed/failed
        appendFailureToRun(
          job.runId,
          'Scan worker exited without completing the run',
          this.emitter,
        );
      }

      this.drain();
    };

    child.stdout.on('data', (chunk: Buffer) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line) as { type?: string; event?: ScanProgressEvent };
          if (msg.type === 'progress' && msg.event) {
            this.emitter.emit(`progress:${job.runId}`, msg.event);
          }
        } catch {
          // ignore non-progress stdout lines
        }
      }
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderrTail = `${stderrTail}${text}`.slice(-2000);
      logJson('warn', 'Scan worker stderr', {
        runId: job.runId,
        output: text.trim(),
      });
    });

    child.on('error', (err) => finalize(null, null, err));
    child.on('close', (code, signal) => finalize(code, signal));
  }
}

const globalForQueue = globalThis as unknown as { __codeCleanupQueue?: ScanQueue };
export const scanQueue = globalForQueue.__codeCleanupQueue ?? new ScanQueue();
globalForQueue.__codeCleanupQueue = scanQueue;

/**
 * Mark any queued or running scans left behind by a previous process crash/restart as failed.
 */
export function recoverOrphanedRuns(): number {
  const db = getDb();
  const stale = db
    .select({ id: runs.id })
    .from(runs)
    .where(inArray(runs.status, ['queued', 'running']))
    .all();

  let count = 0;
  for (const row of stale) {
    if (scanQueue.isTracked(row.id)) continue;
    if (appendFailureToRun(row.id, 'Scan interrupted by server restart or worker loss')) {
      count++;
    }
  }
  if (count > 0) {
    logJson('warn', 'Marked orphaned scan runs as failed after restart', { count });
  }
  return count;
}
