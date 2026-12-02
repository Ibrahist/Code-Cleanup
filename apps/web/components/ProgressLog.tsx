'use client';

import * as React from 'react';
import type { ScanProgressEvent } from '@code-cleanup/scanner';
import { FiCheckCircle, FiLoader, FiXCircle } from 'react-icons/fi';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface ProgressLogProps {
  runId: string;
  status: string;
  initialLogs: ScanProgressEvent[];
  onFinished?: () => void;
}

export function ProgressLog({ runId, status, initialLogs, onFinished }: ProgressLogProps) {
  const [events, setEvents] = React.useState<ScanProgressEvent[]>(initialLogs);
  const [liveStatus, setLiveStatus] = React.useState<string>(status);

  React.useEffect(() => {
    setEvents(initialLogs);
    setLiveStatus(status);
  }, [initialLogs, status]);

  React.useEffect(() => {
    if (liveStatus === 'completed' || liveStatus === 'failed') return;

    const es = new EventSource(`/api/runs/${runId}/events`);
    es.addEventListener('progress', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as ScanProgressEvent;
        setEvents((prev) => {
          const exists = prev.some(
            (p) => p.timestamp === parsed.timestamp && p.message === parsed.message,
          );
          return exists ? prev : [...prev, parsed];
        });
      } catch {
        // ignore parse error
      }
    });

    es.addEventListener('status', (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent).data) as { status: string };
        setLiveStatus(parsed.status);
        es.close();
        onFinished?.();
      } catch {
        es.close();
      }
    });

    es.onerror = () => {
      es.close();
    };

    return () => {
      es.close();
    };
  }, [runId, liveStatus, onFinished]);

  const latestProgress =
    events[events.length - 1]?.progress ?? (liveStatus === 'completed' ? 100 : 5);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2">
          {liveStatus === 'running' || liveStatus === 'queued' ? (
            <FiLoader className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          ) : liveStatus === 'completed' ? (
            <FiCheckCircle className="h-4 w-4 text-emerald-500" aria-hidden="true" />
          ) : (
            <FiXCircle className="h-4 w-4 text-destructive" aria-hidden="true" />
          )}
          <span>Scan Progress ({liveStatus})</span>
        </CardTitle>
        <span className="font-mono text-sm text-muted-foreground">{latestProgress}%</span>
      </CardHeader>
      <CardContent className="space-y-3">
        <div
          role="progressbar"
          aria-valuenow={latestProgress}
          aria-valuemin={0}
          aria-valuemax={100}
          className="h-2 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${latestProgress}%` }}
          />
        </div>

        <ol className="max-h-80 space-y-2 overflow-auto rounded-md border bg-muted/30 p-3 font-mono text-xs">
          {events.length === 0 ? (
            <li className="text-muted-foreground">Waiting for worker events...</li>
          ) : (
            events.map((ev, idx) => (
              <li key={`${ev.timestamp}-${idx}`} className="flex items-start gap-2">
                <span className="shrink-0 rounded bg-secondary px-1.5 py-0.5 text-[10px] uppercase">
                  {ev.stage}
                </span>
                <span className="flex-1">{ev.message}</span>
                <span className="shrink-0 text-muted-foreground">
                  {new Date(ev.timestamp).toLocaleTimeString()}
                </span>
              </li>
            ))
          )}
        </ol>
      </CardContent>
    </Card>
  );
}
