'use client';

import * as React from 'react';
import Link from 'next/link';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  useReactTable,
  type ColumnDef,
} from '@tanstack/react-table';
import { FiExternalLink, FiSearch } from 'react-icons/fi';
import { BucketBadge, SeverityBadge } from '@/components/BucketBadge';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

export interface FindingRow {
  id: string;
  runId: string;
  tool: string;
  category: string;
  file: string;
  line: number | null;
  rule: string;
  message: string;
  severity: string;
  bucket: string;
  autoFixable: boolean;
  status: string;
  diff: string | null;
  reason: string | null;
  dynamicUsageDetected: boolean;
}

interface FindingsTableProps {
  runId: string;
  findings: FindingRow[];
  selectedIds: string[];
  onSelectionChange: (ids: string[]) => void;
}

export function FindingsTable({
  runId,
  findings,
  selectedIds,
  onSelectionChange,
}: FindingsTableProps) {
  const [bucketFilter, setBucketFilter] = React.useState<string>('ALL');
  const [toolFilter, setToolFilter] = React.useState<string>('ALL');
  const [severityFilter, setSeverityFilter] = React.useState<string>('ALL');
  const [fileQuery, setFileQuery] = React.useState<string>('');

  const tools = React.useMemo(
    () => Array.from(new Set(findings.map((f) => f.tool))).sort(),
    [findings],
  );

  const filteredData = React.useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    return findings.filter((f) => {
      if (bucketFilter !== 'ALL' && f.bucket !== bucketFilter) return false;
      if (toolFilter !== 'ALL' && f.tool !== toolFilter) return false;
      if (severityFilter !== 'ALL' && f.severity !== severityFilter) return false;
      if (
        q &&
        !f.file.toLowerCase().includes(q) &&
        !f.message.toLowerCase().includes(q) &&
        !f.rule.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [findings, bucketFilter, toolFilter, severityFilter, fileQuery]);

  const selectedSet = React.useMemo(() => new Set(selectedIds), [selectedIds]);

  const toggleRow = (id: string, checked: boolean) => {
    if (checked) {
      onSelectionChange(Array.from(new Set([...selectedIds, id])));
    } else {
      onSelectionChange(selectedIds.filter((item) => item !== id));
    }
  };

  const columns: ColumnDef<FindingRow>[] = [
    {
      id: 'select',
      header: () => {
        const selectable = filteredData.filter((f) => f.autoFixable && f.bucket !== 'REPORT_ONLY');
        const allSelected = selectable.length > 0 && selectable.every((f) => selectedSet.has(f.id));
        return (
          <input
            type="checkbox"
            aria-label="Select all fixable findings"
            checked={allSelected}
            onChange={(e) => {
              if (e.target.checked) {
                onSelectionChange(
                  Array.from(new Set([...selectedIds, ...selectable.map((f) => f.id)])),
                );
              } else {
                const remove = new Set(selectable.map((f) => f.id));
                onSelectionChange(selectedIds.filter((id) => !remove.has(id)));
              }
            }}
          />
        );
      },
      cell: ({ row }) => {
        const item = row.original;
        const disabled = !item.autoFixable || item.bucket === 'REPORT_ONLY';
        return (
          <input
            type="checkbox"
            aria-label={`Select finding in ${item.file}`}
            disabled={disabled}
            checked={selectedSet.has(item.id)}
            onChange={(e) => toggleRow(item.id, e.target.checked)}
          />
        );
      },
    },
    {
      accessorKey: 'bucket',
      header: 'Bucket',
      cell: ({ row }) => <BucketBadge bucket={row.original.bucket} />,
    },
    {
      accessorKey: 'tool',
      header: 'Tool',
      cell: ({ row }) => <span className="font-mono text-xs font-medium">{row.original.tool}</span>,
    },
    {
      accessorKey: 'severity',
      header: 'Severity',
      cell: ({ row }) => <SeverityBadge severity={row.original.severity} />,
    },
    {
      accessorKey: 'file',
      header: 'Location',
      cell: ({ row }) => (
        <div className="max-w-xs truncate font-mono text-xs" title={row.original.file}>
          {row.original.file}
          {row.original.line ? `:${row.original.line}` : ''}
        </div>
      ),
    },
    {
      accessorKey: 'message',
      header: 'Finding',
      cell: ({ row }) => (
        <div className="space-y-1">
          <div className="text-sm">{row.original.message}</div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span className="font-mono">{row.original.rule}</span>
            {row.original.status !== 'pending' && (
              <Badge variant="outline">{row.original.status}</Badge>
            )}
          </div>
        </div>
      ),
    },
    {
      id: 'actions',
      header: 'Diff',
      cell: ({ row }) => (
        <Link
          href={`/runs/${runId}/diff/${encodeURIComponent(row.original.id)}`}
          className="inline-flex"
        >
          <Button variant="outline" size="sm" type="button">
            <span>Review</span>
            <FiExternalLink className="ml-1.5 h-3 w-3" aria-hidden="true" />
          </Button>
        </Link>
      ),
    },
  ];

  const table = useReactTable({
    data: filteredData,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 md:flex md:flex-wrap md:items-center md:gap-3">
        <div className="relative sm:col-span-3 md:min-w-[220px] md:flex-1">
          <FiSearch
            className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Search findings by file, rule, or message"
            placeholder="Search by file, rule, or message..."
            value={fileQuery}
            onChange={(e) => setFileQuery(e.target.value)}
            className="pl-8"
          />
        </div>

        <select
          aria-label="Filter by bucket"
          value={bucketFilter}
          onChange={(e) => setBucketFilter(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm md:w-auto"
        >
          <option value="ALL">All Buckets</option>
          <option value="SAFE">SAFE</option>
          <option value="REVIEW">REVIEW</option>
          <option value="REPORT_ONLY">REPORT ONLY</option>
        </select>

        <select
          aria-label="Filter by tool"
          value={toolFilter}
          onChange={(e) => setToolFilter(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm md:w-auto"
        >
          <option value="ALL">All Tools</option>
          {tools.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter by severity"
          value={severityFilter}
          onChange={(e) => setSeverityFilter(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm md:w-auto"
        >
          <option value="ALL">All Severities</option>
          <option value="error">error</option>
          <option value="warning">warning</option>
          <option value="info">info</option>
        </select>
      </div>

      <div className="rounded-md border">
        <Table aria-label="Scan findings table">
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id}>
                    {header.isPlaceholder
                      ? null
                      : flexRender(header.column.columnDef.header, header.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center text-muted-foreground"
                >
                  No findings match the current filters.
                </TableCell>
              </TableRow>
            ) : (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
