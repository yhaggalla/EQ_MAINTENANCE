import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import type { AdminClient } from '../api/dataSource';
import { apiUrl } from '../app/paths';
import { Pill } from '../admin/common';
import { useWork, useWorkSession } from '../jobs/common';
import type { FacJob, FacLists, FacStatus } from './types';

export const FAC_KEY = ['fac'] as const;

export const STATUS_LABEL: Record<FacStatus, string> = { pending: 'Pending', inProgress: 'In progress', onHold: 'On hold', completed: 'Completed' };
export const STATUS_ICON: Record<FacStatus, string> = { pending: '○', inProgress: '◐', onHold: '⏸', completed: '✓' };
export const KIND_LABEL: Record<string, string> = { recurring: 'Recurring', oneTime: 'One time', continuous: 'Continuous' };
export const MODE_LABEL: Record<string, string> = { inHouse: 'In-house', outsource: 'Outsource' };

/** Presentation hints from the session; the server re-checks every command (DATA s14.4). */
export function useFacRights() {
  const session = useWorkSession();
  const f = session.access.features;
  return {
    work: f.includes('fac.work'),
    oneTime: f.includes('fac.oneTimeJobs.add') || f.includes('fac.masterList.manage'),
    master: f.includes('fac.masterList.manage'),
    admin: f.includes('fac.work.admin'),
    jobsView: f.includes('fac.jobs.view'),
    export: f.includes('export.excel') && f.includes('fac.jobs.view'),
    profileId: session.profile.profileId,
    today: session.businessDate,
  };
}

/** A FAC command; every FAC query is refreshed afterwards (the server is the source of truth). */
export function useFacCommand<TBody, TResult = unknown>(run: (work: AdminClient, body: TBody) => Promise<TResult>, onSuccess?: (r: TResult) => void) {
  const work = useWork();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: TBody) => {
      if (!work) throw new ApiError(0, 'work_unavailable', 'FAC data needs the EQ host and its database.');
      return run(work, body);
    },
    onSuccess: async (result) => {
      await client.invalidateQueries({ queryKey: FAC_KEY });
      onSuccess?.(result);
    },
  });
}

export function useFacLists() {
  const work = useWork();
  return useQuery({ queryKey: [...FAC_KEY, 'lists'], queryFn: ({ signal }) => work!.get<FacLists>('/fac/lists', signal), enabled: !!work, staleTime: 60_000 });
}

/** Protected photo URL (same origin, HttpOnly cookie; the server authorizes every request). Only API-relative paths are accepted. */
export function photoSrc(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  const prefix = '/eq-maintenance/api/v1';
  return url.startsWith(prefix + '/fac/photos/') ? apiUrl(url.slice(prefix.length)) : undefined;
}

export function StatusTag({ job }: { job: Pick<FacJob, 'status' | 'flags' | 'currentCycle' | 'state'> }) {
  const tone = job.status === 'completed' ? 'ok' : job.status === 'onHold' ? 'warn' : job.status === 'inProgress' ? 'neutral' : 'muted';
  return (
    <span className="fac-status" data-status={job.status}>
      <Pill tone={tone}><span aria-hidden="true">{STATUS_ICON[job.status]} </span>{STATUS_LABEL[job.status]}</Pill>
      {job.flags.includes('overdue') ? <Pill tone="danger"><span aria-hidden="true">! </span>Overdue {job.currentCycle.daysOverdue} d</Pill> : null}
      {job.flags.includes('dueSoon') ? <Pill tone="warn"><span aria-hidden="true">⏱ </span>{dueText(job)}</Pill> : null}
      {job.state !== 'active' ? <Pill tone="muted">{job.state === 'closed' ? 'Closed' : 'Deactivated'}</Pill> : null}
    </span>
  );
}

export function dueText(job: Pick<FacJob, 'currentCycle' | 'flags'>): string {
  const c = job.currentCycle;
  if (job.flags.includes('overdue')) return `Overdue ${c.daysOverdue} d`;
  if (c.basis === 'period' && c.periodStart === c.periodEnd) return 'Due today';
  if (c.basis === 'period') return 'Due this week';
  if (c.dueInDays === 0) return 'Due today';
  if (c.dueOn) return `Due in ${c.dueInDays} d`;
  return 'No due date';
}

export function Progress({ job }: { job: Pick<FacJob, 'currentCycle'> }) {
  const c = job.currentCycle;
  return (
    <div className="fac-progress">
      <div className="fac-bar" role="progressbar" aria-valuemin={0} aria-valuemax={c.targetQuantity} aria-valuenow={c.completedQuantity} aria-label="Cycle progress">
        <span style={{ width: `${c.percent}%` }} />
      </div>
      <span className="small">{c.completedQuantity}/{c.targetQuantity} · {c.percent} %</span>
    </div>
  );
}

export function FacUnavailable() {
  return <div className="placeholder">FAC records need the EQ host and its database. The prototype build shows no FAC data.</div>;
}
