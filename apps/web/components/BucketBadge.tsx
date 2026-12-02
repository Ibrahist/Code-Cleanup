import { Badge } from '@/components/ui/badge';

export function BucketBadge({ bucket }: { bucket: string }) {
  if (bucket === 'SAFE') {
    return <Badge variant="safe">SAFE</Badge>;
  }
  if (bucket === 'REVIEW') {
    return <Badge variant="review">REVIEW</Badge>;
  }
  return <Badge variant="report">REPORT ONLY</Badge>;
}

export function SeverityBadge({ severity }: { severity: string }) {
  if (severity === 'error') {
    return <Badge variant="destructive">error</Badge>;
  }
  if (severity === 'warning') {
    return <Badge variant="secondary">warning</Badge>;
  }
  return <Badge variant="outline">info</Badge>;
}
