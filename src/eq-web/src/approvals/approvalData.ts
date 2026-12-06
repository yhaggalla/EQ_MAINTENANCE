import { useQuery } from '@tanstack/react-query';
import { createContext } from 'react';
import { useDataSource } from '../app/DataSourceContext';
import { useSession } from '../app/session';
import type { EngineeringLevel } from '../api/types';

export const approvalsKey = ['approvals'] as const;
export const PendingApprovalTargets = createContext<ReadonlySet<string> | undefined>(undefined);
export const levelLabels: Record<EngineeringLevel, string> = { user: 'User', sectionHead: 'Section Head', hod: 'HOD' };

export function isApprovalPending(value: unknown): value is { approvalId: string; state: 'pending'; targetKey: string } {
  return typeof value === 'object' && value !== null && 'approvalId' in value && 'state' in value && value.state === 'pending';
}

export interface ApprovalItem {
  id: string;
  section: 'EQ' | 'FAC';
  state: 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'selfAuthorised';
  operation: string;
  /** e.g. job:<id>, equipment:<id>, position:<id>, fac-job:<id>. */
  targetKey?: string;
  label: string;
  requestedUtc: string;
  requester: string;
  reason: string;
  decidedBy: string | null;
  decidedUtc: string | null;
  decisionReason: string | null;
  oldValue: unknown;
  requestedValue: unknown;
}

export function useApprovalInbox(enabled: boolean) {
  const { work } = useDataSource();
  return useQuery({ queryKey: [...approvalsKey, 'inbox'], enabled: !!work && enabled, refetchInterval: 20_000, staleTime: 5_000,
    queryFn: ({ signal }) => work!.get<{ count: number; pending: ApprovalItem[]; mine: ApprovalItem[] }>('/approvals', signal) });
}

export function usePendingApprovalTargets() {
  const { work } = useDataSource();
  const session = useSession();
  return useQuery({ queryKey: [...approvalsKey, 'targets'], enabled: !!work && !!session.data?.engineering, refetchInterval: 20_000, staleTime: 5_000,
    queryFn: ({ signal }) => work!.get<{ items: { targetKey: string; operation: string }[] }>('/approvals/pending-targets', signal),
    select: (response) => new Set(response.items.map((item) => item.targetKey)),
  });
}
