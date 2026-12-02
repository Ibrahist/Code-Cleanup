import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';
import type { ScanProgressEvent } from '@code-cleanup/scanner';
import { getEnv } from './env.js';
import { logJson } from './logger.js';

interface QueuedJob {
  runId: string;
  dryRun: boolean;
  skipBaseline: boolean;
}

class ScanQueue {
  private readonly emitter = new EventEmitter();
  private readonly pending: QueuedJob[] = [];
  private activeCount = 0;

  enqueue(job: QueuedJob): { queued: boolean; position: number } {
    this.pending.push(job);
    const position = this.pending.length;
    this.drain();
    return { queued: this.activeCount >= getEnv().MAX_CONCURRENT_SCANS, position };
  }

  getActiveCount(): number {
    return this.activeCount;
  }

  getPendingCount(): number {
    return this.pending.length;
  }

  subscribe(runId: string, handler: (ev: ScanProgressEvent) => void): () => void {
    const eventName = `progress:${runId}`;
    this.emitter.on(eventName, handler);
    return () => {
      this.emitter.off(eventName, handler);
    };
  }

  private resolveWorkerEntry(): string {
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
    while (this.activeCount < maxConcurrent && this.pending.length > 0) {
      const next = this.pending.shift();
      if (!next) break;
      this.startWorker(next);
    }
  }

  private startWorker(job: QueuedJob): void {
    let workerPath: string;
    try {
      workerPath = this.resolveWorkerEntry();
    } catch (err) {
      logJson('error', 'Failed to locate scan worker', {
        runId: job.runId,
        error: err instanceof Error ? err.message : String(err),
      });
      return;
    }

    this.activeCount += 1;
    const args = [
      workerPath,
      job.runId,
      ...(job.dryRun ? ['--dry-run'] : []),
      ...(job.skipBaseline ? ['--skip-baseline'] : []),
    ];

    const child = spawn(process.execPath, args, {
      cwd: process.cwd(),
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    let buffer = '';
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
      logJson('warn', 'Scan worker stderr', {
        runId: job.runId,
        output: chunk.toString('utf8').trim(),
      });
    });

    child.on('close', (code) => {
      this.activeCount = Math.max(0, this.activeCount - 1);
      logJson('info', 'Scan worker exited', { runId: job.runId, exitCode: code });
      this.drain();
    });
  }
}

const globalForQueue = globalThis as unknown as { __codeCleanupQueue?: ScanQueue };
export const scanQueue = globalForQueue.__codeCleanupQueue ?? new ScanQueue();
globalForQueue.__codeCleanupQueue = scanQueue;
