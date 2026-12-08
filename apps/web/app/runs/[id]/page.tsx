'use client';

import * as React from 'react';
import { useParams } from 'next/navigation';
import type {
  ApplyResult,
  BaselineResult,
  ScanProgressEvent,
  ToolExecutionSummary,
} from '@code-cleanup/scanner';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FiAlertTriangle, FiCheckCircle, FiDownload, FiFileText, FiPlay } from 'react-icons/fi';
import { FindingsTable, type FindingRow } from '@/components/FindingsTable';
import { HealthScorePill } from '@/components/HealthScore';
import { ProgressLog } from '@/components/ProgressLog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface RunDetailsResponse {
  run: {
    id: string;
    projectId: string;
    status: string;
    branch: string | null;
    healthScore: number;
    healthBreakdown?: { incomplete?: boolean; failedTools?: string[] } | null;
    baseline: BaselineResult | null;
    final: BaselineResult | null;
    toolSummaries: ToolExecutionSummary[];
    reportMarkdown: string | null;
    logs: ScanProgressEvent[];
    error: string | null;
    startedAt: string;
    finishedAt: string | null;
  };
  project: { id: string; name: string; path: string } | null;
  findings: FindingRow[];
}

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const runId = params.id;
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = React.useState<'progress' | 'findings' | 'report'>('progress');
  const [selectedIds, setSelectedIds] = React.useState<string[]>([]);
  const [applyResult, setApplyResult] = React.useState<ApplyResult | null>(null);
  const [applyError, setApplyError] = React.useState<string | null>(null);

  const runQuery = useQuery({
    queryKey: ['run', runId],
    queryFn: async () => {
      const res = await fetch(`/api/runs/${runId}`);
      if (!res.ok) throw new Error('Failed to load run details');
      return (await res.json()) as RunDetailsResponse;
    },
    refetchInterval: (query) => {
      const status = query.state.data?.run.status;
      return status === 'completed' || status === 'failed' ? false : 2000;
    },
  });

  // Pre-select SAFE auto-fixable findings once loaded
  React.useEffect(() => {
    const items = runQuery.data?.findings;
    if (!items || selectedIds.length > 0) return;
    const safePending = items
      .filter((f) => f.bucket === 'SAFE' && f.autoFixable && f.status === 'pending')
      .map((f) => f.id);
    if (safePending.length > 0) setSelectedIds(safePending);
  }, [runQuery.data?.findings, selectedIds.length]);

  const applyMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      const res = await fetch(`/api/runs/${runId}/apply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ findingIds: ids }),
      });
      const body = (await res.json()) as { result?: ApplyResult; error?: string };
      if (!res.ok || !body.result) {
        throw new Error(body.error ?? 'Failed to apply approved fixes');
      }
      return body.result;
    },
    onSuccess: (result) => {
      setApplyError(null);
      setApplyResult(result);
      void queryClient.invalidateQueries({ queryKey: ['run', runId] });
    },
    onError: (err) => {
      setApplyError(err instanceof Error ? err.message : 'Apply failed');
    },
  });

  if (runQuery.isLoading) {
    return <p className="py-10 text-center text-sm text-muted-foreground">Loading run...</p>;
  }

  if (runQuery.isError || !runQuery.data) {
    return (
      <div
        role="alert"
        className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
      >
        Could not load run {runId}.
      </div>
    );
  }

  const { run, project, findings } = runQuery.data;
  const missingTools = run.toolSummaries.filter((t) => t.status === 'skipped-missing');
  const failedTools = run.toolSummaries.filter((t) => t.status === 'failed');

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              {project?.name ?? 'Scan Run'}
            </h1>
            <Badge
              variant={
                run.status === 'completed'
                  ? 'safe'
                  : run.status === 'failed'
                    ? 'destructive'
                    : 'secondary'
              }
            >
              {run.status}
            </Badge>
          </div>
          <p className="break-all font-mono text-xs text-muted-foreground">
            {project?.path} {run.branch ? `• branch ${run.branch}` : ''}
          </p>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
          <div className="flex items-center justify-between sm:block sm:text-right">
            <div className="text-xs text-muted-foreground">Health Score</div>
            <HealthScorePill
              score={run.healthScore}
              incomplete={Boolean(run.healthBreakdown?.incomplete || failedTools.length > 0)}
            />
          </div>
          <Button
            type="button"
            className="w-full sm:w-auto"
            disabled={
              selectedIds.length === 0 || applyMutation.isPending || run.status !== 'completed'
            }
            onClick={() => applyMutation.mutate(selectedIds)}
          >
            <FiPlay className="mr-1.5 h-4 w-4" aria-hidden="true" />
            {applyMutation.isPending
              ? 'Applying...'
              : `Apply approved fixes (${selectedIds.length})`}
          </Button>
        </div>
      </div>

      {run.error && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {run.error}
        </div>
      )}

      {applyError && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {applyError}
        </div>
      )}

      {failedTools.length > 0 && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive"
        >
          <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <strong>Health score incomplete — failed tool(s):</strong>{' '}
            {failedTools.map((t) => `${t.tool}${t.message ? ` (${t.message})` : ''}`).join('; ')}
          </div>
        </div>
      )}

      {missingTools.length > 0 && (
        <div className="flex items-start gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200">
          <FiAlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <strong>Some optional tools were not installed and skipped:</strong>{' '}
            {missingTools.map((t) => `${t.tool} (${t.message ?? 'missing'})`).join(', ')}
          </div>
        </div>
      )}

      {applyResult && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FiCheckCircle className="h-4 w-4 text-emerald-500" aria-hidden="true" />
              Apply Summary on Branch <span className="font-mono">{applyResult.branch}</span>
            </CardTitle>
            <CardDescription>
              Baseline tests:{' '}
              {applyResult.baseline?.ranTests
                ? applyResult.baseline.testsPassed
                  ? 'PASSED'
                  : 'FAILED'
                : 'N/A'}{' '}
              | Final tests:{' '}
              {applyResult.final?.ranTests
                ? applyResult.final.testsPassed
                  ? 'PASSED'
                  : 'FAILED'
                : 'N/A'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-1 font-mono text-xs">
              {applyResult.commits.map((c, idx) => (
                <li key={`${c.category}-${idx}`}>
                  [{c.status.toUpperCase()}] {c.category} {c.commitSha ? `(${c.commitSha})` : ''} —{' '}
                  {c.message}
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div
        role="tablist"
        aria-label="Run detail views"
        className="flex flex-wrap gap-2 border-b pb-2"
      >
        <Button
          role="tab"
          aria-selected={activeTab === 'progress'}
          type="button"
          variant={activeTab === 'progress' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('progress')}
        >
          Progress
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === 'findings'}
          type="button"
          variant={activeTab === 'findings' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('findings')}
        >
          Findings ({findings.length})
        </Button>
        <Button
          role="tab"
          aria-selected={activeTab === 'report'}
          type="button"
          variant={activeTab === 'report' ? 'default' : 'ghost'}
          size="sm"
          onClick={() => setActiveTab('report')}
        >
          <FiFileText className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
          Report
        </Button>
      </div>

      {activeTab === 'progress' && (
        <ProgressLog
          runId={runId}
          status={run.status}
          initialLogs={run.logs}
          onFinished={() => void queryClient.invalidateQueries({ queryKey: ['run', runId] })}
        />
      )}

      {activeTab === 'findings' && (
        <FindingsTable
          runId={runId}
          findings={findings}
          selectedIds={selectedIds}
          onSelectionChange={setSelectedIds}
        />
      )}

      {activeTab === 'report' && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle>CLEANUP_REPORT.md</CardTitle>
              <CardDescription>Deterministic audit report for this scan run</CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <a href={`/api/runs/${runId}/report?format=md`}>
                <Button variant="outline" size="sm" type="button">
                  <FiDownload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Export Markdown
                </Button>
              </a>
              <a href={`/api/runs/${runId}/report?format=pdf`}>
                <Button variant="outline" size="sm" type="button">
                  <FiDownload className="mr-1.5 h-4 w-4" aria-hidden="true" />
                  Export PDF
                </Button>
              </a>
            </div>
          </CardHeader>
          <CardContent>
            <pre className="max-h-[600px] overflow-auto whitespace-pre-wrap rounded-md border bg-muted/30 p-4 font-mono text-xs">
              {run.reportMarkdown ?? 'Report will appear once the scan finishes.'}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
