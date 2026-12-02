'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { FiFolder, FiGitBranch } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

export default function NewProjectPage() {
  const router = useRouter();
  const [mode, setMode] = React.useState<'local' | 'git'>('local');
  const [name, setName] = React.useState('');
  const [localPath, setLocalPath] = React.useState('');
  const [gitUrl, setGitUrl] = React.useState('');
  const [runImmediately, setRunImmediately] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);

    try {
      const payload =
        mode === 'local'
          ? { name: name.trim(), path: localPath.trim() }
          : { name: name.trim(), gitUrl: gitUrl.trim() };

      const createRes = await fetch('/api/projects', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const createData = (await createRes.json()) as {
        project?: { id: string };
        error?: string;
      };
      if (!createRes.ok || !createData.project) {
        throw new Error(createData.error ?? 'Failed to register project');
      }

      if (runImmediately) {
        const runRes = await fetch('/api/runs', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId: createData.project.id,
            dryRun: true,
            runBaseline: true,
          }),
        });
        const runData = (await runRes.json()) as {
          run?: { id: string };
          error?: string;
        };
        if (!runRes.ok || !runData.run) {
          throw new Error(runData.error ?? 'Project created, but scan failed to start');
        }
        router.push(`/runs/${runData.run.id}`);
      } else {
        router.push('/');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Register Project</h1>
        <p className="text-sm text-muted-foreground">
          Choose a local directory inside the allowed scan root or clone a Git repository.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Project Source</CardTitle>
          <CardDescription>
            Local paths are validated against path traversal and ALLOWED_SCAN_ROOT.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                className="flex-1 sm:flex-initial"
                variant={mode === 'local' ? 'default' : 'outline'}
                onClick={() => setMode('local')}
              >
                <FiFolder className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Local Folder
              </Button>
              <Button
                type="button"
                className="flex-1 sm:flex-initial"
                variant={mode === 'git' ? 'default' : 'outline'}
                onClick={() => setMode('git')}
              >
                <FiGitBranch className="mr-1.5 h-4 w-4" aria-hidden="true" />
                Git URL
              </Button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="project-name" className="text-sm font-medium">
                Project Name
              </label>
              <Input
                id="project-name"
                required
                placeholder="e.g. my-service"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>

            {mode === 'local' ? (
              <div className="space-y-1.5">
                <label htmlFor="project-path" className="text-sm font-medium">
                  Local Folder Path
                </label>
                <Input
                  id="project-path"
                  required
                  placeholder="/path/to/repo"
                  value={localPath}
                  onChange={(e) => setLocalPath(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="project-git" className="text-sm font-medium">
                  Git Repository URL
                </label>
                <Input
                  id="project-git"
                  type="url"
                  required
                  placeholder="https://github.com/org/repo.git"
                  value={gitUrl}
                  onChange={(e) => setGitUrl(e.target.value)}
                />
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={runImmediately}
                onChange={(e) => setRunImmediately(e.target.checked)}
              />
              <span>Start dry-run scan immediately after registration</span>
            </label>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {error}
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => router.push('/')}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={submitting} className="w-full sm:w-auto">
                {submitting ? 'Starting...' : 'Register & Scan'}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
