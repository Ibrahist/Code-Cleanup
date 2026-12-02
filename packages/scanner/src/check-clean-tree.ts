import { execCommand } from './exec.js';
import type { CleanTreeResult } from './types.js';

/**
 * Verify that the target directory is a git repository with a clean working tree.
 */
export function checkCleanTree(projectPath: string): CleanTreeResult {
  const insideCheck = execCommand('git', ['rev-parse', '--is-inside-work-tree'], {
    cwd: projectPath,
    timeoutMs: 10_000,
  });

  if (insideCheck.missingBinary) {
    return {
      isGitRepo: false,
      isClean: false,
      currentBranch: null,
      dirtyFiles: [],
      error: 'git binary is not installed or not on PATH',
    };
  }

  if (insideCheck.exitCode !== 0 || insideCheck.stdout.trim() !== 'true') {
    return {
      isGitRepo: false,
      isClean: false,
      currentBranch: null,
      dirtyFiles: [],
      error: 'Directory is not a git repository',
    };
  }

  const branchRes = execCommand('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: projectPath,
    timeoutMs: 10_000,
  });
  const currentBranch = branchRes.exitCode === 0 ? branchRes.stdout.trim() || null : null;

  const statusRes = execCommand('git', ['status', '--porcelain'], {
    cwd: projectPath,
    timeoutMs: 10_000,
  });

  if (statusRes.exitCode !== 0) {
    return {
      isGitRepo: true,
      isClean: false,
      currentBranch,
      dirtyFiles: [],
      error: statusRes.stderr.trim() || 'git status failed',
    };
  }

  const dirtyFiles = statusRes.stdout
    .split(/\r?\n/)
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .map((line) => line.slice(3).trim());

  return {
    isGitRepo: true,
    isClean: dirtyFiles.length === 0,
    currentBranch,
    dirtyFiles,
  };
}

/**
 * Format default cleanup branch name as cleanup/YYYY-MM-DD.
 */
export function formatCleanupBranchName(date: Date = new Date()): string {
  const yyyy = date.getUTCFullYear();
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(date.getUTCDate()).padStart(2, '0');
  return `cleanup/${yyyy}-${mm}-${dd}`;
}

/**
 * Ensure the repository is on a dedicated cleanup/<date> branch before applying edits.
 */
export function ensureCleanupBranch(
  projectPath: string,
  requestedBranch?: string,
): { branch: string; created: boolean; error?: string } {
  const target = requestedBranch?.trim() || formatCleanupBranchName();

  const current = execCommand('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
    cwd: projectPath,
  });
  if (current.exitCode === 0 && current.stdout.trim() === target) {
    return { branch: target, created: false };
  }

  const exists = execCommand('git', ['rev-parse', '--verify', target], {
    cwd: projectPath,
  });
  if (exists.exitCode === 0) {
    const checkout = execCommand('git', ['checkout', target], { cwd: projectPath });
    if (checkout.exitCode !== 0) {
      return {
        branch: target,
        created: false,
        error: checkout.stderr.trim() || `Failed to checkout branch ${target}`,
      };
    }
    return { branch: target, created: false };
  }

  const create = execCommand('git', ['checkout', '-b', target], { cwd: projectPath });
  if (create.exitCode !== 0) {
    return {
      branch: target,
      created: false,
      error: create.stderr.trim() || `Failed to create branch ${target}`,
    };
  }

  return { branch: target, created: true };
}
