import { SearchableSelect } from '../ui/SearchableSelect';
import { useRef, useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ApiError } from '../api/errors';
import { newIdempotencyKey } from '../api/dataSource';
import { apiUrl } from '../app/paths';
import { ErrorState, LoadingState } from '../app/states';
import { Field, ProblemText } from '../admin/common';
import type { OperationalStatus } from '../admin/types';
import { Dialog, FleetArt, Icon, KpiTiles, Notice, STATUS, StatusBadge, TYPE_LABEL, fmtInstant, statusLabel } from '../ui/u1';
import { WORK_KEY, WorkUnavailable, duration, query, useWork, useWorkCommand, useWorkRights } from './common';
import { JobsFrame, JobsFilterBar } from './JobsFrame';
import type { JobSummary, StatusEvent, StatusSummary } from './types';

export interface BoardItem { equipment: { id: string; code: string; name: string | null; type: string }; status: StatusSummary; isolated: boolean }

interface ChangeItem { equipment: { id: string; code: string }; event: StatusEvent }

/**
 * EQ Jobs > EQ status (S03, S21) in the U1-approved layout (U1-C79; U2-C01): Ready for OPS / Long term isolated EQ tiles that filter,
 * the shared filter bar with the history date range, one table per equipment type with Isolated first, and the status history.
 * Exactly Ready for OPS or Isolated, changed only by an explicit authorized manual command with actor, time and reason.
 */
export function StatusPart() {
  const work = useWork();
  const rights = useWorkRights();
  const [params, setParams] = useSearchParams();
  const filter = { type: params.get('type') ?? '', q: params.get('q') ?? '', equipmentId: params.get('equipment') ?? '', status: params.get('status') ?? '', from: params.get('from') ?? '', to: params.get('to') ?? '' };
  function setFilter(patch: Partial<typeof filter>) { const p = new URLSearchParams(params); for (const [key, value] of Object.entries(patch)) { const name = key === 'equipmentId' ? 'equipment' : key; if (value) p.set(name, value); else p.delete(name); } setParams(p); }
  const [updating, setUpdating] = useState<BoardItem | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const qs = query({ type: filter.type, q: filter.q });
  const board = useQuery({
    queryKey: [...WORK_KEY, 'status-board', qs],
    queryFn: ({ signal }) => work!.get<{ items: BoardItem[]; counts: { active: number; readyForOps: number; isolated: number }; generatedUtc: string }>(`/status-board${qs}`, signal),
    enabled: !!work,
  });
  const changesQs = query({ type: filter.type, equipmentId: filter.equipmentId, from: filter.from, to: filter.to, limit: '200' });
  const changes = useQuery({
    queryKey: [...WORK_KEY, 'status-changes', changesQs],
    queryFn: ({ signal }) => work!.get<{ items: ChangeItem[]; total: number }>(`/status-changes${changesQs}`, signal),
    enabled: !!work && historyOpen,
  });
  const base = (board.data?.items ?? []).filter((i) => !filter.equipmentId || i.equipment.id === filter.equipmentId);
  const shown = base.filter((i) => !filter.status || i.status.current === filter.status);
  const count = (k: string, list = base) => list.filter((i) => i.status.current === k).length;
  const types = (['QC', 'RTG', 'ES'] as const).filter((t) => shown.some((i) => i.equipment.type === t));
  return (
    <JobsFrame part="status">
      {!work ? <WorkUnavailable /> : (
        <>
          {board.data ? (
            <KpiTiles label="Status counts (select to filter)" defs={(['readyForOps', 'isolated'] as const).map((k) => ({
              k, n: count(k), text: STATUS[k].category, icon: STATUS[k].icon, pressed: filter.status === k,
              title: `Show only ${STATUS[k].label} equipment. Status is set manually by the EQ Team or an Admin.`, onClick: () => setFilter({ status: filter.status === k ? '' : k }),
            }))} />
          ) : null}
          <JobsFilterBar type={filter.type} equipmentId={filter.equipmentId} q={filter.q} placeholder="Code, name, status or reason"
            active={Object.values(filter).some(Boolean)} onClear={() => setParams(new URLSearchParams())} onChange={(patch) => setFilter(patch)}
            fields={<>
              <div className="field" title="Applies to the status history only"><label htmlFor="flt-from">From</label><input id="flt-from" type="date" value={filter.from} onChange={(e) => setFilter({ from: e.target.value })} /></div>
              <div className="field" title="Applies to the status history only"><label htmlFor="flt-to">To</label><input id="flt-to" type="date" value={filter.to} onChange={(e) => setFilter({ to: e.target.value })} /></div>
            </>}
            actions={<>
              {rights.export ? <a className="btn btn-sm" href={apiUrl(`/exports/eq-status.xlsx${qs}`)} download title="Download the rows shown as a spreadsheet"><Icon name="download" />Export</a> : null}
              {!rights.write ? <span className="tag gold" title="Your role can view the status but not change it">Read-only</span> : null}
            </>} />
          {updating ? <StatusDialog key={updating.equipment.id} item={updating} onClose={() => { setUpdating(null); void board.refetch(); }} /> : null}
          {board.isPending ? <LoadingState label="Loading equipment status" /> : board.isError ? <ErrorState error={board.error} onRetry={() => void board.refetch()} /> : types.length === 0 ? (
            <div className="panel empty"><Icon name="search" /><p>No equipment matches these filters.</p></div>
          ) : types.map((t) => {
            const all = base.filter((i) => i.equipment.type === t);
            const rows = shown.filter((i) => i.equipment.type === t).sort((a, b) => (a.status.current === 'isolated' ? 0 : 1) - (b.status.current === 'isolated' ? 0 : 1) || a.equipment.code.localeCompare(b.equipment.code));
            return (
              <section key={t} className={`fleet-group g-${t.toLowerCase()}`} aria-labelledby={`sg-${t}`}>
                <header>
                  <span className="g-art" aria-hidden="true"><FleetArt type={t} /></span><h2 id={`sg-${t}`}>{TYPE_LABEL[t]}</h2><span className="g-n">{rows.length}</span>
                  <span className="mini-counts">
                    <span className="badge st-readyForOps" title={`Ready for OPS: ${count('readyForOps', all)}`}><Icon name="check-circle" />{count('readyForOps', all)}</span>
                    <span className="badge st-isolated" title={`Isolated: ${count('isolated', all)}`}><Icon name="octagon-x" />{count('isolated', all)}</span>
                  </span>
                </header>
                <div className="panel table-wrap">
                  <table className="status-board" data-testid="status-board">
                    <caption className="sr-only">Manual status of {TYPE_LABEL[t]}, Isolated first</caption>
                    <thead><tr>{['Equipment', 'Status', 'In status', 'Reason', 'Updated by'].map((c) => <th key={c} scope="col">{c}</th>)}<th scope="col" className="act-col"><span className="sr-only">Actions</span></th></tr></thead>
                    <tbody>{rows.map((i) => (
                      <tr key={i.equipment.id} data-eq={i.equipment.id} className={i.status.current === 'isolated' ? 'iso-row' : undefined}>
                        <th scope="row"><Link to={`/eq/equipment/${i.equipment.id}`} title={i.equipment.name ?? undefined}>{i.equipment.code}</Link></th>
                        <td><StatusBadge status={i.status.current} /> <ApprovalBadge target={`equipment:${i.equipment.id}`} /></td>
                        <td title={`Since ${fmtInstant(i.status.sinceUtc)}`}>{duration(i.status.durationSeconds)}</td>
                        <td className="reason">{i.status.reason ?? '—'}{i.status.relatedJob ? <span className="small muted"> · <Link to={`/eq/jobs/special/${i.status.relatedJob.id}`}>{i.status.relatedJob.number}</Link></span> : null}</td>
                        <td className="small muted">{i.status.changedBy?.displayName ?? '—'}</td>
                        <td className="act-col">{rights.write ? <button type="button" className="btn-sm" onClick={() => setUpdating(i)}><Icon name="edit" />Update<span className="sr-only"> status of {i.equipment.code}</span></button> : null}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </section>
            );
          })}
          <details className="panel status-hist" open={historyOpen} onToggle={(e) => setHistoryOpen((e.currentTarget as HTMLDetailsElement).open)}>
            <summary><h2 id="sth-h">Status history</h2>{changes.data ? <span className="g-n">{changes.data.total}</span> : null}</summary>
            {!historyOpen ? null : changes.isPending ? <LoadingState label="Loading status history" /> : changes.isError ? <ErrorState error={changes.error} onRetry={() => void changes.refetch()} /> : changes.data.items.length === 0 ? (
              <p className="muted small" style={{ margin: '.5rem .8rem' }}>No status changes in this selection.</p>
            ) : (
              <div className="table-wrap">
                <table data-testid="status-history">
                  <caption className="sr-only">Recorded manual status and labelled legacy events</caption>
                  <thead><tr>{['When', 'Equipment', 'Change', 'By', 'Reason', 'Related job'].map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
                  <tbody>{changes.data.items.map(({ equipment, event: c }) => (
                    <tr key={c.id}>
                      <td>{fmtInstant(c.effectiveUtc)}</td><th scope="row">{equipment.code}</th>
                      <td>{c.previousStatus ? `${statusLabel(c.previousStatus)} → ` : 'First: '}<StatusBadge status={c.status} />{c.legacy ? <span className="tag" style={{ marginLeft: '.3rem' }} title="Recorded before manual status was introduced">Legacy</span> : null}</td>
                      <td>{c.recordedBy?.displayName ?? 'Recorded legacy source'}</td><td>{c.reason ?? '—'}</td>
                      <td>{c.relatedJob ? <Link to={`/eq/jobs/special/${c.relatedJob.id}`}>{c.relatedJob.number}</Link> : '—'}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </details>
          <p className="muted small">The status persists until the next authorized manual change. Job completion, cancellation, spare-part dates and FAC records never change it.</p>
        </>
      )}
    </JobsFrame>
  );
}

/** Update status dialog: a reason is required for each transition; a related special job is optional. */
export function StatusDialog({ item, onClose }: { item: BoardItem; onClose: () => void }) {
  const work = useWork();
  const jobs = useQuery({
    queryKey: [...WORK_KEY, 'jobs-for-status', item.equipment.id],
    queryFn: ({ signal }) => work!.get<{ items: JobSummary[] }>(`/jobs?equipmentId=${item.equipment.id}&limit=200`, signal),
    enabled: !!work,
  });
  const [status, setStatus] = useState<'' | OperationalStatus>('');
  const [reason, setReason] = useState('');
  const [relatedJobId, setRelatedJobId] = useState('');
  // Keep the same key for an identical retry after a lost response; edited payloads are new commands.
  const attempt = useRef<{ payload: string; key: string } | null>(null);
  const save = useWorkCommand((w, body: object) => {
    const payload = JSON.stringify(body);
    if (attempt.current?.payload !== payload) attempt.current = { payload, key: newIdempotencyKey() };
    return w.command('POST', `/equipment/${item.equipment.id}/status`, body, attempt.current.key);
  }, onClose);
  const submit = () => save.mutate({ status: status || null, reason: reason || null, relatedJobId: relatedJobId || null, expectedCurrentStatusChangeId: item.status.currentChangeId });
  const conflict = save.error instanceof ApiError && save.error.code === 'status_changed';
  return (
    <Dialog title={`Update status - ${item.equipment.code}`} onClose={onClose} labelledBy="status-dlg-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={save.isPending || !status || !reason.trim()} onClick={submit}>{save.isPending ? 'Working...' : 'Save status'}</button></>}>
      <Notice tone="info"><p>Current: <StatusBadge status={item.status.current} /> since {fmtInstant(item.status.sinceUtc)}. The status stays until the next manual change; jobs never change it.</p></Notice>
      <fieldset><legend>New status *</legend><div className="stack">
        {(['readyForOps', 'isolated'] as const).filter((s) => s !== item.status.current).map((s) => (
          <label key={s} className="check"><input type="radio" name="new-status" value={s} checked={status === s} onChange={() => setStatus(s)} /><StatusBadge status={s} />{s === 'isolated' ? ' (Long term isolated EQ)' : ''}</label>
        ))}
      </div></fieldset>
      <Field label={status === 'isolated' ? 'Reason for Isolated (required)' : 'Reason (required)'}><textarea rows={2} required value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} /></Field>
      <Field label="Related special job (optional)">
        <SearchableSelect value={relatedJobId} onChange={(e) => setRelatedJobId(e.target.value)}>
          <option value="">None</option>
          {(jobs.data?.items ?? []).map((j) => <option key={j.id} value={j.id}>{j.number} {j.title}</option>)}
        </SearchableSelect>
      </Field>
      <ProblemText error={save.error} />
      {conflict ? <p className="small">Someone changed the status meanwhile. Close this dialog to reload the current value, then decide again.</p> : null}
    </Dialog>
  );
}
