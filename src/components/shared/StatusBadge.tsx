import { Badge } from '@/components/ui/Badge';
import type { RoundStatus, SubmissionStatus, TeamStatus } from '@/types';

export function SubmissionStatusBadge({ status }: { status?: SubmissionStatus | null }) {
  if (!status || status === 'draft') {
    return <Badge variant="default">Draft</Badge>;
  }
  if (status === 'submitted') {
    return <Badge variant="cyan">Submitted</Badge>;
  }
  if (status === 'reopened') {
    return <Badge variant="warning">Reopened</Badge>;
  }
  if (status === 'evaluated') {
    return <Badge variant="success">Evaluated</Badge>;
  }
  return <Badge>{status}</Badge>;
}

export function RoundStatusBadge({ status }: { status: RoundStatus }) {
  if (status === 'open') return <Badge variant="success">Open</Badge>;
  if (status === 'closed') return <Badge variant="danger">Closed</Badge>;
  return <Badge variant="default">Draft</Badge>;
}

export function TeamStatusBadge({ status }: { status: TeamStatus }) {
  return status === 'active' ? (
    <Badge variant="success">Active</Badge>
  ) : (
    <Badge variant="danger">Disabled</Badge>
  );
}
