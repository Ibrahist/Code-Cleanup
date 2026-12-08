import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { renderMarkdownToPdfBuffer } from '@/lib/pdf';
import { validateRequestSecurity } from '@/lib/request-security';
import { projects, runs } from '@/lib/schema';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const url = new URL(req.url);
  const format = url.searchParams.get('format') === 'pdf' ? 'pdf' : 'md';

  const db = getDb();
  const run = db.select().from(runs).where(eq(runs.id, id)).get();
  if (!run) {
    return NextResponse.json({ error: 'Run not found' }, { status: 404 });
  }
  const project = db.select().from(projects).where(eq(projects.id, run.projectId)).get();

  const markdown =
    run.reportMarkdown ?? `# Code Cleanup Report\n\nNo report generated yet for run \`${id}\`.\n`;

  if (format === 'pdf') {
    const pdfBuf = renderMarkdownToPdfBuffer(
      `Code Cleanup Report - ${project?.name ?? id}`,
      markdown,
    );
    return new Response(new Uint8Array(pdfBuf), {
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="cleanup-report-${id.slice(0, 8)}.pdf"`,
      },
    });
  }

  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="CLEANUP_REPORT-${id.slice(0, 8)}.md"`,
    },
  });
}
