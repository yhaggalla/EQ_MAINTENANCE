import { Suspense, lazy, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Field, Pill, STATUS_LABEL, colombo } from '../admin/common';
import { ErrorState, LoadingState } from '../app/states';
import { WORK_KEY, WorkUnavailable, duration, query, useWork, useWorkSession } from '../jobs/common';
import { historyLink } from '../jobs/HistoryPart';
import type { TargetLevel } from '../jobs/types';
import { Freshness, TypeThumbnail } from './common';
import { CurrentPanel } from './CurrentPanel';
import type { CurrentState, EquipmentData, Hierarchy, Selection, TreeMain, TreePosition, TreeSub } from './types';
import { WorkbookFilter, WorkbookTree } from './WorkbookTree';
import { matchesSearch, workbookItems, workbookPath } from './workbook';

// Fleet and other pages never download the QC viewer or start WebGL (VIS10).
const QcView = lazy(() => import('../qc/QcView').then(m => ({ default: m.QcView })));
const panelTabs = [['spareParts', 'Spare part status'], ['special', 'Projects/Special'], ['technical', 'Technical']] as const;
type ComponentPath = { m: TreeMain; s?: TreeSub; p?: TreePosition };
type Select = (scope: Selection['scope'], targetId: string | null, patch?: Record<string, string | null>) => void;

/** A saved code or semantic key resolves only within this equipment's register. */
export function selectionFromUrl(params: URLSearchParams, hierarchy?: Hierarchy): Selection {
  const mains = hierarchy?.mains ?? [];
  const subs = mains.flatMap(main => main.subs);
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
  const [excelOnly, setExcelOnly] = useState(true);
  const [panel, panelLabel] = panelTabs.find(([value]) => value === params.get('panel')) ?? panelTabs[0];
  const tab = panel === 'spareParts' ? 'spare-parts' : panel;
  const interval = (session.settings.fleetRefreshSeconds ?? 60) * 1000;
  const detail = useQuery({
    queryKey: [...WORK_KEY, 'detail', equipmentId],
    queryFn: ({ signal }) => work!.get<EquipmentData>(`/equipment/${equipmentId}`, signal),
    enabled: !!work, retry: false, refetchInterval: interval,
  });
  const tree = useQuery({
    queryKey: [...WORK_KEY, 'hierarchy', equipmentId],
    queryFn: ({ signal }) => work!.get<Hierarchy>(`/equipment/${equipmentId}/hierarchy`, signal),
    enabled: !!work, retry: false, refetchInterval: interval,
  });
  const selection = selectionFromUrl(params, tree.data);
  const scopeQuery = query({ scope: selection.scope, targetId: selection.targetId });
  const current = useQuery({
    queryKey: [...WORK_KEY, 'current', equipmentId, selection.scope, selection.targetId, tab],
    queryFn: ({ signal }) => work!.get<CurrentState>(`/equipment/${equipmentId}/current-state/${tab}${scopeQuery}`, signal),
    enabled: !!work && (!selection.targetId || !!tree.data || /^[0-9a-f-]{36}$/i.test(selection.targetId)),
    retry: false, refetchInterval: interval,
  });
  const canJobs = session.access.features.includes('eq.jobs.view');
  const canWrite = session.access.features.includes('eq.work');

  const updateParams = (next: URLSearchParams, patch: Record<string, string | null>) => {
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };
  const select: Select = (scope, targetId, patch = {}) => {
    const next = new URLSearchParams(params);
    for (const key of ['main', 'sub', 'part', 'grp', 'container', 'panel']) next.delete(key);
    if (scope !== 'equipment' && targetId) next.set(scope === 'group' ? 'grp' : scope, targetId);
    updateParams(next, patch);
  };
  const setView = (patch: Record<string, string | null>) => updateParams(new URLSearchParams(params), patch);
  const viewMode = params.get('mode') === 'technical' || params.get('area') ? 'technical' : 'overall';

  if (!work) return <section className="page"><h1>Equipment</h1><WorkUnavailable /></section>;
  if (!detail.data) return detail.isError
    ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />
    : <LoadingState label="Loading equipment" />;

  const e = detail.data;
  const data = current.data;
  const valid = data?.equipmentId === equipmentId && data.scope === selection.scope && data.targetId === selection.targetId && data.tab === tab;
  const path = componentPath(tree.data, selection);
  const workbook = tree.data?.workbook;
  const groupPath = workbook ? workbookPath(workbook, selection) : [];
  const group = groupPath.at(-1);
  const partName = group?.items.find(item => item.positionId === selection.targetId)?.name ?? path?.p?.displayName;
  const writer = canWrite && e.lifecycle === 'active';
  const jobScope = selection.scope === 'group' ? 'equipment' : selection.scope;
  const hasViewer = e.type === 'QC' && e.scene.available;
  const selectPart = (id: string) => select('part', id);

  return (
    <section className="page equipment-page" aria-labelledby="page-title">
      <nav className="small breadcrumb" aria-label="Selection breadcrumb">
        <Link to="/eq/fleet">EQ Fleet</Link> › {selection.scope === 'equipment'
          ? <span aria-current="location">{e.code}</span>
          : <button type="button" className="link-button" onClick={() => select('equipment', null)}>{e.code}</button>}
        {groupPath.length ? groupPath.map(item => (
          <span key={item.id}> › {selection.scope === 'group' && item.id === selection.targetId
            ? <span aria-current="location">{item.name}</span>
            : <button type="button" className="link-button" onClick={() => select('group', item.id)}>{item.name}</button>}
          </span>
        )) : path ? (
          <>
            {' › '}{selection.scope === 'main' ? <span aria-current="location">{path.m.code} {path.m.name}</span>
              : <button type="button" className="link-button" onClick={() => select('main', path.m.instanceId)}>{path.m.code} {path.m.name}</button>}
            {path.s ? <>
              {' › '}{selection.scope === 'sub' ? <span aria-current="location">{path.s.code} {path.s.name}</span>
                : <button type="button" className="link-button" onClick={() => select('sub', path.s!.instanceId)}>{path.s.code} {path.s.name}</button>}
            </> : null}
          </>
        ) : null}
        {partName ? <> › <span aria-current="location">{partName}</span></> : null}
      </nav>
      <div className="view-heading">
        <div>
          <h1 id="page-title">
            {e.code} <span className={`badge badge-${e.status.current}`}>{STATUS_LABEL[e.status.current]}</span>{' '}
            {e.lifecycle === 'retired' ? <Pill tone="muted">Retired</Pill> : null}
          </h1>
          <p className="small muted">{e.type} · {e.model?.name ?? 'Model not verified'} · {duration(e.status.durationSeconds)} in current status</p>
        </div>
        {writer && canJobs ? <Link className="btn" to={`/eq/jobs/status?equipment=${e.id}`}>Update status</Link> : null}
      </div>
      {e.dataOrigin === 'developmentFixture' ? <p className="admin-note">Synthetic development fixture</p> : null}
      <Freshness updated={detail.dataUpdatedAt} stale={detail.isError || current.isError || tree.isError}
        fetching={detail.isFetching || current.isFetching}
        refresh={() => { void detail.refetch(); void tree.refetch(); void current.refetch(); }} />
      <div className="equipment-layout">
        <details className="mechanism-drawer">
          <summary>Mechanisms</summary>
          {workbook ? <WorkbookFilter groups={workbook} excelOnly={excelOnly} onChange={setExcelOnly} /> : null}
          <Field label="Find a component">
            <input type="search" value={search} onChange={event => setSearch(event.target.value)} />
          </Field>
          <nav aria-label="Equipment mechanism tree">
            <button type="button" className="tree-choice" aria-current={selection.scope === 'equipment' ? 'true' : undefined}
              onClick={() => select('equipment', null)}>{e.code} · all equipment</button>
            {tree.isError ? <ErrorState error={tree.error} onRetry={() => void tree.refetch()} />
              : workbook ? <WorkbookTree groups={workbook} path={groupPath} selection={selection}
                excelOnly={excelOnly} search={search} onSelect={select} />
              : <CatalogueTree mains={tree.data?.mains ?? []} path={path} selection={selection} search={search} onSelect={select} />}
          </nav>
          {tree.data?.mains.length === 0 ? <p className="muted">No equipment-specific mechanisms recorded.</p> : null}
        </details>
        <div className={`equipment-record-view${hasViewer ? ' has-viewer' : ''}`} data-equipment-id={e.id}
          data-scope={selection.scope} data-target-id={selection.targetId ?? ''} data-scene-version={e.scene.versionId ?? ''}>
          {hasViewer ? (
            <Suspense fallback={<p className="small muted" role="status">Loading the QC view… The tree and records remain available.</p>}>
              <QcView equipment={e} hierarchy={tree.data} selection={selection} mode={viewMode} excelOnly={excelOnly}
                area={params.get('area')} container={params.get('container')} onSelect={select} onView={setView} />
            </Suspense>
          ) : (
            <>
              <TypeThumbnail type={e.type} />
              <h2>3D unavailable</h2><p>{e.scene.reason}</p>
              <p className="small muted">Select an equipment component from Mechanisms to view its current record.</p>
              {path || group ? <div className="admin-card">
                <strong>{partName ?? group?.name ?? path?.s?.name ?? path?.m.name}</strong>
                {path?.p ? <p className="small">{path.p.current.summary || 'Installed item unknown'} · {path.p.visual === 'bound' ? 'Verified visual binding' : 'No visual binding'}</p> : null}
              </div> : null}
            </>
          )}
        </div>
        <aside className="current-panel" aria-label="Current equipment state">
          <div className="current-tabs" role="tablist" aria-label="Current state tabs">
            {panelTabs.map(([value, label]) => (
              <button key={value} type="button" role="tab" aria-selected={panel === value} aria-controls="current-state"
                className={panel === value ? 'selected' : ''} onClick={() => setView({ panel: value })}>{label}</button>
            ))}
          </div>
          <div id="current-state" role="tabpanel" aria-label={panelLabel}>
            {current.isError && !valid ? <ErrorState error={current.error} onRetry={() => void current.refetch()} />
              : valid ? <CurrentPanel key={`${selection.scope}:${selection.targetId}:${tab}`}
                data={data} canJobs={canJobs} canWrite={writer} onPart={selectPart} />
              : <LoadingState label="Loading current selection" />}
          </div>
          {canJobs ? <Link className="btn" to={historyLink(equipmentId, jobScope, selection.targetId)}>Open in Jobs</Link> : null}
          {canJobs && writer ? (
            <Link className="btn" to={addJobLink(equipmentId, jobScope, path)}>
              {jobScope === 'equipment' ? 'Add special job' : `Add special job for this ${jobScope === 'part' ? 'part' : jobScope === 'sub' ? 'sub mechanism' : 'main mechanism'}`}
            </Link>
          ) : null}
        </aside>
      </div>
      <p className="small muted">Current record updated {colombo(e.lastActivityUtc)}. Work history is available in Jobs.</p>
    </section>
  );
}

function CatalogueTree({ mains, path, selection, search, onSelect }: {
  mains: TreeMain[]; path: ComponentPath | undefined; selection: Selection; search: string; onSelect: Select;
}) {
  return mains.map(m => (
    <details key={m.instanceId} open={!!search || path?.m.instanceId === m.instanceId}>
      <summary><button type="button" className="tree-choice" aria-current={selection.targetId === m.instanceId ? 'true' : undefined}
        onClick={() => onSelect('main', m.instanceId)}>{m.code} {m.name} <small>({m.openJobCount})</small></button></summary>
      {m.subs.map(s => (
        <details key={s.instanceId} open={!!search || path?.s?.instanceId === s.instanceId}>
          <summary><button type="button" className="tree-choice" aria-current={selection.targetId === s.instanceId ? 'true' : undefined}
            onClick={() => onSelect('sub', s.instanceId)}>{s.code} {s.name} <small>({s.openJobCount})</small></button></summary>
          <ul>{s.positions.filter(p => matchesSearch(search, p.displayName, p.semanticKey, m.name, s.name)).map(p => (
            <li key={p.id}><button type="button" className="tree-choice" aria-current={selection.targetId === p.id ? 'true' : undefined}
              onClick={() => onSelect('part', p.id)}>{p.displayName} <small>({p.openJobCount})</small></button></li>
          ))}</ul>
        </details>
      ))}
    </details>
  ));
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
