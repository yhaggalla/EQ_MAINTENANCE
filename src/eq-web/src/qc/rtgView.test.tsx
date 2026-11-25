import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import type { Hierarchy } from '../fleet/types';
import type { Manifest, SceneBinding } from './sceneIndex';

// U2-C07 (D-388): the shared viewer with WebGL present. jsdom has no WebGL, so the Three.js viewer is replaced by a recorder of the
// calls the page makes; the scene binding, manifest check, URL state and controls are the real ones.
const recorded = vi.hoisted(() => ({ flat: [] as boolean[], loads: 0, home: [] as unknown[] }));
vi.mock('./viewerCore', () => {
  class FakeViewer {
    root = {}; mode = 'overall'; isolate: string | null = null; selContainer: string | null = null; selected = new Set<string>();
    objByKey = new Map(); missing: string[] = [];
    constructor(_host: HTMLElement, opts: { homeDirection?: unknown }) { recorded.home.push(opts.homeDirection); }
    async load() { recorded.loads++; }
    setCraneNumber() { return true; }
    setFlat(flat: boolean) { recorded.flat.push(flat); }
    setMode(mode: string) { this.mode = mode; }
    setIsolate(key: string | null) { this.isolate = key; }
    setSelection(keys: string[]) { this.selected = new Set(keys); }
    fitKeys() { return true; }
    boundsOf() { return { min: 0 }; }
    resetView() { /* no camera in jsdom */ }
    setLabelCandidates() { /* no labels in jsdom */ }
    setReducedMotion() { /* recorded elsewhere */ }
    zoom() { /* no camera */ }
    dispose() { /* nothing to free */ }
  }
  return { QcViewer: FakeViewer, webglAvailable: () => true, sha256Hex: async () => null };
});

const E = '22222222-2222-4222-8222-222222222222';
const P = `${E}-tyre`;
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
] }] }] };
function binding(manifest: Manifest): SceneBinding {
  return {
    equipmentId: E, available: true, bindingId: `${E}-b`, bindingActivatedUtc: null, sceneModelVersionId: 'v1', modelCode: manifest.modelCode, version: 1, revision: null, versionStatus: 'validated',
    assetUrl: '', manifestUrl: '', assetSha256: 'a'.repeat(64), assetBytes: 10, manifestSha256: 'b'.repeat(64),
    entries: [{ nodeKey: 'gantry.tyre.left.front.outer', partPositionId: P, subInstanceId: null, source: 'exactKey' }],
    noVisualPositionIds: [], issues: { assetsPromoted: true, unboundActivePositionIds: [], inactiveBoundPositionIds: [], newerVersion: null },
  };
}
const detail = (type: string, scene: boolean) => ({
  id: E, code: `${type}01`, name: null, type, lifecycle: 'active', dataOrigin: 'developmentFixture',
  status: { current: 'readyForOps', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: E, reason: null, durationSeconds: 60 }, lastActivityUtc: '2026-11-22T00:00:00Z',
  model: scene ? { id: E, code: type === 'RTG' ? 'CICT-ZP12-1874-RTG-PROVISIONAL' : 'CICT-J526A-STS', name: 'Model' } : null,
  scene: scene ? { available: true, bindingId: E, versionId: 'v1', reason: 'Verified model binding active.' } : { available: false, bindingId: null, versionId: null, reason: 'Stage 1: 3D is unavailable for this equipment type.' },
});
function routes(type: string, manifest: Manifest | null) {
  return vi.fn(async (path: string) => {
    if (path.endsWith('/scene')) return binding(manifest!);
    if (path.endsWith('/hierarchy')) return tree;
    if (path.includes('/current-state/')) { const q = new URLSearchParams(path.split('?')[1] ?? ''); return { equipmentId: E, scope: q.get('scope') ?? 'equipment', targetId: q.get('targetId'), tab: path.split('/current-state/')[1]!.split('?')[0], rows: [], jobs: [], parameters: [], sourceReferences: { available: false, family: [], position: [] } }; }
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

beforeEach(() => { recorded.flat.length = 0; recorded.loads = 0; recorded.home.length = 0; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('U2-C07 RTG in the shared equipment viewer', () => {
  it('shows the Draft model label and switches Flat and 3D on the same route without losing the selection', async () => {
    serve(rtgManifest);
    const router = mount(`/eq/equipment/${E}?part=${P}`, routes('RTG', rtgManifest));
    await ready();
    expect(screen.getByRole('region', { name: `RTG interactive view for RTG01` })).toBeTruthy();
    expect(screen.getByText('Draft model')).toBeTruthy();
    expect(recorded.home[0]).toEqual([0.68, 0.24, 0.92]);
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
    expect(screen.getByRole('heading', { name: 'Records for RTG01' })).toBeTruthy();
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
