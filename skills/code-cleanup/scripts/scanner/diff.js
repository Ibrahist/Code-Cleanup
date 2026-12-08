/**
 * Build a minimal unified diff string from before and after file contents.
 * Zero external dependencies.
 */
export function createUnifiedDiff(filePath, before, after, contextLines = 3) {
    if (before === after)
        return '';
    const aLines = before.split(/\r?\n/);
    const bLines = after.split(/\r?\n/);
    const normPath = filePath.replace(/\\/g, '/');
    // Guard for very large files: use prefix/suffix trimming before LCS
    let prefix = 0;
    while (prefix < aLines.length && prefix < bLines.length && aLines[prefix] === bLines[prefix]) {
        prefix++;
    }
    let suffix = 0;
    while (suffix < aLines.length - prefix &&
        suffix < bLines.length - prefix &&
        aLines[aLines.length - 1 - suffix] === bLines[bLines.length - 1 - suffix]) {
        suffix++;
    }
    const aMid = aLines.slice(prefix, aLines.length - suffix);
    const bMid = bLines.slice(prefix, bLines.length - suffix);
    const ops = [];
    for (let i = 0; i < prefix; i++) {
        ops.push({ type: ' ', line: aLines[i] ?? '', aIdx: i + 1, bIdx: i + 1 });
    }
    // Fallback to block replacement if middle section is huge to stay O(N)
    if (aMid.length * bMid.length > 250_000) {
        for (let i = 0; i < aMid.length; i++) {
            ops.push({ type: '-', line: aMid[i] ?? '', aIdx: prefix + i + 1, bIdx: prefix + 1 });
        }
        for (let j = 0; j < bMid.length; j++) {
            ops.push({
                type: '+',
                line: bMid[j] ?? '',
                aIdx: prefix + aMid.length,
                bIdx: prefix + j + 1,
            });
        }
    }
    else {
        const m = aMid.length;
        const n = bMid.length;
        const dp = Array.from({ length: m + 1 }, () => new Int32Array(n + 1));
        for (let i = m - 1; i >= 0; i--) {
            const row = dp[i];
            const nextRow = dp[i + 1];
            for (let j = n - 1; j >= 0; j--) {
                if (aMid[i] === bMid[j]) {
                    row[j] = (nextRow[j + 1] ?? 0) + 1;
                }
                else {
                    row[j] = Math.max(nextRow[j] ?? 0, row[j + 1] ?? 0);
                }
            }
        }
        let i = 0;
        let j = 0;
        while (i < m && j < n) {
            if (aMid[i] === bMid[j]) {
                ops.push({ type: ' ', line: aMid[i] ?? '', aIdx: prefix + i + 1, bIdx: prefix + j + 1 });
                i++;
                j++;
            }
            else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
                ops.push({ type: '-', line: aMid[i] ?? '', aIdx: prefix + i + 1, bIdx: prefix + j + 1 });
                i++;
            }
            else {
                ops.push({ type: '+', line: bMid[j] ?? '', aIdx: prefix + i + 1, bIdx: prefix + j + 1 });
                j++;
            }
        }
        while (i < m) {
            ops.push({ type: '-', line: aMid[i] ?? '', aIdx: prefix + i + 1, bIdx: prefix + j + 1 });
            i++;
        }
        while (j < n) {
            ops.push({ type: '+', line: bMid[j] ?? '', aIdx: prefix + i + 1, bIdx: prefix + j + 1 });
            j++;
        }
    }
    const tailStartA = aLines.length - suffix;
    const tailStartB = bLines.length - suffix;
    for (let k = 0; k < suffix; k++) {
        ops.push({
            type: ' ',
            line: aLines[tailStartA + k] ?? '',
            aIdx: tailStartA + k + 1,
            bIdx: tailStartB + k + 1,
        });
    }
    // Group into hunks around changed ops
    const changedIndices = ops
        .map((op, idx) => (op.type !== ' ' ? idx : -1))
        .filter((idx) => idx >= 0);
    if (changedIndices.length === 0)
        return '';
    const hunks = [];
    for (const idx of changedIndices) {
        const start = Math.max(0, idx - contextLines);
        const end = Math.min(ops.length - 1, idx + contextLines);
        const prev = hunks[hunks.length - 1];
        if (prev && start <= prev.end + 1) {
            prev.end = Math.max(prev.end, end);
        }
        else {
            hunks.push({ start, end });
        }
    }
    const lines = [`--- a/${normPath}`, `+++ b/${normPath}`];
    for (const hunk of hunks) {
        const slice = ops.slice(hunk.start, hunk.end + 1);
        const first = slice[0];
        const aStart = first ? first.aIdx : 1;
        const bStart = first ? first.bIdx : 1;
        const aCount = slice.filter((o) => o.type !== '+').length;
        const bCount = slice.filter((o) => o.type !== '-').length;
        lines.push(`@@ -${aStart},${aCount} +${bStart},${bCount} @@`);
        for (const op of slice) {
            lines.push(`${op.type}${op.line}`);
        }
    }
    return lines.join('\n');
}
//# sourceMappingURL=diff.js.map