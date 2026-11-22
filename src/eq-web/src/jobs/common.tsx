import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useOutletContext } from 'react-router';
import { ApiError } from '../api/errors';
import type { AdminClient } from '../api/dataSource';
import type { Session } from '../api/types';
import { useDataSource } from '../app/DataSourceContext';
import type { EquipmentItem } from './types';

export const WORK_KEY = ['work'] as const;

export function useWork(): AdminClient | null {
  return useDataSource().work ?? null;
}

export function useWorkSession(): Session {
  return useOutletContext<Session>();
}

/** Presentation hints only; the server rechecks every command (eq.work for EQ Team/Admin, eq.work.admin for Admin). */
export function useWorkRights() {
  const session = useWorkSession();
  const f = session.access.features;
  return { write: f.includes('eq.work'), admin: f.includes('eq.work.admin'), export: f.includes('export.excel') && f.includes('eq.jobs.view'), profileId: session.profile.profileId, today: session.businessDate };
}

/** A work command; on success every EQ work query is refreshed (the server is the source of truth). */
export function useWorkCommand<TBody, TResult = unknown>(run: (work: AdminClient, body: TBody) => Promise<TResult>, onSuccess?: (r: TResult) => void, extra: QueryKey[] = []) {
  const work = useWork();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => {
      if (!work) throw new ApiError(0, 'work_unavailable', 'EQ work data needs the EQ host and its database.');
      return run(work, body);
    },
    onSuccess: async (result) => {
      await Promise.all([WORK_KEY, ...extra].map((key) => client.invalidateQueries({ queryKey: key })));
      onSuccess?.(result);
    },
  });
}

export function useEquipmentList(type = '') {
  const work = useWork();
  return useQuery({
    queryKey: [...WORK_KEY, 'equipment', type],
    queryFn: ({ signal }) => work!.get<{ items: EquipmentItem[] }>(`/equipment${type ? `?type=${encodeURIComponent(type)}` : ''}`, signal),
    enabled: !!work,
  });
}

export function WorkUnavailable() {
  return <div className="placeholder">EQ work records need the EQ host and its database. The prototype build shows no work data.</div>;
}

export const KIND_LABEL: Record<string, string> = { repair: 'Repair', replacement: 'Replacement', project: 'Project' };
export const WORK_LABEL: Record<string, string> = { pending: 'Pending', current: 'Current', completed: 'Completed' };

/** Recorded duration, from the actual manual event only (never invented). */
export function duration(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  return `${m} min`;
}

export function query(params: Record<string, string | boolean | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== null && v !== undefined && v !== '' && v !== false) p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : '';
}
