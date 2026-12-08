import fs from 'node:fs';
import path from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { and, eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { getEnv } from '@/lib/env';
import { logJson } from '@/lib/logger';
import { checkRateLimit } from '@/lib/rate-limit';
import { validateRequestSecurity } from '@/lib/request-security';
import { findings, projects, runs } from '@/lib/schema';
import { explainSchema } from '@/lib/zod-schemas';

function readCodeExcerpt(projectPath: string, relFile: string, line: number | null): string {
  const target = path.resolve(projectPath, relFile);
  if (!target.startsWith(path.resolve(projectPath))) return '';
  if (!fs.existsSync(target)) return '';
  try {
    const lines = fs.readFileSync(target, 'utf8').split(/\r?\n/);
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

export async function POST(req: Request) {
  const rejected = validateRequestSecurity(req, { requireJsonBody: true });
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const clientKey = req.headers.get('x-forwarded-for') ?? 'local';
  const rate = checkRateLimit(`explain:${clientKey}`, 15, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { error: 'Rate limit exceeded for AI explanations. Try again shortly.' },
      { status: 429 },
    );
  }

  const env = getEnv();
  if (!env.ANTHROPIC_API_KEY) {
    return NextResponse.json({
      enabled: false,
      explanation:
        'AI explanations are disabled because ANTHROPIC_API_KEY is not configured on the server.',
    });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = explainSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const db = getDb();
  const finding = db
    .select()
    .from(findings)
    .where(and(eq(findings.id, parsed.data.findingId), eq(findings.runId, parsed.data.runId)))
    .get();
  if (!finding) {
    return NextResponse.json({ error: 'Finding not found' }, { status: 404 });
  }

  const run = db.select().from(runs).where(eq(runs.id, parsed.data.runId)).get();
  const project = run
    ? db.select().from(projects).where(eq(projects.id, run.projectId)).get()
    : null;

  const excerpt = project ? readCodeExcerpt(project.path, finding.file, finding.line) : '';

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 15_000 });
  try {
    const response = await client.messages.create({
      model: env.ANTHROPIC_MODEL,
      max_tokens: 450,
      messages: [
        {
          role: 'user',
          content: [
            'Explain this static-analysis finding concisely and safely (why it triggered, whether fixing it could change runtime behavior, and recommended next step).',
            `Tool: ${finding.tool}`,
            `Rule: ${finding.rule}`,
            `Bucket: ${finding.bucket}`,
            `File: ${finding.file}:${finding.line ?? ''}`,
            `Message: ${finding.message}`,
            excerpt ? `\nCode excerpt:\n\`\`\`\n${excerpt}\n\`\`\`` : '',
          ]
            .filter(Boolean)
            .join('\n'),
        },
      ],
    });

    const text = response.content
      .filter((block) => block.type === 'text')
      .map((block) => block.text)
      .join('\n');

    return NextResponse.json({
      enabled: true,
      explanation: text,
    });
  } catch (err) {
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 502;
    const errMsg = err instanceof Error ? err.message : 'Anthropic API request failed';
    logJson('error', 'Anthropic explain request failed', {
      runId: parsed.data.runId,
      findingId: parsed.data.findingId,
      model: env.ANTHROPIC_MODEL,
      status,
      error: errMsg,
    });
    return NextResponse.json(
      {
        enabled: true,
        error: `AI explanation request failed: ${errMsg}`,
      },
      { status: status === 429 ? 429 : 502 },
    );
  }
}
