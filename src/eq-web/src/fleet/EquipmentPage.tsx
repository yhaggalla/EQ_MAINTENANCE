import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { ApprovalBadge } from '../approvals/ApprovalsPage';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ErrorState, LoadingState } from '../app/states';
import { WORK_KEY, WorkUnavailable, duration, query, useWork, useWorkSession } from '../jobs/common';
import { historyLink } from '../jobs/HistoryPart';
import { JobFormDialog, type Target } from '../jobs/JobDialogs';
import { SpareHistory, sparePartsLink } from '../jobs/SparePartsPart';
import { StatusDialog } from '../jobs/StatusPart';
import type { SparePartRow, TargetLevel } from '../jobs/types';
import { Icon, Notice, StatusBadge, fmtInstant } from '../ui/u1';
import { ModelAreaPending, useReducedMotion } from './common';
import { CurrentPanel, SpareFlags, WorkbookReferenceNote, currentJobSelection, currentJobTarget, type CurrentJob } from './CurrentPanel';
import type { FleetData } from './types';
import type { CurrentState, EquipmentData, Hierarchy, Selection, TreeMain, TreePosition, TreeSub, WorkbookGroup } from './types';
import { MechanismTree, WorkbookCount } from './WorkbookTree';
import { isWorkbookSelection, workbookItems, workbookPath } from './workbook';

// Fleet and other pages never download the QC viewer or start WebGL (VIS10).
const QcView = lazy(() => import('../qc/QcView').then(m => ({ default: m.QcView })));
const panelTabs = [['spareParts', 'Spare parts condition'], ['special', 'Special/Projects'], ['technical', 'Technical data']] as const;
type ComponentPath = { m: TreeMain; s?: TreeSub; p?: TreePosition };
type Select = (scope: Selection['scope'], targetId: string | null, patch?: Record<string, string | null>) => void;

function EquipmentHistory({ row, onClose, onEmpty }: { row: SparePartRow; onClose: () => void; onEmpty: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  return <section className="panel equipment-history" id="equipment-history" aria-labelledby="equipment-history-title"
    onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) { event.preventDefault(); onClose(); } }}>
    <div className="equipment-history-head">
      <h2 id="equipment-history-title" ref={heading} tabIndex={-1}>History of {row.position.displayName} ({row.equipment.code})</h2>
      <button type="button" className="btn-sm" aria-label="Close history" onClick={onClose}><Icon name="x" />Close</button>
    </div>
    <SpareHistory row={row} onEmpty={onEmpty} changes={false} />
  </section>;
}

/** A saved code or semantic key resolves only within this equipment's register. */
export function selectionFromUrl(params: URLSearchParams, hierarchy?: Hierarchy): Selection {
  const mains = hierarchy?.mains ?? [];
  const subs = mains.flatMap(main => main.subs);
  const itemKey = params.get('item');
  if (itemKey) {
    const item = hierarchy?.workbook?.flatMap(workbookItems).find(row => row.key === itemKey);
    if (item?.positionId) return { scope: 'part', targetId: item.positionId };
    if (item || !hierarchy) return { scope: 'item', targetId: itemKey };
  }
  const part = params.get('part');
  if (part) {
    const position = subs.flatMap(sub => sub.positions).find(p => p.id === part || p.semanticKey === part);
    const workbookPosition = position ? null : hierarchy?.workbook?.flatMap(workbookItems).find(item => item.key === part)?.positionId;
    return { scope: 'part', targetId: position?.id ?? workbookPosition ?? part };
  }
  const group = params.get('grp');
  if (group && (!hierarchy || hierarchy.workbook)) return { scope: 'group', targetId: group };
  const sub = params.get('sub');
  if (sub) return { scope: 'sub', targetId: subs.find(s => s.instanceId === sub || s.code === sub)?.instanceId ?? sub };
  const main = params.get('main');
  if (main) return { scope: 'main', targetId: mains.find(m => m.instanceId === main || m.code === main)?.instanceId ?? main };
  return { scope: 'equipment', targetId: null };
}

/** U2-C13 (D-412): the client-only `card` parameter value for the list scope the right card keeps. */
export const cardParam = (list: Selection) => (list.scope === 'equipment' || !list.targetId ? 'equipment' : `${list.scope}:${list.targetId}`);

/**
 * U2-C13 (D-412): the list scope the right card keeps after a click inside it (`card=equipment` or `card=<main|sub|part|group>:<id>`), or
 * null when the card follows the selection. A value that does not resolve in this equipment's loaded tree is ignored.
 */
export function cardScopeFromUrl(params: URLSearchParams, hierarchy?: Hierarchy): Selection | null {
  const raw = params.get('card');
  if (!raw) return null;
  if (raw === 'equipment') return { scope: 'equipment', targetId: null };
  const m = /^(main|sub|part|group):(.+)$/.exec(raw);
  if (!m) return null;
  const list = selectionFromUrl(new URLSearchParams({ [m[1] === 'group' ? 'grp' : m[1]!]: m[2]! }), hierarchy);
  if (!hierarchy || list.scope === 'equipment') return list.scope === 'equipment' ? null : list;
  const mains = hierarchy.mains, subs = mains.flatMap(main => main.subs);
  const groupIds = (groups: WorkbookGroup[]): string[] => groups.flatMap(group => [group.id, ...groupIds(group.groups)]);
  const known = list.scope === 'main' ? mains.some(main => main.instanceId === list.targetId)
    : list.scope === 'sub' ? subs.some(sub => sub.instanceId === list.targetId)
      : list.scope === 'part' ? subs.some(sub => sub.positions.some(p => p.id === list.targetId))
        : groupIds(hierarchy.workbook ?? []).includes(list.targetId ?? '');
  return known ? list : null;
}

function componentPath(hierarchy: Hierarchy | undefined, selection: Selection): ComponentPath | undefined {
  for (const m of hierarchy?.mains ?? []) {
    if (selection.scope === 'main' && m.instanceId === selection.targetId) return { m };
    for (const s of m.subs) {
      if (selection.scope === 'sub' && s.instanceId === selection.targetId) return { m, s };
      if (selection.scope !== 'part') continue;
      const p = s.positions.find(position => position.id === selection.targetId);
      if (p) return { m, s, p };
    }
  }
}

export function EquipmentPage() {
  const { equipmentId = '' } = useParams();
  return <EquipmentDetail key={equipmentId} equipmentId={equipmentId} />;
}

function EquipmentDetail({ equipmentId }: { equipmentId: string }) {
  const [params, setParams] = useSearchParams();
  const work = useWork();
  const session = useWorkSession();
  const [search, setSearch] = useState('');
  // U1-C89: the Mechanisms panel starts collapsed behind its toggle; U1-C39: one compact search below the tabs.
  const [treeOpen, setTreeOpen] = useState(false);
  const [treeReset, setTreeReset] = useState(0);
  const treeToggle = useRef<HTMLButtonElement>(null);
  function closeMechanisms() {
    setTreeOpen(false);
    treeToggle.current?.focus();
  }
  // U1 prototype (views-equipment.js): below 1024 px (U2-C37, was 1280) the crane panel is a "Details" drawer opened from the rail and closed by its
  // Close details button, the scrim or Escape (the U1 stylesheet hides .side-panel:not(.open) there; on wider screens nothing changes).
  const [detailsOpen, setDetailsOpen] = useState(false);
  const detailsToggle = useRef<HTMLButtonElement>(null);
  const detailsClose = useRef<HTMLButtonElement>(null);
  const historyOpener = useRef<HTMLButtonElement | null>(null);
  const returnFromHistory = useRef(false);
  function closeDetails() {
    setDetailsOpen(false);
    detailsToggle.current?.focus();
  }
  // Repair-U2c F3 (prototype app.js document keydown): opening moves focus into the drawer (Close details); Escape anywhere closes it
  // and returns focus to Details, unless a dialog is open or a control inside handled Escape itself (the panel search clears first).
  useEffect(() => {
    if (!detailsOpen) return;
    const target = returnFromHistory.current && historyOpener.current?.isConnected ? historyOpener.current : detailsClose.current;
    returnFromHistory.current = false;
    target?.focus();
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.defaultPrevented || document.querySelector('dialog[open]')) return;
      ev.preventDefault(); setDetailsOpen(false); detailsToggle.current?.focus();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [detailsOpen]);
  // U1 prototype (views-equipment.js panelSearch): one remembered search per selection and tab, so switching tab shows that tab's own term.
  const [terms, setTerms] = useState<Record<string, string>>({});
  const [dialog, setDialog] = useState<'status' | 'job' | 'jobHere' | null>(null);
  const [spareHistory, setSpareHistory] = useState<{ positionId: string; selectionKey: string } | null>(null);
  const reducedMotion = useReducedMotion();
  const motionOff = reducedMotion || params.get('motion') === 'off';
  const [panel, panelLabel] = panelTabs.find(([value]) => value === params.get('panel')) ?? panelTabs[0];
  const tab = panel === 'spareParts' ? 'spare-parts' : panel;
  const interval = (session.settings.fleetRefreshSeconds ?? 60) * 1000;
  const detail = useQuery({
    queryKey: [...WORK_KEY, 'detail', equipmentId],
    queryFn: ({ signal }) => work!.get<EquipmentData>(`/equipment/${equipmentId}`, signal),
    enabled: !!work, retry: false, refetchInterval: interval,
  });
  // U2-C57 (D-486): previous / next equipment of the same type in Fleet order (wraps at the ends); shares the unfiltered Fleet query.
  const fleetList = useQuery({ queryKey: [...WORK_KEY, 'fleet', ''], queryFn: ({ signal }) => work!.get<FleetData>('/fleet?', signal), enabled: !!work, retry: false, staleTime: 60_000 });
  const neighbours = (() => {
    const items = fleetList.data?.groups?.find((g) => g.items.some((i) => i.id === equipmentId))?.items ?? [];
    const at = items.findIndex((i) => i.id === equipmentId);
    if (at < 0 || items.length < 2) return null;
    return { prev: items[(at - 1 + items.length) % items.length]!, next: items[(at + 1) % items.length]! };
  })();
  const neighbourLink = (id: string) => { const p = params.get('panel'); return `/eq/equipment/${id}${p ? `?panel=${encodeURIComponent(p)}` : ''}`; };
  const tree = useQuery({
    queryKey: [...WORK_KEY, 'hierarchy', equipmentId],
    queryFn: ({ signal }) => work!.get<Hierarchy>(`/equipment/${equipmentId}/hierarchy`, signal),
    enabled: !!work, retry: false, refetchInterval: interval,
  });
  const selection = selectionFromUrl(params, tree.data);
  // U2-C13 (D-412): the right card's list scope. A click inside the card selects in 3D but keeps the list (`card`); otherwise the list is
  // the selection (tree, 3D pick, label, breadcrumb, Reset and links from other pages narrow it as before).
  const referenceSelected = selection.scope === 'item';
  const held = referenceSelected ? null : cardScopeFromUrl(params, tree.data);
  const list = held && !(held.scope === selection.scope && held.targetId === selection.targetId) ? held : selection;
  const holding = list !== selection;
  const searchKey = `${list.scope}|${list.targetId ?? ''}|${tab}`;
  const term = terms[searchKey] ?? '';
  const setTerm = (value: string) => setTerms((all) => ({ ...all, [searchKey]: value }));
  const scopeQuery = query({ scope: list.scope, targetId: list.targetId });
  const current = useQuery({
    queryKey: [...WORK_KEY, 'current', equipmentId, list.scope, list.targetId, tab],
    queryFn: ({ signal }) => work!.get<CurrentState>(`/equipment/${equipmentId}/current-state/${tab}${scopeQuery}`, signal),
    enabled: !!work && !referenceSelected && (!params.has('card') || !!tree.data) && (!list.targetId || !!tree.data || /^[0-9a-f-]{36}$/i.test(list.targetId)),
    retry: false, refetchInterval: interval,
  });
  const canJobs = session.access.features.includes('eq.jobs.view');
  const equipmentSpareRows = useQuery({
    queryKey: [...WORK_KEY, 'current', equipmentId, 'equipment', null, 'spare-parts'],
    queryFn: ({ signal }) => work!.get<CurrentState>(`/equipment/${equipmentId}/current-state/spare-parts${query({ scope: 'equipment', targetId: null })}`, signal),
    enabled: !!work && !!detail.data?.scene.available && (detail.data.type === 'QC' || detail.data.type === 'RTG')
      && (tab !== 'spare-parts' || list.scope !== 'equipment'),
    retry: false, refetchInterval: interval,
  });
  const canWrite = session.access.features.includes('eq.work');
  const isAdmin = session.access.features.includes('admin.access');

  const updateParams = (next: URLSearchParams, patch: Record<string, string | null>, replace = false) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, replace ? { replace: true } : undefined);
  };
  const select: Select = (scope, targetId, patch = {}) => {
    const next = new URLSearchParams(params);
    for (const key of ['main', 'sub', 'part', 'grp', 'item', 'container', 'panel', 'focus', 'card']) next.delete(key);
    if (scope !== 'equipment' && targetId) next.set(scope === 'group' ? 'grp' : scope, targetId);
    updateParams(next, patch);
  };
  // U2-C13 / U2-C14 (D-412, D-415): a spare line, a project/special-job card or a Technical "Component positions" line clicked inside the
  // right card selects its part (or the job's sub or main) in 3D and reveals it like an opened spare (focus=part, D-409), but the card keeps
  // its list, tab, search, filters, open line and scroll.
  const selectFromCard = (target: Selection) => {
    if (target.scope === selection.scope && target.targetId === selection.targetId) return;
    const narrowed = target.scope === list.scope && target.targetId === list.targetId;
    select(target.scope, target.targetId, { focus: 'part', panel: params.get('panel'), card: narrowed ? null : cardParam(list) });
  };
  // Without WebGL there is nothing to frame: a card click then only opens its line (QcView reports the capability).
  const [webgl, setWebgl] = useState(true);
  // D-414: the viewer's automatic adjustment of a selection just made (Technical for a hidden part or group, leaving an unrelated isolation)
  // replaces that selection's history entry, so Back returns to the previous selection instead of re-triggering the adjustment.
  const setView = (patch: Record<string, string | null>, options?: { replace?: boolean }) => updateParams(new URLSearchParams(params), patch, options?.replace);
  const viewMode = params.get('mode') === 'technical' || params.get('area') ? 'technical' : 'overall';
  // U2-C74: opening the Technical tab releases the list the card kept after a click inside it (D-412), so Technical shows the technical data
  // of the selected part (or job sub/main); a click inside Technical itself still keeps its list (D-415). Other tab changes keep the list.
  const showTab = (value: typeof panel) => setView(value === 'technical' && panel !== 'technical' && params.has('card') ? { panel: value, card: null } : { panel: value });
  // U2-C11 (D-410): the viewer's Reset returns the whole page to the whole equipment: no selection, area, isolation or focus, Key parts
  // labels (in the viewer), initial tree folds and filter, spare history closed. The active tab, Overall/Technical and Flat/3D are kept.
  function resetView() {
    setSearch('');
    setSpareHistory(null);
    setTreeReset((previous) => previous + 1);
    select('equipment', null, { area: null, panel: params.get('panel'), mode: viewMode === 'technical' ? 'technical' : null });
  }

  if (!work) return <section className="page"><h1>Equipment</h1><WorkUnavailable /></section>;
  if (!detail.data) return detail.isError
    ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} back={<Link className="btn" to="/eq/fleet">Back to Fleet</Link>} />
    : <LoadingState label="Loading equipment" />;

  const e = detail.data;
  const data = current.data;
  const valid = data?.equipmentId === equipmentId && data.scope === list.scope && data.targetId === list.targetId && data.tab === tab;
  // The breadcrumb, tree, 3D view and spare Jobs link follow the selection; the card contents and add actions follow the list.
  const path = componentPath(tree.data, selection);
  const workbook = tree.data?.workbook;
  const groupPath = workbook ? workbookPath(workbook, selection) : [];
  const group = groupPath.at(-1);
  const partName = group?.items.find(item => isWorkbookSelection(item, selection))?.name ?? path?.p?.displayName;
  const listPath = holding ? componentPath(tree.data, list) : path;
  const listGroup = holding ? (workbook ? workbookPath(workbook, list) : []).at(-1) : group;
  const listPartName = holding ? listGroup?.items.find(item => item.positionId === list.targetId)?.name ?? listPath?.p?.displayName : partName;
  const writer = canWrite && e.lifecycle === 'active';
  const jobScope = list.scope === 'group' || list.scope === 'item' ? 'equipment' : list.scope;
  const hasViewer = (e.type === 'QC' || e.type === 'RTG') && e.scene.available;
  // U2-C07 (D-400): only a bound RTG has the Flat view; the QC keeps U1-C89 (a saved Flat link opens 3D).
  const flat = e.type === 'RTG' && hasViewer && params.get('view') === 'flat';
  const cardSelects = hasViewer && webgl;
  const managementOnly = session.roles.length > 0 && session.roles.every((r) => r === 'eq-maintenance:management');
  const scopeTitle = list.scope === 'equipment' ? e.code : (listPartName ?? listGroup?.name ?? (list.scope === 'sub' ? `${listPath?.s?.code ?? ''} ${listPath?.s?.name ?? ''}` : `${listPath?.m.code ?? ''} ${listPath?.m.name ?? ''}`).trim()) || e.code;
  const eyebrow = list.scope === 'item' ? 'Listed item' : list.scope === 'part' ? 'Part position' : list.scope === 'group' ? 'Assembly' : list.scope === 'sub' ? 'Submechanism' : list.scope === 'main' ? 'Main mechanism' : params.get('container') ? 'Physical area' : 'Equipment';
  const statusItem = { equipment: { id: e.id, code: e.code, name: e.name, type: e.type }, status: { ...e.status, relatedJob: null, changedBy: null, source: 'manual' as const }, isolated: e.status.current === 'isolated' };
  const addJobPrefill: Target | null = listPath && jobScope !== 'equipment' ? { level: jobScope, main: listPath.m.instanceId, sub: jobScope !== 'main' ? listPath.s?.instanceId ?? '' : '', part: jobScope === 'part' ? listPath.p?.id ?? '' : '' } : null;
  // UI-01 (D-585): the header "Add special job" starts from the part selected in the tree / 3D view; the target stays editable.
  const selectedScope = selection.scope === 'group' || selection.scope === 'item' ? 'equipment' : selection.scope;
  const headerJobPrefill: Target | null = path && selectedScope !== 'equipment' && (selectedScope !== 'part' || path.p) ? { level: selectedScope, main: path.m.instanceId, sub: selectedScope !== 'main' ? path.s?.instanceId ?? '' : '', part: selectedScope === 'part' ? path.p?.id ?? '' : '' } : null;
  const searchLabel = panel === 'spareParts' ? 'Search spare parts' : panel === 'technical' ? 'Search technical data' : 'Search special jobs and projects';
  const spareRows = panel === 'spareParts' && valid && data.tab === 'spare-parts' ? data.rows : undefined;
  const selectionKey = `${equipmentId}|${selection.scope}|${selection.targetId ?? ''}`;
  const historyTarget = spareHistory?.selectionKey === selectionKey ? spareHistory.positionId : selection.scope === 'part' ? selection.targetId : null;
  const historyRow = spareHistory && canJobs ? spareRows?.find(row => row.position.id === historyTarget && row.hasHistory) : undefined;
  if (spareHistory && (!canJobs || panel !== 'spareParts' || !historyTarget || (valid && !historyRow))) {
    setSpareHistory(null);
  } else if (spareHistory && historyTarget && spareHistory.selectionKey !== selectionKey) {
    setSpareHistory({ positionId: historyTarget, selectionKey });
  }
  const historyFor = (row: SparePartRow) => row.hasHistory ? { positionId: row.position.id, selectionKey } : null;
  const closeHistory = () => {
    setSpareHistory(null);
    const target = document.querySelector<HTMLButtonElement>('#equipment-details button[aria-controls="equipment-history"]') ?? historyOpener.current;
    if (!detailsOpen && target?.isConnected && detailsToggle.current?.getClientRects().length) {
      historyOpener.current = target;
      returnFromHistory.current = true;
      setDetailsOpen(true);
    } else if (target?.isConnected) target.focus();
    else document.getElementById('tab-spareParts')?.focus();
  };
  const jobTarget = (j: CurrentJob) => currentJobTarget(j, e.code, tree.data);
  const jobSelection = (j: CurrentJob) => currentJobSelection(j, tree.data);
  // focus=part (client-only, D-409/D-412): the selected item is revealed as an opened spare is (Technical for internals, an unrelated
  // isolation left); a card click sets it for a part and also for a job card's sub or main.
  const focusPart = (selection.scope === 'part' || selection.scope === 'sub' || selection.scope === 'main') && params.get('focus') === 'part';

  const viewer = hasViewer ? (
    <Suspense fallback={<ModelAreaPending />}>
      <QcView equipment={e} hierarchy={tree.data} selection={selection} mode={viewMode} flat={flat}
        area={params.get('area')} container={params.get('container')} focusPart={focusPart} isAdmin={isAdmin} spareRows={equipmentSpareRows.data?.rows}
        onSelect={select} onView={setView} onReset={resetView} onWebgl={setWebgl} />
    </Suspense>
  ) : e.type !== 'QC' && e.type !== 'RTG' ? (
    <section className="panel viewport record-view" aria-label="Model area">
      <div className="vp-msg" role="status"><div>
        <Icon name={e.type.toLowerCase()} className="big" />
        <h2>3D view not available in stage 1</h2>
        <p className="muted" style={{ margin: 0 }}>{e.type} has no 3D model in stage 1. Use the mechanism tree and records for specifications, work, replacements and evidence. A QC model is not used for an {e.type}.</p>
        <span className="tag dashed">Type icon only, not a model</span>
      </div></div>
    </section>
  ) : !e.model ? (
    <section className="panel viewport record-view" aria-label="Model area">
      <div className="vp-msg" role="status"><div>
        <Icon name="cube" className="big" />
        <h2>No verified model association</h2>
        <p className="muted" style={{ margin: 0 }}>{e.code} has no verified model. An Admin must verify the association before 3D is available. Existing trees, jobs and history remain accessible.</p>
        {isAdmin ? <Link className="btn" to="/admin/eq/equipment">Associate a model in Admin</Link> : <span className="small muted">An Asset Management Admin associates a verified model.</span>}
      </div></div>
    </section>
  ) : (
    <section className="panel viewport record-view" aria-label="Model area">
      <div className="vp-msg" role="status"><div>
        <Icon name="cube" className="big" />
        <h2>3D unavailable</h2><p className="muted" style={{ margin: 0 }}>{e.scene.reason}</p>
      </div></div>
    </section>
  );

  return (
    <section className={`page equipment-page${motionOff ? ' spare-motion-paused' : ''}`} aria-labelledby="page-title">
      <header className="panel eq-head eq-summary">
        <div className="eq-identity"><h1 id="page-title">{e.code}<span className="eq-type-name">{e.type === 'QC' ? 'Quay crane' : e.type === 'RTG' ? 'Rubber-tyred gantry crane' : e.type === 'ES' ? 'Empty container stacker' : e.type}</span><StatusBadge status={e.status.current} /><ApprovalBadge target={`equipment:${e.id}`} />{e.lifecycle === 'retired' ? <span className="tag">Retired</span> : null}</h1></div>
        {/* U1-C78 follow-up: status-since, model association and open-job count are not in the header; the reason stays (time in status is in its tooltip). */}
        {/* U2-C56 (D-478): the status reason shows only for Isolated equipment; a Ready for OPS reason is kept in the history only. */}
        {e.status.reason && e.status.current === 'isolated' ? <div className="facts" title={`Reason: ${e.status.reason} · ${duration(e.status.durationSeconds)} in current status since ${fmtInstant(e.status.sinceUtc)} · ${e.model?.name ?? 'Model not verified'}`}>
          <span>Reason: {e.status.reason}</span>
        </div> : null}
        <div className="actions">
          {neighbours ? <nav className="eq-step" aria-label="Equipment navigation">
            <Link className="btn" to={neighbourLink(neighbours.prev.id)} title={`Previous equipment: ${neighbours.prev.code}`} aria-label={`Previous equipment ${neighbours.prev.code}`}><span aria-hidden="true">‹</span>{neighbours.prev.code}</Link>
            <Link className="btn" to={neighbourLink(neighbours.next.id)} title={`Next equipment: ${neighbours.next.code}`} aria-label={`Next equipment ${neighbours.next.code}`}>{neighbours.next.code}<span aria-hidden="true">›</span></Link>
          </nav> : null}
          <Link className="btn" to="/eq/fleet"><Icon name="home" />Fleet</Link>
          {writer && canJobs ? <>
            <button type="button" onClick={() => setDialog('status')}><Icon name="refresh" />Update status</button>
            <button type="button" className="primary" onClick={() => setDialog('job')}><Icon name="plus" />Add special job</button>
          </> : <span className="tag gold">{canWrite ? 'Retired: no new jobs or status changes' : 'Read-only'}</span>}
        </div>
      </header>
      {selection.scope !== 'equipment' ? (
        <div className="toolbar">
          <nav aria-label="Selection breadcrumb"><ol className="breadcrumb">
            <li><button type="button" className="link-btn" onClick={() => select('equipment', null)}>{e.code}</button></li>
            {groupPath.length ? groupPath.map(item => <li key={item.id}>{selection.scope === 'group' && item.id === selection.targetId ? <span aria-current="page">{item.name}</span> : <button type="button" className="link-btn" onClick={() => select('group', item.id)}>{item.name}</button>}</li>)
              : path ? <>
                <li>{selection.scope === 'main' ? <span aria-current="page">{path.m.code} {path.m.name}</span> : <button type="button" className="link-btn" onClick={() => select('main', path.m.instanceId)}>{path.m.code} {path.m.name}</button>}</li>
                {path.s ? <li>{selection.scope === 'sub' ? <span aria-current="page">{path.s.code} {path.s.name}</span> : <button type="button" className="link-btn" onClick={() => select('sub', path.s!.instanceId)}>{path.s.code} {path.s.name}</button>}</li> : null}
              </> : null}
            {partName ? <li><span aria-current="page">{partName}</span></li> : null}
          </ol></nav>
        </div>
      ) : null}
      {detail.isError || current.isError || tree.isError ? <Notice tone="warn" role="status" icon="wifi-off"><p><strong>Showing the last good data. </strong>The latest refresh failed; status and work lists may be out of date. <button type="button" className="btn-sm" onClick={() => { void detail.refetch(); void tree.refetch(); if (!referenceSelected) void current.refetch(); }}>Try again</button></p></Notice> : null}
      <div className={`detail-grid equipment-workspace equipment-layout${treeOpen ? ' tree-expanded' : ''}`}>
        <div className="mechanism-rail">
          <div className="row between mechanism-controls">
            <button ref={treeToggle} type="button" className="mechanism-toggle" title="Mechanisms" aria-label="Mechanisms" aria-controls="equipment-mechanisms" aria-expanded={treeOpen} onClick={() => setTreeOpen(!treeOpen)}><Icon name={treeOpen ? 'list-collapse' : 'list-expand'} /></button>
            <button ref={detailsToggle} type="button" className="btn-sm drawer-btns" aria-controls="equipment-details" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(true)}><Icon name="panel" />Details</button>
          </div>
          <aside id="equipment-mechanisms" className="panel tree-panel mechanism-drawer open" hidden={!treeOpen} aria-label="Mechanisms"
            onKeyDown={event => { if (event.key === 'Escape' && !event.defaultPrevented) closeMechanisms(); }}>
            <div className="tp-head">
              <div className="row between"><h2>Mechanisms</h2><button type="button" className="btn-sm" aria-label="Collapse mechanisms" onClick={closeMechanisms}><Icon name="x" /></button></div>
              <div className="field" style={{ marginTop: '.4rem' }}><label htmlFor="tf" className="sr-only">Filter mechanisms</label><input id="tf" type="search" placeholder="Filter mechanisms" value={search} autoComplete="off" onChange={event => setSearch(event.target.value)} /></div>
              {workbook ? <WorkbookCount groups={workbook} /> : null}
            </div>
            {tree.isError ? <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />
              : <MechanismTree key={treeReset} equipmentCode={e.code} hierarchy={tree.data} selection={selection} search={search} onSelect={select} />}
            {tree.data?.mains.length === 0 ? <p className="panel-pad small muted">No mechanism instances: this equipment has no verified model association or instantiated template.</p> : null}
          </aside>
        </div>
        <div className={`stack equipment-record-view${hasViewer ? ' has-viewer' : ''}`} data-equipment-id={e.id} data-scope={selection.scope} data-target-id={selection.targetId ?? ''} data-scene-version={e.scene.versionId ?? ''}>
          <div className={`equipment-model-slot${historyRow ? ' with-history' : ''}`}>
            {viewer}
            {historyRow ? <EquipmentHistory key={historyRow.position.id} row={historyRow} onClose={closeHistory} onEmpty={() => setSpareHistory(null)} /> : null}
          </div>
        </div>
        <div className={`scrim${detailsOpen || treeOpen ? ' on' : ''}`} aria-hidden="true" onClick={() => { if (detailsOpen) closeDetails(); else closeMechanisms(); }} />
        <aside id="equipment-details" className={`panel side-panel current-panel${detailsOpen ? ' open' : ''}`} aria-label="Current state of the selection" data-tab={panel}
          data-card-scope={list.scope} data-card-target-id={list.targetId ?? ''} data-card-held={holding || undefined}>
          <div className="sp-head">
            <div className={`scope-context row between${list.scope === 'equipment' ? ' whole-equipment' : ''}`}><div><p className="eyebrow">{eyebrow}</p><h2>{scopeTitle}</h2></div>
              <button ref={detailsClose} type="button" className="btn-sm drawer-btns" aria-label="Close details" onClick={closeDetails}><Icon name="x" /></button></div>
            {!referenceSelected ? <><div className="tabs three current-tabs" role="tablist" aria-label="Current state of the selection">
              {panelTabs.map(([value, label]) => (
                <button key={value} type="button" role="tab" id={`tab-${value}`} aria-selected={panel === value} aria-controls="current-state" tabIndex={panel === value ? 0 : -1}
                  onKeyDown={(ev) => { const i = panelTabs.findIndex(([v]) => v === value); const j = ev.key === 'ArrowRight' ? (i + 1) % panelTabs.length : ev.key === 'ArrowLeft' ? (i + panelTabs.length - 1) % panelTabs.length : ev.key === 'Home' ? 0 : ev.key === 'End' ? panelTabs.length - 1 : -1; if (j >= 0) { ev.preventDefault(); showTab(panelTabs[j]![0]); setTimeout(() => document.getElementById(`tab-${panelTabs[j]![0]}`)?.focus(), 0); } }}
                  onClick={() => showTab(value)}><span className="lbl-long">{label}</span></button>
              ))}
            </div>
            {spareRows?.length ? <SpareFlags rows={spareRows} /> : null}
            <div className="panel-search">
              <div className="panel-search-field"><Icon name="search" /><input type="search" id="panel-search" aria-label={searchLabel} placeholder={`${searchLabel}…`} autoComplete="off" value={term}
                onChange={(ev) => setTerm(ev.target.value)} onKeyDown={(ev) => { if (ev.key === 'Escape' && term) { ev.preventDefault(); ev.stopPropagation(); setTerm(''); } }} /></div>
              {term ? <button type="button" className="panel-search-clear" aria-label={`Clear ${panelLabel} search`} onClick={() => setTerm('')}><Icon name="x" /></button> : null}
            </div></> : null}
          </div>
          {referenceSelected ? <WorkbookReferenceNote /> : <><div className="sp-body" id="current-state" role="tabpanel" aria-labelledby={`tab-${panel}`}>
            {current.isError && !valid ? <ErrorState error={current.error} onRetry={() => void current.refetch()} />
              : valid ? <CurrentPanel key={`${list.scope}:${list.targetId}:${tab}`} resetSignal={treeReset} data={data} term={term} canJobs={canJobs} canWrite={writer} managementOnly={managementOnly} today={session.businessDate}
            jobsLink={(tab) => tab === 'spare-parts' ? sparePartsLink(equipmentId, selection.scope === 'item' || (selection.scope === 'group' && !/^[\da-f-]{36}$/i.test(selection.targetId ?? '')) ? 'equipment' : selection.scope, selection.targetId) : historyLink(equipmentId, jobScope === 'equipment' ? undefined : jobScope, list.targetId)} partJobsLink={(id) => historyLink(equipmentId, 'part', id)} refreshMs={interval}
                onAddJob={writer && canJobs && jobScope !== 'equipment' ? () => setDialog('jobHere') : null}
                onSelectPart={cardSelects ? (id) => selectFromCard({ scope: 'part', targetId: id }) : undefined}
                onSelectJob={cardSelects ? selectFromCard : undefined} jobSelection={jobSelection} picked={holding ? selection : null}
                onHistory={(row, button) => {
                  historyOpener.current = button;
                  const next = historyRow?.position.id === row.position.id ? null : historyFor(row);
                  setSpareHistory(next);
                  if (next && detailsOpen && detailsToggle.current?.getClientRects().length) setDetailsOpen(false);
                }}
                onOpenSpare={(row) => setSpareHistory(previous => previous ? historyFor(row) : null)} historyOpen={historyRow?.position.id ?? null} jobTarget={jobTarget} />
              : <LoadingState label="Loading current selection" />}
          </div>
          <p className="current-state-note small muted">Current record updated {fmtInstant(e.lastActivityUtc)} (Asia/Colombo). Work history is available in Jobs.</p></>}
        </aside>
      </div>
      {dialog === 'status' ? <StatusDialog item={statusItem} onClose={() => { setDialog(null); void detail.refetch(); }} /> : null}
      {dialog === 'job' ? <JobFormDialog equipmentId={e.id} prefill={headerJobPrefill} onClose={() => setDialog(null)} /> : null}
      {dialog === 'jobHere' ? <JobFormDialog equipmentId={e.id} prefill={addJobPrefill} onClose={() => setDialog(null)} /> : null}
    </section>
  );
}

/** Keep job creation on equipment, main/sub instances or an exact persisted part. */
export function addJobLink(equipmentId: string, scope: TargetLevel,
  path: { m: { instanceId: string }; s?: { instanceId: string }; p?: { id: string } } | undefined): string {
  const p = new URLSearchParams({ equipment: equipmentId, new: '1', level: path ? scope : 'equipment' });
  if (path && scope !== 'equipment') {
    p.set('main', path.m.instanceId);
    if (scope !== 'main' && path.s) p.set('sub', path.s.instanceId);
    if (scope === 'part' && path.p) p.set('part', path.p.id);
  }
  return `/eq/jobs/special?${p.toString()}`;
}

