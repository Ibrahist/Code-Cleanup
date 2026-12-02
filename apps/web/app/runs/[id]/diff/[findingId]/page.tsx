'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FiArrowLeft } from 'react-icons/fi';
import { DiffViewer } from '@/components/DiffViewer';
import type { FindingRow } from '@/components/FindingsTable';
import { Button } from '@/components/ui/button';

export default function DiffReviewPage() {
  const params = useParams<{ id: string; findingId: string }>();
  const runId = params.id;
  const findingId = decodeURIComponent(params.findingId);
  const queryClient = useQueryClient();

  const runQuery = useQuery({
    queryKey: ['run', runId],
    queryFn: async () => {
      const res = await fetch(`/api/runs/${runId}`);
      if (!res.ok) throw new Error('Failed to load run');
      return (await res.json()) as { findings: FindingRow[] };
    },
  });

  const finding = runQuery.data?.findings.find((f) => f.id === findingId);

  return (
    <div className="space-y-4">
      <Link href={`/runs/${runId}`}>
        <Button variant="ghost" size="sm" type="button">
          <FiArrowLeft className="mr-1.5 h-4 w-4" aria-hidden="true" />
          Back to Run
        </Button>
      </Link>

      {runQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading finding diff...</p>
      ) : !finding ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive"
        >
          Finding not found in this run.
        </div>
      ) : (
        <DiffViewer
          runId={runId}
          finding={finding}
          onStatusUpdated={() => void queryClient.invalidateQueries({ queryKey: ['run', runId] })}
        />
      )}
    </div>
  );
}
