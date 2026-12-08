import path from 'node:path';

const globalForLocks = globalThis as unknown as { __codeCleanupProjectLocks?: Set<string> };

function getLockSet(): Set<string> {
  if (!globalForLocks.__codeCleanupProjectLocks) {
    globalForLocks.__codeCleanupProjectLocks = new Set<string>();
  }
  return globalForLocks.__codeCleanupProjectLocks;
}

function normalizeLockKey(projectPath: string): string {
  const resolved = path.resolve(projectPath);
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

/**
 * Attempt to acquire an exclusive in-process lock for applying fixes to a project.
 * Returns a release callback on success, or null if another apply is already running.
 */
export function tryAcquireProjectLock(projectPath: string): (() => void) | null {
  const locks = getLockSet();
  const key = normalizeLockKey(projectPath);
  if (locks.has(key)) {
    return null;
  }
  locks.add(key);
  let released = false;
  return () => {
    if (!released) {
      released = true;
      locks.delete(key);
    }
  };
}

export function resetProjectLocksForTests(): void {
  getLockSet().clear();
}
