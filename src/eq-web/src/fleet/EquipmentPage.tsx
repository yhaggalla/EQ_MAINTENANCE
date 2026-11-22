import { Suspense, lazy, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Field, Pill, STATUS_LABEL, colombo } from '../admin/common';
import { ErrorState, LoadingState } from '../app/states';
import { DrawingList, type DrawingItem } from '../files/FileViews';
import { WORK_KEY, WorkUnavailable, duration, query, useWork, useWorkSession } from '../jobs/common';
import { historyLink } from '../jobs/HistoryPart';
import { RowPanel } from '../jobs/SparePartsPart';
import type { SparePartRow, TargetLevel } from '../jobs/types';
import { Freshness, TypeThumbnail } from './common';
// The QC viewer (Three.js) is a separate chunk: Fleet and other pages never download or start WebGL (VIS10).
const QcView = lazy(() => import('../qc/QcView').then((m) => ({ default: m.QcView })));
import type { CurrentState, EquipmentData, Hierarchy, Selection, TreeMain, TreePosition, TreeSub } from './types';

/** Single URL selection contract for both tree and the P10 viewer. Never a second data source. */
export function selectionFromUrl(params: URLSearchParams, hierarchy?: Hierarchy): Selection {
  for (const scope of ['part', 'sub', 'main'] as const) {
    const targetId = params.get(scope); if (!targetId) continue;
    // Saved code/semantic-key links resolve only by exact identity inside this equipment's real tree.
    const mains = hierarchy?.mains ?? [], subs = mains.flatMap(m => m.subs);
    const resolved = scope === 'main' ? mains.find(m => m.instanceId === targetId || m.code === targetId)?.instanceId
      : scope === 'sub' ? subs.find(s => s.instanceId === targetId || s.code === targetId)?.instanceId
      : subs.flatMap(s => s.positions).find(p => p.id === targetId || p.semanticKey === targetId)?.id;
    return { scope, targetId: resolved ?? targetId };
  }
  return { scope: 'equipment', targetId: null };
}
export function EquipmentPage() {
  const { equipmentId = '' } = useParams(); const [params, setParams] = useSearchParams(); const work = useWork(); const session = useWorkSession();
  const panel = ['special', 'technical'].includes(params.get('panel') ?? '') ? params.get('panel')! : 'spareParts'; const tab = panel === 'spareParts' ? 'spare-parts' : panel;
  const interval = (session.settings.fleetRefreshSeconds ?? 60) * 1000;
  const detail = useQuery({ queryKey: [...WORK_KEY, 'detail', equipmentId], queryFn: ({ signal }) => work!.get<EquipmentData>(`/equipment/${equipmentId}`, signal), enabled: !!work, retry: false, refetchInterval: interval });
  const tree = useQuery({ queryKey: [...WORK_KEY, 'hierarchy', equipmentId], queryFn: ({ signal }) => work!.get<Hierarchy>(`/equipment/${equipmentId}/hierarchy`, signal), enabled: !!work, retry: false, refetchInterval: interval });
  const selection = selectionFromUrl(params, tree.data);
  const current = useQuery({ queryKey: [...WORK_KEY, 'current', equipmentId, selection.scope, selection.targetId, tab], queryFn: ({ signal }) => work!.get<CurrentState>(`/equipment/${equipmentId}/current-state/${tab}${query({ scope: selection.scope, targetId: selection.targetId })}`, signal), enabled: !!work && (!selection.targetId || /^[0-9a-f-]{36}$/i.test(selection.targetId) || !!tree.data), retry: false, refetchInterval: interval });
  const canJobs = session.access.features.includes('eq.jobs.view'); const canWrite = session.access.features.includes('eq.work');
  const [search, setSearch] = useState('');
  /** One navigation for tree buttons, scene picks, labels and breadcrumbs (s10.7 step 4): the URL is the only selection state. */
  function select(scope: TargetLevel, targetId: string | null, patch: Record<string, string | null> = {}) { const next = new URLSearchParams(params); for (const k of ['main', 'sub', 'part', 'container']) next.delete(k); if (scope !== 'equipment' && targetId) next.set(scope, targetId); for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); } setParams(next); }
  function setView(patch: Record<string, string | null>) { const next = new URLSearchParams(params); for (const [k, v] of Object.entries(patch)) { if (v) next.set(k, v); else next.delete(k); } setParams(next); }
  const viewMode = params.get('mode') === 'technical' || !!params.get('area') ? 'technical' : 'overall';
  function setPanel(value: string) { const next = new URLSearchParams(params); next.set('panel', value); setParams(next); }
  if (!work) return <section className="page"><h1>Equipment</h1><WorkUnavailable /></section>;
  if (!detail.data) return detail.isError ? <ErrorState error={detail.error} onRetry={() => void detail.refetch()} /> : <LoadingState label="Loading equipment" />;
  const e = detail.data;
  const valid = current.data?.equipmentId === equipmentId && current.data.scope === selection.scope && current.data.targetId === selection.targetId && current.data.tab === tab;
  // Breadcrumb path from the real tree: a main or sub selection resolves even when it has no positions of its own.
  const path = ((): { m: TreeMain; s: TreeSub | undefined; p: TreePosition | undefined } | undefined => {
    for (const m of tree.data?.mains ?? []) {
      if (selection.scope === 'main' && m.instanceId === selection.targetId) return { m, s: undefined, p: undefined };
      for (const sb of m.subs) {
        if (selection.scope === 'sub' && sb.instanceId === selection.targetId) return { m, s: sb, p: undefined };
        const p = selection.scope === 'part' ? sb.positions.find(x => x.id === selection.targetId) : undefined;
        if (p) return { m, s: sb, p };
      }
    }
    return undefined;
  })();
  return <section className="page equipment-page" aria-labelledby="page-title"><nav className="small breadcrumb" aria-label="Selection breadcrumb"><Link to="/eq/fleet">EQ Fleet</Link> › {selection.scope === 'equipment' ? <span aria-current="location">{e.code}</span> : <button type="button" className="link-button" onClick={() => select('equipment', null)}>{e.code}</button>}{path ? <> › {selection.scope === 'main' ? <span aria-current="location">{path.m.code} {path.m.name}</span> : <button type="button" className="link-button" onClick={() => select('main', path.m.instanceId)}>{path.m.code} {path.m.name}</button>}{selection.scope !== 'main' && path.s ? <> › {selection.scope === 'sub' ? <span aria-current="location">{path.s.code} {path.s.name}</span> : <button type="button" className="link-button" onClick={() => select('sub', path.s!.instanceId)}>{path.s.code} {path.s.name}</button>}</> : null}{selection.scope === 'part' && path.p ? <> › <span aria-current="location">{path.p.displayName}</span></> : null}</> : null}</nav>
    <div className="view-heading"><div><h1 id="page-title">{e.code} <span className={`badge badge-${e.status.current}`}>{STATUS_LABEL[e.status.current]}</span> {e.lifecycle === 'retired' ? <Pill tone="muted">Retired</Pill> : null}</h1><p className="small muted">{e.type} · {e.model?.name ?? 'Model not verified'} · {duration(e.status.durationSeconds)} in current status</p></div>{canWrite && canJobs && e.lifecycle === 'active' ? <Link className="btn" to={`/eq/jobs/status?equipment=${e.id}`}>Update status</Link> : null}</div>
    {e.dataOrigin === 'developmentFixture' ? <p className="admin-note">Synthetic development fixture</p> : null}
    <Freshness updated={detail.dataUpdatedAt} stale={detail.isError || current.isError || tree.isError} fetching={detail.isFetching || current.isFetching} refresh={() => { void detail.refetch(); void tree.refetch(); void current.refetch(); }} />
    <div className="equipment-layout">
      <details className="mechanism-drawer" key={equipmentId}><summary>Mechanisms</summary><Field label="Find a component"><input type="search" value={search} onChange={ev => setSearch(ev.target.value)} /></Field><nav aria-label="Equipment mechanism tree"><button className="tree-choice" aria-current={selection.scope === 'equipment' ? 'true' : undefined} onClick={() => select('equipment', null)}>{e.code} · all equipment</button>{tree.isError ? <ErrorState error={tree.error} onRetry={() => void tree.refetch()} /> : tree.data?.mains.map(m => <details key={m.instanceId} open={!!search || selection.targetId === m.instanceId || path?.m.instanceId === m.instanceId}><summary><button className="tree-choice" aria-current={selection.targetId === m.instanceId ? 'true' : undefined} onClick={() => select('main', m.instanceId)}>{m.code} {m.name} <small>({m.openJobCount})</small></button></summary>{m.subs.map(s => <details key={s.instanceId} open={!!search || path?.s?.instanceId === s.instanceId}><summary><button className="tree-choice" aria-current={selection.targetId === s.instanceId ? 'true' : undefined} onClick={() => select('sub', s.instanceId)}>{s.code} {s.name} <small>({s.openJobCount})</small></button></summary><ul>{s.positions.filter(p => !search || `${p.displayName} ${p.semanticKey} ${m.name} ${s.name}`.toLowerCase().includes(search.toLowerCase())).map(p => <li key={p.id}><button className="tree-choice" aria-current={selection.targetId === p.id ? 'true' : undefined} onClick={() => select('part', p.id)}>{p.displayName} <small>({p.openJobCount})</small></button></li>)}</ul></details>)}</details>)}</nav>{tree.data?.mains.length === 0 ? <p className="muted">No equipment-specific mechanisms recorded.</p> : null}</details>
      <div className={`equipment-record-view${e.type === 'QC' && e.scene.available ? ' has-viewer' : ''}`} data-equipment-id={e.id} data-scope={selection.scope} data-target-id={selection.targetId ?? ''} data-scene-version={e.scene.versionId ?? ''}>{e.type === 'QC' && e.scene.available
        ? <Suspense fallback={<p className="small muted" role="status">Loading the QC view… The tree and records remain available.</p>}><QcView key={equipmentId} equipment={e} hierarchy={tree.data} selection={selection} mode={viewMode} area={params.get('area')} container={params.get('container')} onSelect={select} onView={setView} /></Suspense>
        : <><TypeThumbnail type={e.type} /><h2>3D unavailable</h2><p>{e.scene.reason}</p><p className="small muted">Select an equipment component from Mechanisms to view its current record.</p>{path ? <div className="admin-card"><strong>{path.p ? path.p.displayName : path.s ? path.s.name : path.m.name}</strong>{path.p ? <p className="small">{path.p.current.summary || 'Installed item unknown'} · {path.p.visual === 'bound' ? 'Verified visual binding' : 'No visual binding'}</p> : null}</div> : null}</>}</div>
      <aside className="current-panel" aria-label="Current equipment state"><div className="current-tabs" role="tablist" aria-label="Current state tabs">{([['spareParts', 'Spare part status'], ['special', 'Projects/Special'], ['technical', 'Technical']] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={panel === value} aria-controls="current-state" className={panel === value ? 'selected' : ''} onClick={() => setPanel(value)}>{label}</button>)}</div><div id="current-state" role="tabpanel" aria-label={panel === 'spareParts' ? 'Spare part status' : panel === 'special' ? 'Projects/Special' : 'Technical'}>
        {current.isError && !valid ? <ErrorState error={current.error} onRetry={() => void current.refetch()} /> : !valid ? <LoadingState label="Loading current selection" /> : <CurrentPanel key={`${equipmentId}:${selection.scope}:${selection.targetId}:${tab}`} data={current.data!} canJobs={canJobs} canWrite={canWrite && e.lifecycle === 'active'} />}
      </div>{canJobs ? <Link className="btn" to={historyLink(equipmentId, selection.scope, selection.targetId)}>Open in Jobs</Link> : null}{canJobs && canWrite && e.lifecycle === 'active' ? <Link className="btn" to={addJobLink(equipmentId, selection.scope, path)}>{selection.scope === 'equipment' ? 'Add special job' : `Add special job for this ${selection.scope === 'part' ? 'part' : selection.scope === 'sub' ? 'sub mechanism' : 'main mechanism'}`}</Link> : null}</aside>
    </div><p className="small muted">Current record updated {colombo(e.lastActivityUtc)}. Work history is available in Jobs.</p>
  </section>;
}
/** Add-job navigation with the selected target only: a group selection stays a main/sub target and never becomes an invented part. */
export function addJobLink(equipmentId: string, scope: TargetLevel, path: { m: { instanceId: string }; s?: { instanceId: string }; p?: { id: string } } | undefined): string {
  const p = new URLSearchParams({ equipment: equipmentId, new: '1', level: path ? scope : 'equipment' });
  if (path && scope !== 'equipment') { p.set('main', path.m.instanceId); if (scope !== 'main' && path.s) p.set('sub', path.s.instanceId); if (scope === 'part' && path.p) p.set('part', path.p.id); }
  return `/eq/jobs/special?${p.toString()}`;
}
function CurrentPanel({ data, canJobs, canWrite }: { data: CurrentState; canJobs: boolean; canWrite: boolean }) {
  const [history, setHistory] = useState<SparePartRow | null>(null);
  if (data.tab === 'spare-parts') return <><h2 className="visually-hidden">Spare part status</h2>{data.rows?.length ? data.rows.map(r => <details className="current-spare" key={r.position.id}><summary><span>{r.position.displayName}</span><Pill tone={r.flag === 'overdue' ? 'danger' : 'neutral'}>{r.flag === 'overdue' ? 'Overdue' : r.condition === 'original' ? 'Original' : r.condition === 'replaced' ? 'Replaced' : 'Not recorded'}</Pill></summary><dl className="work-facts"><dt>Item</dt><dd>{r.itemDescription ?? 'Not recorded'}</dd><dt>Brand</dt><dd>{r.brand ?? 'Unknown'}</dd><dt>Model / part no.</dt><dd>{r.modelOrPartNumber ?? 'Unknown'}</dd><dt>Serial</dt><dd>{r.serialNumber ?? 'Unknown'}</dd><dt>Replaced</dt><dd>{r.replacedOn ?? 'Not recorded'}</dd><dt>Expected life</dt><dd>{r.expectedLifeMonths ? `${r.expectedLifeMonths} months` : 'Not set'}</dd><dt>Next predicted</dt><dd>{r.nextPredictedReplacement ?? 'Unavailable — date or expected life not recorded'}</dd><dt>Remarks</dt><dd>{r.remarks ?? '—'}</dd></dl>{canJobs && r.condition === 'replaced' ? <button className="btn btn-small" onClick={() => setHistory(r)}>History</button> : null}{canJobs && canWrite ? <Link className="btn btn-small" to={`/eq/jobs/spare-parts?equipment=${data.equipmentId}&q=${encodeURIComponent(r.position.semanticKey)}`}>Update condition</Link> : null}</details>) : <p className="placeholder">{data.notMajorSparePart ? 'This position is not designated as a major spare part.' : 'No major spare parts recorded in this selection.'}</p>}{canJobs && canWrite ? <Link className="btn" to={`/eq/jobs/spare-parts?equipment=${data.equipmentId}`}>Add spare part</Link> : null}{history ? <div className="spare-history-float" role="region" aria-label="Selected spare replacement history"><RowPanel row={history} mode="history" onClose={() => setHistory(null)} /></div> : null}</>;
  if (data.tab === 'special') return <>{data.jobs?.length ? data.jobs.map(j => <article className="admin-subcard" key={j.id}><strong>{canJobs ? <Link to={`/eq/jobs/special/${j.id}`}>{j.number}</Link> : j.number}</strong><p>{j.title}</p><Pill>{j.workStatus}</Pill><p className="small">{j.completedOn ? `Completed ${j.completedOn}` : j.plannedOn ? `Planned ${j.plannedOn}` : 'Planned date not recorded'}</p></article>) : <p className="placeholder">No shown special jobs in this selection.</p>}{data.moreCompleted ? <p className="small">Older completed summaries are available in Jobs.</p> : null}</>;
  const source = data.sourceReferences;
  return <>{data.attributes ? <dl className="work-facts"><dt>Commissioned</dt><dd>{data.attributes.commissionedOn ?? 'Unknown'}</dd><dt>Manufacturer</dt><dd>{data.attributes.manufacturer ?? 'Unknown'}</dd><dt>Serial</dt><dd>{data.attributes.serialNumber ?? 'Unknown'}</dd></dl> : null}{data.currentInstallations ? <><h3>Installed item</h3>{data.currentInstallations.length ? data.currentInstallations.map(i => <p key={i.id}>{i.itemDescription} · {i.quantity} {i.uom} · {i.manufacturer ?? 'Brand unknown'} · {i.modelOrPartNumber ?? 'Model unknown'} · {i.serialNumber ?? 'Serial unknown'}</p>) : <p>Installed item unknown</p>}</> : null}<h3>Specifications</h3>{data.parameters?.length ? <dl className="specifications">{data.parameters.map(p => <div key={p.code}><dt>{p.label}</dt><dd><strong>{p.value ?? 'Unresolved'} {p.unit}</strong> <span className="small">{p.condition} · {p.verification}</span>{p.sourceNote ? <p className="small">{p.sourceNote}</p> : null}{p.observations.map((o, i) => <p className="small muted" key={i}>{o.drawingNumber ?? 'Source observation'}{o.pdfPage ? ` p.${o.pdfPage}` : ''}: {o.value} {o.unit} {o.condition} · {o.verification}</p>)}</dd></div>)}</dl> : <p>No verified specifications recorded for this selection.</p>}<h3>Source documents</h3>{source?.available ? <DrawingList items={(source.position.length ? source.position : source.family) as DrawingItem[]} empty="No source documents linked." caption="Equipment source references" /> : <p>Source family is not verified for this equipment.</p>}</>;
}
