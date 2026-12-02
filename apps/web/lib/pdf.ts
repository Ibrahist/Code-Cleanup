/**
 * Generate a valid minimal PDF 1.4 document from plain/markdown text without extra dependencies.
 */
export function renderMarkdownToPdfBuffer(title: string, markdown: string): Buffer {
  const rawLines = [title, '='.repeat(Math.min(title.length, 60)), '', ...markdown.split(/\r?\n/)];
  const wrappedLines: string[] = [];

  for (const line of rawLines) {
    const clean = line.replace(/[^\x20-\x7E]/g, '?');
    if (clean.length <= 92) {
      wrappedLines.push(clean);
    } else {
      for (let i = 0; i < clean.length; i += 92) {
        wrappedLines.push(clean.slice(i, i + 92));
      }
    }
  }

  const linesPerPage = 48;
  const pages: string[][] = [];
  for (let i = 0; i < wrappedLines.length; i += linesPerPage) {
    pages.push(wrappedLines.slice(i, i + linesPerPage));
  }
  if (pages.length === 0) pages.push([title]);

  const escapePdfText = (s: string): string =>
    s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

  // Object numbering:
  // 1: Catalog, 2: Pages, 3: Font (Courier), then for each page: Page obj + Content stream obj
  const objects: string[] = [];
  const pageObjIds: number[] = [];

  for (let p = 0; p < pages.length; p++) {
    pageObjIds.push(4 + p * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj\n`,
  );
  objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

  for (let p = 0; p < pages.length; p++) {
    const pageId = 4 + p * 2;
    const contentId = pageId + 1;
    const pageLines = pages[p] ?? [];

    const streamOps = [
      'BT',
      '/F1 9 Tf',
      '42 750 Td',
      '13 TL',
      ...pageLines.map((l) => `(${escapePdfText(l)}) Tj T*`),
      'ET',
    ].join('\n');

    objects.push(
      `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
    objects.push(
      `${contentId} 0 obj\n<< /Length ${Buffer.byteLength(streamOps, 'utf8')} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
    );
  }

  const header = '%PDF-1.4\n';
  const chunks: string[] = [header];
  const offsets: number[] = [0];
  let bytePos = Buffer.byteLength(header, 'utf8');

  for (const obj of objects) {
    offsets.push(bytePos);
    chunks.push(obj);
    bytePos += Buffer.byteLength(obj, 'utf8');
  }

  const xrefOffset = bytePos;
  const xrefLines = [
    `xref`,
    `0 ${objects.length + 1}`,
    `0000000000 65535 f `,
    ...offsets.slice(1).map((off) => `${String(off).padStart(10, '0')} 00000 n `),
    `trailer`,
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    `startxref`,
    `${xrefOffset}`,
    `%%EOF`,
  ];
  chunks.push(xrefLines.join('\n') + '\n');

  return Buffer.from(chunks.join(''), 'utf8');
}
