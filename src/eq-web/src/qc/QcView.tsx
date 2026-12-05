import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiUrl } from '../app/paths';
import type { AdminClient } from '../api/dataSource';
import { ApiError, networkError, readProblem } from '../api/errors';
import { WORK_KEY, useWork } from '../jobs/common';
import type { SparePartRow } from '../jobs/types';
import { ModelAreaPending, ModelLoading, useReducedMotion } from '../fleet/common';
import { Icon } from '../ui/u1';
import type { EquipmentData, Hierarchy, Selection } from '../fleet/types';
import { isWorkbookSelection, workbookPath } from '../fleet/workbook';
import { SearchableSelect } from '../ui/SearchableSelect';
import { QcViewer, sha256Hex, webglAvailable, SPARE_TINTS, type LabelCandidate, type SpareTintFlag } from './viewerCore';
import {
  SceneVersionMismatch, buildIndex, checkManifest, containerContents, isDescendant, keysForSelection, labelCandidates, representation, resolvePick, workMarkers,
  type LabelMode, type Manifest, type SceneBinding, type SceneIndex, type SceneInfo,
} from './sceneIndex';
import { spareHighlights, spareTagContext, workbookGroupKeys, workbookItemNode, workbookLabels } from './workbookScene';
import { withSpareTags } from './spareTags';

const NO_FLAGS: ReadonlyMap<string, SpareTintFlag> = new Map();

export interface QcViewProps {
  equipment: EquipmentData;
  hierarchy: Hierarchy | undefined;
  selection: Selection;
  mode: 'overall' | 'technical';
  flat?: boolean;
  focusPart?: boolean;
  area: string | null;
  container: string | null;
  isAdmin?: boolean;
  spareRows?: SparePartRow[];
  onSelect: (scope: Selection['scope'], targetId: string | null, patch?: Record<string, string | null>) => void;
  /** replace: an automatic adjustment of the view that belongs to the selection just made (D-414) replaces its history entry. */
  onView: (patch: Record<string, string | null>, options?: { replace?: boolean }) => void;
  onReset: () => void;
  /** U2-C13 (D-412): tells the page whether this browser can show the 3D view (without WebGL a card click only opens its line). */
  onWebgl?: (available: boolean) => void;
}

/** Protected model file through the API client (Portal session recovery, ETag revalidation, D-39); raw fetch only without one. */
async function fetchModelFile(client: AdminClient | null, path: string, signal: AbortSignal): Promise<ArrayBuffer> {
  if (client?.getBytes) return client.getBytes(path, signal);
  let r: Response;
  try { r = await fetch(apiUrl(path), { credentials: 'same-origin', cache: 'no-cache', signal }); }
  catch (e) { if (e instanceof DOMException && e.name === 'AbortError') throw e; throw networkError(); }
  if (!r.ok) throw await readProblem(r);
  return r.arrayBuffer();
}

function describe(error: unknown, what: string): string {
  if (error instanceof SceneVersionMismatch) return `${error.message} The model is not shown; Admin must validate and activate a binding for the delivered version.`;
  if (error instanceof ApiError) {
    if (error.status === 401) return `Your session has ended, so the ${what} could not be loaded. Sign in again; records remain available.`;
    if (error.status === 403) return `Your access does not include the ${what}. Records remain available.`;
    if (error.code === 'file_unavailable') return error.message;
    if (error.status === 0) return `The ${what} could not be reached. Check the connection and retry.`;
    return `The ${what} could not be loaded (${error.code}).`;
  }
  return `The ${what} could not be loaded.`;
}

type Phase = { kind: 'loading' } | { kind: 'ready' } | { kind: 'error'; message: string; retry: boolean };

/**
 * Interactive QC view (P10; S04-S07, VIS03-VIS10). One canvas per detail page. Selection lives in the URL and is shared with the
 * mechanism tree: a pick or a label click calls the same onSelect as a tree button. The viewer is recreated for another equipment
 * item (the component is keyed by equipment) and disposes every GPU resource and listener on unmount.
 */
export function QcView({ equipment, hierarchy, selection, mode, flat = false, focusPart = false, area, container, isAdmin = false, spareRows, onSelect, onView, onReset, onWebgl }: QcViewProps) {
  const work = useWork();
  const reduced = useReducedMotion();
  const scene = useQuery({ queryKey: [...WORK_KEY, 'scene', equipment.id], queryFn: ({ signal }) => work!.get<SceneInfo>(`/equipment/${equipment.id}/scene`, signal), enabled: !!work, retry: false, staleTime: 60_000 });
  const binding = scene.data?.available ? scene.data : null;
  // The manifest is immutable per registered version: cache it by version id and checksum.
  const manifest = useQuery({
    queryKey: ['qc-manifest', binding?.sceneModelVersionId, binding?.manifestSha256],
    queryFn: async ({ signal }) => {
      const buf = await fetchModelFile(work, `/scene-model-versions/${binding!.sceneModelVersionId}/manifest`, signal);
      const m = JSON.parse(new TextDecoder().decode(buf)) as Manifest;
      checkManifest(binding!, m, await sha256Hex(buf));
      return m;
    },
    enabled: !!binding, retry: false, staleTime: Infinity, gcTime: 10 * 60_000,
  });
  const index = useMemo<SceneIndex | null>(() => (binding && manifest.data && hierarchy?.equipmentId === equipment.id ? buildIndex(binding, manifest.data, hierarchy) : null), [binding, manifest.data, hierarchy, equipment.id]);

  const hostRef = useRef<HTMLDivElement>(null);
  const workRef = useRef(work);
  useLayoutEffect(() => { workRef.current = work; });
  const viewerRef = useRef<QcViewer | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState('');
  const [sparesColoured, setSparesColoured] = useState(false);
  const partSelected = !!selection.targetId && (selection.scope === 'part' || selection.scope === 'item');
  const labelSelection = JSON.stringify([equipment.id, selection.scope, selection.targetId]);
  const [previousLabelSelection, setPreviousLabelSelection] = useState(labelSelection);
  // D-554: "No flags" draws the Key parts labels without any Overdue / Due soon tag, summary or part colour.
  const [labelMode, setLabelMode] = useState<LabelMode | 'noFlags'>(partSelected ? 'selected' : 'key');
  const flagsOff = labelMode === 'noFlags';
  const builderMode: LabelMode = flagsOff ? 'key' : labelMode;
  if (labelSelection !== previousLabelSelection) {
    setPreviousLabelSelection(labelSelection);
    if (partSelected) setLabelMode('selected');
  }
  const [showWork, setShowWork] = useState(true); // U1 prototype default (EQ.eqUI.showWork: true)
  // U1-C84 (D-234): Full screen / Exit full screen. The viewer panel fills the window (CSS) and the browser goes full screen where
  // allowed; the state survives selection and label changes; Esc, the button or leaving the page returns to normal.
  const [full, setFull] = useState(false);
  useEffect(() => {
    document.body.classList.toggle('qc-full', full);
    try {
      if (full && !document.fullscreenElement) void document.documentElement.requestFullscreen?.().catch(() => undefined);
      if (!full && document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined);
    } catch { /* fullscreen is optional; the in-page full view still applies */ }
    if (!full) return;
    const key = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('dialog[open]')) setFull(false); };
    const left = () => { if (!document.fullscreenElement) setFull(false); };
    window.addEventListener('keydown', key); document.addEventListener('fullscreenchange', left);
    return () => { window.removeEventListener('keydown', key); document.removeEventListener('fullscreenchange', left); };
  }, [full]);
  useEffect(() => () => { document.body.classList.remove('qc-full'); try { if (document.fullscreenElement) void document.exitFullscreen?.().catch(() => undefined); } catch { /* ignore */ } }, []);
  const [missingGeometry, setMissingGeometry] = useState<string[]>([]);
  const signature = useRef<string | null>(null);
  // Latest handlers for the long-lived viewer callbacks (never a stale selection or index).
  const latest = useRef({ index, mode, onSelect, onView });
  useLayoutEffect(() => { latest.current = { index, mode, onSelect, onView }; });

  const versionId = binding?.sceneModelVersionId ?? null;
  const assetSha = binding?.assetSha256 ?? null;
  const manifestData = manifest.data ?? null;
  const webgl = useMemo(() => webglAvailable(), []);
  useEffect(() => { onWebgl?.(webgl); }, [webgl, onWebgl]);
  // Phase is keyed by the load it describes, so a new equipment/version/attempt starts as loading without a synchronous reset.
  const loadKey = `${equipment.id}|${versionId}|${assetSha}|${attempt}`;
  const [phaseState, setPhaseState] = useState<{ key: string; phase: Phase }>({ key: '', phase: { kind: 'loading' } });
  const phase: Phase = !webgl ? { kind: 'error', message: 'WebGL is unavailable in this browser. Use the mechanism tree and the information tabs; every record and permitted action remains available.', retry: false }
    : phaseState.key === loadKey ? phaseState.phase : { kind: 'loading' };

  // ---- viewer lifecycle: one load per equipment/version/attempt; aborted and disposed on change (HIS05, VIS10)
  useEffect(() => {
    if (!versionId || !assetSha || !manifestData || !hostRef.current) return;
    if (!webgl) return;
    const abort = new AbortController();
    const key = loadKey;
    const settle = (p: Phase) => { if (!abort.signal.aborted) setPhaseState({ key, phase: p }); };
    signature.current = null;
    let viewer: QcViewer;
    try {
      viewer = new QcViewer(hostRef.current, {
        reducedMotion: reduced,
        homeDirection: equipment.type === 'RTG' ? [0.68, 0.24, 0.92] : [0.55, 0.22, 0.8],
        rtgYard: equipment.type === 'RTG',
        onPick: (hit) => {
          const { index: ix, onSelect: select } = latest.current; const say = setNotice; if (!ix) return;
          const r = resolvePick(ix, hit.key);
          if (r.kind === 'select') { say(''); select(r.scope, r.targetId); }
          else if (r.kind === 'container') { say(''); select('equipment', null, { container: r.key.slice('container.'.length) }); }
          else say(r.message);
        },
        // Background clicks never clear the selection (s10.7 step 4).
        onBackground: () => undefined,
        onLabel: (c: LabelCandidate) => {
          const { mode: m, onSelect: select, onView: view } = latest.current;
          // A label of internals hidden in Overall reveals them in Technical mode.
          const extra = m === 'overall' && viewerRef.current && !viewerRef.current.boundsOf(c.keys) ? { mode: 'technical' } : undefined;
          if (c.next.part) select('part', c.next.part, extra);
          else if (c.next.item) select('item', c.next.item, extra);
          else if (c.next.grp) select('group', c.next.grp, extra);
          else if (c.next.sub) select('sub', c.next.sub, extra);
          else if (c.next.main) select('main', c.next.main, extra);
          else if (extra) view(extra);
        },
        onContextLost: () => settle({ kind: 'error', message: 'The graphics context was lost. Records remain available; retry the viewer.', retry: true }),
        onResize: () => { const v = viewerRef.current; if (v?.root) { const keys = v.selContainer ? [v.selContainer] : [...v.selected]; if (keys.length) v.fitKeys(keys); } },
      });
    } catch {
      void Promise.resolve().then(() => settle({ kind: 'error', message: 'The 3D view could not start (WebGL). Use the mechanism tree and the information tabs.', retry: true }));
      return () => abort.abort();
    }
    viewerRef.current = viewer;
    const v = viewer;
    (async () => {
      try {
        const buf = await fetchModelFile(workRef.current, `/scene-model-versions/${versionId}/asset`, abort.signal);
        const sha = await sha256Hex(buf);
        if (sha && sha !== assetSha) throw new SceneVersionMismatch('The model file checksum differs from the registered version.');
        if (abort.signal.aborted) return;
        await v.load(buf, manifestData);
        if (abort.signal.aborted) return;
        v.setCraneNumber((/(\d{1,2})$/.exec(equipment.code)?.[1] ?? '').padStart(2, '0').replace(/^00$/, ''));
        setMissingGeometry(v.missing);
        settle({ kind: 'ready' });
      } catch (e) {
        if (abort.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
        settle({ kind: 'error', message: `${equipment.code}: ${describe(e, 'model file')}`, retry: !(e instanceof SceneVersionMismatch) });
      }
    })();
    return () => { abort.abort(); v.dispose(); if (viewerRef.current === v) viewerRef.current = null; };
    // reduced motion is applied by its own effect; the viewer is not recreated for it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadKey, manifestData, webgl]);

  useEffect(() => { viewerRef.current?.setReducedMotion(reduced); }, [reduced]);

  // ---- selection, mode, isolation, labels and overlays (same state for tree, pick and deep link)
  const containers = useMemo(() => (manifestData?.nodes ?? []).filter((n) => n.kind === 'container'), [manifestData]);
  const isoKey = area && containers.some((n) => n.key === 'container.' + area) ? 'container.' + area : null;
  const containerKey = container && containers.some((n) => n.key === 'container.' + container) ? 'container.' + container : null;
  const workbook = hierarchy?.workbook;
  const branch = workbook ? workbookPath(workbook, selection).at(-1) : undefined;
  const workbookPart = branch?.items.find(item => isWorkbookSelection(item, selection));
  const revealSelection = focusPart || selection.scope === 'item';
  const spareContext = useMemo(() => spareTagContext(index, workbook, selection, isoKey, containerKey), [index, workbook, selection, isoKey, containerKey]);
  const { spareFlags, spareTags } = useMemo(
    () => spareHighlights(index, spareRows ?? [], equipment.type === 'RTG' ? workbook : undefined),
    [index, spareRows, equipment.type, workbook],
  );
  // A spare opened from the panel or from Jobs (focusPart, U2-C10 / D-409) resolves exactly as a tree selection of the same part: its
  // bound node, else its approved workbook unit anchor ("At unit"), else nothing (records only, the camera stays where it is).
  const keys = useMemo(() => {
    if (!index) return [];
    if (selection.scope === 'group' && branch) return workbookGroupKeys(index, branch);
    const anchor = workbookPart ? workbookItemNode(index, workbookPart, branch) : undefined;
    return anchor ? [anchor] : keysForSelection(index, selection);
  }, [index, selection, branch, workbookPart]);
  useEffect(() => {
    const v = viewerRef.current;
    if (phase.kind !== 'ready' || !v?.root || !index) return;
    v.setFlat(flat);
    if (v.mode !== mode) v.setMode(mode);
    if (v.isolate !== isoKey) v.setIsolate(isoKey);
    const quay = v.objByKey.get('gantry.quay.reference'); if (quay) quay.visible = false;
    setSparesColoured(v.setSelection(keys, { container: containerKey, focus: false, spareFlags: flagsOff ? NO_FLAGS : spareFlags }) === true);
    const sig = JSON.stringify([equipment.id, selection.scope, selection.targetId, containerKey, mode, flat, isoKey, keys, revealSelection]);
    let message = '';
    if (sig !== signature.current) {
      signature.current = sig;
      // A newer selection cancels any running transition inside fitKeys/resetView.
      if (containerKey || keys.length) {
        // An opened spare outside the isolated area leaves the isolation (Technical stays, as the area had it) and is then framed.
        if (revealSelection && isoKey && keys.length && keys.every((key) => !isDescendant(index, key, isoKey))) {
          latest.current.onView({ area: null, mode: 'technical' }, { replace: true });
          return;
        }
        if (!v.fitKeys(containerKey ? [containerKey] : keys)) {
          message = 'hidden';
          if ((selection.scope === 'group' || revealSelection) && mode === 'overall' && !isoKey) latest.current.onView({ mode: 'technical' }, { replace: true });
        }
      }
      else if (selection.targetId) { v.cancelTransition(); message = 'unbound'; }
      else if (!isoKey) v.resetView();
    }
    // Both notices are recomputed on every pass, so a re-render (new data for the same selection) never clears them (U2-C10).
    if (!message && (keys.length || containerKey) && !v.boundsOf(containerKey ? [containerKey] : keys)) message = 'hidden';
    if (!message && !keys.length && !containerKey && selection.targetId) message = 'unbound';
    // The notice mirrors the imperative Three.js scene (an external system): set it after reading the viewer's bounds.
    setNotice(message === 'hidden' ? (mode === 'overall' ? 'hidden-overall' : 'hidden') : message === 'unbound' ? 'unbound' : '');
    const work = showWork ? workMarkers(index) : new Map<string, number>();
    const useWorkbook = workbook && !containerKey && (selection.scope === 'item'
      || (!isoKey && (selection.scope === 'equipment' || selection.scope === 'group' || workbookPart)));
    v.setLabelCandidates(withSpareTags(useWorkbook
      ? workbookLabels(index, workbook, selection, builderMode, work)
      : labelCandidates(index, selection, { mode, labelMode: builderMode, area: isoKey ? area : null, work, showWork }), flagsOff ? [] : spareTags, workbookPart?.positionId ?? (selection.scope === 'part' ? selection.targetId : null), builderMode, spareContext));
  }, [phase.kind, index, keys, selection, containerKey, mode, flat, revealSelection, isoKey, area, builderMode, flagsOff, showWork, equipment.id, workbook, workbookPart, spareFlags, spareTags, spareContext]);

  // U2-C11 (D-410, restoring D-177): Reset clears the selection, area and isolation through the page (URL), restores Key parts and returns
  // to the whole-equipment home framing of the active representation. With nothing selected the URL does not change, so the camera is
  // reset here; otherwise the selection effect resets it once the cleared URL arrives.
  function reset() {
    setLabelMode('key');
    if (!selection.targetId && !containerKey && !isoKey) viewerRef.current?.resetView();
    onReset();
  }

  if (!work) return null;
  // U2-C15 (D-417): the model area never shows the Fleet type illustration. While the binding loads it shows the loading indicator; the
  // unavailable states use the compact cube icon and message of the other model-area states (texts and actions unchanged).
  if (scene.isError) return <section className="panel viewport record-view" aria-label="Model area"><div className="vp-msg" role="status"><div><Icon name="cube" className="big" /><h2>3D unavailable</h2><p className="muted" style={{ margin: 0 }}>{describe(scene.error, 'model binding')}</p><button className="btn" onClick={() => void scene.refetch()}>Retry</button></div></div></section>;
  if (!scene.data) return <ModelAreaPending />;
  if (!scene.data.available) return <section className="panel viewport record-view" aria-label="Model area" data-scene-reason={scene.data.reason}><div className="vp-msg" role="status"><div><Icon name="cube" className="big" /><h2>3D unavailable</h2><p className="muted" style={{ margin: 0 }}>{scene.data.message}</p><p className="small muted" style={{ margin: 0 }}>Select an equipment component from Mechanisms to view its current record.</p></div></div></section>;

  const b: SceneBinding = scene.data;
  const manifestError = manifest.isError ? `${equipment.code}: ${describe(manifest.error, 'model manifest')}` : null;
  const shownPhase: Phase = manifestError ? { kind: 'error', message: manifestError, retry: !(manifest.error instanceof SceneVersionMismatch) } : phase;
  const part = selection.scope === 'part' && selection.targetId ? index?.positions.get(selection.targetId) : undefined;
  const partNode = part ? manifestData?.nodes.find((n) => n.key === index?.positionToNode.get(part.position.id)) : undefined;
  const contents = containerKey && index ? containerContents(index, containerKey) : [];
  const containerLabel = containers.find((n) => n.key === containerKey)?.label;
  const issues = index?.issues;
  const issueCount = (issues?.missingNodes.length ?? 0) + (issues?.foreignTargets.length ?? 0) + missingGeometry.length;

  return (
    <section className={`panel unified-qc${webgl ? '' : ' no-webgl'}${full ? ' is-full' : ''}`} aria-label={`${equipment.type} interactive view for ${equipment.code}`} data-view={flat ? 'flat' : '3d'} data-qc-phase={shownPhase.kind} data-scene-version={b.sceneModelVersionId} data-model-version={b.version}>
      {webgl ? <div className={`vp-bar${equipment.type === 'RTG' ? ' rtg-mode-bar' : ''}`}>
        {equipment.type === 'RTG' && manifestData?.status === 'draft' ? <span className="tag gold">Draft model</span> : null}
        {/* U2-C07 (D-400): the RTG offers Flat (fixed orthographic elevation) and 3D on the same canvas; shown only with WebGL. */}
        {equipment.type === 'RTG' ? <div className="seg rtg-representation" role="group" aria-label="Equipment view">
          <button type="button" aria-pressed={flat} onClick={() => onView({ view: 'flat' })}>Flat</button>
          <button type="button" aria-pressed={!flat} onClick={() => onView({ view: null })}>3D</button>
        </div> : null}
        <div className="seg" role="group" aria-label="Display mode">
          <button type="button" aria-pressed={mode === 'overall'} onClick={() => onView({ mode: null, area: null, container: null, focus: null })}>Overall</button>
          <button type="button" aria-pressed={mode === 'technical'} onClick={() => onView({ mode: 'technical' })}>Technical</button>
        </div>
        <label className="qc-area"><span>Area</span>
          <SearchableSelect aria-label="Isolate area" value={isoKey ? area ?? '' : ''} onChange={(e) => onSelect('equipment', null, { area: e.target.value || null, container: null, ...(e.target.value ? { mode: 'technical' } : {}) })}>
            <option value="">Whole crane</option>
            {containers.map((n) => <option key={n.key} value={n.key.slice('container.'.length)}>{n.label}</option>)}
          </SearchableSelect>
        </label>
      </div> : null}
      <div className="unified-qc-stage" ref={hostRef}>
        {shownPhase.kind === 'ready' && sparesColoured ? <div className="spare-model-legend" role="group" aria-label="Spare part status colours">
          <span><i aria-hidden="true" style={{ backgroundColor: SPARE_TINTS.overdue }} />Overdue</span>
          <span><i aria-hidden="true" style={{ backgroundColor: SPARE_TINTS.dueSoon }} />Due soon</span>
        </div> : null}
        {/* U2-C15 (D-417): manifest and model download/parse: the small centred indicator over the stage until the viewer is ready. */}
        {shownPhase.kind === 'loading' ? <ModelLoading /> : null}
        {shownPhase.kind === 'error' ? <p className="qc-notice qc-error" role="alert">{shownPhase.message}{shownPhase.retry ? <button type="button" className="btn btn-small" onClick={() => { void manifest.refetch(); setAttempt((n) => n + 1); }}>Retry viewer</button> : null}</p> : null}
        {shownPhase.kind === 'ready' && notice ? <p className="qc-notice" role="status">{selection.scope === 'item' && notice === 'unbound' ? 'No 3D anchor is available for this workbook reference.'
          : notice === 'hidden-overall' ? <>This selection is inside the crane and not visible in Overall mode. {selection.scope !== 'item' ? 'Its records remain available. ' : null}<button type="button" className="btn btn-small" onClick={() => onView({ mode: 'technical' })}>Show in Technical mode</button></>
          : notice === 'hidden' ? (selection.scope === 'item' ? 'The workbook reference anchor is not visible in this view.' : 'This selection has no visible representation in this view (hidden or outside the isolated area). Its records remain available; use the tree.')
          : notice === 'unbound' ? 'This selection has no visual binding in this model. Its records remain available through the tree and the panel.' : notice}</p> : null}
      </div>
      {webgl ? <div className="vp-tools">
        <div className="vp-display-tools">
          <label className="check" title="Show open-work markers"><input type="checkbox" aria-label="Open-work markers" checked={showWork} onChange={(e) => setShowWork(e.target.checked)} /> Open work</label>
          <div className="seg label-seg" role="group" aria-label="Labels"><span className="label-seg-title" aria-hidden="true">Labels</span>
            {([['key', 'Key parts'], ['selection', 'Selection'], ['selected', 'Selected only'], ['noFlags', 'No flags']] as const).map(([m, t]) => <button key={m} type="button" aria-pressed={labelMode === m} onClick={() => setLabelMode(m)}>{t}</button>)}
          </div>
        </div>
        <div className="vp-camera-tools" role="group" aria-label="Camera controls">
          <button type="button" title="Fit selection" onClick={() => { const v = viewerRef.current; if (!v?.root) return; const k = containerKey ? [containerKey] : keys; if (!k.length || !v.fitKeys(k)) v.resetView(); }}>Fit</button>
          <button type="button" data-fk="zoom-out" aria-label="Zoom out" title="Zoom out" onClick={() => viewerRef.current?.zoom(0.8)}>−</button>
          <button type="button" data-fk="zoom-in" aria-label="Zoom in" title="Zoom in" onClick={() => viewerRef.current?.zoom(1.25)}>+</button>
          <button type="button" title="Reset view" onClick={reset}>Reset</button>
          <button type="button" data-fk="fullscreen" aria-pressed={full} title={full ? 'Return the 3D model to the normal view (Esc)' : 'Show the 3D model in full screen'} onClick={() => setFull(!full)}>{full ? 'Exit full screen' : 'Full screen'}</button>
        </div>
      </div> : null}
      {containerKey ? (
        <div className="qc-container-card" role="region" aria-label="Selected area">
          <strong>Area: {containerLabel}</strong>
          <p className="small">A spatial area, not a maintenance position: it has no record or history of its own. Choose a position inside it:</p>
          {contents.length ? contents.map((g) => <details key={g.main.instanceId}><summary>{g.main.code} {g.main.name} ({g.positions.length})</summary><ul>{g.positions.map((p) => <li key={p.id}><button type="button" className="tree-choice" onClick={() => onSelect('part', p.id, { container: null })}>{p.displayName}</button></li>)}</ul></details>) : <p className="small muted">No bound positions inside this area.</p>}
        </div>
      ) : null}
      {part ? <p className="qc-representation small" data-testid="qc-representation">
        <strong>{workbookPart?.name ?? part.position.displayName}</strong> · {partNode || !keys.length
          ? representation(partNode).text : 'Shown at its unit’s location. This position has no separate visual binding.'}
      </p> : null}
      <div className="vp-bottom">
        {isAdmin ? <details className="vp-legend"><summary>Legend and model information</summary>
          <ul className="small qc-legend-list">
            <li><span className="swatch swatch-paint" aria-hidden="true" /> Red: normal CICT crane paint. It is not a status; the status badge in the equipment header shows Ready for OPS or Isolated.</li>
            <li><span className="swatch swatch-sel" aria-hidden="true" /> Blue tint and outline: current selection. Purple outline: a selected area.</li>
            <li><span className="swatch swatch-work" aria-hidden="true" /> Purple number (Open work): open special jobs recorded for that position or mechanism now. It is not a health score and not history.</li>
            <li>Approx. / Est.: approximate location or estimated, simplified geometry. Dashed label border: inside the crane, opens in Technical mode.</li>
          </ul>
          <p className="small">Model {b.modelCode} version {b.version}{b.revision ? ` (manifest revision ${b.revision})` : ''}: drawing-derived visual maintenance reference, not an engineering survey or live equipment state. Bound to {equipment.code}'s own positions ({b.entries.length} node bindings{b.noVisualPositionIds.length ? `, ${b.noVisualPositionIds.length} without visual` : ''}).</p>
          {b.issues.newerVersion ? <p className="small" role="note">A newer model version ({b.issues.newerVersion.version}) is registered. This equipment keeps version {b.version} until Admin validates and activates a binding; history is never moved by mesh order or name.</p> : null}
          {issues && (issueCount || issues.unbound.length) ? (
            <div className="small" data-testid="binding-report"><strong>Binding report</strong>
              <ul>
                {issues.missingNodes.length ? <li>{issues.missingNodes.length} bound node(s) are missing from the model version: {issues.missingNodes.slice(0, 5).join(', ')}. Their positions stay reachable through the tree.</li> : null}
                {issues.foreignTargets.length ? <li>{issues.foreignTargets.length} binding(s) name a record outside this equipment's active tree and are ignored.</li> : null}
                {missingGeometry.length ? <li>{missingGeometry.length} manifest node(s) have no geometry in the file.</li> : null}
                {issues.unbound.length ? <li>{issues.unbound.length} active position(s) were added after the binding was activated and have no visual yet (Admin can re-validate the binding).</li> : null}
              </ul>
            </div>
          ) : null}
        </details> : null}
        <span className="vp-camera-hint">{flat ? 'Drag to pan · scroll to zoom' : 'Drag to rotate · right-drag to pan · scroll to zoom'} · the tree gives the same selection by keyboard</span>
      </div>
    </section>
  );
}
