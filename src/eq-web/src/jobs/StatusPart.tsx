import { useRef, useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { ApiError } from '../api/errors';
import { apiUrl } from '../app/paths';
import { ErrorState, LoadingState } from '../app/states';
import { Field, Pill, ProblemText, StatusBadge, colombo } from '../admin/common';
import type { OperationalStatus } from '../admin/types';
import { WORK_KEY, WorkUnavailable, duration, query, useWork, useWorkCommand, useWorkRights, usePanelFocus } from './common';
import type { JobSummary, StatusEvent, StatusSummary } from './types';

interface BoardItem { equipment: { id: string; code: string; name: string | null; type: string }; status: StatusSummary; isolated: boolean }

const LABEL: Record<string, string> = { readyForOps: 'Ready for OPS', isolated: 'Isolated' };

/**
 * EQ Jobs > EQ status (S03, S21): exactly Ready for OPS or Isolated, changed only by an explicit authorized manual command with
 * actor, time and reason (required for Isolated). No automatic source, expiry or job-driven change exists.
 */
export function StatusPart() {
  const work = useWork();
  const rights = useWorkRights();
  const [params, setParams] = useSearchParams();
  const filter = { type: params.get('type') ?? '', q: params.get('q') ?? '' };
  const selectedEquipment = params.get('equipment');
  function setFilter(next: typeof filter) { const p = new URLSearchParams(params); p.delete('equipment'); for (const [key, value] of Object.entries(next)) { if (value) p.set(key, value); else p.delete(key); } setParams(p); }
  const [open, setOpen] = useState<{ item: BoardItem; mode: 'update' | 'history' } | null>(null);
  const qs = query(filter);
  const board = useQuery({
    queryKey: [...WORK_KEY, 'status-board', qs],
    queryFn: ({ signal }) => work!.get<{ items: BoardItem[]; counts: { active: number; readyForOps: number; isolated: number }; generatedUtc: string }>(`/status-board${qs}`, signal),
    enabled: !!work,
  });
  return (
    <section className="page work-page" aria-labelledby="page-title">
      <h1 id="page-title">EQ status</h1>
      {!work ? <WorkUnavailable /> : (
        <>
          {board.data ? (
            <div className="work-tiles" role="group" aria-label="Status counts">
              <div className="work-tile"><span className="work-tile-n">{board.data.counts.active}</span><span>Active equipment</span></div>
              <div className="work-tile"><span className="work-tile-n">{board.data.counts.readyForOps}</span><span>Ready for OPS</span></div>
              <div className="work-tile"><span className="work-tile-n">{board.data.counts.isolated}</span><span>Long term isolated EQ</span></div>
            </div>
          ) : null}
          <div className="admin-toolbar" role="search">
            <Field label="Type"><select value={filter.type} onChange={(e) => setFilter({ ...filter, type: e.target.value })}><option value="">All types</option><option value="QC">QC</option><option value="RTG">RTG</option><option value="ES">ES</option></select></Field>
            <Field label="Search code"><input value={filter.q} maxLength={32} onChange={(e) => setFilter({ ...filter, q: e.target.value })} /></Field>
            {rights.export ? <a className="btn" href={apiUrl(`/exports/eq-status.xlsx${qs}`)} download>Export to Excel</a> : null}
            {!rights.write ? <Pill tone="muted">Read-only</Pill> : null}
          </div>
          {open ? <StatusPanel key={`${open.item.equipment.id}:${open.mode}`} item={open.item} mode={open.mode} onClose={() => { setOpen(null); void board.refetch(); }} /> : null}
          {board.isPending ? <LoadingState label="Loading equipment status" /> : board.isError ? <ErrorState error={board.error} onRetry={() => void board.refetch()} /> : (
            <table className="admin-table compact" data-testid="status-board">
              <thead><tr><th>Equipment</th><th>Status</th><th>Since (Colombo)</th><th>Recorded duration</th><th>Reason</th><th>Changed by</th><th>Related job</th><th /></tr></thead>
              <tbody>{board.data.items.filter(i => !selectedEquipment || i.equipment.id === selectedEquipment).map((i) => (
                <tr key={i.equipment.id}>
                  <td>{i.equipment.code}<div className="muted small">{i.equipment.type}</div></td>
                  <td><StatusBadge status={i.status.current} /></td>
                  <td>{colombo(i.status.sinceUtc)}</td>
                  <td>{duration(i.status.durationSeconds)}</td>
                  <td className="small">{i.status.reason ?? ''}</td>
                  <td>{i.status.changedBy?.displayName ?? '-'}</td>
                  <td className="small">{i.status.relatedJob ? i.status.relatedJob.number : ''}</td>
                  <td className="admin-row-actions">
                    <button type="button" className="btn btn-small" onClick={() => setOpen({ item: i, mode: 'history' })}>History</button>
                    {rights.write ? <button type="button" className="btn btn-small" onClick={() => setOpen({ item: i, mode: 'update' })}>Update status</button> : null}
                  </td>
                </tr>
              ))}</tbody>
            </table>
          )}
          <p className="muted small">The status persists until the next authorized manual change. Job completion, cancellation, spare-part dates and FAC records never change it.</p>
        </>
      )}
    </section>
  );
}

function StatusPanel({ item, mode, onClose }: { item: BoardItem; mode: 'update' | 'history'; onClose: () => void }) {
  const work = useWork();
  const history = useQuery({
    queryKey: [...WORK_KEY, 'status-history', item.equipment.id],
    queryFn: ({ signal }) => work!.get<{ events: StatusEvent[] }>(`/equipment/${item.equipment.id}/status-history`, signal),
    enabled: !!work && mode === 'history',
  });
  const jobs = useQuery({
    queryKey: [...WORK_KEY, 'jobs-for-status', item.equipment.id],
    queryFn: ({ signal }) => work!.get<{ items: JobSummary[] }>(`/jobs?equipmentId=${item.equipment.id}&limit=200`, signal),
    enabled: !!work && mode === 'update',
  });
  const [status, setStatus] = useState<'' | OperationalStatus>('');
  const [reason, setReason] = useState('');
  const [relatedJobId, setRelatedJobId] = useState('');
  // Keep the same key for an identical retry after a lost response; edited payloads are new commands.
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const save = useWorkCommand((w, body: object) => {
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };
    return w.command('POST', `/equipment/${item.equipment.id}/status`, body, attempt.current.key);
  }, onClose);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate({ status: status || null, reason: reason || null, relatedJobId: relatedJobId || null, expectedCurrentStatusChangeId: item.status.currentChangeId });
  };
  const conflict = save.error instanceof ApiError && save.error.code === 'status_changed';
  const heading = usePanelFocus<HTMLHeadingElement>();
  return (
    <div className="admin-card work-panel" role="region" aria-label={`${mode === 'history' ? 'Status history' : 'Update status'} of ${item.equipment.code}`}>
      <div className="work-panel-head"><h2 ref={heading} tabIndex={-1}>{mode === 'history' ? 'Status history' : 'Update status'}: {item.equipment.code}</h2><button type="button" className="btn btn-small" onClick={onClose}>Close</button></div>
      {mode === 'history' ? (
        history.isPending ? <LoadingState label="Loading status history" /> : history.isError ? <ErrorState error={history.error} onRetry={() => void history.refetch()} /> : (
          <table className="admin-table compact" data-testid="status-history">
            <thead><tr><th>When (Colombo)</th><th>Status</th><th>Previous</th><th>Duration</th><th>Reason</th><th>By</th><th>Related job</th></tr></thead>
            <tbody>{history.data.events.map((e) => (
              <tr key={e.id}><td>{colombo(e.effectiveUtc)}</td><td>{e.legacy ? `${e.status} (legacy record)` : LABEL[e.status]}{e.kind === 'initialization' ? ' (initial)' : ''}</td><td>{e.previousStatus ? LABEL[e.previousStatus] ?? e.previousStatus : '-'}</td>
                <td>{duration(e.durationSeconds)}{e.current ? ' (current)' : ''}</td><td className="small">{e.reason ?? ''}</td><td>{e.recordedBy?.displayName ?? '-'}</td><td className="small">{e.relatedJob?.number ?? ''}</td></tr>
            ))}</tbody>
          </table>
        )
      ) : (
        <form onSubmit={submit}>
          <p>Current: <StatusBadge status={item.status.current} /> since {colombo(item.status.sinceUtc)}.</p>
          <fieldset className="admin-status-choice"><legend>New status (choose)</legend>
            {(['readyForOps', 'isolated'] as const).filter((s) => s !== item.status.current).map((s) => (
              <label key={s} className="admin-check"><input type="radio" name="new-status" value={s} checked={status === s} onChange={() => setStatus(s)} /> {LABEL[s]}</label>
            ))}
          </fieldset>
          <Field label={status === 'isolated' ? 'Reason for Isolated (required)' : 'Reason (optional)'}><input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
          <Field label="Related special job (optional)">
            <select value={relatedJobId} onChange={(e) => setRelatedJobId(e.target.value)}>
              <option value="">None</option>
              {(jobs.data?.items ?? []).map((j) => <option key={j.id} value={j.id}>{j.number} {j.title}</option>)}
            </select>
          </Field>
          <ProblemText error={save.error} />
          {conflict ? <p className="small">Someone changed the status meanwhile. Close this panel to reload the current value, then decide again.</p> : null}
          <div className="admin-actions"><button type="submit" className="btn btn-primary" disabled={save.isPending || !status || (status === 'isolated' && !reason.trim())}>Save status</button></div>
        </form>
      )}
    </div>
  );
}
