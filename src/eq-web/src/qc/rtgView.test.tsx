import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import type { Hierarchy, WorkbookGroup } from '../fleet/types';
import type { Manifest, SceneBinding } from './sceneIndex';

// U2-C07 (D-388): the shared viewer with WebGL present. jsdom has no WebGL, so the Three.js viewer is replaced by a recorder of the
// calls the page makes; the scene binding, manifest check, URL state and controls are the real ones. The recorded options give the
// tests the page's own pick and label callbacks (what a click on the canvas or on a label calls).
type Opts = { homeDirection?: unknown; rtgYard?: boolean; onPick?: (hit: { key: string; nodeKind: string }) => void;
  onLabel?: (c: { id: string; keys: string[]; text: string; priority: number; next: Record<string, string> }) => void };
const recorded = vi.hoisted(() => ({ flat: [] as boolean[], loads: 0, home: [] as unknown[], fit: [] as string[][],
  selection: [] as unknown[], labels: [] as unknown[], resets: 0, cancels: 0, opts: null as Opts | null }));
vi.mock('./viewerCore', () => {
  class FakeViewer {
    root = {}; mode = 'overall'; isolate: string | null = null; selContainer: string | null = null; selected = new Set<string>();
    objByKey = new Map(); missing: string[] = [];
    constructor(_host: HTMLElement, opts: Opts) { recorded.home.push(opts.homeDirection); recorded.opts = opts; }
    async load() { recorded.loads++; }
    setCraneNumber() { return true; }
    setFlat(flat: boolean) { recorded.flat.push(flat); }
    setMode(mode: string) { this.mode = mode; }
    setIsolate(key: string | null) { this.isolate = key; }
    setSelection(keys: string[], { container }: { container: string | null }) {
      this.selected = new Set(keys); this.selContainer = container;
      recorded.selection.push({ keys, container, isolate: this.isolate });
    }
    fitKeys(keys: string[]) { recorded.fit.push(keys); return true; }
    boundsOf() { return { min: 0 }; }
    resetView() { recorded.resets++; }
    cancelTransition() { recorded.cancels++; }
    setLabelCandidates(labels: unknown[]) { recorded.labels.push(labels); }
    setReducedMotion() { /* recorded elsewhere */ }
    zoom() { /* no camera */ }
    dispose() { /* nothing to free */ }
  }
  return { QcViewer: FakeViewer, webglAvailable: () => true, sha256Hex: async () => null };
});

const E = '22222222-2222-4222-8222-222222222222';
const P = `${E}-tyre`;
const unbound = `${E}-no-visual`;
const rtgManifest: Manifest = {
  schemaVersion: 1, modelCode: 'cict-zp12-1874-rtg-provisional', equipmentModelCode: 'CICT-ZP12-1874-RTG-PROVISIONAL', version: 1, units: 'm', status: 'draft',
  asset: { file: 'scene.glb', sha256: 'a'.repeat(64), bytes: 10 }, bounds: { min: [-14, 0, -6], max: [14, 30, 6] },
  nodes: [
    { key: 'container.bogie.left.front', kind: 'container', label: 'Left front bogie', parentKey: null, classification: null, instancing: null, pickable: false, modes: ['overall', 'technical'], bounds: null },
    { key: 'gantry.tyre.left.front.outer', kind: 'position', label: 'Left front outer tyre', parentKey: 'container.bogie.left.front', classification: { main: '04', sub: '044' }, instancing: null, pickable: true, modes: ['overall', 'technical'], bounds: { min: [0, 0, 0], max: [1, 1, 1] } },
  ],
};
const qcManifest: Manifest = { ...rtgManifest, modelCode: 'cict-j526a-sts-scene', equipmentModelCode: 'CICT-J526A-STS', status: 'draft' };
const tree: Hierarchy = { equipmentId: E, mains: [{ instanceId: `${E}-m04`, code: '04', name: 'Gantry', openJobCount: 0, subs: [{ instanceId: `${E}-s044`, code: '044', name: 'Tyres', openJobCount: 0, positions: [
  { id: P, semanticKey: 'gantry.tyre.left.front.outer', displayName: 'Left front outer tyre', kind: 'serialized', state: 'active', visual: 'bound', nodeKey: 'gantry.tyre.left.front.outer', openJobCount: 0, current: { summary: '', unknown: true } },
  { id: unbound, semanticKey: 'tyre.set', displayName: 'Records-only tyre set', kind: 'serialized', state: 'active', visual: 'noVisual', nodeKey: null, openJobCount: 0, current: { summary: '', unknown: true } },
] }] }] };
function binding(manifest: Manifest): SceneBinding {
  return {
    equipmentId: E, available: true, bindingId: `${E}-b`, bindingActivatedUtc: null, sceneModelVersionId: 'v1', modelCode: manifest.modelCode, version: 1, revision: null, versionStatus: 'validated',
    assetUrl: '', manifestUrl: '', assetSha256: 'a'.repeat(64), assetBytes: 10, manifestSha256: 'b'.repeat(64),
    entries: [{ nodeKey: 'gantry.tyre.left.front.outer', partPositionId: P, subInstanceId: null, source: 'exactKey' }],
    noVisualPositionIds: [unbound], issues: { assetsPromoted: true, unboundActivePositionIds: [], inactiveBoundPositionIds: [], newerVersion: null },
  };
}
const detail = (type: string, scene: boolean) => ({
  id: E, code: `${type}01`, name: null, type, lifecycle: 'active', dataOrigin: 'developmentFixture',
  status: { current: 'readyForOps', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: E, reason: null, durationSeconds: 60 }, lastActivityUtc: '2026-11-22T00:00:00Z',
  model: scene ? { id: E, code: type === 'RTG' ? 'CICT-ZP12-1874-RTG-PROVISIONAL' : 'CICT-J526A-STS', name: 'Model' } : null,
  scene: scene ? { available: true, bindingId: E, versionId: 'v1', reason: 'Verified model binding active.' } : { available: false, bindingId: null, versionId: null, reason: 'Stage 1: 3D is unavailable for this equipment type.' },
});
function routes(type: string, manifest: Manifest | null, withSpares = false, hierarchy: Hierarchy = tree) {
  return vi.fn(async (path: string) => {
    if (path.endsWith('/scene')) return binding(manifest!);
    if (path.endsWith('/hierarchy')) return hierarchy;
    if (path.includes('/current-state/')) {
      const params = new URLSearchParams(path.split('?')[1] ?? '');
      const targetId = params.get('targetId');
      const rows = withSpares ? tree.mains[0]!.subs[0]!.positions.filter(position => !targetId || position.id === targetId)
        .map(position => ({ position: { ...position, mainCode: '04', subCode: '044' }, condition: 'original' })) : [];
      return { equipmentId: E, scope: params.get('scope') ?? 'equipment', targetId, tab: path.split('/current-state/')[1]!.split('?')[0], rows, jobs: [], parameters: [], sourceReferences: { available: false, family: [], position: [] } };
    }
    if (path.includes('/jobs')) return { items: [], total: 0 };
    return detail(type, !!manifest);
  });
}
function mount(path: string, get: (path: string) => Promise<unknown>) {
  const s = { application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' }, profile: { profileId: E, displayName: 'Test', userName: 'test', email: null }, roles: ['eq-maintenance:eq-team'], access: { policyVersion: 1, features: ['eq.fleet.view', 'eq.jobs.view'], sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' }, capabilities: {}, settings: { fleetRefreshSeconds: 60, sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo' }, businessDate: '2026-11-22', serverTimeUtc: '2026-11-22T04:00:00Z' } as Session;
  const ds: EqDataSource = { getSession: async () => s, work: { get, command: vi.fn() } as unknown as AdminClient };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return router;
}
const ready = () => waitFor(() => expect(document.querySelector('.unified-qc')?.getAttribute('data-qc-phase')).toBe('ready'));
function serve(manifest: Manifest) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200, headers: { 'content-type': 'application/json' } })));
}

beforeEach(() => {
  recorded.flat.length = recorded.home.length = recorded.fit.length = recorded.selection.length = recorded.labels.length = 0;
  recorded.loads = recorded.resets = recorded.cancels = 0; recorded.opts = null;
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('U2-C07 RTG in the shared equipment viewer', () => {
  it('shows the Draft model label and switches Flat and 3D on the same route without losing the selection', async () => {
    serve(rtgManifest);
    const router = mount(`/eq/equipment/${E}?part=${P}`, routes('RTG', rtgManifest));
    await ready();
    expect(screen.getByRole('region', { name: `RTG interactive view for RTG01` })).toBeTruthy();
    expect(screen.getByText('Draft model')).toBeTruthy();
    expect(recorded.home[0]).toEqual([0.68, 0.24, 0.92]);
    expect(recorded.opts?.rtgYard).toBe(true); // U2-C12: the RTG gets its own yard at tyre contact level
    const views = screen.getByRole('group', { name: 'Equipment view' });
    expect(views.querySelector('[aria-pressed=true]')?.textContent).toBe('3D');
    fireEvent.click(screen.getByRole('button', { name: 'Flat' }));
    await waitFor(() => expect(router.state.location.search).toContain('view=flat'));
    expect(router.state.location.search).toContain(`part=${P}`);
    await waitFor(() => expect(recorded.flat.at(-1)).toBe(true));
    expect(document.querySelector('.unified-qc')?.getAttribute('data-view')).toBe('flat');
    fireEvent.click(screen.getByRole('button', { name: '3D' }));
    await waitFor(() => expect(router.state.location.search).not.toContain('view=flat'));
    await waitFor(() => expect(recorded.flat.at(-1)).toBe(false));
    expect(router.state.location.search).toContain(`part=${P}`);
    expect(recorded.loads).toBe(1); // one canvas and one load for the page; switching views never reloads the model
    expect(screen.queryByRole('heading', { name: 'Records for RTG01' })).toBeNull(); // U2-C33: same layout as QC
  });

  it('omits the label for an RTG manifest that is not a draft', async () => {
    const released = { ...rtgManifest, status: undefined };
    serve(released);
    mount(`/eq/equipment/${E}`, routes('RTG', released));
    await ready();
    expect(screen.queryByText('Draft model')).toBeNull();
  });

  it('keeps the QC page 3D only: a saved Flat link opens 3D with no Flat control or Draft label', async () => {
    serve(qcManifest);
    mount(`/eq/equipment/${E}?view=flat`, routes('QC', qcManifest));
    await ready();
    expect(screen.queryByRole('group', { name: 'Equipment view' })).toBeNull();
    expect(screen.queryByText('Draft model')).toBeNull();
    expect(recorded.flat.every((flat) => !flat)).toBe(true);
    expect(document.querySelector('.unified-qc')?.getAttribute('data-view')).toBe('3d');
    expect(recorded.home[0]).toEqual([0.55, 0.22, 0.8]);
    expect(recorded.opts?.rtgYard).toBe(false); // the QC keeps its quay and sea context only
  });

  it('ES never requests a scene and keeps the stage-1 type icon and records', async () => {
    serve(rtgManifest);
    const get = routes('ES', null);
    mount(`/eq/equipment/${E}`, get);
    await screen.findByText('3D view not available in stage 1');
    expect(screen.getByText('Type icon only, not a model')).toBeTruthy();
    expect(get.mock.calls.some(([path]) => path.endsWith('/scene'))).toBe(false);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
    expect(document.querySelector('.unified-qc')).toBeNull();
  });
});

describe('U2-C10 / U2-C11 viewer selection', () => {
  const search = (router: ReturnType<typeof mount>) => new URLSearchParams(router.state.location.search);

  it.each([['QC', qcManifest], ['RTG', rtgManifest]])('frames an opened %s spare like a tree selection; No visual leaves the camera alone', async (type, manifest) => {
    serve(manifest);
    const router = mount(`/eq/equipment/${E}`, routes(type, manifest, true));
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: /Left front outer tyre/ }));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual(['gantry.tyre.left.front.outer']));
    expect(search(router).get('part')).toBe(P);
    expect(search(router).get('focus')).toBe('part');
    expect((await screen.findByRole('button', { name: /Left front outer tyre/ })).getAttribute('aria-expanded')).toBe('true');
    expect(recorded.selection.at(-1)).toEqual({ keys: ['gantry.tyre.left.front.outer'], container: null, isolate: null });

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    const noVisual = await screen.findByRole('button', { name: /Records-only tyre set/ });
    const before = { fits: recorded.fit.length, resets: recorded.resets };
    fireEvent.click(noVisual);
    await waitFor(() => expect(recorded.cancels).toBe(1));
    expect(search(router).get('part')).toBe(unbound);
    expect(recorded.fit).toHaveLength(before.fits);
    expect(recorded.resets).toBe(before.resets);
    expect(recorded.selection.at(-1)).toEqual({ keys: [], container: null, isolate: null });
    // U2-C13 (D-412): the line opens in place and the card keeps its whole-equipment list. A later re-render of the page (here a panel
    // search keystroke, which re-applies the selection effect) keeps the records-only notice.
    const passes = recorded.selection.length;
    await waitFor(() => expect(screen.getByRole('button', { name: /Records-only tyre set/ }).getAttribute('aria-expanded')).toBe('true'));
    expect(screen.getByRole('button', { name: /Left front outer tyre/ })).toBeTruthy();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search spare parts' }), { target: { value: 'tyre' } });
    await waitFor(() => expect(recorded.selection.length).toBeGreaterThan(passes));
    expect(screen.getByText(/no visual binding in this model/)).toBeTruthy();
    expect(recorded.fit).toHaveLength(before.fits);
  });

  it('frames a QC workbook "At unit" spare at its approved unit anchor, exactly as the mechanism tree does', async () => {
    const groups: WorkbookGroup[] = [{ id: 'm-gantry', name: 'Gantry', groups: [], items: [
      { key: 'gantry.tyre.left.front.outer', name: 'Workbook tyre', positionId: P, excel: true, major: true, tag: null, workbookRow: 3, anchorKey: null },
      { key: 'list.gantry.tyre-set', name: 'Workbook tyre set', positionId: unbound, excel: true, major: true, tag: null, workbookRow: 4, anchorKey: 'gantry.tyre.left.front.outer' },
    ] }];
    serve(qcManifest);
    const router = mount(`/eq/equipment/${E}`, routes('QC', qcManifest, true, { ...tree, workbook: groups }));
    await ready();
    fireEvent.click(await screen.findByRole('button', { name: /Records-only tyre set/ }));
    await waitFor(() => expect(search(router).get('part')).toBe(unbound));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual(['gantry.tyre.left.front.outer']));
    expect(screen.getByTestId('qc-representation').textContent).toMatch(/Shown at its unit’s location/);
    const spareFit = recorded.fit.at(-1);

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    fireEvent.click(screen.getByRole('button', { name: 'Mechanisms' }));
    fireEvent.click(document.querySelector('[data-node-id="m-gantry"] > .ti > .twist') as HTMLElement);
    fireEvent.click(await screen.findByText('Workbook tyre set'));
    await waitFor(() => expect(search(router).get('part')).toBe(unbound));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual(spareFit));
  });

  it('opens a saved workbook reference, selects its unit without requesting tab data, and clears it on Reset', async () => {
    const item = { key: 'list.reference', name: 'Referenced assembly', positionId: null, excel: true, major: false, tag: null, workbookRow: 8, anchorKey: 'gantry.tyre.left.front.outer' };
    const get = routes('QC', qcManifest, false, { ...tree, workbook: [{ id: 'assembly', name: 'Assembly', groups: [], items: [item] }] });
    serve(qcManifest);
    const router = mount(`/eq/equipment/${E}?item=${item.key}`, get);
    await ready();
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([item.anchorKey]));
    expect(recorded.labels.at(-1)).toEqual(expect.arrayContaining([expect.objectContaining({ id: item.key, selected: true, badge: 'At unit' })]));
    expect(screen.getByText(/There is no part-position record/)).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Spare part status' })).toBeNull();
    expect(get.mock.calls.filter(([path]) => path.includes('/current-state/')).every(([path]) => path.endsWith('?scope=equipment'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(search(router).has('item')).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Mechanisms' }));
    fireEvent.click(screen.getByRole('treeitem', { name: 'Assembly' }).querySelector('.twist')!);
    fireEvent.keyDown(screen.getByRole('treeitem', { name: /Referenced assembly, Workbook reference/ }), { key: 'Enter' });
    await waitFor(() => expect(search(router).get('item')).toBe(item.key));
    await act(() => router.navigate(-1));
    expect(search(router).has('item')).toBe(false);
  });

  it.each([['QC', qcManifest], ['RTG', rtgManifest]])('%s: Reset after a label click or a 3D pick clears the selection and returns to the whole equipment', async (type, manifest) => {
    serve(manifest);
    const router = mount(`/eq/equipment/${E}`, routes(type, manifest));
    await ready();
    act(() => recorded.opts!.onLabel!({ id: `${E}-m04`, keys: ['gantry.tyre.left.front.outer'], text: '04 Gantry', priority: 50, next: { main: `${E}-m04` } }));
    await waitFor(() => expect(search(router).get('main')).toBe(`${E}-m04`));
    await waitFor(() => expect(recorded.selection.at(-1)).toEqual({ keys: ['gantry.tyre.left.front.outer'], container: null, isolate: null }));
    expect(screen.getByRole('navigation', { name: 'Selection breadcrumb' })).toBeTruthy();
    let resets = recorded.resets;
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() => expect(recorded.selection.at(-1)).toEqual({ keys: [], container: null, isolate: null }));
    expect(recorded.resets).toBe(resets + 1);
    expect(screen.queryByRole('navigation', { name: 'Selection breadcrumb' })).toBeNull();

    for (const [hit, param] of [[{ key: 'gantry.tyre.left.front.outer', nodeKind: 'position' }, 'part'], [{ key: 'container.bogie.left.front', nodeKind: 'container' }, 'container']] as const) {
      act(() => recorded.opts!.onPick!(hit));
      await waitFor(() => expect(search(router).has(param)).toBe(true));
      resets = recorded.resets;
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
      await waitFor(() => expect(router.state.location.search).toBe(''));
      await waitFor(() => expect(recorded.selection.at(-1)).toEqual({ keys: [], container: null, isolate: null }));
      expect(recorded.resets).toBe(resets + 1);
    }
  });

  it('Reset with nothing selected still returns the camera to the whole-equipment view', async () => {
    serve(rtgManifest);
    const router = mount(`/eq/equipment/${E}?panel=special`, routes('RTG', rtgManifest));
    await ready();
    await waitFor(() => expect(recorded.labels.length).toBeGreaterThan(0)); // the first selection pass (home framing) has run
    const resets = recorded.resets;
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(recorded.resets).toBe(resets + 1);
    expect(Object.fromEntries(search(router))).toEqual({ panel: 'special' });
  });

  it.each(['part', 'container'])('clears a selected %s and isolation, restores labels and preserves Flat, Technical and the panel', async (scope) => {
    serve(rtgManifest);
    const target = scope === 'part' ? P : 'bogie.left.front';
    const router = mount(`/eq/equipment/${E}?${scope}=${target}&area=bogie.left.front&view=flat&panel=technical`, routes('RTG', rtgManifest));
    await ready();
    await waitFor(() => expect(recorded.fit.length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('button', { name: 'Selected only' }));
    expect(screen.getByRole('button', { name: 'Selected only' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(recorded.selection.at(-1)).toEqual({ keys: [], container: null, isolate: null }));
    expect(recorded.resets).toBe(1);
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ view: 'flat', panel: 'technical', mode: 'technical' });
    expect(screen.getByRole('button', { name: 'Key parts' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.queryByRole('region', { name: 'Selected area' })).toBeNull();
  });
});
