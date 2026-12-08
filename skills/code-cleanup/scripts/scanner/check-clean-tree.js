import { execCommand } from './exec.js';
/**
 * Verify that the target directory is a git repository with a clean working tree.
 */
export function checkCleanTree(projectPath) {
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
export function formatCleanupBranchName(date = new Date()) {
    const yyyy = date.getUTCFullYear();
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(date.getUTCDate()).padStart(2, '0');
    return `cleanup/${yyyy}-${mm}-${dd}`;
}
/**
 * Ensure the repository is on a dedicated cleanup/<date> branch before applying edits.
 * Refuses to jump onto a stale branch pointing at a different commit than HEAD; when no
 * explicit branch name is provided, appends a numeric suffix (-2, -3, ...) from current HEAD.
 */
export function ensureCleanupBranch(projectPath, requestedBranch) {
    const explicit = Boolean(requestedBranch?.trim());
    const baseTarget = requestedBranch?.trim() || formatCleanupBranchName();
    const current = execCommand('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
        cwd: projectPath,
    });
    if (current.exitCode === 0 && current.stdout.trim() === baseTarget) {
        return { branch: baseTarget, created: false };
    }
    const headShaRes = execCommand('git', ['rev-parse', 'HEAD'], { cwd: projectPath });
    const headSha = headShaRes.exitCode === 0 ? headShaRes.stdout.trim() : null;
    const branchShaOf = (name) => {
        const res = execCommand('git', ['rev-parse', '--verify', `refs/heads/${name}`], {
            cwd: projectPath,
        });
        return res.exitCode === 0 ? res.stdout.trim() : null;
    };
    let target = baseTarget;
    const existingSha = branchShaOf(target);
    if (existingSha) {
        if (headSha && existingSha === headSha) {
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
        if (explicit) {
            return {
                branch: target,
                created: false,
                error: `Branch "${target}" already exists at a different commit (${existingSha.slice(0, 7)} vs HEAD ${headSha?.slice(0, 7) ?? 'unknown'}). Choose a new branch name or delete/rebase the old branch first.`,
            };
        }
        // Auto-generated cleanup/<date> branch is stale; pick the next available suffix from HEAD
        let suffix = 2;
        while (suffix < 1000) {
            const candidate = `${baseTarget}-${suffix}`;
            const candSha = branchShaOf(candidate);
            if (!candSha) {
                target = candidate;
                break;
            }
            if (headSha && candSha === headSha) {
                const checkout = execCommand('git', ['checkout', candidate], { cwd: projectPath });
                if (checkout.exitCode !== 0) {
                    return {
                        branch: candidate,
                        created: false,
                        error: checkout.stderr.trim() || `Failed to checkout branch ${candidate}`,
                    };
                }
                return { branch: candidate, created: false };
            }
            suffix++;
        }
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
//# sourceMappingURL=check-clean-tree.js.map