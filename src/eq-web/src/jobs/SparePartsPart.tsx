import { useEffect, useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Field, ProblemText } from '../admin/common';
import { Dialog, FleetArt, Icon, KpiTiles, Notice, fmtDate, fmtInstant } from '../ui/u1';
import { WORK_KEY, WorkUnavailable, query, useEquipmentList, useWork, useWorkCommand, useWorkRights } from './common';
import { JobsFrame, JobsFilterBar } from './JobsFrame';
import type { Selectable, SparePartRow, TargetLevel } from './types';
import { AddMajorComponent } from './AddMajorComponent';
import { RegisterExistingPart } from './RegisterExistingPart';

export function sparePartsLink(equipmentId: string, scope: TargetLevel | 'group', targetId: string | null): string {
  return `/eq/jobs/spare-parts${query({ equipment: equipmentId, ...(scope === 'equipment' ? {} : { [scope]: targetId }) })}`;
}

const WHY: Record<string, string> = {
  conditionNotRecorded: 'No prediction (condition not recorded)',
  commissioningDateUnknown: 'No prediction (commissioning date unknown)',
  expectedLifeNotSet: 'No prediction (expected life not set)',
};

const RULE = 'Next replacement = fitted date + expected life (Original parts count from the commissioning date). No date or life: no estimate. Calendar estimate only, not a condition assessment.';
const FLAG: Record<string, [string, string, string]> = { overdue: ['Overdue', 'red', 'alert'], dueSoon: ['Due soon', 'gold', 'clock'] };
const flagChoices = [['', 'All'], ['overdue', 'Overdue'], ['dueSoon', 'Due soon'], ['ok', 'OK'], ['notRecorded', 'Not recorded']] as const;
const flagOf = (row: SparePartRow) => row.condition ? row.flag ?? 'ok' : 'notRecorded';
const flagRank = (row: SparePartRow) => flagOf(row) === 'overdue' ? 0 : flagOf(row) === 'dueSoon' ? 1 : 2;

function daysBetween(fromIso: string, toIso: string): number {
  const [a, b] = [fromIso, toIso].map((d) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y!, m! - 1, dd!); });
  return Math.round((b! - a!) / 86400000);
}

/**
 * EQ Jobs > Spare parts condition (S22, APPROVED_REQUIREMENTS s5B) in the U1-approved layout (U1-C47/C69/C79): flag tiles that filter,
 * the shared filter bar, and one compact register grouped by equipment with History and Update condition side by side.
 */
export function SparePartsPart() {
  const work = useWork();
  const rights = useWorkRights();
  const [params, setParams] = useSearchParams();
  const filter = { equipmentId: params.get('equipment') ?? '', type: params.get('type') ?? '', flag: params.get('flag') ?? '', q: params.get('q') ?? '' };
  const mainId = params.get('main');
  const subId = params.get('sub');
  const partId = params.get('part');
  const groupId = params.get('group');
  const scoped = !!filter.equipmentId && !!(mainId || subId || partId);
  const needsTree = scoped && !!(mainId || subId);
  const withoutScope = () => { const next = new URLSearchParams(params); for (const key of ['main', 'sub', 'part', 'group']) next.delete(key); return next; };
  function setFilter(next: typeof filter) { const p = next.equipmentId === filter.equipmentId ? new URLSearchParams(params) : withoutScope(); for (const [key, value] of Object.entries(next)) { const name = key === 'equipmentId' ? 'equipment' : key; if (value) p.set(name, value); else p.delete(name); } setParams(p); }
  const [adding, setAdding] = useState<'component' | 'position' | null>(null);
  const [updating, setUpdating] = useState<SparePartRow | null>(null);
  const [historyOpen, setHistoryOpen] = useState<Set<string>>(() => new Set());
  const equipment = useEquipmentList();
  const hasLegacyAssets = equipment.data?.items.some(asset => asset.lifecycle === 'active' && asset.type !== 'QC'
    && (!filter.type || asset.type === filter.type) && (!filter.equipmentId || asset.id === filter.equipmentId));
  const qs = query({ equipmentId: filter.equipmentId, type: filter.type, q: filter.q, groupId });
  const exportQs = query({ equipmentId: filter.equipmentId, type: filter.type, q: filter.q, flag: filter.flag, groupId });
  const list = useQuery({
    queryKey: [...WORK_KEY, 'spare-parts', qs],
    queryFn: ({ signal }) => work!.get<{ rows: SparePartRow[]; truncated?: boolean; dueSoonDays: number; businessDate: string }>(`/spare-parts${qs}`, signal),
    enabled: !!work,
  });
  const toggleHistory = (id: string) => setHistoryOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pick = (flag: string) => () => setFilter({ ...filter, flag: flag && filter.flag === flag ? '' : flag });
  const tree = useQuery({
    queryKey: [...WORK_KEY, 'selectable', filter.equipmentId],
    queryFn: ({ signal }) => work!.get<Selectable>(`/catalog/selectable${query({ equipmentId: filter.equipmentId })}`, signal),
    enabled: !!work && needsTree,
  });
  const mains = tree.data?.equipmentId === filter.equipmentId ? tree.data.mains : [];
  const subs = mains.filter(main => !mainId || main.instanceId === mainId).flatMap(main => main.subs).filter(sub => !subId || sub.instanceId === subId);
  const positions = new Set(subs.flatMap(sub => sub.positions.map(position => position.id)));
  const rows = (list.data?.rows ?? []).filter(row => !scoped || (row.equipment.id === filter.equipmentId && (!partId || row.position.id === partId) && (!needsTree || positions.has(row.position.id))));
  const counts = { '': rows.length, overdue: 0, dueSoon: 0, ok: 0, notRecorded: 0 };
  for (const row of rows) counts[flagOf(row)]++;
  const byEquipment = new Map<string, { eq: SparePartRow['equipment']; rows: SparePartRow[] }>();
  for (const row of rows) {
    let group = byEquipment.get(row.equipment.id);
    if (!group) {
      group = { eq: row.equipment, rows: [] };
      byEquipment.set(row.equipment.id, group);
    }
    if (!filter.flag || flagOf(row) === filter.flag) group.rows.push(row);
  }
  const groups = [...byEquipment.values()].filter(group => group.rows.length);
  for (const group of groups) group.rows.sort((first, second) => flagRank(first) - flagRank(second));
  const COLS = 8;

  return (
    <JobsFrame part="spare-parts">
      {!work ? <WorkUnavailable /> : (
        <>
          {list.data && (!needsTree || tree.data) ? (
            <KpiTiles label="Spare-part flags (select to filter)" defs={[
              { k: 'registered', n: counts[''], text: 'Registered', icon: 'list', pressed: !filter.flag, title: 'Show all registered major spare parts', onClick: pick('') },
              { k: 'overdue', n: counts.overdue, text: 'Overdue', icon: 'alert', pressed: filter.flag === 'overdue', title: `Next predicted replacement date has passed. ${RULE}`, onClick: pick('overdue') },
              { k: 'dueSoon', n: counts.dueSoon, text: 'Due soon', icon: 'clock', pressed: filter.flag === 'dueSoon', title: `Replacement predicted within ${list.data.dueSoonDays} days (Admin setting). ${RULE}`, onClick: pick('dueSoon') },
              { k: 'notRecorded', n: counts.notRecorded, text: 'Not recorded', icon: 'dashed', pressed: filter.flag === 'notRecorded', title: 'Condition not recorded yet, so there is no replacement estimate', onClick: pick('notRecorded') },
            ]} />
          ) : null}
          <JobsFilterBar type={filter.type} equipmentId={filter.equipmentId} q={filter.q} placeholder="Part, hierarchy or equipment"
            active={!!(filter.type || filter.equipmentId || filter.q || filter.flag || groupId)} onClear={() => setParams(new URLSearchParams())}
            onChange={(patch) => setFilter({ ...filter, ...patch })}
            fields={<div className="field"><label htmlFor="spare-flag">Flag</label>
              <select id="spare-flag" aria-label="Filter spare parts by flag" title="Not recorded means no condition is recorded" value={filter.flag} onChange={event => setFilter({ ...filter, flag: event.target.value })}>
                {flagChoices.map(([value, label]) => <option key={value} value={value}>{list.data ? `${label} (${counts[value]})` : label}</option>)}
              </select>
            </div>}
            actions={<>
              {rights.export && (scoped || filter.flag === 'ok'
                ? <button type="button" className="btn-sm" disabled title={scoped ? 'Export is not available for a component scope' : 'Export is not available for the OK filter'}><Icon name="download" />Export</button>
                : <a className="btn btn-sm" href={apiUrl(`/exports/spare-parts.xlsx${exportQs}`)} download title="Download matching register rows as a spreadsheet"><Icon name="download" />Export</a>)}
              {rights.write ? <>
                {hasLegacyAssets ? <button type="button" className="btn-sm" onClick={() => setAdding('position')}>Register existing position</button> : null}
                <button type="button" className="btn-sm primary" onClick={() => setAdding('component')}><Icon name="plus" />Add major component</button>
              </> : <span className="tag gold" title="Your role can view the register but not change it">Read-only</span>}
            </>} />
          {scoped ? <div className="row"><span className="small muted">{partId ? 'Selected part' : subId ? 'Selected submechanism' : 'Selected main mechanism'}</span><button type="button" className="btn-sm" onClick={() => setParams(withoutScope())}><Icon name="x" />Clear scope</button></div> : null}
          {list.data?.truncated ? <p className="small muted" role="status">Showing the first {rows.length.toLocaleString()} positions. Filter by equipment, type or search to see more.</p> : null}
          {adding === 'component' ? <AddMajorComponent equipmentId={filter.equipmentId} onDone={() => setAdding(null)} /> : null}
          {adding === 'position' ? <RegisterExistingPart equipmentId={filter.equipmentId} scope={scoped ? { mainId, subId, partId } : undefined} onDone={() => setAdding(null)} /> : null}
          {updating ? <RowPanel row={updating} onClose={() => setUpdating(null)} /> : null}
          {list.isPending || (needsTree && tree.isPending) ? <LoadingState label="Loading the spare-part register" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : needsTree && tree.isError ? <ErrorState error={tree.error} onRetry={() => void tree.refetch()} /> : groups.length === 0 ? (
            <div className="panel empty"><Icon name="cube" /><p>No major spare parts match. {rights.write ? 'Use Add major component to register one.' : 'The EQ Team or an Admin adds them.'} Nothing is assumed original or healthy.</p></div>
          ) : (
            <div className="panel table-wrap">
              <table className="spare-table compact" data-testid="spare-parts-table">
                <caption className="sr-only">Spare-part condition register, grouped by equipment</caption>
                <thead><tr>
                  {([['Part', null], ['Condition', null], ['Brand · model', 'Serial number on hover'], ['Fitted', 'Replacement date; Original parts count from the commissioning date'], ['Life', 'Expected life in months (* = equipment override)'], ['Next replacement', RULE], ['Flag', null]] as const).map(([t, tip]) => <th key={t} scope="col" title={tip ?? undefined}>{t}</th>)}
                  <th scope="col" className="act-col"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {groups.flatMap((g) => {
                    const over = g.rows.filter((r) => flagOf(r) === 'overdue').length, soon = g.rows.filter((r) => flagOf(r) === 'dueSoon').length;
                    return [
                      <tr key={`g-${g.eq.id}`} className="grp-row"><th colSpan={COLS} scope="colgroup">
                        <span className="g-art" aria-hidden="true"><FleetArt type={g.eq.type} /></span>
                        <Link to={`/eq/equipment/${g.eq.id}`} className="grp-code">{g.eq.code}</Link>
                        <span className="g-n" title="Registered major spare parts shown">{g.rows.length}</span>
                        {over ? <span className="grp-flag over" title={`${over} overdue`}><Icon name="alert" />{over}</span> : null}
                        {soon ? <span className="grp-flag soon" title={`${soon} due soon`}><Icon name="clock" />{soon}</span> : null}
                      </th></tr>,
                      ...g.rows.flatMap((r) => {
                        const open = historyOpen.has(r.position.id);
                        const days = r.nextPredictedReplacement && list.data ? daysBetween(list.data.businessDate, r.nextPredictedReplacement) : null;
                        const path = r.position.mechanism ? [r.position.mechanism, r.position.majorAssembly, r.position.subAssembly].filter(Boolean).join(' / ') : `${r.position.mainCode}/${r.position.subCode}`;
                        const tip = [r.sparePartType?.name, path, r.remarks ? `Remarks: ${r.remarks}` : null].filter(Boolean).join(' · ');
                        const rowEls = [
                          <tr key={r.position.id} className={r.flag === 'overdue' ? 'overdue-row' : ''} data-pos={r.position.id}>
                            <th scope="row" title={tip}>
                              {r.position.displayName} <ApprovalBadge target={`position:${r.position.id}`} />
                              {r.remarks ? <span className="rem-ic" tabIndex={0} role="img" aria-label={`Remarks: ${r.remarks}`} title={r.remarks}><Icon name="file" /></span> : null}
                            </th>
                            <td>{r.condition ? <span className={`tag ${r.condition === 'replaced' ? 'green' : ''}`}>{r.condition === 'replaced' ? (r.replacedPartial ? 'Replaced (partial)' : 'Replaced') : 'Original'}</span> : <span className="tag dashed">Not recorded</span>}</td>
                            <td title={r.condition ? `Serial: ${r.serialNumber ?? 'unknown'}${r.itemDescription ? ` · ${r.itemDescription}` : ''}` : undefined}>{r.condition ? <>{r.brand ?? 'Unknown brand'}{r.modelOrPartNumber ? <span className="muted"> · {r.modelOrPartNumber}</span> : null}</> : r.brand ?? '—'}</td>
                            <td title={r.condition === 'original' ? (r.equipment.commissionedOn ? `Commissioned ${fmtDate(r.equipment.commissionedOn)}` : 'Commissioning date unknown') : undefined}>{r.replacedOn ? fmtDate(r.replacedOn) : r.condition === 'original' ? 'Original' : '—'}</td>
                            <td title={r.expectedLifeSource === 'workbook' ? 'QC workbook' : r.expectedLifeSource === 'position' ? 'Expected life set for this equipment' : r.expectedLifeMonths == null ? 'Expected life not set' : 'Part-type default'}>{r.expectedLifeMonths != null ? `${r.expectedLifeMonths} mo${r.expectedLifeSource === 'position' ? '*' : ''}` : '—'}</td>
                            <td title={r.nextPredictedReplacement ? undefined : WHY[r.predictionUnavailableReason ?? ''] ?? undefined}>{r.nextPredictedReplacement ? <>{fmtDate(r.nextPredictedReplacement)}{days !== null ? <span className="small muted"> · {days < 0 ? `${Math.abs(days)} d ago` : `in ${days} d`}</span> : null}</> : <span className="muted">—</span>}</td>
                            <td>{r.flag ? <span className={`tag ${FLAG[r.flag]![1]}`}><Icon name={FLAG[r.flag]![2]} /> {FLAG[r.flag]![0]}</span> : null}</td>
                            <td className="act-col"><div className="row-acts">
                              <button type="button" className="btn-sm icon-btn" aria-expanded={open} title={`${open ? 'Hide' : 'Show'} change history`} onClick={() => toggleHistory(r.position.id)}><Icon name="history" /><span className="sr-only">History</span></button>
                              {rights.write && r.equipment.lifecycle === 'active' ? <button type="button" className="btn-sm icon-btn" title="Update condition (replacement, amendment or remarks)" onClick={() => setUpdating(r)}><Icon name="edit" /><span className="sr-only">Update condition</span></button> : null}
                            </div></td>
                          </tr>,
                        ];
                        if (open) rowEls.push(<tr key={`h-${r.position.id}`} className="hist-row"><td colSpan={COLS}><section className="stack" aria-label={`History of ${r.position.displayName} (${r.equipment.code})`}><SpareHistory row={r} /></section></td></tr>);
                        return rowEls;
                      }),
                    ];
                  })}
                </tbody>
              </table>
            </div>
          )}
          {list.data ? <p className="muted small">Next predicted replacement is a calendar estimate from the expected life, not a condition assessment. Business date {fmtDate(list.data.businessDate)} (Asia/Colombo).</p> : null}
        </>
      )}
    </JobsFrame>
  );
}

type HistorySnapshot = Pick<SparePartRow, 'condition' | 'replacedPartial' | 'itemDescription' | 'brand' | 'modelOrPartNumber' | 'serialNumber' | 'replacedOn' | 'remarks'>;
interface HistoryRow { id: string; revision: number; source: string; after: Partial<HistorySnapshot> | null; reason: string | null; job: { id: string; number: string } | null; actor: { displayName: string } | null; occurredUtc: string }
interface SpareHistoryData { history: HistoryRow[] }

/** One revision table shared by EQ Jobs and the equipment history drawer. */
export function SpareHistory({ row, onEmpty }: { row: SparePartRow; onEmpty?: () => void }) {
  const work = useWork();
  const history = useQuery({
    queryKey: [...WORK_KEY, 'spare-history', row.equipment.id, row.position.id],
    queryFn: ({ signal }) => work!.get<SpareHistoryData>(`/equipment/${row.equipment.id}/positions/${row.position.id}/spare-part/history`, signal),
    enabled: !!work,
  });
  const empty = history.data?.history.length === 0;
  useEffect(() => { if (empty) onEmpty?.(); }, [empty, onEmpty]);
  if (history.isPending) return <LoadingState label="Loading history" />;
  if (history.isError) return <ErrorState error={history.error} onRetry={() => void history.refetch()} />;
  if (!history.data.history.length) return <p className="small muted">No register changes recorded.</p>;
  return (
    <div className="stack spare-history">
      <div className="table-wrap spare-history-table" role="region" aria-label="Part register changes" tabIndex={0}>
        <table data-testid="spare-history">
          <thead><tr>{['Rev', 'When (Colombo)', 'Who', 'Source', 'Condition', 'Item', 'Brand', 'Model / part no.', 'Serial', 'Replaced date', 'Reason / job'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{history.data.history.map(h => {
            const item = h.after;
            const condition = item?.condition === 'replaced' ? (item.replacedPartial ? 'Replaced (partial)' : 'Replaced') : item?.condition === 'original' ? 'Original' : item?.condition ?? 'Not recorded';
            const reason = [h.reason, h.job?.number, item?.remarks ? `Remarks: ${item.remarks}` : null].filter(Boolean).join(' · ');
            return <tr key={h.id}><td>{h.revision}</td><td>{fmtInstant(h.occurredUtc)}</td><td>{h.actor?.displayName ?? '—'}</td><td>{h.source}</td>
              <td>{condition}</td><td>{item?.itemDescription ?? '—'}</td><td>{item?.brand ?? '—'}</td><td>{item?.modelOrPartNumber ?? '—'}</td>
              <td>{item?.serialNumber ?? '—'}</td><td>{fmtDate(item?.replacedOn)}</td><td>{reason || '—'}</td></tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

export function RowPanel({ row, onClose }: { row: SparePartRow; onClose: () => void }) {
  const rights = useWorkRights();
  const [action, setAction] = useState<'original' | 'replacement' | 'amend' | 'remarks' | 'void'>(row.condition ? 'replacement' : 'original');
  const [f, setF] = useState({ itemDescription: '', brand: row.brand ?? '', modelOrPartNumber: row.modelOrPartNumber ?? '', serialNumber: row.serialNumber ?? '', replacedOn: '', remarks: row.remarks ?? '', reason: '', quantity: '1', removedKnown: false, removedDescription: '' });
  const base = `/equipment/${row.equipment.id}/positions/${row.position.id}/spare-part`;
  const cmd = useWorkCommand((w, x: { path: string; body: object }) => w.command('POST', `${base}/${x.path}`, x.body), onClose);
  const title = `${row.position.displayName} (${row.equipment.code})`;
  const submit = () => {
    const v = row.version;
    if (action === 'original') cmd.mutate({ path: 'record-original', body: { version: v, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, remarks: f.remarks || null } });
    else if (action === 'replacement') cmd.mutate({ path: 'record-replacement', body: { version: v, expectedCurrentInstallationId: row.currentInstallationId, replacedOn: f.replacedOn || null, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, removedItemKnown: row.currentInstallationId ? false : f.removedKnown, removedItemDescription: !row.currentInstallationId && f.removedKnown ? f.removedDescription || null : null, removedItemSerial: null, quantity: Number(f.quantity), uom: row.position.uom, remarks: f.remarks || null } });
    else if (action === 'amend') cmd.mutate({ path: 'amend', body: { version: v, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, reason: f.reason || null } });
    else if (action === 'remarks') cmd.mutate({ path: 'remarks', body: { version: v, remarks: f.remarks || null } });
    else cmd.mutate({ path: 'void-latest', body: { version: v, reason: f.reason || null } });
  };
  const actions = [['original', 'Record Original', !row.condition], ['replacement', 'Record replacement', true], ['amend', 'Amend current item', !!row.currentInstallationId], ['remarks', 'Edit remarks only', true], ['void', 'Void latest entry (Admin)', rights.admin && !!row.condition]] as const;
  return (
    <Dialog title={`Update condition - ${title}`} onClose={onClose} labelledBy="spare-update-title"
      foot={<><button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={cmd.isPending} onClick={submit}>{cmd.isPending ? 'Working...' : 'Save condition'}</button></>}>
      <Notice tone="info"><p>Current: {row.condition ? `${row.condition === 'replaced' ? `Replaced ${fmtDate(row.replacedOn)}` : 'Original'}, ${row.brand ?? 'unknown brand'}` : 'Condition not recorded'}. Each change keeps the previous values in the history.</p></Notice>
      <fieldset><legend>Action *</legend><div className="stack">
        {actions.filter((a) => a[2]).map(([v, label]) => <label key={v} className="check"><input type="radio" name="sp-action" checked={action === v} onChange={() => setAction(v)} />{label}</label>)}
      </div></fieldset>
      {action === 'replacement' ? <Field label="Replaced on" hint="Business date, not in the future, not before the latest recorded replacement."><input type="date" max={rights.today} value={f.replacedOn} onChange={(e) => setF({ ...f, replacedOn: e.target.value })} /></Field> : null}
      {action === 'replacement' && row.position.kind === 'quantityLot' ? <Field label={`Quantity (${row.position.uom})`}><input inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field> : null}
      {action === 'replacement' && !row.currentInstallationId ? <label className="check"><input type="checkbox" checked={f.removedKnown} onChange={(e) => setF({ ...f, removedKnown: e.target.checked })} />The removed item is known (otherwise it is recorded as Unknown)</label> : null}
      {action === 'replacement' && !row.currentInstallationId && f.removedKnown ? <Field label="Removed item description"><input value={f.removedDescription} onChange={(e) => setF({ ...f, removedDescription: e.target.value })} /></Field> : null}
      {action === 'original' || action === 'replacement' || action === 'amend' ? (
        <>
          <Field label="Item description"><input value={f.itemDescription} maxLength={500} onChange={(e) => setF({ ...f, itemDescription: e.target.value })} placeholder={action === 'amend' ? row.itemDescription ?? '' : ''} /></Field>
          <div className="grid-2">
            <Field label="Brand"><input value={f.brand} maxLength={200} onChange={(e) => setF({ ...f, brand: e.target.value })} /></Field>
            <Field label="Model / part number"><input value={f.modelOrPartNumber} maxLength={200} onChange={(e) => setF({ ...f, modelOrPartNumber: e.target.value })} /></Field>
            <Field label="Serial number (optional)"><input value={f.serialNumber} maxLength={100} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} /></Field>
          </div>
        </>
      ) : null}
      {action !== 'amend' && action !== 'void' ? <Field label="Remarks"><textarea value={f.remarks} maxLength={2000} rows={2} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field> : null}
      {action === 'amend' || action === 'void' ? <Field label="Reason (required)"><input value={f.reason} maxLength={500} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field> : null}
      <ProblemText error={cmd.error} />
    </Dialog>
  );
}
