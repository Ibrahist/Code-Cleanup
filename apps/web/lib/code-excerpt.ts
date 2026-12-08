import fs from 'node:fs';
import path from 'node:path';

/**
 * Safely read a +/-12-line code excerpt for a finding file within projectPath.
 * Resolves symlinks via realpathSync and verifies strict path containment.
 */
export function readCodeExcerpt(
  projectPath: string,
  relFile: string,
  line: number | null,
): string {
  if (!projectPath || !relFile) return '';
  try {
    const realProject = fs.realpathSync(path.resolve(projectPath));
    const candidate = path.resolve(realProject, relFile);
    if (!fs.existsSync(candidate)) return '';
    const realTarget = fs.realpathSync(candidate);

    const rel = path.relative(realProject, realTarget);
    const escapes = rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel);
    if (escapes) return '';

    const stat = fs.statSync(realTarget);
    if (!stat.isFile()) return '';

    const lines = fs.readFileSync(realTarget, 'utf8').split(/\r?\n/);
    const center = Math.max(1, line ?? 1);
    const start = Math.max(0, center - 12);
    const end = Math.min(lines.length, center + 12);
    return lines
      .slice(start, end)
      .map((l, idx) => `${start + idx + 1}: ${l}`)
      .join('\n');
  } catch {
    return '';
  }
}
