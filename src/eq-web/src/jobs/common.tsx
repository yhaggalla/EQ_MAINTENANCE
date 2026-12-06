import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router';
import { ApiError } from '../api/errors';
import type { AdminClient } from '../api/dataSource';
import type { Session } from '../api/types';
import { useDataSource } from '../app/DataSourceContext';
import type { EquipmentItem } from './types';

export const WORK_KEY = ['work'] as const;

/**
 * P11 (OPS02, D-347): an in-page panel opened from a table row renders above the table, away from its trigger. Move focus to the
 * panel heading (tabIndex -1) when it opens so keyboard and screen-reader users land in it, and return focus to the opener when it
 * closes (if that control still exists). Remounting the panel (another row or mode) repeats this.
 */
export function usePanelFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
    ref.current?.focus();
    return () => { if (opener?.isConnected) opener.focus(); };
  }, []);
  return ref;
}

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
// UI-02 (D-585): stored codes are shown as plain words; an unknown code falls back to its words ("someNewCode" -> "Some new code").
export const codeWords = (code: string) => { const text = code.replace(/([A-Z])/g, ' $1').toLowerCase(); return text.charAt(0).toUpperCase() + text.slice(1); };
export const PRIORITY_LABEL: Record<string, string> = { low: 'Low', normal: 'Normal', high: 'High' };
export const JOB_EVENT_LABEL: Record<string, string> = { created: 'Created', started: 'Started', returnedToPending: 'Returned to Pending', completed: 'Completed', reopened: 'Reopened (Admin)',
  cancelled: 'Cancelled', edited: 'Details edited', corrected: 'Corrected (Admin)', displayShown: 'Shown on the crane view', displayHidden: 'Hidden from the crane view', progressUpdated: 'Progress updated' };
export const SPARE_SOURCE_LABEL: Record<string, string> = { designation: 'Part list setup', registerOriginal: 'Original recorded', registerReplacement: 'Replacement recorded', registerAmend: 'Data corrected',
  registerRemarks: 'Remarks edited', registerSchedule: 'Next replacement changed', registerAdd: 'Part added', qcWorkbook: 'QC list', rtgWorkbook: 'RTG list', jobCompletion: 'Job completed', job: 'Job' };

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
