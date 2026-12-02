'use client';

import * as React from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FiSave } from 'react-icons/fi';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

interface ToolToggles {
  eslint: boolean;
  prettier: boolean;
  knip: boolean;
  depcheck: boolean;
  madge: boolean;
  tsc: boolean;
  jscpd: boolean;
  ruff: boolean;
  gofmt: boolean;
  'golangci-lint': boolean;
  'cargo-fmt': boolean;
  'cargo-clippy': boolean;
}

interface CleanupConfigState {
  ignorePaths: string[];
  maxFilesPerCommit: number;
  maxDepth: number;
  maxComplexity: number;
  maxLinesPerFunction: number;
  minDuplicationTokens: number;
  ruleOverrides: Record<string, 'off' | 'warn' | 'error'>;
  tools: ToolToggles;
}

export default function SettingsPage() {
  const [selectedProjectId, setSelectedProjectId] = React.useState<string>('');
  const [config, setConfig] = React.useState<CleanupConfigState | null>(null);
  const [ignoreText, setIgnoreText] = React.useState('');
  const [ruleOverridesText, setRuleOverridesText] = React.useState('{}');
  const [savedMsg, setSavedMsg] = React.useState<string | null>(null);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => {
      const res = await fetch('/api/projects');
      if (!res.ok) throw new Error('Failed to load projects');
      return (await res.json()) as { projects: Array<{ id: string; name: string }> };
    },
  });

  const settingsQuery = useQuery({
    queryKey: ['settings', selectedProjectId],
    queryFn: async () => {
      const q = selectedProjectId ? `?projectId=${encodeURIComponent(selectedProjectId)}` : '';
      const res = await fetch(`/api/settings${q}`);
      if (!res.ok) throw new Error('Failed to load settings');
      return (await res.json()) as { config: CleanupConfigState };
    },
  });

  React.useEffect(() => {
    if (settingsQuery.data?.config) {
      const c = settingsQuery.data.config;
      setConfig(c);
      setIgnoreText(c.ignorePaths.join('\n'));
      setRuleOverridesText(JSON.stringify(c.ruleOverrides ?? {}, null, 2));
    }
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!config) return;
      let parsedOverrides: Record<string, 'off' | 'warn' | 'error'> = {};
      try {
        parsedOverrides = JSON.parse(ruleOverridesText) as Record<string, 'off' | 'warn' | 'error'>;
      } catch {
        throw new Error('Rule overrides must be valid JSON');
      }

      const nextConfig: CleanupConfigState = {
        ...config,
        ignorePaths: ignoreText
          .split(/\r?\n/)
          .map((s) => s.trim())
          .filter(Boolean),
        ruleOverrides: parsedOverrides,
      };

      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProjectId || undefined,
          config: nextConfig,
        }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? 'Failed to save settings');
    },
    onSuccess: () => {
      setErrorMsg(null);
      setSavedMsg(
        selectedProjectId
          ? 'Saved to database and written to project .cleanup.json'
          : 'Saved global cleanup settings',
      );
    },
    onError: (err) => {
      setSavedMsg(null);
      setErrorMsg(err instanceof Error ? err.message : 'Save failed');
    },
  });

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Cleanup Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure <code>.cleanup.json</code> thresholds, ignore paths, rule overrides, and enabled
          tools.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Scope</CardTitle>
          <CardDescription>
            Choose global defaults or a specific project&apos;s .cleanup.json
          </CardDescription>
        </CardHeader>
        <CardContent>
          <select
            aria-label="Settings scope"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="h-9 w-full max-w-sm rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">Global Defaults</option>
            {(projectsQuery.data?.projects ?? []).map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {config && (
        <div className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Safety &amp; Complexity Limits</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1">
                <label htmlFor="max-files" className="text-sm font-medium">
                  Max Files Per Commit
                </label>
                <Input
                  id="max-files"
                  type="number"
                  min={1}
                  max={100}
                  value={config.maxFilesPerCommit}
                  onChange={(e) =>
                    setConfig({
                      ...config,
                      maxFilesPerCommit: Number.parseInt(e.target.value || '30', 10),
                    })
                  }
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="ignore-paths" className="text-sm font-medium">
                  Ignore Paths (one per line)
                </label>
                <textarea
                  id="ignore-paths"
                  rows={6}
                  value={ignoreText}
                  onChange={(e) => setIgnoreText(e.target.value)}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="rule-overrides" className="text-sm font-medium">
                  Rule Overrides (JSON)
                </label>
                <textarea
                  id="rule-overrides"
                  rows={4}
                  value={ruleOverridesText}
                  onChange={(e) => setRuleOverridesText(e.target.value)}
                  className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Enabled Tools</CardTitle>
              <CardDescription>Toggle deterministic scanners on or off</CardDescription>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {(Object.keys(config.tools) as Array<keyof ToolToggles>).map((toolName) => (
                <label
                  key={toolName}
                  className="flex items-center gap-2 rounded-md border p-2 text-sm"
                >
                  <input
                    type="checkbox"
                    checked={config.tools[toolName]}
                    onChange={(e) =>
                      setConfig({
                        ...config,
                        tools: { ...config.tools, [toolName]: e.target.checked },
                      })
                    }
                  />
                  <span className="font-mono text-xs">{toolName}</span>
                </label>
              ))}
            </CardContent>
          </Card>
        </div>
      )}

      {savedMsg && (
        <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-700 dark:text-emerald-300">
          {savedMsg}
        </div>
      )}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
        >
          {errorMsg}
        </div>
      )}

      <div className="flex justify-end">
        <Button
          type="button"
          disabled={!config || saveMutation.isPending}
          onClick={() => saveMutation.mutate()}
        >
          <FiSave className="mr-1.5 h-4 w-4" aria-hidden="true" />
          {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
        </Button>
      </div>
    </div>
  );
}
