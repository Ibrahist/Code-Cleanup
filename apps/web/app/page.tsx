'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, FolderPlus, Play, RefreshCw } from 'lucide-react';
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
      if (!res.ok) throw new Error('Failed to load projects');
      return (await res.json()) as { projects: ProjectRecord[] };
    },
  });

  const runsQuery = useQuery({
    queryKey: ['runs'],
    queryFn: async () => {
      const res = await fetch('/api/runs');
      if (!res.ok) throw new Error('Failed to load runs');
      return (await res.json()) as { runs: RunRecord[] };
    },
    refetchInterval: 4000,
  });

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
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Code Cleanup Dashboard</h1>
          <p className="text-sm text-muted-foreground">
            Deterministic static audits, safe diff approvals, and test-verified cleanup branches.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            type="button"
            onClick={() => void runsQuery.refetch()}
          >
            <RefreshCw className="mr-1.5 h-4 w-4" aria-hidden="true" />
            Refresh
          </Button>
          <Link href="/projects/new">
            <Button size="sm" type="button">
              <FolderPlus className="mr-1.5 h-4 w-4" aria-hidden="true" />
              New Project
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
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
                    className="flex items-center justify-between gap-2 rounded-md border p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{p.name}</div>
                      <div className="truncate font-mono text-xs text-muted-foreground">
                        {p.path}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      disabled={startScanMutation.isPending}
                      onClick={() => startScanMutation.mutate(p.id)}
                    >
                      <Play className="mr-1 h-3 w-3" aria-hidden="true" />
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
                          <ArrowRight className="ml-1.5 h-3 w-3" aria-hidden="true" />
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
