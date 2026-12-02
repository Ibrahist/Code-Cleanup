import { describe, expect, it } from 'vitest';
import { renderMarkdownToPdfBuffer } from '../lib/pdf';
import { checkRateLimit, resetRateLimitsForTests } from '../lib/rate-limit';

describe('PDF export and rate limiter', () => {
  it('renders valid PDF 1.4 header and EOF marker', () => {
    const buf = renderMarkdownToPdfBuffer('Test Report', '# Title\n\n- item 1\n- item 2');
    const text = buf.toString('utf8');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('%%EOF');
    expect(text).toContain('Test Report');
  });

  it('tracks remaining tokens accurately in checkRateLimit', () => {
    resetRateLimitsForTests();
    const r1 = checkRateLimit('k', 2, 10_000);
    const r2 = checkRateLimit('k', 2, 10_000);
    const r3 = checkRateLimit('k', 2, 10_000);
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
  });
});
