import { useEffect, useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { ErrorState, LoadingState } from '../app/states';
import { apiUrl } from '../app/paths';
import { Field, ProblemText } from '../admin/common';
import { Dialog, FleetArt, Icon, KpiTiles, Notice, fmtDate, fmtInstant } from '../ui/u1';
import { SPARE_SOURCE_LABEL, WORK_KEY, WorkUnavailable, codeWords, query, useEquipmentList, useWork, useWorkCommand, useWorkRights, useWorkSession } from './common';
import { JobsFrame, JobsFilterBar } from './JobsFrame';
import type { PositionState, SparePartRegisterPage, SparePartRow, TargetLevel } from './types';
import { classifyBackdate, isEqLeader } from './backdate';
import { AddMajorComponent } from './AddMajorComponent';
import { canRegisterExistingPart, RegisterExistingPart } from './RegisterExistingPart';
import { DueFilter, dueFromParams, dueParams, dueProblem } from './DueFilter';

export function sparePartsLink(equipmentId: string, scope: TargetLevel | 'group', targetId: string | null): string {
  return `/eq/jobs/spare-parts${query({ equipment: equipmentId, ...(scope === 'equipment' ? {} : { [scope]: targetId }) })}`;
}

const WHY: Record<string, string> = {
  conditionNotRecorded: 'No prediction (condition not recorded)',
  commissioningDateUnknown: 'No prediction (commissioning date unknown)',
  expectedLifeNotSet: 'No prediction (expected life not set)',
};

const RULE = 'Next replacement uses the fitted date and expected life, unless a manual or workbook date applies. Original records with an unknown fitted date use the commissioning date.';
const FLAG: Record<string, [string, string, string]> = { overdue: ['Overdue', 'red', 'alert'], dueSoon: ['Due soon', 'gold', 'clock'] };
const flagChoices = [['', 'All'], ['overdue', 'Overdue'], ['dueSoon', 'Due soon'], ['ok', 'OK'], ['notRecorded', 'Not recorded']] as const;
const visibilityChoices = [['', 'All'], ['shown', 'Shown'], ['hidden', 'Hidden']] as const;
const flagOf = (row: SparePartRow) => row.flag ?? (row.condition ? 'ok' : 'notRecorded');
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
  // Repair-U2ag (D-572): Due (next predicted replacement) is URL state like the other filters; only valid values count.
  const filter = { equipmentId: params.get('equipment') ?? '', type: params.get('type') ?? '', flag: params.get('flag') ?? '', q: params.get('q') ?? '', vis: params.get('vis') ?? '', ...dueFromParams((k) => params.get(k)) };
  const dueBad = dueProblem(filter);
  const mainId = params.get('main');
  const subId = params.get('sub');
  const partId = params.get('part');
  const groupId = params.get('group');
  const scoped = !!filter.equipmentId && !!(mainId || subId || partId);
  const withoutScope = () => { const next = new URLSearchParams(params); for (const key of ['main', 'sub', 'part', 'group']) next.delete(key); return next; };
  function setFilter(next: typeof filter) { const p = next.equipmentId === filter.equipmentId ? new URLSearchParams(params) : withoutScope(); for (const [key, value] of Object.entries(next)) { const name = key === 'equipmentId' ? 'equipment' : key; if (value) p.set(name, value); else p.delete(name); } setParams(p); }
  const [adding, setAdding] = useState<'component' | 'position' | null>(null);
  const [updating, setUpdating] = useState<SparePartRow | null>(null);
  const [historyOpen, setHistoryOpen] = useState<Set<string>>(() => new Set());
  const [flipped, setFlipped] = useState<Set<string>>(() => new Set());
  const [opened, setOpened] = useState<Set<string>>(() => new Set());
  const equipment = useEquipmentList();
  const hasLegacyAssets = equipment.data?.items.some(asset => canRegisterExistingPart(asset)
    && (!filter.type || asset.type === filter.type) && (!filter.equipmentId || asset.id === filter.equipmentId));
  // U2-C50 (D-472): the Right card filter narrows the rows and the tiles on the server; exports stay unchanged (no visibility filter).
  const qs = query({ equipmentId: filter.equipmentId, type: filter.type, q: filter.q, groupId,
    ...(scoped ? { mainId, subId, positionId: partId } : {}), visibility: filter.vis, ...dueParams(filter) });
  const exportQs = query({ equipmentId: filter.equipmentId, type: filter.type, q: filter.q, flag: filter.flag, groupId, ...dueParams(filter) });
  const list = useQuery({
    queryKey: [...WORK_KEY, 'spare-parts', qs],
    queryFn: ({ signal }) => work!.get<SparePartRegisterPage>(`/spare-parts${qs}`, signal),
    enabled: !!work && !dueBad,
  });
  const visibility = useWorkCommand((w, x: { row: SparePartRow; shown: boolean }) =>
    w.command('PUT', `/equipment/${x.row.equipment.id}/positions/${x.row.position.id}/spare-part/visibility`, { shown: x.shown }));
  const busyTick = visibility.isPending ? visibility.variables?.row.position.id : undefined;
  const toggleHistory = (id: string) => setHistoryOpen((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const pick = (flag: string) => () => setFilter({ ...filter, flag: flag && filter.flag === flag ? '' : flag });
  // U2-C84 (D-587): the server returns at most 1,000 positions. When the whole selection does not fit, every equipment item of the
  // selection is listed as a folded header and its parts are loaded when it is opened (one request per equipment, same filters),
  // so no equipment is missing and no count is cut off.
  const lazy = !!list.data?.truncated && !filter.equipmentId && !!equipment.data;
  const openedIds = lazy ? [...opened] : [];
  const qsFor = (id: string) => query({ equipmentId: id, type: filter.type, q: filter.q, groupId, visibility: filter.vis, ...dueParams(filter) });
  const perEquipment = useQueries({ queries: openedIds.map((id) => ({
    queryKey: [...WORK_KEY, 'spare-parts', qsFor(id)], queryFn: ({ signal }: { signal: AbortSignal }) => work!.get<SparePartRegisterPage>(`/spare-parts${qsFor(id)}`, signal), enabled: !!work,
  })) });
  const loadOf = (id: string) => { const index = openedIds.indexOf(id); return index < 0 ? undefined : perEquipment[index]; };
  const flip = (id: string) => (lazy ? setOpened : setFlipped)((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const rows = lazy ? perEquipment.flatMap((one) => one.data?.rows ?? []) : list.data?.rows ?? [];
  const counts = list.data?.counts;
  const byEquipment = new Map<string, { eq: SparePartRow['equipment']; rows: SparePartRow[] }>();
  if (lazy) for (const item of equipment.data!.items) if (!filter.type || item.type === filter.type) byEquipment.set(item.id, { eq: { id: item.id, code: item.code, type: item.type, lifecycle: item.lifecycle, commissionedOn: null }, rows: [] });
  for (const row of rows) {
    let group = byEquipment.get(row.equipment.id);
    if (!group) {
      group = { eq: row.equipment, rows: [] };
      byEquipment.set(row.equipment.id, group);
    }
    group.eq = row.equipment;
    if (!filter.flag || flagOf(row) === filter.flag) group.rows.push(row);
  }
  const groups = [...byEquipment.values()].filter(group => lazy || group.rows.length);
  // UI-12 (D-586): a long list over several equipment items starts folded to each header (code, count, overdue, due soon) so the
  // page is short; a search, a part scope, one equipment or up to 150 rows start open. `flipped` holds the groups the user toggled.
  const foldByDefault = groups.length > 1 && rows.length > 150 && !filter.q && !partId && !subId && !mainId;
  const isFolded = (id: string) => lazy ? !opened.has(id) : foldByDefault !== flipped.has(id);
  const narrowed = !!(filter.equipmentId || filter.type || filter.q || filter.vis || filter.dueFrom || filter.dueTo || filter.due || scoped || groupId);
  for (const group of groups) group.rows.sort((first, second) => flagRank(first) - flagRank(second));
  const COLS = 9;
  const visibilityCounts = list.data?.visibilityCounts;

  return (
    <JobsFrame part="spare-parts">
      {!work ? <WorkUnavailable /> : (
        <>
          {list.data && counts ? (
            <KpiTiles label="Spare-part flags (select to filter)" defs={[
              { k: 'registered', n: counts.total, text: narrowed ? 'Matching' : 'Registered', icon: 'list', pressed: !filter.flag, title: narrowed ? 'Major spare parts that match the filters; select to clear the flag filter' : 'Show all registered major spare parts', onClick: pick('') },
              { k: 'overdue', n: counts.overdue, text: 'Overdue', icon: 'alert', pressed: filter.flag === 'overdue', title: `Next predicted replacement date has passed. ${RULE}`, onClick: pick('overdue') },
              { k: 'dueSoon', n: counts.dueSoon, text: 'Due soon', icon: 'clock', pressed: filter.flag === 'dueSoon', title: `Replacement predicted within ${list.data.dueSoonDays} days (Admin setting). ${RULE}`, onClick: pick('dueSoon') },
              { k: 'notRecorded', n: counts.notRecorded, text: 'Not recorded', icon: 'dashed', pressed: filter.flag === 'notRecorded', title: 'Condition not recorded yet, so there is no replacement estimate', onClick: pick('notRecorded') },
            ]} />
          ) : null}
          <JobsFilterBar type={filter.type} equipmentId={filter.equipmentId} q={filter.q} placeholder="Part, hierarchy or equipment"
            active={!!(filter.type || filter.equipmentId || filter.q || filter.flag || filter.vis || filter.due || groupId)} onClear={() => setParams(new URLSearchParams())}
            onChange={(patch) => setFilter({ ...filter, ...patch })}
            fields={<>
              <div className="field"><label htmlFor="spare-vis">On equipment page</label>
                <select id="spare-vis" aria-label="Filter spare parts by whether they are listed on the equipment page" title="Shown: listed in the Spare parts condition tab of the equipment page. Hidden: not listed there." value={filter.vis} onChange={event => setFilter({ ...filter, vis: event.target.value })}>
                  {visibilityChoices.map(([value, label]) => <option key={value} value={value}>{visibilityCounts ? `${label} (${visibilityCounts[value || 'all']})` : label}</option>)}
                </select>
              </div>
              <DueFilter id="spare" value={filter} onChange={(patch) => setFilter({ ...filter, ...patch })} />
              <div className="field"><label htmlFor="spare-flag">Flag</label>
                <select id="spare-flag" aria-label="Filter spare parts by flag" title="Not recorded means no condition is recorded" value={filter.flag} onChange={event => setFilter({ ...filter, flag: event.target.value })}>
                  {flagChoices.map(([value, label]) => <option key={value} value={value}>{counts ? `${label} (${counts[value || 'total']})` : label}</option>)}
                </select>
              </div>
            </>}
            actions={<>
              {rights.export && (scoped || filter.flag === 'ok' || dueBad
                ? <button type="button" className="btn-sm" disabled title={scoped ? 'Export is not available for a component scope' : dueBad ?? 'Export is not available for the OK filter'}><Icon name="download" />Export</button>
                : <a className="btn btn-sm" href={apiUrl(`/exports/spare-parts.xlsx${exportQs}`)} download title="Download matching register rows as a spreadsheet"><Icon name="download" />Export</a>)}
              {rights.write ? <>
                {hasLegacyAssets ? <button type="button" className="btn-sm" onClick={() => setAdding('position')}>Register existing position</button> : null}
                <button type="button" className="btn-sm primary" onClick={() => setAdding('component')}><Icon name="plus" />Add major component</button>
              </> : <span className="tag gold" title="Your role can view the register but not change it">Read-only</span>}
            </>} />
          {scoped ? <div className="row"><span className="small muted">{partId ? 'Selected part' : subId ? 'Selected submechanism' : 'Selected main mechanism'}</span><button type="button" className="btn-sm" onClick={() => setParams(withoutScope())}><Icon name="x" />Clear scope</button></div> : null}
          {lazy ? <div className="row" data-testid="spare-lazy"><span className="small muted" role="status">{groups.length} equipment {groups.length === 1 ? 'item' : 'items'}. Open one to load its parts.</span>{opened.size ? <button type="button" className="btn-sm" onClick={() => setOpened(new Set())}>Collapse all</button> : null}</div>
          : groups.length > 1 ? <div className="row"><span className="small muted">{groups.length} equipment items{foldByDefault ? '. Open one to see its parts.' : '.'}</span><button type="button" className="btn-sm" onClick={() => setFlipped(new Set(foldByDefault ? groups.map((g) => g.eq.id) : []))}>Expand all</button><button type="button" className="btn-sm" onClick={() => setFlipped(new Set(foldByDefault ? [] : groups.map((g) => g.eq.id)))}>Collapse all</button></div> : null}
          {list.data?.truncated && !lazy ? <p className="small muted" role="status">Showing the first {rows.length.toLocaleString()} positions. Filter by equipment, type or search to see more.</p> : null}
          {adding === 'component' ? <AddMajorComponent equipmentId={filter.equipmentId} onDone={() => setAdding(null)} /> : null}
          {adding === 'position' ? <RegisterExistingPart equipmentId={filter.equipmentId} scope={scoped ? { mainId, subId, partId } : undefined} onDone={() => setAdding(null)} /> : null}
          {updating ? <RowPanel row={updating} onClose={() => setUpdating(null)} /> : null}
          <ProblemText error={visibility.error} fallback="The right card setting was not changed." />
          {dueBad ? <div className="panel empty"><p>{dueBad} Change the Due dates to list spare parts.</p></div> : list.isPending ? <LoadingState label="Loading the spare-part register" /> : list.isError ? <ErrorState error={list.error} onRetry={() => void list.refetch()} /> : groups.length === 0 ? (
            <div className="panel empty"><Icon name="cube" /><p>No major spare parts match. {rights.write ? 'Use Add major component to register one.' : 'The EQ Team or an Admin adds them.'} Nothing is assumed original or healthy.</p></div>
          ) : (
            <div className="panel table-wrap">
              <table className="spare-table compact" data-testid="spare-parts-table">
                <caption className="sr-only">Spare-part condition register, grouped by equipment</caption>
                <thead><tr>
                  {([['Part', null], ['Condition', null], ['Brand · model', 'Serial number on hover'], ['Fitted', 'Date the original or replacement part was fitted'], ['Life', 'Expected life in months (* = equipment override)'], ['Next replacement', RULE], ['Flag', null], ['Card', CARD_RULE]] as const).map(([t, tip]) => <th key={t} scope="col" title={tip ?? undefined}>{t}</th>)}
                  <th scope="col" className="act-col"><span className="sr-only">Actions</span></th>
                </tr></thead>
                <tbody>
                  {groups.flatMap((g) => {
                    const over = g.rows.filter((r) => flagOf(r) === 'overdue').length, soon = g.rows.filter((r) => flagOf(r) === 'dueSoon').length;
                    const load = lazy ? loadOf(g.eq.id) : undefined;
                    const known = !lazy || !!load?.data;
                    const note = !lazy || isFolded(g.eq.id) ? null
                      : load?.isError ? <><ProblemText error={load.error} fallback={`The parts of ${g.eq.code} could not be loaded.`} /> <button type="button" className="btn-sm" onClick={() => void load.refetch()}>Try again</button></>
                      : !load?.data ? <span role="status">Loading the parts of {g.eq.code}...</span>
                      : g.rows.length === 0 ? <span className="muted">No major spare parts of {g.eq.code} match.</span>
                      : load.data.truncated ? <span className="muted">Showing the first {g.rows.length.toLocaleString()} positions of {g.eq.code}. Search to narrow the list.</span> : null;
                    return [
                      <tr key={`g-${g.eq.id}`} className="grp-row"><th colSpan={COLS} scope="colgroup">
                        <button type="button" className="btn-sm grp-fold" aria-expanded={!isFolded(g.eq.id)} aria-label={`${isFolded(g.eq.id) ? 'Show' : 'Hide'} the parts of ${g.eq.code}`} onClick={() => flip(g.eq.id)}><span aria-hidden="true">{isFolded(g.eq.id) ? '▸' : '▾'}</span></button>
                        <span className="g-art" aria-hidden="true"><FleetArt type={g.eq.type} /></span>
                        <Link to={`/eq/equipment/${g.eq.id}`} className="grp-code">{g.eq.code}</Link>
                        {known ? <span className="g-n" title="Registered major spare parts shown">{g.rows.length}</span> : null}
                        {over ? <span className="grp-flag over" title={`${over} overdue`}><Icon name="alert" />{over}</span> : null}
                        {soon ? <span className="grp-flag soon" title={`${soon} due soon`}><Icon name="clock" />{soon}</span> : null}
                      </th></tr>,
                      note ? <tr key={`n-${g.eq.id}`} className="grp-note"><td colSpan={COLS} className="small">{note}</td></tr> : null,
                      ...(isFolded(g.eq.id) ? [] : g.rows).flatMap((r) => {
                        const open = historyOpen.has(r.position.id);
                        const days = r.nextPredictedReplacement && list.data ? daysBetween(list.data.businessDate, r.nextPredictedReplacement) : null;
                        const path = r.position.mechanism ? [r.position.mechanism, r.position.majorAssembly, r.position.subAssembly].filter(Boolean).join(' / ') : `${r.position.mainCode}/${r.position.subCode}`;
                        const tip = [r.sparePartType?.name, path, r.remarks ? `Remarks: ${r.remarks}` : null].filter(Boolean).join(' · ');
                        const rowEls = [
                          <tr key={r.position.id} className={r.flag === 'overdue' ? 'overdue-row' : ''} data-pos={r.position.id}>
                            <th scope="row" title={tip}>
                              {r.position.displayName} <ApprovalBadge target={`position:${r.position.id}`} />
                              {r.remarks ? <span className="rem-ic" tabIndex={0} role="img" aria-label={`Remarks: ${r.remarks}`} title={r.remarks}><Icon name="file" /></span> : null}
                              {r.shownInRightCard === false ? <span className="tag dashed card-hidden" title="Not listed in the Spare parts condition tab of the equipment page. 3D, Fleet, Jobs, history and exports are unchanged.">Hidden</span> : null}
                            </th>
                            <td>{r.condition ? <span className={`tag ${r.condition === 'replaced' ? 'green' : ''}`}>{r.condition === 'replaced' ? (r.replacedPartial ? 'Replaced (partial)' : 'Replaced') : 'Original'}</span> : <span className="tag dashed">Not recorded</span>}</td>
                            <td title={r.condition ? `Serial: ${r.serialNumber ?? 'unknown'}${r.itemDescription ? ` · ${r.itemDescription}` : ''}` : undefined}>{r.condition ? <>{r.brand ?? 'Unknown brand'}{r.modelOrPartNumber ? <span className="muted"> · {r.modelOrPartNumber}</span> : null}</> : r.brand ?? '—'}</td>
                            <td title={r.condition === 'original' ? (r.fittedOn ? `Fitted ${fmtDate(r.fittedOn)}` : r.equipment.commissionedOn ? `Commissioned ${fmtDate(r.equipment.commissionedOn)}` : 'Commissioning date unknown') : undefined}>{r.replacedOn ? fmtDate(r.replacedOn) : r.condition === 'original' ? r.fittedOn ? `Original · ${fmtDate(r.fittedOn)}` : 'Original' : '—'}</td>
                            <td title={r.expectedLifeSource === 'workbook' ? `${r.equipment.type} workbook` : r.expectedLifeSource === 'position' || r.expectedLifeSource === 'override' ? 'Expected life set for this equipment' : r.expectedLifeMonths == null ? 'Expected life not set' : 'Part-type default'}>{r.expectedLifeMonths != null ? `${r.expectedLifeMonths} mo${r.expectedLifeSource === 'position' || r.expectedLifeSource === 'override' ? '*' : ''}` : '—'}</td>
                            <td title={r.nextPredictedReplacement ? r.predictionNote : WHY[r.predictionUnavailableReason ?? ''] ?? undefined}>{r.nextPredictedReplacement ? <>{fmtDate(r.nextPredictedReplacement)}{days !== null ? <span className="small muted"> · {days < 0 ? `${Math.abs(days)} d ago` : `in ${days} d`}</span> : null}{r.predictionSource === 'manual' ? <div className="small muted">Set manually</div> : null}</> : <span className="muted">—</span>}</td>
                            <td>{r.flag ? <span className={`tag ${FLAG[r.flag]![1]}`}><Icon name={FLAG[r.flag]![2]} /> {FLAG[r.flag]![0]}</span> : null}</td>
                            <td className="card-col"><CardTick row={r} write={rights.write} admin={rights.admin} busy={busyTick === r.position.id} onChange={(shown) => visibility.mutate({ row: r, shown })} /></td>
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

const CARD_RULE = 'On equipment page: listed in the Spare parts condition tab of the equipment page. Not recorded parts start hidden. An untick ends when the first condition is recorded, the part becomes Overdue or Due soon, or its next replacement date changes. Selecting a part in 3D or the tree always shows it.';

/**
 * U2-C50 (D-472): the right-card tick of one register row. EQ writers and Admin change it; an Overdue / Due soon part that is shown can be
 * unticked only by an Admin (the server enforces it). The tooltip explains the current state, an automatic re-show and the last change.
 */
function CardTick({ row, write, admin, busy, onChange }: { row: SparePartRow; write: boolean; admin: boolean; busy: boolean; onChange: (shown: boolean) => void }) {
  const shown = row.shownInRightCard !== false;
  const flagged = row.flag === 'overdue' || row.flag === 'dueSoon';
  const locked = shown && flagged && !admin;
  const active = row.equipment.lifecycle === 'active';
  const canSet = write && active && !locked;
  const card = row.rightCard;
  const why = card?.basis === 'firstRecord' ? 'Shown again automatically: its first condition was recorded.'
    : card?.basis === 'flagged' ? 'Shown again automatically: it became Overdue or Due soon.'
    : card?.basis === 'newPrediction' ? 'Shown again automatically: its next replacement date changed.'
    : card?.basis === 'default' ? (row.condition ? 'Default for recorded parts: shown.' : 'Default for Not recorded parts: hidden.') : null;
  const who = card?.changedUtc ? `Last changed by ${card.changedBy?.displayName ?? 'Unknown profile'} on ${fmtInstant(card.changedUtc)}.` : null;
  const limit = !write ? 'Read-only for your role.' : !active ? 'Retired equipment accepts no changes.'
    : locked ? 'Overdue and Due soon parts stay listed on the equipment page. Only an Admin can hide them.' : null;
  const note = [shown ? 'Shown in the Spare parts condition tab of the equipment page.' : 'Hidden from the Spare parts condition tab of the equipment page.', why, who, limit].filter(Boolean).join(' ');
  return (
    <label className="card-tick" title={note}>
      <input type="checkbox" checked={shown} disabled={!canSet || busy} aria-label={`Show ${row.position.displayName} (${row.equipment.code}) on the equipment page`}
        aria-describedby={`card-note-${row.position.id}`} onChange={(event) => onChange(event.target.checked)} />
      <span className="sr-only" id={`card-note-${row.position.id}`}>{note}</span>
    </label>
  );
}

type HistorySnapshot = Pick<SparePartRow, 'condition' | 'replacedPartial' | 'itemDescription' | 'brand' | 'modelOrPartNumber' | 'serialNumber' | 'replacedOn' | 'fittedOn' | 'remarks'>
  & { manualNextReplacementOn?: string | null; effectiveLifeMonths?: number | null };
interface HistoryRow { id: string; revision: number; source: string; after: Partial<HistorySnapshot> | null; reason: string | null; job: { id: string; number: string } | null; actor: { displayName: string } | null; occurredUtc: string }
interface SpareHistoryData { history: HistoryRow[] }

const EDIT_SOURCES = new Set(['registerSchedule', 'registerAmend', 'registerRemarks', 'registerAdd', 'designation']);

/** The history table of one part in Jobs > Spare parts condition. */
// `changes` false (U2-C88, the equipment page): edits are never listed and no Show changes button is offered.
export function SpareHistory({ row, onEmpty, changes = true }: { row: SparePartRow; onEmpty?: () => void; changes?: boolean }) {
  const work = useWork();
  const history = useQuery({
    queryKey: [...WORK_KEY, 'spare-history', row.equipment.id, row.position.id],
    queryFn: ({ signal }) => work!.get<SpareHistoryData>(`/equipment/${row.equipment.id}/positions/${row.position.id}/spare-part/history`, signal),
    enabled: !!work,
  });
  const rights = useWorkRights();
  const [editsShown, setEditsShown] = useState(false);
  const empty = history.data?.history.length === 0;
  useEffect(() => { if (empty) onEmpty?.(); }, [empty, onEmpty]);
  if (history.isPending) return <LoadingState label="Loading history" />;
  if (history.isError) return <ErrorState error={history.error} onRetry={() => void history.refetch()} />;
  if (!history.data.history.length) return <p className="small muted">No register changes recorded.</p>;
  // U2-C86 (D-590, replaces the UI-03 setup fold): the list shows the part's real history (original, replacements, list rows,
  // completed jobs). Edits of the record (next replacement changed, data corrected, remarks edited, part added, part list setup)
  // are hidden until "Show changes" is pressed; any role may press it. Rows keep the server order (newest first by date).
  const isEdit = (h: HistoryRow) => EDIT_SOURCES.has(h.source);
  const editCount = history.data.history.filter(isEdit).length;
  const rows = editsShown ? history.data.history : history.data.history.filter(h => !isEdit(h));
  const editsButton = changes && editCount ? <div className="row spare-history-tools"><button type="button" className="btn-sm" aria-pressed={editsShown} title="Edits of the record: next replacement changed, data corrected, remarks edited, part added, part list setup" onClick={() => setEditsShown(!editsShown)}>{editsShown ? 'Hide changes' : `Show changes (${editCount})`}</button></div> : null;
  if (!rows.length) return <div className="row spare-history spare-history-empty"><p className="small muted">No replacement history recorded.{changes ? ` ${editCount} ${editCount === 1 ? 'change is' : 'changes are'} hidden.` : ''}</p>{editsButton}</div>;
  const workbook = (h: HistoryRow) => h.source === 'rtgWorkbook' || h.source === 'qcWorkbook';
  return (
    <div className="stack spare-history">
      {editsButton}
      <div className="table-wrap spare-history-table" role="region" aria-label="Part register changes" tabIndex={0}>
        <table data-testid="spare-history">
          <thead><tr>{['When (Colombo)', 'Who', 'Source', 'Condition', 'Item', 'Brand', 'Model / part no.', 'Serial', row.equipment.type === 'RTG' ? 'Fitted date' : 'Replaced date', row.equipment.type === 'RTG' ? 'Reference / job' : 'Reason / job'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{rows.map(h => {
            const item = h.after;
            const condition = item?.condition === 'replaced' ? (item.replacedPartial ? 'Replaced (partial)' : 'Replaced') : item?.condition === 'original' ? 'Original' : item?.condition ?? 'Not recorded';
            const schedule = h.source === 'registerSchedule' ? [item?.manualNextReplacementOn ? `Fixed date: ${fmtDate(item.manualNextReplacementOn)}` : null,
              item?.effectiveLifeMonths != null ? `Expected life: ${item.effectiveLifeMonths} months` : null] : [];
            const reason = [workbook(h) && !rights.admin ? null : h.reason, h.job?.number, ...schedule, item?.remarks ? `Remarks: ${item.remarks}` : null].filter(Boolean).join(' · ');
            return <tr key={h.id} data-rev={h.revision}><td>{workbook(h) ? fmtDate(item?.fittedOn ?? item?.replacedOn) : fmtInstant(h.occurredUtc)}</td><td>{h.actor?.displayName ?? '—'}</td><td title={`Entry ${h.revision}`}>{SPARE_SOURCE_LABEL[h.source] ?? codeWords(h.source)}</td>
              <td>{condition}</td><td>{item?.itemDescription || row.position.displayName}</td><td>{item?.brand ?? '—'}</td><td>{item?.modelOrPartNumber ?? '—'}</td>
              <td>{item?.serialNumber ?? '—'}</td><td>{fmtDate(item?.fittedOn ?? item?.replacedOn)}</td><td>{reason || '—'}</td></tr>;
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

function predictFromLife(date: string | null, months: number | null): string | null {
  if (!date || months === null) return null;
  const next = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(next.getTime())) return null;
  if (Number.isInteger(months)) {
    const day = next.getUTCDate();
    next.setUTCDate(1);
    next.setUTCMonth(next.getUTCMonth() + months);
    const lastDay = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
    next.setUTCDate(Math.min(day, lastDay));
  } else next.setUTCDate(next.getUTCDate() + Math.round(months * 365.25 / 12));
  return next.toISOString().slice(0, 10);
}

export function RowPanel({ row, onClose }: { row: SparePartRow; onClose: () => void }) {
  const rights = useWorkRights();
  const session = useWorkSession();
  const [action, setAction] = useState<'original' | 'replacement' | 'schedule' | 'amend' | 'remarks' | 'void'>(row.condition ? 'replacement' : 'original');
  const [f, setF] = useState({ itemDescription: '', brand: row.brand ?? '', modelOrPartNumber: row.modelOrPartNumber ?? '', serialNumber: row.serialNumber ?? '', replacedOn: '', remarks: row.remarks ?? '', reason: '', quantity: '1', removedKnown: false, removedDescription: '' });
  const current = { itemDescription: row.itemDescription ?? '', brand: row.brand ?? '', modelOrPartNumber: row.modelOrPartNumber ?? '', serialNumber: row.serialNumber ?? '', currentItemOn: row.fittedOn ?? row.replacedOn ?? '' };
  const [amend, setAmend] = useState(current);
  const [schedule, setSchedule] = useState({ mode: 'date', date: row.nextPredictedReplacement ?? '', life: row.expectedLifeMonths == null ? '' : String(row.expectedLifeMonths) });
  const life = Number(schedule.life);
  const validLife = Number.isInteger(life) && life >= 1 && life <= 600;
  const baseDate = current.currentItemOn || (row.condition === 'original' ? row.equipment.commissionedOn : null);
  const proposedNext = action === 'schedule' && schedule.mode === 'date' ? schedule.date || null
    : row.predictionSource === 'manual' ? row.nextPredictedReplacement
      : action === 'schedule' ? validLife ? predictFromLife(baseDate, life) : null
        : amend.currentItemOn && amend.currentItemOn !== current.currentItemOn ? predictFromLife(amend.currentItemOn, row.expectedLifeMonths) : row.nextPredictedReplacement;
  const dateMovedLater = proposedNext !== null && row.nextPredictedReplacement != null && proposedNext > row.nextPredictedReplacement;
  const extension = action === 'schedule' && (schedule.mode === 'date' ? !!schedule.date && (!row.nextPredictedReplacement || dateMovedLater)
    : validLife && (row.expectedLifeMonths == null || life > row.expectedLifeMonths || dateMovedLater));
  const dateError = schedule.date && schedule.date < current.currentItemOn
    ? 'The next replacement date cannot be before the current fitted or replaced date.' : null;
  // Repair-U2ab F2 (D-515), revised by Repair-U2ac (D-528) and Repair-U2ac2 (D-532, D-533): a replacement dated before the part's
  // latest recorded date (the later of the latest app event and the workbook / corrected date, from the server's dateFloor) needs a
  // reason and an approval (an Admin, HOD or EQ Section Head saves it directly). Below an app installation event's date, or a
  // back-dated date before the equipment's Commissioned on, is refused for everyone. Without the floor (still loading) the row's
  // own dates are used as before.
  const work = useWork();
  const positionState = useQuery({ queryKey: [...WORK_KEY, 'position', row.position.id], queryFn: ({ signal }) => work!.get<PositionState>(`/equipment/${row.equipment.id}/positions/${row.position.id}/installations`, signal), enabled: !!work && action === 'replacement' });
  const floor = positionState.data?.dateFloor ?? { latestRecordedOn: current.currentItemOn || null, eventFloorOn: row.currentInstallationId ? current.currentItemOn || null : null, commissionedOn: row.equipment.commissionedOn };
  const dateKind = action === 'replacement' ? classifyBackdate(f.replacedOn, floor) : 'none';
  const backdated = dateKind === 'backdated';
  const replacedError = dateKind === 'belowEvent' ? `Not before the latest recorded date (${fmtDate(floor.eventFloorOn)}).`
    : dateKind === 'beforeCommissioning' ? `Not before the equipment's Commissioned on date (${fmtDate(floor.commissionedOn)}).` : null;
  const reasonRequired = extension || action === 'amend' || action === 'void' || backdated;
  const direct = isEqLeader(session);
  const needsApproval = !direct && (extension || action === 'amend' || backdated);
  const amendment = Object.fromEntries(Object.entries(amend).filter(([key, value]) => value !== current[key as keyof typeof current] && (key !== 'currentItemOn' || value)));
  const base = `/equipment/${row.equipment.id}/positions/${row.position.id}/spare-part`;
  const cmd = useWorkCommand((w, x: { path: string; body: object }) => w.command('POST', `${base}/${x.path}`, x.body), onClose);
  const title = `${row.position.displayName} (${row.equipment.code})`;
  const submit = () => {
    const v = row.version;
    if (action === 'original') cmd.mutate({ path: 'record-original', body: { version: v, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, remarks: f.remarks || null } });
    else if (action === 'replacement') cmd.mutate({ path: 'record-replacement', body: { version: v, expectedCurrentInstallationId: row.currentInstallationId, replacedOn: f.replacedOn || null, itemDescription: f.itemDescription || null, brand: f.brand || null, modelOrPartNumber: f.modelOrPartNumber || null, serialNumber: f.serialNumber || null, removedItemKnown: row.currentInstallationId ? false : f.removedKnown, removedItemDescription: !row.currentInstallationId && f.removedKnown ? f.removedDescription || null : null, removedItemSerial: null, quantity: Number(f.quantity), uom: row.position.uom, remarks: f.remarks || null, ...(backdated ? { reason: f.reason } : {}) } });
    else if (action === 'schedule') cmd.mutate({ path: 'change-next-replacement', body: { version: v, nextReplacementOn: schedule.mode === 'date' ? schedule.date : null, expectedLifeMonths: schedule.mode === 'life' ? life : null, reason: extension ? f.reason : null } });
    else if (action === 'amend') cmd.mutate({ path: 'amend', body: { version: v, ...amendment, reason: f.reason } });
    else if (action === 'remarks') cmd.mutate({ path: 'remarks', body: { version: v, remarks: f.remarks || null } });
    else cmd.mutate({ path: 'void-latest', body: { version: v, reason: f.reason || null } });
  };
  const actions = [['replacement', 'Record replacement', true], ['schedule', 'Change next replacement', true], ['amend', 'Edit current data', true], ['remarks', 'Edit remarks only', true], ['void', 'Void latest entry (Admin)', rights.admin && !!row.condition], ['original', 'Record Original', !row.condition]] as const;
  // UI-04 (D-585): the save button is named after the action, a replacement needs its date, and one line says what is still missing.
  const saveLabel = needsApproval ? 'Send for approval' : action === 'replacement' ? 'Record replacement' : action === 'schedule' ? 'Save next replacement' : action === 'amend' ? 'Save changes'
    : action === 'remarks' ? 'Save remarks' : action === 'void' ? 'Void latest entry' : 'Record Original';
  const missing = [
    action === 'replacement' && !f.replacedOn ? 'enter the Replaced on date' : null,
    action === 'schedule' && schedule.mode === 'date' && !schedule.date ? 'enter the new next replacement date' : null,
    action === 'schedule' && schedule.mode === 'life' && !validLife ? 'enter the expected life (1 to 600 months)' : null,
    action === 'amend' && Object.keys(amendment).length === 0 ? 'change at least one value' : null,
    reasonRequired && !f.reason.trim() ? 'give a reason' : null,
  ].filter(Boolean).join(', ');
  const invalid = (action === 'replacement' && !f.replacedOn) || (reasonRequired && !f.reason.trim()) || (action === 'replacement' && !!replacedError) || (action === 'schedule' && (schedule.mode === 'date' ? !schedule.date || !!dateError : !validLife))
    || (action === 'amend' && (Object.keys(amendment).length === 0 || (row.currentInstallationId != null && !amend.itemDescription.trim())
      || (!!current.currentItemOn && !amend.currentItemOn) || amend.currentItemOn > rights.today));
  return (
    <Dialog title={`Update condition - ${title}`} onClose={onClose} labelledBy="spare-update-title"
      foot={<>{invalid && missing ? <span className="small muted" role="status" data-testid="spare-missing" style={{ marginRight: 'auto' }}>To {needsApproval ? 'send this' : 'save'}: {missing}.</span> : null}<button type="button" onClick={onClose}>Cancel</button><button type="button" className="primary" disabled={cmd.isPending || invalid} onClick={submit}>{cmd.isPending ? 'Working...' : saveLabel}</button></>}>
      <Notice tone="info"><p>Current: {row.condition ? `${row.condition === 'replaced' ? `Replaced ${fmtDate(row.replacedOn)}` : 'Original'}, ${row.brand ?? 'unknown brand'}` : 'Condition not recorded'}. <ApprovalBadge target={`position:${row.position.id}`} /></p>
        <p>Next replacement: {row.nextPredictedReplacement ? fmtDate(row.nextPredictedReplacement) : 'Not set'}{row.predictionSource === 'manual' ? ' (set manually)' : ''} · Expected life: {row.expectedLifeMonths == null ? 'Not set' : `${row.expectedLifeMonths} months${row.expectedLifeSource === 'override' || row.expectedLifeSource === 'position' ? '*' : ''}`}</p></Notice>
      <fieldset><legend>Action *</legend><div className="stack">
        {actions.filter((a) => a[2]).map(([v, label]) => <label key={v} className="check"><input type="radio" name="sp-action" checked={action === v} onChange={() => setAction(v)} />{label}</label>)}
      </div></fieldset>
      {action === 'replacement' ? <Field label="Replaced on *" hint={floor.eventFloorOn && floor.eventFloorOn === floor.latestRecordedOn ? 'Business date, not in the future, not before the latest recorded replacement or fitted date.'
        : 'Business date, not in the future. A date before the latest recorded date needs a reason and approval.'} error={replacedError}><input type="date" min={floor.eventFloorOn || undefined} max={rights.today} value={f.replacedOn} onChange={(e) => setF({ ...f, replacedOn: e.target.value })} /></Field> : null}
      {backdated ? <Notice tone="warn"><p data-testid="backdated-note">Earlier than the latest recorded date ({fmtDate(floor.latestRecordedOn)}). {direct
        ? 'You save this back-dated replacement directly; the reason is recorded (self-authorised).'
        : 'This back-dated replacement is sent for approval; the register stays unchanged until it is approved.'}</p></Notice> : null}
      {action === 'replacement' && row.position.kind === 'quantityLot' ? <Field label={`Quantity (${row.position.uom})`}><input inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></Field> : null}
      {action === 'replacement' && !row.currentInstallationId ? <label className="check"><input type="checkbox" checked={f.removedKnown} onChange={(e) => setF({ ...f, removedKnown: e.target.checked })} />The removed item is known (otherwise it is recorded as Unknown)</label> : null}
      {action === 'replacement' && !row.currentInstallationId && f.removedKnown ? <Field label="Removed item description"><input value={f.removedDescription} onChange={(e) => setF({ ...f, removedDescription: e.target.value })} /></Field> : null}
      {action === 'schedule' ? <>
        <Field label="Change by"><select value={schedule.mode} onChange={(event) => setSchedule({ ...schedule, mode: event.target.value })}><option value="date">Fixed date for the current item</option><option value="life">Expected life for this position</option></select></Field>
        {schedule.mode === 'date' ? <Field label="New next replacement date *" hint="Clears when the next replacement is recorded." error={dateError}><input type="date" min={current.currentItemOn || undefined} value={schedule.date} onChange={(event) => setSchedule({ ...schedule, date: event.target.value })} /></Field>
          : <Field label="Expected life (months) *" hint="The override stays for future replacements."><input type="number" min={1} max={600} step={1} value={schedule.life} onChange={(event) => setSchedule({ ...schedule, life: event.target.value })} /></Field>}
      </> : null}
      {action === 'amend' ? <>
        <Field label={row.condition === 'replaced' ? 'Current replaced date' : 'Current fitted date'} hint="Not in the future or before the previous recorded replacement."><input type="date" max={rights.today} value={amend.currentItemOn} onChange={(event) => setAmend({ ...amend, currentItemOn: event.target.value })} /></Field>
        <Field label="Item description"><input value={amend.itemDescription} maxLength={500} onChange={(event) => setAmend({ ...amend, itemDescription: event.target.value })} /></Field>
        <div className="grid-2">
          <Field label="Brand"><input value={amend.brand} maxLength={200} onChange={(event) => setAmend({ ...amend, brand: event.target.value })} /></Field>
          <Field label="Model / part number"><input value={amend.modelOrPartNumber} maxLength={200} onChange={(event) => setAmend({ ...amend, modelOrPartNumber: event.target.value })} /></Field>
          <Field label="Serial number (optional)"><input value={amend.serialNumber} maxLength={100} onChange={(event) => setAmend({ ...amend, serialNumber: event.target.value })} /></Field>
        </div>
      </> : null}
      {action === 'schedule' || action === 'amend' ? <p className="small" aria-live="polite"><strong>Resulting next replacement:</strong> {proposedNext ? fmtDate(proposedNext) : 'Not set'}{row.predictionSource === 'manual' && (action === 'amend' || schedule.mode === 'life') ? ' (current fixed date stays)' : ''}</p> : null}
      {action === 'original' || action === 'replacement' ? (
        <>
          <Field label="Item description"><input value={f.itemDescription} maxLength={500} onChange={(e) => setF({ ...f, itemDescription: e.target.value })} /></Field>
          <div className="grid-2">
            <Field label="Brand"><input value={f.brand} maxLength={200} onChange={(e) => setF({ ...f, brand: e.target.value })} /></Field>
            <Field label="Model / part number"><input value={f.modelOrPartNumber} maxLength={200} onChange={(e) => setF({ ...f, modelOrPartNumber: e.target.value })} /></Field>
            <Field label="Serial number (optional)"><input value={f.serialNumber} maxLength={100} onChange={(e) => setF({ ...f, serialNumber: e.target.value })} /></Field>
          </div>
        </>
      ) : null}
      {action !== 'amend' && action !== 'void' && action !== 'schedule' ? <Field label="Remarks"><textarea value={f.remarks} maxLength={2000} rows={2} onChange={(e) => setF({ ...f, remarks: e.target.value })} /></Field> : null}
      {reasonRequired ? <Field label="Reason (required)" hint={needsApproval ? 'The live values stay unchanged until approved.' : undefined}><input value={f.reason} maxLength={500} onChange={(e) => setF({ ...f, reason: e.target.value })} /></Field> : null}
      <ProblemText error={cmd.error} />
    </Dialog>
  );
}
