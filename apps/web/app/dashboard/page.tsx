'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FiArrowRight, FiFolderPlus, FiPlay, FiRefreshCw } from 'react-icons/fi';
import { HealthScorePill, HealthTrendChart, type TrendPoint } from '@/components/HealthScore';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface ProjectRecord {
  id: string;
  name: string;
  path: string;
  gitUrl: string | null;
  createdAt: string;
}

interface RunRecord {
  id: string;
  projectId: string;
  projectName: string;
  projectPath: string;
  status: string;
  branch: string | null;
  healthScore: number;
  startedAt: string;
  finishedAt: string | null;
}

export default function DashboardPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [selectedProjectFilter, setSelectedProjectFilter] = React.useState<string>('ALL');

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await fetch('/api/projects');
      if (res.status === 401) throw new Error('UNAUTHORIZED');
      if (!res.ok) throw new Error('Failed to load projects');
      return (await res.json()) as { projects: ProjectRecord[] };
    },
    retry: false,
  });

  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: async () => {
      const res = await fetch('/api/runs');
      if (res.status === 401) throw new Error('UNAUTHORIZED');
      if (!res.ok) throw new Error('Failed to load runs');
      return (await res.json()) as { runs: RunRecord[] };
    },
    refetchInterval: 4000,
    retry: false,
  });

  const isUnauthorized =
    (projectsQuery.error instanceof Error && projectsQuery.error.message === 'UNAUTHORIZED') ||
    (runsQuery.error instanceof Error && runsQuery.error.message === 'UNAUTHORIZED');

  const startScanMutation = useMutation({
    mutationFn: async (projectId: string) => {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId, dryRun: true, runBaseline: true }),
      });
      const data = (await res.json()) as { run?: { id: string }; error?: string };
      if (!res.ok || !data.run) throw new Error(data.error ?? 'Failed to start scan');
      return data.run;
    },
    onSuccess: (run) => {
      void queryClient.invalidateQueries({ queryKey: ['runs'] });
      router.push(`/runs/${run.id}`);
    },
  });

  const projectsList = projectsQuery.data?.projects ?? [];
  const runsList = runsQuery.data?.runs ?? [];

  const filteredRuns = React.useMemo(() => {
    if (selectedProjectFilter === 'ALL') return runsList;
    return runsList.filter((r) => r.projectId === selectedProjectFilter);
  }, [runsList, selectedProjectFilter]);

  const trendData: TrendPoint[] = React.useMemo(() => {
    return [...filteredRuns]
      .filter((r) => r.status === 'completed')
      .reverse()
      .map((r) => ({
        date: new Date(r.startedAt).toLocaleDateString(),
        score: r.healthScore,
        project: r.projectName,
      }));
  }, [filteredRuns]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">Workspace Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Registered repositories, recent scan runs, and project health score trends.
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Button
            variant="outline"
            size="sm"
            type="button"
            className="flex-1 sm:flex-initial"
            onClick={() => void runsQuery.refetch()}
          >
            <FiRefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
          <Link href="/projects/new" className="flex-1 sm:flex-initial">
            <Button size="sm" type="button" className="w-full sm:w-auto">
              <FiFolderPlus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              New Project
            </Button>
          </Link>
        </div>
      </div>

      {isUnauthorized && (
        <Card className="border-amber-500/40 bg-amber-500/5">
          <CardHeader>
            <CardTitle className="text-base">Sign in required</CardTitle>
            <CardDescription>
              This dashboard is running in hosted mode. Sign in with an authorized GitHub account to
              view projects and scan runs.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <a
              href="/api/auth/signin"
              className="inline-flex items-center rounded-md bg-foreground px-4 py-2 text-sm font-medium text-background hover:opacity-90"
            >
              Sign in with GitHub
            </a>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <HealthTrendChart data={trendData} />
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Registered Projects</CardTitle>
            <CardDescription>Trigger a dry-run scan on any registered repo</CardDescription>
          </CardHeader>
          <CardContent>
            {projectsQuery.isLoading ? (
              <p className="text-sm text-muted-foreground">Loading projects...</p>
            ) : projectsList.length === 0 ? (
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>No projects registered yet.</p>
                <Link href="/projects/new">
                  <Button variant="outline" size="sm" type="button">
                    Add your first project
                  </Button>
                </Link>
              </div>
            ) : (
              <ul className="space-y-2">
                {projectsList.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-col items-start justify-between gap-2 rounded-md border p-2.5 sm:flex-row sm:items-center"
                  >
                    <div className="w-full min-w-0">
                      <div className="truncate text-sm font-medium">{p.name}</div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        {p.path}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      className="w-full shrink-0 sm:w-auto"
                      disabled={startScanMutation.isPending}
                      onClick={() => startScanMutation.mutate(p.id)}
                    >
                      <FiPlay className="mr-1 h-3 w-3" aria-hidden="true" />
                      Scan
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Recent Runs</CardTitle>
            <CardDescription>Audit history and health scores across scans</CardDescription>
          </div>
          <select
            aria-label="Filter runs by project"
            value={selectedProjectFilter}
            onChange={(e) => setSelectedProjectFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="ALL">All Projects</option>
            {projectsList.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </CardHeader>
        <CardContent>
          {runsQuery.isLoading ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading runs...</p>
          ) : filteredRuns.length === 0 ? (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No scan runs found. Register a project and start a scan.
            </div>
          ) : (
            <Table aria-label="Recent cleanup runs">
              <TableHeader>
                <TableRow>
                  <TableHead>Project</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Branch</TableHead>
                  <TableHead>Health Score</TableHead>
                  <TableHead>Started</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRuns.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell>
                      <div className="font-medium">{run.projectName}</div>
                      <div className="max-w-xs truncate font-mono text-xs text-muted-foreground">
                        {run.projectPath}
                      </div>
                    </TableCell>
                    <TableCell>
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
                    </TableCell>
                    <TableCell className="font-mono text-xs">{run.branch ?? '-'}</TableCell>
                    <TableCell>
                      <HealthScorePill score={run.healthScore} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {new Date(run.startedAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-right">
                      <Link href={`/runs/${run.id}`}>
                        <Button variant="outline" size="sm" type="button">
                          Inspect
                          <FiArrowRight className="ml-1.5 h-3 w-3" aria-hidden="true" />
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
