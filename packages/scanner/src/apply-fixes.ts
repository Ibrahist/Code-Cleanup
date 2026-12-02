import fs from 'node:fs';
import path from 'node:path';
import { checkCleanTree, ensureCleanupBranch } from './check-clean-tree.js';
import {
  isProtectedFile,
  loadCleanupConfig,
  loadGitignorePatterns,
  resolveSafeProjectPath,
} from './config.js';
import { detectStack } from './detect-stack.js';
import { checkBinaryInstalled, execCommand, resolveJsToolCommand } from './exec.js';
import { runBaselineChecks } from './run-scan.js';
import type { ApplyCommitRecord, ApplyFixesOptions, ApplyResult, Finding } from './types.js';

/**
 * Apply a single unified diff to file text in memory. Returns null if hunks do not match cleanly.
 */
export function applyUnifiedDiffText(original: string, diffText: string): string | null {
  const lines = original.split(/\r?\n/);
  const diffLines = diffText.split(/\r?\n/);
  const hunkHeaderRe = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;

  const result: string[] = [];
  let srcIdx = 0;
  let i = 0;

  while (i < diffLines.length) {
    const line = diffLines[i] ?? '';
    const match = hunkHeaderRe.exec(line);
    if (!match) {
      i++;
      continue;
    }

    const hunkStartOld = Math.max(0, Number.parseInt(match[1] ?? '1', 10) - 1);
    while (srcIdx < hunkStartOld && srcIdx < lines.length) {
      result.push(lines[srcIdx]!);
      srcIdx++;
    }

    i++;
    while (i < diffLines.length) {
      const hLine = diffLines[i] ?? '';
      if (hLine.startsWith('@@') || hLine.startsWith('--- ') || hLine.startsWith('+++ ')) {
        break;
      }
      if (hLine.startsWith(' ')) {
        const expected = hLine.slice(1);
        if (lines[srcIdx] !== expected) {
          return null;
        }
        result.push(lines[srcIdx]!);
        srcIdx++;
      } else if (hLine.startsWith('-')) {
        const expected = hLine.slice(1);
        if (lines[srcIdx] !== expected) {
          return null;
        }
        srcIdx++;
      } else if (hLine.startsWith('+')) {
        result.push(hLine.slice(1));
      }
      i++;
    }
  }

  while (srcIdx < lines.length) {
    result.push(lines[srcIdx]!);
    srcIdx++;
  }

  const lineEnding = original.includes('\r\n') ? '\r\n' : '\n';
  return result.join(lineEnding);
}

function getModifiedFilesFromGit(projectPath: string): string[] {
  const status = execCommand('git', ['status', '--porcelain'], { cwd: projectPath });
  if (status.exitCode !== 0) return [];
  return status.stdout
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.length > 0)
    .map((l) => l.slice(3).trim().replace(/^"|"$/g, ''));
}

function runToolFixesForGroup(
  projectPath: string,
  category: string,
  groupFindings: Finding[],
  files: string[],
): { ok: boolean; message?: string } {
  const tools = new Set(groupFindings.map((f) => f.tool));

  if (tools.has('prettier') && checkBinaryInstalled(projectPath, 'prettier').installed) {
    const prettierFiles = groupFindings.filter((f) => f.tool === 'prettier').map((f) => f.file);
    const inv = resolveJsToolCommand(projectPath, 'prettier', ['--write', ...prettierFiles]);
    const res = execCommand(inv.command, inv.args, { cwd: projectPath });
    if (res.missingBinary) {
      return { ok: false, message: 'prettier binary not found' };
    }
    if (res.exitCode !== 0) {
      return { ok: false, message: res.stderr.trim() || 'prettier --write failed' };
    }
  }

  if (tools.has('eslint') && checkBinaryInstalled(projectPath, 'eslint').installed) {
    const eslintFiles = Array.from(
      new Set(groupFindings.filter((f) => f.tool === 'eslint').map((f) => f.file)),
    );
    const inv = resolveJsToolCommand(projectPath, 'eslint', ['--fix', ...eslintFiles]);
    const res = execCommand(inv.command, inv.args, { cwd: projectPath });
    if (res.missingBinary) {
      return { ok: false, message: 'eslint binary not found' };
    }
    // ESLint returns exit code 1 when unfixable lint errors remain alongside applied fixes
    if (res.exitCode !== 0 && res.exitCode !== 1) {
      return { ok: false, message: res.stderr.trim() || 'eslint --fix failed' };
    }
  }

  if (tools.has('gofmt') && checkBinaryInstalled(projectPath, 'gofmt', ['-h']).installed) {
    const goFiles = groupFindings.filter((f) => f.tool === 'gofmt').map((f) => f.file);
    const res = execCommand('gofmt', ['-w', ...goFiles], { cwd: projectPath });
    if (res.exitCode !== 0) return { ok: false, message: res.stderr.trim() };
  }

  if (tools.has('ruff') && checkBinaryInstalled(projectPath, 'ruff').installed) {
    const ruffFiles = Array.from(
      new Set(groupFindings.filter((f) => f.tool === 'ruff').map((f) => f.file)),
    );
    const res = execCommand('ruff', ['check', '--fix', ...ruffFiles], { cwd: projectPath });
    if (res.exitCode !== 0 && res.exitCode !== 1) {
      return { ok: false, message: res.stderr.trim() };
    }
  }

  // Fallback for approved findings with explicit diffs if no files changed yet
  if (getModifiedFilesFromGit(projectPath).length === 0) {
    for (const f of groupFindings) {
      if (!f.diff) continue;
      if (!files.includes(f.file)) continue;
      const abs = path.resolve(projectPath, f.file);
      if (!fs.existsSync(abs)) continue;
      const original = fs.readFileSync(abs, 'utf8');
      const patched = applyUnifiedDiffText(original, f.diff);
      if (patched !== null && patched !== original) {
        fs.writeFileSync(abs, patched, 'utf8');
      }
    }
  }

  return { ok: true, message: `Applied ${category} fixes` };
}

/**
 * Safely apply approved fixes one category per commit on a dedicated cleanup/<date> branch.
 * Refuses to run on a dirty tree, refuses commits exceeding maxFilesPerCommit,
 * and reverts any commit that breaks tests or build.
 */
export function applySafeFixes(options: ApplyFixesOptions): ApplyResult {
  const safePath = resolveSafeProjectPath(options.projectPath, options.allowedRoot);
  const config = loadCleanupConfig(safePath, options.configOverrides);
  const gitignorePatterns = loadGitignorePatterns(safePath);

  const cleanCheck = checkCleanTree(safePath);
  if (!cleanCheck.isGitRepo) {
    return {
      branch: cleanCheck.currentBranch ?? 'unknown',
      commits: [],
      appliedIds: [],
      revertedIds: [],
      skippedIds: options.approvedIds,
      baseline: options.baseline ?? null,
      final: null,
      error: cleanCheck.error ?? 'Target project is not a git repository',
    };
  }
  if (!cleanCheck.isClean) {
    return {
      branch: cleanCheck.currentBranch ?? 'unknown',
      commits: [],
      appliedIds: [],
      revertedIds: [],
      skippedIds: options.approvedIds,
      baseline: options.baseline ?? null,
      final: null,
      error: `Refusing to apply fixes on a dirty git tree (${cleanCheck.dirtyFiles.length} uncommitted changes)`,
    };
  }

  const approvedSet = new Set(options.approvedIds);
  const selected = options.findings.filter((f) => approvedSet.has(f.id));
  const eligible: Finding[] = [];
  const skippedIds: string[] = [];

  for (const f of selected) {
    if (
      f.bucket === 'REPORT_ONLY' ||
      !f.autoFixable ||
      isProtectedFile(f.file, config.ignorePaths, gitignorePatterns)
    ) {
      skippedIds.push(f.id);
      continue;
    }
    eligible.push(f);
  }

  if (options.dryRun) {
    return {
      branch: cleanCheck.currentBranch ?? 'HEAD',
      commits: [],
      appliedIds: [],
      revertedIds: [],
      skippedIds: [...skippedIds, ...eligible.map((e) => e.id)],
      baseline: options.baseline ?? null,
      final: null,
    };
  }

  const branchRes = ensureCleanupBranch(safePath, options.branchName);
  if (branchRes.error) {
    return {
      branch: cleanCheck.currentBranch ?? 'unknown',
      commits: [],
      appliedIds: [],
      revertedIds: [],
      skippedIds: options.approvedIds,
      baseline: options.baseline ?? null,
      final: null,
      error: branchRes.error,
    };
  }

  const stack = detectStack(safePath);
  const baseline = options.baseline ?? runBaselineChecks(safePath, stack);

  // Group findings by category so each category gets one dedicated small commit
  const byCategory = new Map<string, Finding[]>();
  for (const f of eligible) {
    const group = byCategory.get(f.category) ?? [];
    group.push(f);
    byCategory.set(f.category, group);
  }

  const commits: ApplyCommitRecord[] = [];
  const appliedIds: string[] = [];
  const revertedIds: string[] = [];

  for (const [category, groupFindings] of byCategory.entries()) {
    const uniqueFiles = Array.from(new Set(groupFindings.map((f) => f.file)));
    const groupIds = groupFindings.map((f) => f.id);

    if (uniqueFiles.length > config.maxFilesPerCommit) {
      skippedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: null,
        files: uniqueFiles,
        findingIds: groupIds,
        status: 'skipped',
        testPassed: true,
        message: `Skipped category "${category}": touches ${uniqueFiles.length} files (limit ${config.maxFilesPerCommit})`,
      });
      continue;
    }

    const runRes = runToolFixesForGroup(safePath, category, groupFindings, uniqueFiles);
    if (!runRes.ok) {
      execCommand('git', ['checkout', '--', '.'], { cwd: safePath });
      skippedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: null,
        files: uniqueFiles,
        findingIds: groupIds,
        status: 'skipped',
        testPassed: true,
        message: runRes.message ?? `Failed to run tool for ${category}`,
      });
      continue;
    }

    const modified = getModifiedFilesFromGit(safePath).filter(
      (file) => !isProtectedFile(file, config.ignorePaths, gitignorePatterns),
    );

    if (modified.length === 0) {
      skippedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: null,
        files: [],
        findingIds: groupIds,
        status: 'skipped',
        testPassed: true,
        message: `No file changes produced for ${category}`,
      });
      continue;
    }

    if (modified.length > config.maxFilesPerCommit) {
      execCommand('git', ['checkout', '--', '.'], { cwd: safePath });
      skippedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: null,
        files: modified,
        findingIds: groupIds,
        status: 'skipped',
        testPassed: true,
        message: `Reverted working changes: ${modified.length} files modified exceeds maxFilesPerCommit (${config.maxFilesPerCommit})`,
      });
      continue;
    }

    execCommand('git', ['add', '--', ...modified], { cwd: safePath });
    const commitMsg = `chore(cleanup): apply ${category} fixes`;
    const commitRes = execCommand('git', ['commit', '-m', commitMsg], {
      cwd: safePath,
    });

    if (commitRes.exitCode !== 0) {
      execCommand('git', ['reset', '--hard', 'HEAD'], { cwd: safePath });
      skippedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: null,
        files: modified,
        findingIds: groupIds,
        status: 'skipped',
        testPassed: true,
        message: commitRes.stderr.trim() || 'git commit failed',
      });
      continue;
    }

    const shaRes = execCommand('git', ['rev-parse', '--short', 'HEAD'], { cwd: safePath });
    const sha = shaRes.exitCode === 0 ? shaRes.stdout.trim() : null;

    // Re-run tests/build after commit if baseline was green
    let verificationPassed = true;
    if (baseline.ranTests && baseline.testsPassed) {
      const checkAfter = runBaselineChecks(safePath, stack);
      const buildFailed = baseline.ranBuild && baseline.buildPassed && !checkAfter.buildPassed;
      if (!checkAfter.testsPassed || buildFailed) {
        verificationPassed = false;
      }
    }

    if (!verificationPassed) {
      execCommand('git', ['reset', '--hard', 'HEAD~1'], { cwd: safePath });
      revertedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: sha,
        files: modified,
        findingIds: groupIds,
        status: 'reverted',
        testPassed: false,
        message: `Reverted commit ${sha ?? ''} because post-fix verification failed`,
      });
    } else {
      appliedIds.push(...groupIds);
      commits.push({
        category,
        commitSha: sha,
        files: modified,
        findingIds: groupIds,
        status: 'applied',
        testPassed: true,
        message: `Committed ${modified.length} file(s) for ${category}`,
      });
    }
  }

  const final = runBaselineChecks(safePath, stack);

  return {
    branch: branchRes.branch,
    commits,
    appliedIds,
    revertedIds,
    skippedIds,
    baseline,
    final,
  };
}
