'use client';

import * as React from 'react';
import { html as diff2htmlRender } from 'diff2html';
import 'diff2html/bundles/css/diff2html.min.css';
import { FiCheck, FiX } from 'react-icons/fi';
import { HiOutlineSparkles } from 'react-icons/hi2';
import { BucketBadge, SeverityBadge } from '@/components/BucketBadge';
import type { FindingRow } from '@/components/FindingsTable';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface DiffViewerProps {
  runId: string;
  finding: FindingRow;
  onStatusUpdated?: (status: 'approved' | 'skipped') => void;
}

export function DiffViewer({ runId, finding, onStatusUpdated }: DiffViewerProps) {
  const [status, setStatus] = React.useState(finding.status);
  const [explanation, setExplanation] = React.useState<string | null>(null);
  const [explaining, setExplaining] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [isMobile, setIsMobile] = React.useState(false);

  React.useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    setIsMobile(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const renderedDiffHtml = React.useMemo(() => {
    if (!finding.diff) return null;
    return diff2htmlRender(finding.diff, {
      drawFileList: false,
      matching: 'lines',
      outputFormat: isMobile ? 'line-by-line' : 'side-by-side',
    });
  }, [finding.diff, isMobile]);

  async function updateStatus(nextStatus: 'approved' | 'skipped') {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/runs/${runId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findingId: finding.id, status: nextStatus }),
      });
      if (!res.ok) {
        const body = (await res.json()) as { error?: string };
        throw new Error(body.error ?? 'Failed to update finding status');
      }
      setStatus(nextStatus);
      onStatusUpdated?.(nextStatus);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setSaving(false);
    }
  }

  async function explainFinding() {
    setExplaining(true);
    setError(null);
    try {
      const res = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runId, findingId: finding.id }),
      });
      const data = (await res.json()) as {
        enabled?: boolean;
        explanation?: string;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? 'Failed to fetch AI explanation');
      }
      setExplanation(data.explanation ?? 'No explanation returned.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to explain finding');
    } finally {
      setExplaining(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <BucketBadge bucket={finding.bucket} />
                <SeverityBadge severity={finding.severity} />
                <span className="font-mono text-xs text-muted-foreground">{finding.tool}</span>
                <span className="font-mono text-xs text-muted-foreground">{finding.rule}</span>
              </div>
              <CardTitle className="break-all pt-1 font-mono text-sm sm:text-base">
                {finding.file}
                {finding.line ? `:${finding.line}` : ''}
              </CardTitle>
              <CardDescription>{finding.message}</CardDescription>
              {finding.reason && (
                <p className="text-xs text-muted-foreground">Triage note: {finding.reason}</p>
              )}
            </div>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
              <Button
                type="button"
                variant={status === 'approved' ? 'default' : 'outline'}
                disabled={saving || !finding.autoFixable || finding.bucket === 'REPORT_ONLY'}
                onClick={() => void updateStatus('approved')}
              >
                <FiCheck className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Approve
              </Button>
              <Button
                type="button"
                variant={status === 'skipped' ? 'secondary' : 'outline'}
                disabled={saving}
                onClick={() => void updateStatus('skipped')}
              >
                <FiX className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Skip
              </Button>
              <Button
                type="button"
                className="col-span-2 sm:col-span-1"
                variant="outline"
                disabled={explaining}
                onClick={() => void explainFinding()}
              >
                <HiOutlineSparkles className="mr-1.5 h-4 w-4" aria-hidden="true" />
                {explaining ? 'Explaining...' : 'Explain this'}
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
            >
              {error}
            </div>
          )}

          {explanation && (
            <div className="rounded-md border bg-muted/40 p-4 text-sm">
              <div className="mb-1 font-semibold">AI Explanation</div>
              <p className="whitespace-pre-wrap text-muted-foreground">{explanation}</p>
            </div>
          )}

          {renderedDiffHtml ? (
            <div
              className="overflow-x-auto rounded-md border"
              aria-label="Before and after diff viewer"
              dangerouslySetInnerHTML={{ __html: renderedDiffHtml }}
            />
          ) : (
            <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
              No automatic diff preview available for this finding ({finding.bucket}). Review the
              rule and location manually.
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
