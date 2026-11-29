import { SearchableSelect } from '../ui/SearchableSelect';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ApiError } from '../api/errors';
import { ErrorState, LoadingState } from '../app/states';
import { Field, Pill, STATUS_LABEL, colombo } from '../admin/common';
import { DrawingList, type DrawingItem } from '../files/FileViews';
import { Icon, Notice } from '../ui/u1';
import { KIND_LABEL, WORK_KEY, WORK_LABEL, query, useWork, useWorkSession } from './common';
import type { Target } from './JobDialogs';
import type { HistoryJob, HistoryResponse, InstallationView, LineView, Selectable, TargetLevel } from './types';

export function historyLink(equipmentId: string, scope?: TargetLevel, targetId?: string | null): string {
  return `/eq/jobs/special${query({ equipment: equipmentId, scope, target: scope && scope !== 'equipment' ? targetId : null })}`;
}

function installationText(i: InstallationView | null): string {
  if (!i) return 'Unknown (not tracked)';
  return `${i.itemDescription}${i.manufacturer ? ` · ${i.manufacturer}` : ''}${i.serialNumber ? ` · S/N ${i.serialNumber}` : ' · serial unknown'}`;
}

function removedText(l: LineView): string {
  if (l.removed.installation) return installationText(l.removed.installation);
  if (l.removed.itemKnown) return `${l.removed.description ?? ''} ${l.removed.serial ? `S/N ${l.removed.serial}` : ''}`.trim() || 'Described, no detail';
  return 'Unknown (not tracked)';
}

/**
 * EQ Jobs > Projects / Special > Scoped history (S08, HIS01-HIS05, JOB03). Equipment, main, sub or exact part history from the
 * server's de-duplicated query: repair/replacement work with only the lines inside the selection, each job's progression, the
 * installation events at a part and the manual status history of the equipment, kept apart. An empty selection is shown as
 * No work recorded, never as original or healthy.
 */
export function HistoryPart({ onAdd }: { onAdd: ((target: Target) => void) | null }) {
  const work = useWork();
  const session = useWorkSession();
  const [params, setParams] = useSearchParams();
  const equipmentId = params.get('equipment') ?? '';
  const scopeParam = params.get('scope');
  const scope = (scopeParam ?? 'equipment') as TargetLevel;
  const targetId = params.get('target') ?? '';
  const invalidScope = scope === 'equipment' ? !!targetId : !['main', 'sub', 'part'].includes(scope) || !targetId;
  const includeCancelled = params.get('cancelled') === '1';
  const [limit, setLimit] = useState(20);
  const select = (next: { scope?: TargetLevel; target?: string; cancelled?: boolean }) => {
    const p = new URLSearchParams(params);
    if (next.scope) p.set('scope', next.scope);
    if (next.target !== undefined) { if (next.target) p.set('target', next.target); else p.delete('target'); }
    if (next.cancelled !== undefined) { if (next.cancelled) p.set('cancelled', '1'); else p.delete('cancelled'); }
    setLimit(20);
    setParams(p, { replace: true });
  };

  const selectable = useQuery({
    queryKey: [...WORK_KEY, 'selectable', equipmentId],
    queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable?equipmentId=${equipmentId}`, signal),
    enabled: !!work && !!equipmentId,
  });
  const qs = query({ scope, targetId: scope === 'equipment' ? null : targetId, includeCancelled, limit: String(limit) });
  const history = useQuery({
    queryKey: [...WORK_KEY, 'history', equipmentId, qs],
    queryFn: ({ signal }) => work!.get<HistoryResponse>(`/equipment/${equipmentId}/history${qs}`, signal),
    enabled: !!work && !!equipmentId && !invalidScope,
    retry: (failures, error) => failures < 3 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
  });
  // Out-of-order guard (HIS05): only an answer that echoes the current selection is shown.
  const current = history.data && history.data.equipmentId === equipmentId && history.data.scope === scope && (scope === 'equipment' || history.data.targetId === targetId) ? history.data : null;
  const hasFleet = session.access.features.includes('eq.fleet.view');
  const positionId = scope === 'part' ? targetId : '';
  const drawings = useQuery({
    queryKey: [...WORK_KEY, 'equipment-documents', equipmentId, positionId],
    queryFn: ({ signal }) => work!.get<{ available: boolean; reason: string | null; family: DrawingItem[]; position: DrawingItem[] }>(`/equipment/${equipmentId}/documents${query({ positionId })}`, signal),
    enabled: !!work && !!current && hasFleet,
    retry: false,
  });

  const tree = selectable.data;
  const main = tree?.mains.find((m) => m.instanceId === (scope === 'main' ? targetId : current?.target.breadcrumb.find((c) => c.level === 'main')?.id));
  const subId = scope === 'sub' ? targetId : current?.target.breadcrumb.find((c) => c.level === 'sub')?.id ?? '';
  const sub = main?.subs.find((s) => s.instanceId === subId);
  if (equipmentId && (invalidScope || (history.error instanceof ApiError && (history.error.code === 'target_not_in_equipment' || history.error.fieldErrors.targetId)))) {
    return <Notice tone="warn" icon="alert" role="status"><p>The link selects a target that does not belong to {tree?.code ?? 'this equipment'} (422 target_not_in_equipment). Showing the equipment only.</p></Notice>;
  }
  const crumbs = current?.target.breadcrumb ?? [];
  const label = current ? [current.equipment.code, ...crumbs.filter(crumb => crumb.level !== 'equipment').map(crumb => crumb.name)].join(' / ') : '';
  const clear = new URLSearchParams(params);
  clear.delete('scope');
  clear.delete('target');

  return (
    <section className="panel panel-pad stack" aria-labelledby="scoped-history-title">
      <div className="row between">
        <h2 id="scoped-history-title">{label ? `History of ${label}` : 'Scoped history'}</h2>
        <div className="row">
          {onAdd && current?.equipment.lifecycle === 'active' ? <button type="button" className="btn-sm" onClick={() => onAdd({ level: scope, main: crumbs.find(crumb => crumb.level === 'main')?.id ?? '', sub: crumbs.find(crumb => crumb.level === 'sub')?.id ?? '', part: scope === 'part' ? targetId : '' })}><Icon name="plus" />Add special job here</button> : null}
          <Link className="btn btn-sm" to={{ search: clear.toString() }}><Icon name="x" />Clear scope</Link>
        </div>
      </div>
      {equipmentId ? (
        <>
          <div className="admin-toolbar" role="group" aria-label="History selection">
            {tree ? (
              <>
                <Field label="Main mechanism">
                  <SearchableSelect value={main?.instanceId ?? ''} onChange={(e) => select(e.target.value ? { scope: 'main', target: e.target.value } : { scope: 'equipment', target: '' })}>
                    <option value="">Whole equipment</option>
                    {tree.mains.map((m) => <option key={m.instanceId} value={m.instanceId}>{m.code} {m.name}</option>)}
                  </SearchableSelect>
                </Field>
                {main ? (
                  <Field label="Submechanism">
                    <SearchableSelect value={sub?.instanceId ?? ''} onChange={(e) => select(e.target.value ? { scope: 'sub', target: e.target.value } : { scope: 'main', target: main.instanceId })}>
                      <option value="">All of {main.code}</option>
                      {main.subs.map((s) => <option key={s.instanceId} value={s.instanceId}>{s.code} {s.name ?? ''}</option>)}
                    </SearchableSelect>
                  </Field>
                ) : null}
                {sub ? (
                  <Field label="Part (exact position)">
                    <SearchableSelect value={scope === 'part' ? targetId : ''} onChange={(e) => select(e.target.value ? { scope: 'part', target: e.target.value } : { scope: 'sub', target: sub.instanceId })}>
                      <option value="">All of {sub.code}</option>
                      {sub.positions.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}
                    </SearchableSelect>
                  </Field>
                ) : null}
              </>
            ) : null}
            <label className="admin-check"><input type="checkbox" checked={includeCancelled} onChange={(e) => select({ cancelled: e.target.checked })} /> Include cancelled</label>
          </div>
          {history.isError ? <ErrorState error={history.error} onRetry={() => void history.refetch()} />
            : !current ? <LoadingState label="Loading history for the current selection" />
            : <HistoryBody h={current} onMore={current.completedJobs.nextCursor ? () => setLimit(limit + 20) : null} />}
          {equipmentId && hasFleet && current ? (
            <section aria-labelledby="drawings-title">
              <h2 id="drawings-title">Technical drawings</h2>
              {drawings.isPending ? <LoadingState label="Loading drawings" />
                : drawings.isError ? <p className="muted" role="alert">{drawings.error instanceof ApiError && drawings.error.status === 403 ? 'Drawings need the EQ Fleet view.' : 'Drawings could not be loaded.'}</p>
                : !drawings.data.available ? <p className="muted">No verified model is assigned to this equipment item, so no model drawings are shown.</p>
                : (
                  <>
                    {scope === 'part' ? <><h3>Cited for this part</h3><DrawingList items={drawings.data.position} caption="Drawings cited for the selected part" empty="No drawing page is cited for this part." /></> : null}
                    <h3>Model family drawings and manuals</h3>
                    <DrawingList items={drawings.data.family} caption="Drawings of the model family" empty="No drawings are registered for this model family." />
                  </>
                )}
            </section>
          ) : null}
        </>
      ) : <p className="muted">Choose an equipment item in the filters above. History always belongs to one equipment item.</p>}
    </section>
  );
}

function HistoryBody({ h, onMore }: { h: HistoryResponse; onMore: (() => void) | null }) {
  const crumbs = h.target.breadcrumb.map((c) => (c.code && c.level !== 'equipment' ? `${c.code} ${c.name}` : c.name)).join(' > ');
  return (
    <div data-testid="history-body">
      <p><strong>{crumbs}</strong>{h.scope === 'part' ? ' (exact position)' : h.scope === 'equipment' ? '' : ' (including its parts)'}</p>
      {h.emptyState === 'noWorkRecorded' ? (
        <p className="placeholder" data-testid="history-empty">No work recorded for this selection. This does not mean the component is original, healthy or never replaced.</p>
      ) : null}

      {h.position ? (
        <section aria-labelledby="installed-title">
          <h2 id="installed-title">Current installation</h2>
          {h.position.current.length === 0 ? <p className="muted">Installed item unknown.</p> : (
            <ul>{h.position.current.map((i) => <li key={i.id}>{installationText(i)} · {i.remainingQuantity} {i.uom} · installed {i.installedOn ?? 'date unknown'}{i.installedByJob ? ` (${i.installedByJob.number})` : ''}</li>)}</ul>
          )}
          {h.target.isMajorSparePart ? <p className="small"><Link to="/eq/jobs/spare-parts">Spare-part condition history</Link> is kept in Spare parts condition.</p> : null}
          <h3>Installation events</h3>
          {(h.installationEvents ?? []).length === 0 ? <p className="muted">No installation events recorded.</p> : (
            <table className="admin-table compact" data-testid="installation-events">
              <thead><tr><th>#</th><th>Kind</th><th>Work date</th><th>Removed</th><th>Job</th><th>State</th></tr></thead>
              <tbody>{(h.installationEvents ?? []).map((e) => (
                <tr key={e.id}>
                  <td>{e.sequence}</td><td>{e.kind}{e.mode === 'partial' ? ' (partial)' : ''}</td><td>{e.businessDate ?? 'unknown'}</td>
                  <td className="small">{e.removedUnknown ? 'Unknown (not tracked)' : e.removedItemKnown ? `${e.removedItemDescription ?? ''} ${e.removedItemSerial ?? ''}`.trim() : e.removedInstallationId ? installationText(h.position?.installations.find((i) => i.id === e.removedInstallationId) ?? null) : '-'}</td>
                  <td>{e.job ? <Link to={`/eq/jobs/special/${e.job.id}`}>{e.job.number}</Link> : 'Register entry'}</td>
                  <td>{e.voided ? <Pill tone="muted">Voided by correction</Pill> : 'Recorded'}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      ) : null}

      <section aria-labelledby="open-title">
        <h2 id="open-title">Open work ({h.counts.openJobs})</h2>
        {h.openJobs.length === 0 ? <p className="muted">No pending or current special jobs.</p> : h.openJobs.map((j) => <HistoryJobCard key={j.id} job={j} scope={h.scope} />)}
      </section>
      <section aria-labelledby="done-title">
        <h2 id="done-title">Completed work ({h.counts.completedJobs})</h2>
        {h.completedJobs.items.length === 0 ? <p className="muted">No completed special jobs.</p> : h.completedJobs.items.map((j) => <HistoryJobCard key={j.id} job={j} scope={h.scope} />)}
        {onMore ? <button type="button" className="btn" onClick={onMore}>Show more completed work</button> : null}
      </section>

      {h.statusChanges ? (
        <section aria-labelledby="status-title">
          <h2 id="status-title">Operational status history (manual)</h2>
          <table className="admin-table compact" data-testid="status-history">
            <thead><tr><th>Since</th><th>Status</th><th>Reason</th><th>By</th></tr></thead>
            <tbody>{h.statusChanges.map((s) => (
              <tr key={s.id}><td>{colombo(s.effectiveUtc)}</td><td>{STATUS_LABEL[s.status as keyof typeof STATUS_LABEL] ?? s.status}{s.legacy ? ' (legacy)' : ''}{s.current ? ' · current' : ''}</td><td>{s.reason ?? '-'}</td><td>{s.recordedBy?.displayName ?? '-'}</td></tr>
            ))}</tbody>
          </table>
        </section>
      ) : null}
    </div>
  );
}

function HistoryJobCard({ job, scope }: { job: HistoryJob; scope: TargetLevel }) {
  const other = job.lines.filter((l) => l.state === 'committed').length - job.matchingLines.length;
  return (
    <article className="work-card" data-testid="history-job">
      <div className="work-card-head">
        <Link to={`/eq/jobs/special/${job.id}`}>{job.number}</Link> <Pill>{KIND_LABEL[job.kind]}</Pill> <Pill tone={job.workStatus === 'completed' ? 'ok' : 'neutral'}>{WORK_LABEL[job.workStatus]}</Pill>
        {job.isCancelled ? <Pill tone="muted">Cancelled</Pill> : null}{job.corrections.length > 0 ? <Pill tone="warn">Corrected {job.corrections.length}x</Pill> : null}
      </div>
      <div>{job.title}</div>
      <div className="muted small">{job.completedOn ? `Completed ${job.completedOn}` : `Created ${job.createdOn}`}{job.equipmentTypeCode ? ` · shared ${job.equipmentTypeCode} job` : ''}</div>
      {job.matchingLines.length > 0 ? (
        <table className="admin-table compact">
          <thead><tr><th>Position</th><th>Date</th><th>Removed</th><th>Installed</th><th>Qty</th></tr></thead>
          <tbody>{job.matchingLines.map((l) => (
            <tr key={l.id}><td>{l.position.displayName}<div className="muted small">{l.position.mainCode} / {l.position.subCode}</div></td><td>{l.replacedOn}</td><td className="small">{removedText(l)}</td><td className="small">{l.itemDescription}{l.serialNumber ? ` · S/N ${l.serialNumber}` : ' · serial unknown'}</td><td>{l.quantity} {l.uom}</td></tr>
          ))}</tbody>
        </table>
      ) : null}
      {job.supersededLines.length > 0 ? <p className="small muted">Superseded by correction: {job.supersededLines.map((l) => `${l.position.displayName} (${l.itemDescription}${l.serialNumber ? `, S/N ${l.serialNumber}` : ''})`).join('; ')}</p> : null}
      {scope !== 'equipment' && other > 0 ? <p className="small muted">{other} more line(s) of this job are outside the selection; open the job for the full record.</p> : null}
      <details>
        <summary>Job progression ({job.progress.length})</summary>
        <ol className="work-timeline">{[...job.progress].reverse().map((e) => <li key={e.id}><strong>{e.kind}</strong>{e.percent !== null ? ` ${e.previousPercent ?? '-'}% -> ${e.percent}%` : ''}{e.businessDate ? ` (work date ${e.businessDate})` : ''} · {e.actor.displayName}, {colombo(e.occurredUtc)}{e.reason ? `: ${e.reason}` : ''}</li>)}</ol>
      </details>
    </article>
  );
}
