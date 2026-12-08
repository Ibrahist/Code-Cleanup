import type { ScanProgressEvent } from '@code-cleanup/scanner';
import { eq } from 'drizzle-orm';
import { isAuthorizedRequest } from '@/lib/auth';
import { getDb } from '@/lib/db';
import { scanQueue } from '@/lib/queue';
import { validateRequestSecurity } from '@/lib/request-security';
import { runs } from '@/lib/schema';

export const dynamic = 'force-dynamic';

export async function GET(req: Request, context: { params: Promise<{ id: string }> }) {
  const rejected = validateRequestSecurity(req);
  if (rejected) return rejected;
  if (!(await isAuthorizedRequest())) {
    return new Response('Unauthorized', { status: 401 });
  }

  const { id } = await context.params;
  const db = getDb();
  const run = db.select().from(runs).where(eq(runs.id, id)).get();
  if (!run) {
    return new Response('Run not found', { status: 404 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let sentCount = 0;
      let closed = false;

      const sendEvent = (eventName: string, data: unknown) => {
        if (closed) return;
        controller.enqueue(
          encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`),
        );
      };

      const flushDbLogs = () => {
        const current = db.select().from(runs).where(eq(runs.id, id)).get();
        if (!current) return true;
        try {
          const logs = current.logsJson
            ? (JSON.parse(current.logsJson) as ScanProgressEvent[])
            : [];
          while (sentCount < logs.length) {
            sendEvent('progress', logs[sentCount]);
            sentCount++;
          }
        } catch {
          // ignore malformed log chunk
        }
        if (current.status === 'completed' || current.status === 'failed') {
          sendEvent('status', {
            status: current.status,
            healthScore: current.healthScore,
            error: current.error,
          });
          return true;
        }
        return false;
      };

      const doneImmediately = flushDbLogs();
      if (doneImmediately) {
        closed = true;
        controller.close();
        return;
      }

      const unsubscribe = scanQueue.subscribe(id, (ev) => {
        sendEvent('progress', ev);
      });

      const timer = setInterval(() => {
        const finished = flushDbLogs();
        if (finished && !closed) {
          closed = true;
          clearInterval(timer);
          unsubscribe();
          controller.close();
        }
      }, 600);

      req.signal.addEventListener('abort', () => {
        if (!closed) {
          closed = true;
          clearInterval(timer);
          unsubscribe();
          controller.close();
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
