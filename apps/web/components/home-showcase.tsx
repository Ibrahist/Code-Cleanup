'use client';

import * as React from 'react';
import { FiCheck, FiCopy, FiCpu, FiGitPullRequest, FiTerminal } from 'react-icons/fi';
import { Badge } from '@/components/ui/badge';
import { PLUGIN_PACKS } from '@/lib/guide-content';
import { cn } from '@/lib/utils';

type ShowcaseTab = 'audit' | 'diff' | 'plugins';

function CopyButton({ text, label = 'Copy command' }: { text: string; label?: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? 'Copied' : label}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-zinc-700/80 bg-zinc-900/90 px-2.5 py-1 font-mono text-[11px] text-zinc-300 transition-colors hover:border-zinc-500 hover:text-white"
    >
      {copied ? (
        <>
          <FiCheck className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          <span className="text-emerald-300">Copied</span>
        </>
      ) : (
        <>
          <FiCopy className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Copy</span>
        </>
      )}
    </button>
  );
}

export function QuickCopyCommand({ command }: { command: string }) {
  return (
    <div className="mx-auto flex w-full max-w-xl items-center justify-between gap-2 rounded-xl border border-black/10 bg-zinc-950 px-3.5 py-2.5 text-left shadow-sm">
      <div className="flex min-w-0 items-center gap-2 overflow-x-auto font-mono text-xs text-zinc-200">
        <span className="select-none text-primary">$</span>
        <code className="whitespace-nowrap">{command}</code>
      </div>
      <CopyButton text={command} />
    </div>
  );
}

export function HomeShowcase() {
  const [activeTab, setActiveTab] = React.useState<ShowcaseTab>('audit');
  const [selectedTool, setSelectedTool] = React.useState(PLUGIN_PACKS[0]!.tool);

  const currentPack = PLUGIN_PACKS.find((p) => p.tool === selectedTool) ?? PLUGIN_PACKS[0]!;
  const auditCommand = 'node scripts/run-scan.mjs --project . --dry-run --report CLEANUP_REPORT.md';

  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 bg-zinc-950 text-zinc-100 shadow-2xl shadow-black/15">
      {/* Window Chrome + Interactive Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/90 bg-zinc-900/90 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" aria-hidden="true" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" aria-hidden="true" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" aria-hidden="true" />
          <span className="ml-2 hidden font-mono text-[11px] text-zinc-400 sm:inline">
            @code-cleanup/scanner · v0.1.0
          </span>
        </div>

        <div
          role="tablist"
          aria-label="Code Cleanup interactive preview"
          className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-950/90 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'audit'}
            onClick={() => setActiveTab('audit')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-xs transition-colors',
              activeTab === 'audit'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200',
            )}
          >
            <FiTerminal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Dry-Run Audit</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'diff'}
            onClick={() => setActiveTab('diff')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-xs transition-colors',
              activeTab === 'diff'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200',
            )}
          >
            <FiGitPullRequest className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Selective Diff</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'plugins'}
            onClick={() => setActiveTab('plugins')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-mono text-xs transition-colors',
              activeTab === 'plugins'
                ? 'bg-zinc-800 text-white shadow-sm'
                : 'text-zinc-400 hover:text-zinc-200',
            )}
          >
            <FiCpu className="h-3.5 w-3.5" aria-hidden="true" />
            <span>9 AI Tools</span>
          </button>
        </div>
      </div>

      {/* Tab Panel 1: Dry-Run Audit */}
      {activeTab === 'audit' && (
        <div role="tabpanel" className="grid gap-0 lg:grid-cols-12">
          <div className="min-w-0 p-4 sm:p-6 lg:col-span-8 lg:border-r lg:border-zinc-800/80">
            <div className="mb-3 flex items-center justify-between gap-2">
              <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                Read-only deterministic scan
              </span>
              <CopyButton text={auditCommand} />
            </div>
            <pre className="overflow-x-auto font-mono text-xs leading-6 text-zinc-200">
              <code>
                <span className="text-zinc-500">$</span>{' '}
                <span className="text-amber-300">{auditCommand}</span>
                {'\n'}
                <span className="text-zinc-500">[detect]</span>{' '}
                <span>typescript · pnpm · nextjs · clean git tree (main)</span>
                {'\n'}
                <span className="text-zinc-500">[baseline]</span>{' '}
                <span className="text-emerald-400">tests PASSED (exit 0)</span> ·{' '}
                <span className="text-emerald-400">build PASSED</span>
                {'\n'}
                <span className="text-zinc-500">[scan]</span>{' '}
                <span>prettier · eslint (2-pass) · tsc · knip v5 · madge --extensions ts,tsx</span>
                {'\n'}
                <span className="text-zinc-500">[guard]</span>{' '}
                <span className="text-sky-300">
                  skipped *.generated.ts, .gitignore via git check-ignore, dynamic import()
                </span>
                {'\n'}
                <span className="text-zinc-500">[report]</span>{' '}
                <span>wrote CLEANUP_REPORT.md (0 files modified on disk)</span>
              </code>
            </pre>
          </div>

          <div className="flex flex-col justify-between gap-4 border-t border-zinc-800/80 bg-zinc-900/40 p-4 sm:p-6 lg:col-span-4 lg:border-t-0">
            <div>
              <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                Audit Summary
              </div>
              <div className="mt-2 flex items-baseline gap-2">
                <span className="font-mono text-4xl font-semibold text-emerald-400">94</span>
                <span className="font-mono text-sm text-zinc-500">/ 100</span>
              </div>
              <p className="mt-1 text-xs text-zinc-400">All tools healthy · complete score</p>
            </div>

            <div className="space-y-2 font-mono text-xs">
              <div className="flex items-center justify-between rounded-lg border border-emerald-500/20 bg-emerald-500/10 px-3 py-2">
                <span className="text-emerald-300">SAFE</span>
                <span className="font-semibold text-emerald-200">4 auto-fixable</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-amber-500/20 bg-amber-500/10 px-3 py-2">
                <span className="text-amber-300">REVIEW</span>
                <span className="font-semibold text-amber-200">2 diff review</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-rose-500/20 bg-rose-500/10 px-3 py-2">
                <span className="text-rose-300">REPORT_ONLY</span>
                <span className="font-semibold text-rose-200">1 architectural</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab Panel 2: Selective Diff Isolation */}
      {activeTab === 'diff' && (
        <div role="tabpanel" className="grid gap-0 lg:grid-cols-12">
          <div className="min-w-0 p-4 sm:p-6 lg:col-span-8 lg:border-r lg:border-zinc-800/80">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-xs text-zinc-300">
                src/pricing.ts · <span className="text-emerald-400">approved: prefer-const</span>
              </span>
              <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-400">
                branch: cleanup/2026-12-13
              </span>
            </div>
            <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-black/50 p-3.5 font-mono text-xs leading-6">
              <code>
                <span className="text-sky-400">
                  @@ -12,6 +12,6 @@ export function subtotal(items)
                </span>
                {'\n'}
                <span className="text-zinc-500"> const taxRate = 0.08;</span>
                {'\n'}
                <span className="block -mx-3.5 bg-rose-500/15 px-3.5 text-rose-300">
                  - let total = items.reduce((sum, item) =&gt; sum + item.price, 0);
                </span>
                <span className="block -mx-3.5 bg-emerald-500/15 px-3.5 text-emerald-300">
                  + const total = items.reduce((sum, item) =&gt; sum + item.price, 0);
                </span>
                <span className="text-zinc-500">
                  {' '}
                  const isValid = !!total; // unapproved rule stays untouched
                </span>
                {'\n'}
                <span className="text-zinc-500"> return isValid ? total * (1 + taxRate) : 0;</span>
              </code>
            </pre>
          </div>

          <div className="space-y-3 border-t border-zinc-800/80 bg-zinc-900/40 p-4 text-xs sm:p-6 lg:col-span-4 lg:border-t-0">
            <div className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
              Why Selective Isolation Matters
            </div>
            <p className="leading-relaxed text-zinc-300">
              Approving <code className="text-emerald-300">prefer-const</code> edits only that exact{' '}
              <code>fix.range</code> — never running blanket <code>eslint --fix</code> or{' '}
              <code>ruff --fix</code> across unapproved lines in the same file.
            </p>
            <div className="rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 font-mono text-[11px] text-zinc-300">
              <div className="text-emerald-400">✓ 1 category commit created</div>
              <div className="mt-1 text-emerald-400">✓ post-commit tests &amp; build PASSED</div>
              <div className="mt-1 text-zinc-500">↺ auto-reverts + git clean -fd on failure</div>
            </div>
          </div>
        </div>
      )}

      {/* Tab Panel 3: Interactive 9-Tool Plugin Installer */}
      {activeTab === 'plugins' && (
        <div role="tabpanel" className="space-y-5 p-4 sm:p-6">
          <div className="flex flex-wrap gap-1.5">
            {PLUGIN_PACKS.map((pack) => {
              const active = pack.tool === currentPack.tool;
              return (
                <button
                  key={pack.tool}
                  type="button"
                  onClick={() => setSelectedTool(pack.tool)}
                  className={cn(
                    'rounded-full border px-3 py-1 font-mono text-xs transition-colors',
                    active
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white',
                  )}
                >
                  {pack.tool}
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-12">
            <div className="min-w-0 space-y-3 lg:col-span-8">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-semibold text-white">{currentPack.tool}</span>
                  <Badge
                    variant={currentPack.status === 'Verified' ? 'safe' : 'review'}
                    className={
                      currentPack.status === 'Verified' ? 'text-emerald-300' : 'text-amber-300'
                    }
                  >
                    {currentPack.status}
                  </Badge>
                </div>
                <CopyButton text={currentPack.install} label={`Copy ${currentPack.tool} install`} />
              </div>

              <pre className="overflow-x-auto rounded-lg border border-zinc-800 bg-black/60 p-3.5 font-mono text-xs text-amber-300">
                <code>
                  <span className="text-zinc-500">$ </span>
                  {currentPack.install}
                </code>
              </pre>

              <p className="text-xs leading-relaxed text-zinc-400">{currentPack.notes}</p>
            </div>

            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 font-mono text-xs lg:col-span-4">
              <div>
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Pack Folder
                </div>
                <div className="mt-0.5 text-zinc-200">{currentPack.folder}</div>
              </div>
              <div className="border-t border-zinc-800 pt-2.5">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                  Invoke With
                </div>
                <div className="mt-0.5 text-emerald-300">{currentPack.invoke}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
