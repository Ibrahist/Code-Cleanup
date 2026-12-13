import type { Metadata } from 'next';
import { FiCpu, FiRefreshCw } from 'react-icons/fi';
import { GuideShell } from '@/components/guide-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { PLUGIN_PACKS } from '@/lib/guide-content';

export const metadata: Metadata = {
  title: '9 Multi-Agent Plugin Packs — Code Cleanup',
  description:
    'Install and run Code Cleanup inside Claude Code, OpenAI Codex, Cursor, Google Antigravity, Devin, Hermes Agent, Kimi Code CLI, Muse Code, and OpenCode.',
};

export default function PluginsGuidePage() {
  return (
    <GuideShell
      currentPath="/guides/plugins"
      eyebrow="Multi-Agent Plugins"
      title="Install in Your AI Coding Tool"
      description="All nine plugin packs are generated from a single source of truth (skill/code-cleanup/SKILL.md and plugin.config.json) and bundle the compiled zero-dependency scanner so every pack works standalone in any repository."
    >
      {/* 9 Plugin Pack Cards */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiCpu className="h-5 w-5 text-primary" aria-hidden="true" />
          Supported Tools &amp; Install Commands
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          {PLUGIN_PACKS.map((pack) => (
            <Card key={pack.tool} className="flex flex-col">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">{pack.tool}</CardTitle>
                  <Badge variant={pack.status === 'Verified' ? 'safe' : 'review'}>
                    {pack.status}
                  </Badge>
                </div>
                <CardDescription className="font-mono text-xs">{pack.folder}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-1 flex-col justify-between space-y-3 text-sm">
                <div className="space-y-2">
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      Install
                    </div>
                    <pre className="mt-1 overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-xs text-zinc-900">
                      {pack.install}
                    </pre>
                  </div>
                  <div>
                    <div className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      Invoke
                    </div>
                    <p className="mt-0.5 font-mono text-xs text-foreground">{pack.invoke}</p>
                  </div>
                </div>
                <p className="border-t pt-2.5 text-xs text-muted-foreground">{pack.notes}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Claude Code Layout Note */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Claude Code Plugin Layout</h2>
        <Card>
          <CardContent className="space-y-3 pt-5 text-sm text-muted-foreground">
            <p>
              Per the Claude Code plugin specification, only manifests (<code>plugin.json</code> and{' '}
              <code>marketplace.json</code> with <code>&quot;source&quot;: &quot;./&quot;</code>)
              live inside <code>.claude-plugin/</code>. The synced <code>skills/</code> and{' '}
              <code>commands/</code> directories sit at the repository root, so you load the plugin
              from the repo root:
            </p>
            <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-900">
              {[
                '# Test locally with Claude Code',
                'claude --plugin-dir .',
                '',
                '# Validate manifests and paths',
                'claude plugin validate .',
              ].join('\n')}
            </pre>
          </CardContent>
        </Card>
      </section>

      {/* Syncing & Validating */}
      <section className="space-y-4">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
          <FiRefreshCw className="h-5 w-5 text-primary" aria-hidden="true" />
          Updating, Syncing &amp; Validating Plugin Packs
        </h2>
        <Card>
          <CardContent className="space-y-3 pt-5 text-sm text-muted-foreground">
            <p>
              Never edit generated files inside the plugin pack directories by hand. Edit{' '}
              <code>skill/code-cleanup/</code>, <code>packages/scanner/</code>, or{' '}
              <code>plugin.config.json</code>, then rebuild and regenerate all packs:
            </p>
            <pre className="overflow-x-auto rounded-md border border-zinc-200 bg-zinc-50 p-4 font-mono text-xs leading-relaxed text-zinc-900">
              {[
                '# 1. Rebuild the zero-dependency scanner',
                'pnpm --filter @code-cleanup/scanner build',
                '',
                '# 2. Regenerate all 9 plugin packs + bundled scanner scripts',
                'pnpm sync:plugins',
                '',
                '# 3. Verify zero drift and validate all manifests, paths, and scripts',
                'pnpm sync:plugins:check && pnpm validate:plugins',
                '',
                '# 4. Optional: package release zip archives under dist-releases/',
                'node scripts/package-skill.mjs',
              ].join('\n')}
            </pre>
          </CardContent>
        </Card>
      </section>
    </GuideShell>
  );
}
