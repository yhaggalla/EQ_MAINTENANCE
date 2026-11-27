import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import type { Hierarchy } from '../fleet/types';
import type { Manifest, SceneBinding } from './sceneIndex';

// U2-C15 (D-417): while the 3D view loads, the model area shows a small centred spinner with "Loading 3D model…" and never the Fleet type
// illustration; the "3D unavailable" and "No verified model association" states use the compact cube icon. jsdom has no WebGL, so the
// Three.js viewer is a recorder whose load() the test releases; the scene read and the manifest download are held the same way.
const control = vi.hoisted(() => ({ release: null as null | (() => void), loads: 0 }));
vi.mock('./viewerCore', () => {
  class FakeViewer {
    root: object | null = null; mode = 'overall'; isolate: string | null = null; selContainer: string | null = null; selected = new Set<string>();
    objByKey = new Map(); missing: string[] = [];
    load() { control.loads++; return new Promise<void>((resolve) => { control.release = () => { this.root = {}; resolve(); }; }); }
    setCraneNumber() { return true; }
    setFlat() { /* no camera */ }
    setMode(mode: string) { this.mode = mode; }
    setIsolate(key: string | null) { this.isolate = key; }
    setSelection() { /* recorded elsewhere */ }
    fitKeys() { return true; }
    boundsOf() { return { min: 0 }; }
    resetView() { /* no camera */ }
    cancelTransition() { /* no camera */ }
    setLabelCandidates() { /* no labels */ }
    setReducedMotion() { /* no camera */ }
    zoom() { /* no camera */ }
    dispose() { /* nothing to free */ }
  }
  return { QcViewer: FakeViewer, webglAvailable: () => true, sha256Hex: async () => null };
});

const E = '33333333-3333-4333-8333-333333333333';
const manifestOf = (type: string): Manifest => ({
  schemaVersion: 1, modelCode: type === 'RTG' ? 'cict-zp12-1874-rtg-provisional' : 'cict-j526a-sts-scene', equipmentModelCode: type === 'RTG' ? 'CICT-ZP12-1874-RTG-PROVISIONAL' : 'CICT-J526A-STS',
  version: 1, units: 'm', asset: { file: 'scene.glb', sha256: 'a'.repeat(64), bytes: 10 }, bounds: { min: [-14, 0, -6], max: [14, 30, 6] },
  nodes: [{ key: 'gantry.tyre.left.front.outer', kind: 'position', label: 'Tyre', parentKey: null, classification: { main: '04', sub: '044' }, instancing: null, pickable: true, modes: ['overall', 'technical'], bounds: { min: [0, 0, 0], max: [1, 1, 1] } }],
});
const tree: Hierarchy = { equipmentId: E, mains: [] };
const binding = (type: string): SceneBinding => ({
  equipmentId: E, available: true, bindingId: `${E}-b`, bindingActivatedUtc: null, sceneModelVersionId: 'v1', modelCode: manifestOf(type).modelCode, version: 1, revision: null, versionStatus: 'validated',
  assetUrl: '', manifestUrl: '', assetSha256: 'a'.repeat(64), assetBytes: 10, manifestSha256: 'b'.repeat(64), entries: [], noVisualPositionIds: [],
  issues: { assetsPromoted: true, unboundActivePositionIds: [], inactiveBoundPositionIds: [], newerVersion: null },
});
const detail = (type: string, { model = true, scene = true } = {}) => ({
  id: E, code: `${type}01`, name: null, type, lifecycle: 'active', dataOrigin: 'developmentFixture',
  status: { current: 'readyForOps', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: E, reason: null, durationSeconds: 60 }, lastActivityUtc: '2026-11-22T00:00:00Z',
  model: model ? { id: E, code: type === 'RTG' ? 'CICT-ZP12-1874-RTG-PROVISIONAL' : 'CICT-J526A-STS', name: 'Model' } : null,
  scene: scene ? { available: true, bindingId: E, versionId: 'v1', reason: 'Verified model binding active.' } : { available: false, bindingId: null, versionId: null, reason: 'No active scene binding for this equipment.' },
});
const deferred = <T,>() => { let resolve!: (value: T) => void; let reject!: (error: unknown) => void; const promise = new Promise<T>((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function routes(type: string, scene: (path: string) => Promise<unknown>, equipment = detail(type)) {
  return vi.fn(async (path: string) => {
    if (path.endsWith('/scene')) return scene(path);
    if (path.endsWith('/hierarchy')) return tree;
    if (path.includes('/current-state/')) return { equipmentId: E, scope: 'equipment', targetId: null, tab: 'spare-parts', rows: [], jobs: [], parameters: [], sourceReferences: { available: false, family: [], position: [] } };
    if (path.includes('/jobs')) return { items: [], total: 0 };
    return equipment;
  });
}
function mount(path: string, get: (path: string) => Promise<unknown>) {
  const s = { application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' }, profile: { profileId: E, displayName: 'Test', userName: 'test', email: null }, roles: ['eq-maintenance:eq-team'], access: { policyVersion: 1, features: ['eq.fleet.view', 'eq.jobs.view'], sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' }, capabilities: {}, settings: { fleetRefreshSeconds: 60, sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo' }, businessDate: '2026-11-22', serverTimeUtc: '2026-11-22T04:00:00Z' } as Session;
  const ds: EqDataSource = { getSession: async () => s, work: { get, command: vi.fn() } as unknown as AdminClient };
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={createMemoryRouter(buildRoutes(), { initialEntries: [path] })} /></QueryClientProvider></DataSourceContext.Provider>);
}
const phase = () => document.querySelector('.unified-qc')?.getAttribute('data-qc-phase') ?? null;
/** The Fleet type illustration (FleetArt svg / TypeThumbnail) anywhere on the equipment page; the header and tree never use it. */
const illustration = () => document.querySelector('.type-thumbnail, svg.eq-art, [title*="illustration, not a model"]');
const indicator = () => document.querySelector<HTMLElement>('[data-testid="model-loading"]');
function expectIndicator() {
  const el = indicator();
  expect(el).toBeTruthy();
  expect(el!.getAttribute('role')).toBe('status');
  expect(el!.getAttribute('aria-live')).toBe('polite');
  expect(el!.textContent).toBe('Loading 3D model…');
  expect(el!.querySelector('.spinner')).toBeTruthy();
  expect(illustration()).toBeNull();
  return el!;
}

beforeEach(() => { control.release = null; control.loads = 0; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); Reflect.deleteProperty(window, 'matchMedia'); });

describe('U2-C15 model-area loading indicator', () => {
  it.each(['QC', 'RTG'])('%s: the spinner covers the scene read, the manifest and the model load, never the type illustration', async (type) => {
    const scene = deferred<unknown>();
    const manifest = deferred<void>();
    // manifest and model file: each request gets its own body once the test releases the download
    vi.stubGlobal('fetch', vi.fn(async () => { await manifest.promise; return new Response(JSON.stringify(manifestOf(type)), { status: 200, headers: { 'content-type': 'application/json' } }); }));
    mount(`/eq/equipment/${E}`, routes(type, () => scene.promise));

    // 1. viewer code and scene/binding read: the pending model area (stage size) with the indicator
    await waitFor(() => expect(indicator()).toBeTruthy());
    expectIndicator();
    expect(screen.getByRole('region', { name: 'Model area' }).querySelector('.unified-qc-stage [data-testid="model-loading"]')).toBeTruthy();
    expect(screen.queryByText(/Loading the (QC|RTG) view/)).toBeNull();

    // 2. binding known, manifest downloading: the viewer section shows the indicator over its stage
    await act(async () => { scene.resolve(binding(type)); });
    await waitFor(() => expect(phase()).toBe('loading'));
    expect(document.querySelector('.unified-qc-stage [data-testid="model-loading"]')).toBeTruthy();
    expectIndicator();
    expect(screen.queryByText(/Loading the crane model/)).toBeNull();

    // 3. manifest checked, model file downloading and parsing (viewer load held): still the indicator only
    await act(async () => { manifest.resolve(); });
    await waitFor(() => expect(control.loads).toBe(1));
    expect(phase()).toBe('loading');
    expectIndicator();
    expect(indicator()!.classList.contains('is-static')).toBe(false); // the spinner turns unless motion is reduced or off

    // 4. first frame ready: the indicator goes away and the view is shown
    await act(async () => { control.release!(); });
    await waitFor(() => expect(phase()).toBe('ready'));
    expect(document.querySelector('[data-testid="model-loading"]')).toBeNull();
    expect(screen.getByRole('region', { name: `${type} interactive view for ${type}01` })).toBeTruthy();
    expect(illustration()).toBeNull();
  });

  it('motion=off and reduced motion show a still indicator', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
    mount(`/eq/equipment/${E}?motion=off`, routes('QC', () => new Promise(() => undefined)));
    await waitFor(() => expect(indicator()).toBeTruthy());
    expect(expectIndicator().classList.contains('is-static')).toBe(true);
    cleanup();

    Object.defineProperty(window, 'matchMedia', { configurable: true, value: (query: string) => ({ matches: query.includes('reduce'), addEventListener: () => undefined, removeEventListener: () => undefined }) });
    mount(`/eq/equipment/${E}`, routes('RTG', () => new Promise(() => undefined)));
    await waitFor(() => expect(indicator()).toBeTruthy());
    expect(expectIndicator().classList.contains('is-static')).toBe(true);
  });
});

describe('U2-C15 unavailable model-area states use the compact icon, not the type illustration', () => {
  const compact = () => {
    const area = screen.getByRole('region', { name: 'Model area' });
    expect(area.querySelector('svg.icon.big')).toBeTruthy();
    expect(illustration()).toBeNull();
    expect(document.querySelector('[data-testid="model-loading"]')).toBeNull();
    return area;
  };

  it.each(['QC', 'RTG'])('%s without a verified model association', async (type) => {
    mount(`/eq/equipment/${E}`, routes(type, async () => { throw new Error('not requested'); }, detail(type, { model: false, scene: false })));
    await screen.findByText('No verified model association');
    expect(compact().textContent).toContain(`${type}01 has no verified model.`);
  });

  it.each(['QC', 'RTG'])('%s with a model but no active binding (3D unavailable, reason kept)', async (type) => {
    mount(`/eq/equipment/${E}`, routes(type, async () => { throw new Error('not requested'); }, detail(type, { scene: false })));
    await screen.findByText('3D unavailable');
    expect(compact().textContent).toContain('No active scene binding for this equipment.');
  });

  it('the scene read reports the binding unavailable: message and records hint kept', async () => {
    mount(`/eq/equipment/${E}`, routes('RTG', async () => ({ available: false, reason: 'noBinding', message: 'No validated binding is active for RTG01.' })));
    await screen.findByText('3D unavailable');
    const area = compact();
    expect(area.getAttribute('data-scene-reason')).toBe('noBinding');
    expect(area.textContent).toContain('No validated binding is active for RTG01.');
    expect(area.textContent).toContain('Select an equipment component from Mechanisms to view its current record.');
  });

  it('the scene read fails: message and Retry kept', async () => {
    let calls = 0;
    mount(`/eq/equipment/${E}`, routes('QC', async () => { calls++; throw new ApiError(403, 'forbidden', 'Forbidden'); }));
    await screen.findByText('3D unavailable');
    const area = compact();
    expect(area.textContent).toContain('Your access does not include the model binding. Records remain available.');
    const before = calls;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(calls).toBeGreaterThan(before));
  });
});
