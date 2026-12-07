import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import { cardScopeFromUrl } from '../fleet/EquipmentPage';
import type { Hierarchy, WorkbookGroup } from '../fleet/types';
import type { Manifest, SceneBinding } from './sceneIndex';

// U2-C13 (D-412): a click on a spare line or a project/special-job card inside the right card selects in 3D (framing as D-409) but the card
// keeps its list, tab, search, filters, open line and DOM (so its scroll). The tree, a 3D pick and Reset still narrow / reset the card.
// jsdom has no WebGL: the Three.js viewer is replaced by a recorder of the calls the page makes (as in rtgView.test.tsx).
type Opts = { onPick?: (hit: { key: string; nodeKind: string }) => void };
const recorded = vi.hoisted(() => ({ fit: [] as string[][], selection: [] as unknown[], resets: 0, cancels: 0, webgl: true, hidden: new Set<string>(), opts: null as Opts | null }));
vi.mock('./viewerCore', () => {
  class FakeViewer {
    root = {}; mode = 'overall'; isolate: string | null = null; selContainer: string | null = null; selected = new Set<string>();
    objByKey = new Map(); missing: string[] = [];
    constructor(_host: HTMLElement, opts: Opts) { recorded.opts = opts; }
    async load() { /* no file */ }
    setCraneNumber() { return true; }
    setFlat() { /* not recorded */ }
    setMode(mode: string) { this.mode = mode; }
    setIsolate(key: string | null) { this.isolate = key; }
    setSelection(keys: string[], { container }: { container: string | null }) { this.selected = new Set(keys); this.selContainer = container; recorded.selection.push({ keys, container }); }
    // A key in recorded.hidden is inside the crane: not visible (no bounds, no fit) in Overall.
    fitKeys(keys: string[]) { recorded.fit.push(keys); return !(this.mode === 'overall' && keys.every((k) => recorded.hidden.has(k))); }
    boundsOf(keys?: string[]) { return this.mode === 'overall' && keys?.length && keys.every((k) => recorded.hidden.has(k)) ? null : { min: 0 }; }
    resetView() { recorded.resets++; }
    cancelTransition() { recorded.cancels++; }
    setLabelCandidates() { /* labels not checked here */ }
    setReducedMotion() { /* not recorded */ }
    zoom() { /* no camera */ }
    dispose() { /* nothing to free */ }
  }
  return { QcViewer: FakeViewer, webglAvailable: () => recorded.webgl, sha256Hex: async () => null };
});

const E = '33333333-3333-4333-8333-333333333333';
const [P1, P2, U, M] = [`${E}-p1`, `${E}-p2`, `${E}-u`, `${E}-m`];
const K1 = 'gantry.tyre.left.front.outer', K2 = 'gantry.tyre.right.front.outer', KM = 'hoist.drive.motor.a';
const position = (id: string, semanticKey: string, displayName: string, nodeKey: string | null) => ({ id, semanticKey, displayName, kind: 'serialized', state: 'active', visual: nodeKey ? 'bound' : 'noVisual', nodeKey, openJobCount: 0, current: { summary: '', unknown: true } });
const tree: Hierarchy = { equipmentId: E, mains: [
  { instanceId: `${E}-m01`, code: '01', name: 'Hoist', openJobCount: 0, subs: [{ instanceId: `${E}-s011`, code: '011', name: 'Hoist drive', openJobCount: 0, positions: [position(M, KM, 'Main hoist motor A', KM)] }] },
  { instanceId: `${E}-m04`, code: '04', name: 'Gantry', openJobCount: 0, subs: [{ instanceId: `${E}-s044`, code: '044', name: 'Tyres', openJobCount: 0, positions: [
    position(P1, K1, 'Left front outer tyre', K1), position(P2, K2, 'Right front outer tyre', K2), position(U, 'tyre.set', 'Records-only tyre set', null)] }] },
] };
const node = (key: string, label: string, main: string, sub: string) => ({ key, kind: 'position', label, parentKey: null, classification: { main, sub }, instancing: null, pickable: true, modes: ['overall', 'technical'], bounds: { min: [0, 0, 0], max: [1, 1, 1] } });
const manifest: Manifest = {
  schemaVersion: 1, modelCode: 'cict-zp12-1874-rtg-provisional', equipmentModelCode: 'CICT-ZP12-1874-RTG-PROVISIONAL', version: 1, units: 'm', status: 'draft',
  asset: { file: 'scene.glb', sha256: 'a'.repeat(64), bytes: 10 }, bounds: { min: [-14, 0, -6], max: [14, 30, 6] },
  nodes: [node(K1, 'Left front outer tyre', '04', '044'), node(K2, 'Right front outer tyre', '04', '044'), node(KM, 'Main hoist motor A', '01', '011')],
} as Manifest;
const binding: SceneBinding = {
  equipmentId: E, available: true, bindingId: `${E}-b`, bindingActivatedUtc: null, sceneModelVersionId: 'v1', modelCode: manifest.modelCode, version: 1, revision: null, versionStatus: 'validated',
  assetUrl: '', manifestUrl: '', assetSha256: 'a'.repeat(64), assetBytes: 10, manifestSha256: 'b'.repeat(64),
  entries: [{ nodeKey: K1, partPositionId: P1, subInstanceId: null, source: 'exactKey' }, { nodeKey: K2, partPositionId: P2, subInstanceId: null, source: 'exactKey' }, { nodeKey: KM, partPositionId: M, subInstanceId: null, source: 'exactKey' }],
  noVisualPositionIds: [U], issues: { assetsPromoted: true, unboundActivePositionIds: [], inactiveBoundPositionIds: [], newerVersion: null },
};
const where = Object.fromEntries(tree.mains.flatMap((m) => m.subs.flatMap((s) => s.positions.map((p) => [p.id, { main: m.instanceId, sub: s.instanceId }]))));
const flags: Record<string, string | null> = { [P1]: 'overdue', [P2]: 'dueSoon', [U]: null, [M]: null };
const jobs = [
  { id: `${E}-j1`, number: 'EQ-1', title: 'Replace right front tyre', kind: 'replacement', workStatus: 'pending', plannedOn: null, completedOn: null, target: { level: 'part', mainInstanceId: `${E}-m04`, subInstanceId: `${E}-s044`, partPositionId: P2 } },
  { id: `${E}-j2`, number: 'EQ-2', title: 'Tyre wear survey', kind: 'repair', workStatus: 'completed', plannedOn: null, completedOn: '2026-11-01', target: { level: 'sub', mainInstanceId: `${E}-m04`, subInstanceId: `${E}-s044`, partPositionId: null } },
  { id: `${E}-j3`, number: 'EQ-3', title: 'Hoist brake adjustment', kind: 'repair', workStatus: 'current', plannedOn: null, completedOn: null, target: { level: 'main', mainInstanceId: `${E}-m01`, subInstanceId: null, partPositionId: null } },
  { id: `${E}-j4`, number: 'EQ-4', title: 'Quarterly walk-down', kind: 'repair', workStatus: 'pending', plannedOn: null, completedOn: null, target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null } },
  { id: `${E}-j5`, number: 'EQ-5', title: 'Fleet LED upgrade', kind: 'project', workStatus: 'pending', plannedOn: null, completedOn: null, equipmentTypeCode: 'RTG', target: null },
];
const inScope = (scope: string, targetId: string | null, part: string | null, main: string | null, sub: string | null) => scope === 'equipment'
  || (scope === 'main' && main === targetId) || (scope === 'sub' && sub === targetId) || (scope === 'part' && part === targetId);
const detail = (type: string, scene: boolean) => ({
  id: E, code: `${type}01`, name: null, type, lifecycle: 'active', dataOrigin: 'developmentFixture',
  status: { current: 'readyForOps', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: E, reason: null, durationSeconds: 60 }, lastActivityUtc: '2026-11-22T00:00:00Z',
  model: scene ? { id: E, code: 'CICT-ZP12-1874-RTG-PROVISIONAL', name: 'Model' } : null,
  scene: scene ? { available: true, bindingId: E, versionId: 'v1', reason: 'Verified model binding active.' } : { available: false, bindingId: null, versionId: null, reason: 'Stage 1: 3D is unavailable for this equipment type.' },
});
const currentCalls: string[] = [];
function routes(type: string, scene = true, history = false) {
  return vi.fn(async (path: string) => {
    if (path.endsWith('/scene')) return binding;
    if (path.endsWith('/hierarchy')) return tree;
    if (path.endsWith('/spare-part/history')) return { history: path.includes(`/positions/${U}/`) ? [] : [{ id: path, revision: 1, source: 'registerReplacement', occurredUtc: '2026-11-22T04:00:00Z',
      actor: { displayName: 'Test actor' }, after: { condition: 'original', itemDescription: 'Fitted item', brand: 'Test brand', modelOrPartNumber: 'PN-12', serialNumber: 'SN-34' }, reason: 'Recorded', job: null }] };
    if (path.includes('/current-state/')) {
      currentCalls.push(path);
      const params = new URLSearchParams(path.split('?')[1] ?? '');
      const scope = params.get('scope') ?? 'equipment', targetId = params.get('targetId');
      const tab = path.split('/current-state/')[1]!.split('?')[0];
      const rows = [M, P1, P2, U].filter((id) => inScope(scope, targetId, id, where[id]!.main, where[id]!.sub)).map((id) => {
        const p = tree.mains.flatMap((m) => m.subs.flatMap((s) => s.positions)).find((x) => x.id === id)!;
        return { equipment: { id: E, code: `${type}01` }, position: { ...p, mainCode: id === M ? '01' : '04', subCode: id === M ? '011' : '044' }, flag: flags[id], condition: 'original', nextPredictedReplacement: '2027-01-01', version: history && id !== M ? 'recorded' : null, hasHistory: history && id !== M && id !== U };
      });
      const list = jobs.filter((j) => !j.target ? scope === 'equipment' : inScope(scope, targetId, j.target.partPositionId, j.target.mainInstanceId, j.target.subInstanceId));
      return { equipmentId: E, scope, targetId, tab, rows, jobs: list, parameters: [], sourceReferences: { available: false, family: [], position: [] } };
    }
    if (path.includes('/jobs')) return { items: [], total: 0 };
    return detail(type, scene);
  });
}
function mount(path: string, get: (path: string) => Promise<unknown>, roles = ['eq-maintenance:eq-team'], admin = false) {
  const s = { application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' }, profile: { profileId: E, displayName: 'Test', userName: 'test', email: null }, roles, access: { policyVersion: 1, features: ['eq.fleet.view', 'eq.jobs.view'], sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' }, capabilities: {}, settings: { fleetRefreshSeconds: 60, sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo' }, businessDate: '2026-11-22', serverTimeUtc: '2026-11-22T04:00:00Z' } as Session;
  if (admin) s.access.features.push('admin.access');
  const ds: EqDataSource = { getSession: async () => s, work: { get, command: vi.fn() } as unknown as AdminClient };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return router;
}
const ready = () => waitFor(() => expect(document.querySelector('.unified-qc')?.getAttribute('data-qc-phase')).toBe('ready'));
const search = (router: ReturnType<typeof mount>) => Object.fromEntries(new URLSearchParams(router.state.location.search));
const card = () => document.getElementById('equipment-details')!;
const lines = () => [...card().querySelectorAll<HTMLElement>('.sp-row')].map((li) => li.dataset.pos);
const line = (name: RegExp) => within(card()).getByRole('button', { name });
const partScopedReads = () => currentCalls.filter((p) => /scope=(part|sub|main)/.test(p));

beforeEach(() => {
  recorded.fit.length = recorded.selection.length = 0; recorded.resets = recorded.cancels = 0; recorded.webgl = true; recorded.hidden.clear(); recorded.opts = null; currentCalls.length = 0;
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200, headers: { 'content-type': 'application/json' } })));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it.each([true, false])('shows the model legend only with Admin access (%s)', async admin => {
  mount(`/eq/equipment/${E}`, routes('QC'), undefined, admin);
  await waitFor(() => expect(document.querySelector('.unified-qc')?.getAttribute('data-qc-phase')).toBe('ready'), { timeout: 5000 });
  expect(!!screen.queryByText('Legend and model information')).toBe(admin);
  expect(document.querySelector('.vp-camera-hint')).not.toBeNull();
});

describe('U2-C13 a click inside the right card keeps its list', () => {
  it('selects only the part label, allows an override, keeps that mode on mechanism focus and restores Key parts on Reset', async () => {
    const router = mount(`/eq/equipment/${E}`, routes('QC'));
    await ready();
    const labelPressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');
    const navigate = async (query: string) => { await act(async () => { await router.navigate(`/eq/equipment/${E}?${query}`); }); };
    expect(labelPressed('Key parts')).toBe('true');
    fireEvent.click(await within(card()).findByRole('button', { name: /Right front outer tyre/ }));
    expect(labelPressed('Selected only')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Selection' }));
    await navigate(`part=${P2}&focus=part&mode=technical`);
    expect(labelPressed('Selection')).toBe('true');
    await navigate(`main=${E}-m04&focus=part`);
    expect(labelPressed('Selection')).toBe('true');
    await navigate(`part=${P1}`);
    expect(labelPressed('Selected only')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    expect(labelPressed('Key parts')).toBe('true');
  });
  it.each(['QC', 'RTG'])('%s: a spare line frames its part, keeps the whole list, search and DOM, and opens and marks the line in place', async (type) => {
    const router = mount(`/eq/equipment/${E}`, routes(type));
    await ready();
    await waitFor(() => expect(lines()).toEqual([P1, P2, M, U])); // overdue, due soon, then register order
    expect(within(card()).queryByRole('button', { name: /overdue pulse|spare part motion off/i })).toBeNull();
    fireEvent.change(within(card()).getByRole('searchbox', { name: 'Search spare parts' }), { target: { value: 'tyre' } });
    await waitFor(() => expect(lines()).toEqual([P1, P2, U]));
    const list = card().querySelector('.sp-lines');

    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K2]));
    expect(search(router)).toEqual({ part: P2, focus: 'part', card: 'equipment' });
    expect(lines()).toEqual([P1, P2, U]); // the list does not narrow
    expect(card().querySelector('.sp-lines')).toBe(list); // same list element: nothing remounts, so the scroll position stays
    expect((within(card()).getByRole('searchbox', { name: 'Search spare parts' }) as HTMLInputElement).value).toBe('tyre');
    expect(card().dataset.cardScope).toBe('equipment');
    expect(within(card()).getByRole('link', { name: 'Open in Jobs' }).getAttribute('href')).toBe(`/eq/jobs/spare-parts?equipment=${E}&part=${P2}`);
    expect(line(/Right front outer tyre/).getAttribute('aria-expanded')).toBe('true');
    expect(line(/Right front outer tyre/).getAttribute('aria-current')).toBe('true');
    expect(card().querySelector(`.sp-row[data-pos="${P2}"]`)!.classList.contains('is-selected')).toBe(true);
    expect(within(screen.getByRole('navigation', { name: 'Selection breadcrumb' })).getByText('Right front outer tyre')).toBeTruthy(); // the breadcrumb follows the part
    expect(partScopedReads()).toEqual([]); // the card never loaded a part-scoped list

    fireEvent.click(line(/Left front outer tyre/));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K1]));
    expect(search(router)).toEqual({ part: P1, focus: 'part', card: 'equipment' });
    expect(lines()).toEqual([P1, P2, U]);
    expect(line(/Left front outer tyre/).getAttribute('aria-expanded')).toBe('true');
    expect(line(/Left front outer tyre/).getAttribute('aria-current')).toBe('true');
    expect(line(/Right front outer tyre/).getAttribute('aria-expanded')).toBe('false'); // one open line at a time (U1-C78)
    expect(line(/Right front outer tyre/).getAttribute('aria-current')).toBeNull();

    // Back returns the 3D selection, the open and marked line to the earlier part; the list is still the same.
    act(() => { void router.navigate(-1); });
    await waitFor(() => expect(search(router).part).toBe(P2));
    await waitFor(() => expect(line(/Right front outer tyre/).getAttribute('aria-expanded')).toBe('true'));
    expect(line(/Right front outer tyre/).getAttribute('aria-current')).toBe('true');
    expect(card().querySelector('.sp-lines')).toBe(list);
    expect(partScopedReads()).toEqual([]);
  });

  it('keeps spare search, folds the selected line in place and reloads a saved link with the same card', async () => {
    const router = mount(`/eq/equipment/${E}`, routes('QC'));
    await ready();
    const spareSearch = await within(card()).findByRole('searchbox', { name: 'Search spare parts' }) as HTMLInputElement;
    fireEvent.change(spareSearch, { target: { value: 'overdue' } });
    await waitFor(() => expect(lines()).toEqual([P1]));
    fireEvent.click(line(/Left front outer tyre/));
    await waitFor(() => expect(search(router).part).toBe(P1));
    expect(lines()).toEqual([P1]);
    expect(spareSearch.value).toBe('overdue');
    fireEvent.click(line(/Left front outer tyre/)); // the selected line folds; the 3D selection stays
    expect(line(/Left front outer tyre/).getAttribute('aria-expanded')).toBe('false');
    expect(line(/Left front outer tyre/).getAttribute('aria-current')).toBe('true');
    expect(search(router).part).toBe(P1);
    cleanup();

    recorded.fit.length = 0; currentCalls.length = 0;
    mount(`/eq/equipment/${E}?part=${P2}&focus=part&card=equipment`, routes('QC'));
    await ready();
    await waitFor(() => expect(lines()).toEqual([P1, P2, M, U]));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K2]));
    expect(line(/Right front outer tyre/).getAttribute('aria-expanded')).toBe('true');
    expect(line(/Right front outer tyre/).getAttribute('aria-current')).toBe('true');
    expect(partScopedReads()).toEqual([]);
  });

  it('opens a full revision table below the model and closes it with focus restored', async () => {
    recorded.webgl = false;
    mount(`/eq/equipment/${E}`, routes('QC', true, true));
    fireEvent.click(await screen.findByRole('button', { name: /^Left front outer tyre/ }));
    const opener = within(card()).getByRole('button', { name: 'Replacement history of Left front outer tyre' });
    fireEvent.click(opener);
    const title = 'History of Left front outer tyre (QC01)';
    const panel = await screen.findByRole('region', { name: title });
    await within(panel).findByText('Fitted item');
    // U2-C88 (D-592): the panel lists replacements only and offers no Show changes button.
    expect(within(panel).queryByRole('button', { name: /changes/i })).toBeNull();
    expect(panel.previousElementSibling).toBe(screen.getByRole('region', { name: 'QC interactive view for QC01' }));
    expect(document.activeElement).toBe(within(panel).getByRole('heading', { name: title }));
    expect(within(panel).getAllByRole('columnheader').map(header => header.textContent)).toEqual(['When (Colombo)', 'Who', 'Source', 'Condition', 'Item', 'Brand', 'Model / part no.', 'Serial', 'Replaced date', 'Reason / job']);
    fireEvent.keyDown(within(panel).getByRole('heading'), { key: 'Escape' });
    expect(panel.isConnected).toBe(false);
    expect(document.activeElement).toBe(opener);
    fireEvent.click(opener);
    fireEvent.click(await screen.findByRole('button', { name: 'Close history' }));
    expect(screen.queryByRole('region', { name: title })).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('keeps the panel with the selected spare and closes it when the next spare has no history', async () => {
    recorded.webgl = false;
    mount(`/eq/equipment/${E}`, routes('QC', true, true));
    fireEvent.click(await screen.findByRole('button', { name: /^Left front outer tyre/ }));
    fireEvent.click(within(card()).getByRole('button', { name: 'Replacement history of Left front outer tyre' }));
    const panel = await screen.findByRole('region', { name: 'History of Left front outer tyre (QC01)' });
    await within(panel).findByText('Fitted item');
    fireEvent.click(line(/^Right front outer tyre/));
    await screen.findByRole('region', { name: 'History of Right front outer tyre (QC01)' });
    expect(panel.isConnected).toBe(false);
    fireEvent.click(line(/Records-only tyre set/));
    await waitFor(() => expect(screen.queryByRole('region', { name: /^History of/ })).toBeNull());
    fireEvent.click(line(/^Left front outer tyre/));
    expect(screen.queryByRole('region', { name: /^History of/ })).toBeNull();
  });

  it('keeps an earlier tree selection as the list: a line inside a narrowed sub selects its part but the sub list stays', async () => {
    const router = mount(`/eq/equipment/${E}?sub=${E}-s044`, routes('RTG'));
    await ready();
    await waitFor(() => expect(lines()).toEqual([P1, P2, U]));
    fireEvent.click(line(/Records-only tyre set/));
    await waitFor(() => expect(search(router)).toEqual({ part: U, focus: 'part', card: `sub:${E}-s044` }));
    await waitFor(() => expect(recorded.cancels).toBeGreaterThan(0)); // No visual: records only, the camera stays
    expect(lines()).toEqual([P1, P2, U]);
    expect(card().dataset.cardScope).toBe('sub');
    expect(card().querySelector('.scope-context h2')!.textContent).toBe('044 Tyres'); // the card head still names its list
    expect(screen.getByText(/no visual binding in this model/)).toBeTruthy();
    expect(line(/Records-only tyre set/).getAttribute('aria-expanded')).toBe('true');
  });

  it('a project/special card frames its part, sub or main and keeps the tab, status filter and list', async () => {
    const router = mount(`/eq/equipment/${E}?panel=special`, routes('RTG'));
    await ready();
    const cards = () => [...card().querySelectorAll<HTMLElement>('.eq-current-card')].map((li) => li.dataset.jobId);
    await waitFor(() => expect(cards()).toHaveLength(5));
    fireEvent.click(within(card()).getByRole('button', { name: /^Open/ }));
    await waitFor(() => expect(cards()).toEqual([`${E}-j1`, `${E}-j3`, `${E}-j4`, `${E}-j5`]));
    const listEl = card().querySelector('.current-job-list');
    const cardOf = (id: string) => card().querySelector<HTMLElement>(`[data-job-id="${id}"]`)!;
    // Whole-equipment and fleet jobs have nothing to frame: no 3D control.
    expect(cardOf(`${E}-j4`).querySelector('.current-job-pick')).toBeNull();
    expect(cardOf(`${E}-j5`).querySelector('.current-job-pick')).toBeNull();

    fireEvent.click(cardOf(`${E}-j1`).querySelector('.current-job-date')!); // anywhere on the card except its title link
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K2]));
    expect(search(router)).toEqual({ part: P2, focus: 'part', card: 'equipment', panel: 'special' });
    expect(cards()).toEqual([`${E}-j1`, `${E}-j3`, `${E}-j4`, `${E}-j5`]);
    expect(card().querySelector('.current-job-list')).toBe(listEl);
    expect(within(card()).getByRole('button', { name: /^Open/ }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('tab', { name: 'Special/Projects' }).getAttribute('aria-selected')).toBe('true');
    expect(cardOf(`${E}-j1`).classList.contains('is-selected')).toBe(true);
    expect(cardOf(`${E}-j1`).querySelector('.current-job-pick')!.getAttribute('aria-current')).toBe('true');

    fireEvent.click(cardOf(`${E}-j3`).querySelector('.current-job-pick')!); // keyboard route: the target line is a button
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([KM]));
    expect(search(router)).toEqual({ main: `${E}-m01`, focus: 'part', card: 'equipment', panel: 'special' });
    expect(cards()).toEqual([`${E}-j1`, `${E}-j3`, `${E}-j4`, `${E}-j5`]);
    expect(cardOf(`${E}-j3`).classList.contains('is-selected')).toBe(true);
    expect(cardOf(`${E}-j1`).classList.contains('is-selected')).toBe(false);
    expect(partScopedReads()).toEqual([]);
    // The title still opens the job (U1): it is a link, not the 3D selection.
    expect(within(cardOf(`${E}-j1`)).getByRole('link', { name: 'Replace right front tyre' }).getAttribute('href')).toContain(`/eq/jobs/special/${E}-j1`);
  });

  it('the mechanism tree and a 3D pick still narrow the card; Reset returns it to the whole equipment', async () => {
    const router = mount(`/eq/equipment/${E}`, routes('QC'));
    await ready();
    await waitFor(() => expect(lines()).toHaveLength(4));
    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(search(router).card).toBe('equipment'));

    // Tree (user decision, U1 behaviour): the card narrows to the picked part.
    fireEvent.click(screen.getByRole('button', { name: 'Mechanisms' }));
    fireEvent.click(within(screen.getByRole('tree')).getByText('Left front outer tyre'));
    await waitFor(() => expect(search(router)).toEqual({ part: P1 }));
    await waitFor(() => expect(lines()).toEqual([P1]));
    expect(card().dataset.cardScope).toBe('part');
    expect(line(/Left front outer tyre/).getAttribute('aria-expanded')).toBe('true');

    // A 3D pick narrows as well, also from a card that keeps its list.
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(lines()).toHaveLength(4));
    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(search(router).card).toBe('equipment'));
    act(() => recorded.opts!.onPick!({ key: KM, nodeKind: 'position' }));
    await waitFor(() => expect(search(router)).toEqual({ part: M }));
    await waitFor(() => expect(lines()).toEqual([M]));

    // Reset after a card click: no selection, the whole-equipment card with every line folded, nothing marked.
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(lines()).toHaveLength(4));
    fireEvent.click(line(/Left front outer tyre/));
    await waitFor(() => expect(search(router).part).toBe(P1));
    const resets = recorded.resets;
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await waitFor(() => expect(recorded.selection.at(-1)).toEqual({ keys: [], container: null }));
    expect(recorded.resets).toBe(resets + 1);
    expect(lines()).toEqual([P1, P2, M, U]);
    expect(card().querySelectorAll('.sp-line[aria-expanded="true"], .sp-line[aria-current]')).toHaveLength(0);
    expect(screen.queryByRole('navigation', { name: 'Selection breadcrumb' })).toBeNull();
  });

  it('without WebGL or without a 3D view a card click only opens its line; the URL and the list do not change', async () => {
    recorded.webgl = false;
    const router = mount(`/eq/equipment/${E}`, routes('QC'));
    await screen.findByText(/WebGL is unavailable/);
    await waitFor(() => expect(lines()).toHaveLength(4));
    fireEvent.click(line(/Right front outer tyre/));
    expect(line(/Right front outer tyre/).getAttribute('aria-expanded')).toBe('true');
    expect(line(/Right front outer tyre/).getAttribute('aria-current')).toBeNull();
    expect(router.state.location.search).toBe('');
    cleanup();

    recorded.webgl = true;
    for (const [type, scene] of [['ES', false], ['QC', false]] as const) {
      const get = routes(type, scene);
      const r = mount(`/eq/equipment/${E}?panel=special`, get);
      await waitFor(() => expect(card().querySelectorAll('.eq-current-card')).toHaveLength(5));
      expect(card().querySelector('.current-job-pick')).toBeNull(); // nothing to frame: job titles still open the job
      fireEvent.click(screen.getByRole('tab', { name: 'Spare parts condition' }));
      await waitFor(() => expect(lines()).toHaveLength(4));
      const before = r.state.location.search;
      fireEvent.click(line(/Main hoist motor A/));
      expect(line(/Main hoist motor A/).getAttribute('aria-expanded')).toBe('true');
      expect(r.state.location.search).toBe(before);
      expect(get.mock.calls.some(([path]) => path.endsWith('/scene'))).toBe(false);
      cleanup();
    }
  });

  it('a line of a part hidden in Overall opens Technical in the same history entry, so Back returns to the earlier view (D-414)', async () => {
    recorded.hidden.add(KM);
    const router = mount(`/eq/equipment/${E}`, routes('QC'));
    await ready();
    await waitFor(() => expect(lines()).toHaveLength(4));
    fireEvent.click(line(/Main hoist motor A/));
    await waitFor(() => expect(search(router)).toEqual({ part: M, focus: 'part', card: 'equipment', mode: 'technical' }));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([KM]));
    expect(lines()).toHaveLength(4);
    act(() => { void router.navigate(-1); });
    await waitFor(() => expect(router.state.location.search).toBe(''));
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });
    expect(router.state.location.search).toBe(''); // the earlier (whole-equipment, Overall) entry stays: no new entry was pushed
    expect(screen.queryByRole('navigation', { name: 'Selection breadcrumb' })).toBeNull();
  });

  it('a saved card parameter resolves only within this equipment; an unknown one is ignored', () => {
    const p = (q: string) => new URLSearchParams(q);
    expect(cardScopeFromUrl(p(''), tree)).toBeNull();
    expect(cardScopeFromUrl(p('card=equipment'), tree)).toEqual({ scope: 'equipment', targetId: null });
    expect(cardScopeFromUrl(p(`card=sub:${E}-s044`), tree)).toEqual({ scope: 'sub', targetId: `${E}-s044` });
    expect(cardScopeFromUrl(p('card=sub:044'), tree)).toEqual({ scope: 'sub', targetId: `${E}-s044` }); // a code resolves like the URL selection
    expect(cardScopeFromUrl(p(`card=part:${K2}`), tree)).toEqual({ scope: 'part', targetId: P2 });
    expect(cardScopeFromUrl(p('card=part:someone-else'), tree)).toBeNull();
    expect(cardScopeFromUrl(p('card=group:m-gantry'), tree)).toBeNull(); // no workbook on this equipment
    expect(cardScopeFromUrl(p('card=job:1'), tree)).toBeNull();
    expect(cardScopeFromUrl(p('card=group:g-tyres'), workbookTree)).toEqual({ scope: 'group', targetId: 'g-tyres' }); // U2-C14: a workbook group list
    expect(cardScopeFromUrl(p('card=group:g-other'), workbookTree)).toBeNull();
  });
});

// U2-C14 (D-415, supersedes D-413): a click on a Technical "Component positions" line (a workbook group list) selects, frames and marks its
// part in 3D like a spare line (D-412) but the card keeps its group list, tab, search and DOM; the line opens in place and shows the part's
// own technical record (installed item, specifications, source documents with their actions, exact Jobs history for EQ Jobs users).
const groups: WorkbookGroup[] = [{ id: 'm-gantry', name: 'Gantry (workbook)', items: [], groups: [{ id: 'g-tyres', name: 'Tyres (workbook)', groups: [], items: [
  { key: K1, name: 'Left front outer tyre', positionId: P1, excel: true, major: true, tag: null, workbookRow: 11, anchorKey: null },
  { key: K2, name: 'Right front outer tyre', positionId: P2, excel: true, major: true, tag: null, workbookRow: 12, anchorKey: null },
  { key: 'tyre.set', name: 'Records-only tyre set', positionId: U, excel: true, major: false, tag: null, workbookRow: 13, anchorKey: null },
] }] }];
const workbookTree: Hierarchy = { ...tree, workbook: groups };
const doc = (id: string, drawingNumber: string, title: string) => ({ id, kind: 'drawing', drawingNumber, title, fileName: `${drawingNumber}.pdf`, contentType: 'application/pdf', pages: [3] });
const [D0, D2] = ['44444444-4444-4444-8444-444444444440', '44444444-4444-4444-8444-444444444442'];
const family = [doc(D0, 'ZP12-000', 'General arrangement')];
const partRecords: Record<string, object> = {
  [P1]: { currentInstallations: [], parameters: [{ code: 'tyre-pressure', label: 'Tyre pressure', value: 10, unit: 'bar', condition: null, verification: 'drawing', sourceNote: null, observations: [] }], sourceReferences: { available: true, reason: null, family, position: [] } },
  [P2]: { currentInstallations: [{ id: `${E}-i2`, itemDescription: 'Tyre 18.00-25 40PR', quantity: 1, uom: 'ea', manufacturer: 'Bridgestone', modelOrPartNumber: 'VSDL E4', serialNumber: 'SER-P2' }],
    parameters: [{ code: 'tyre-pressure', label: 'Tyre pressure', value: 10, unit: 'bar', condition: null, verification: 'drawing', sourceNote: null, observations: [] }],
    sourceReferences: { available: true, reason: null, family, position: [doc(D2, 'ZP12-044-02', 'Tyre arrangement')] } },
  [U]: { currentInstallations: [{ id: `${E}-iu`, itemDescription: 'Tyre set A', quantity: 8, uom: 'ea', manufacturer: null, modelOrPartNumber: null, serialNumber: 'SER-U' }], parameters: [], sourceReferences: { available: true, reason: null, family, position: [] } },
};
const inGroup = [P1, P2, U];
function workbookRoutes(type: string, scene = true) {
  const base = routes(type, scene);
  return vi.fn(async (path: string) => {
    if (path.endsWith('/hierarchy')) return workbookTree;
    if (!path.includes('/current-state/')) return base(path);
    const params = new URLSearchParams(path.split('?')[1] ?? '');
    const scope = params.get('scope') ?? 'equipment', targetId = params.get('targetId');
    const tab = path.split('/current-state/')[1]!.split('?')[0];
    if (scope !== 'group' && !(tab === 'technical' && scope === 'part')) return base(path);
    currentCalls.push(path);
    if (scope === 'part') return { equipmentId: E, scope, targetId, tab, componentPositions: null, attributes: null, ...partRecords[targetId!] };
    if (tab === 'technical') return { equipmentId: E, scope, targetId, tab, attributes: null, currentInstallations: null,
      componentPositions: inGroup.map((id, i) => ({ id, name: groups[0]!.groups[0]!.items[i]!.name, semanticKey: groups[0]!.groups[0]!.items[i]!.key, workbookRow: 11 + i })),
      parameters: [{ code: 'gantry-speed', label: 'Gantry travel speed', value: 45, unit: 'm/min', condition: null, verification: 'drawing', sourceNote: null, observations: [] }],
      sourceReferences: { available: true, reason: null, family, position: [] } };
    const rows = inGroup.map((id) => ({ position: { ...tree.mains[1]!.subs[0]!.positions.find((p) => p.id === id)!, mainCode: '04', subCode: '044' }, flag: flags[id], condition: 'original', nextPredictedReplacement: '2027-01-01' }));
    return { equipmentId: E, scope, targetId, tab, rows, jobs: [] };
  });
}
const components = () => [...card().querySelectorAll<HTMLElement>('.component-line')].map((li) => li.dataset.componentId);
const component = (id: string) => card().querySelector<HTMLElement>(`.component-line[data-component-id="${id}"]`)!;
const toggle = (id: string) => component(id).querySelector<HTMLButtonElement>('button.sp-line')!;
const partTechnicalReads = () => currentCalls.filter((p) => /scope=part/.test(p));

describe('U2-C14 a Component positions line keeps the card list', () => {
  it('frames its part, keeps the group list, tab, search and DOM, and opens the part technical record in place; Back follows', async () => {
    const router = mount(`/eq/equipment/${E}?grp=g-tyres&panel=technical`, workbookRoutes('QC'));
    await ready();
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    expect(within(card()).getByText('Gantry travel speed')).toBeTruthy(); // the group's own specifications
    fireEvent.change(within(card()).getByRole('searchbox', { name: 'Search technical data' }), { target: { value: 'front' } });
    await waitFor(() => expect(components()).toEqual([P1, P2]));
    const list = card().querySelector('.technical-components');

    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K2]));
    expect(search(router)).toEqual({ part: P2, focus: 'part', card: 'group:g-tyres', panel: 'technical' });
    expect(components()).toEqual([P1, P2]); // the list does not narrow
    expect(card().querySelector('.technical-components')).toBe(list); // same element: nothing remounts, so the scroll position stays
    expect((within(card()).getByRole('searchbox', { name: 'Search technical data' }) as HTMLInputElement).value).toBe('front');
    expect(card().dataset.cardScope).toBe('group');
    expect(card().querySelector('.scope-context h2')!.textContent).toBe('Tyres (workbook)');
    expect(screen.getByRole('tab', { name: 'Technical data' }).getAttribute('aria-selected')).toBe('true');
    expect(toggle(P2).getAttribute('aria-expanded')).toBe('true');
    expect(toggle(P2).getAttribute('aria-current')).toBe('true');
    expect(component(P2).classList.contains('is-selected')).toBe(true);
    expect(within(screen.getByRole('navigation', { name: 'Selection breadcrumb' })).getByText('Right front outer tyre')).toBeTruthy();
    // The part's own technical data in the opened line: installed item, specifications and its drawings with their actions (folded
    // disclosures with their counts, opened in place), exact history.
    const detail = within(component(P2).querySelector<HTMLElement>('.component-detail')!);
    await detail.findByText(/Tyre 18.00-25 40PR · 1 ea · Bridgestone · VSDL E4 · SER-P2/);
    const fold = (kind: string) => component(P2).querySelector<HTMLDetailsElement>(`details[data-fold="${kind}"]`)!;
    expect(fold('specifications').open).toBe(false);
    expect(fold('specifications').querySelector('summary')!.textContent).toBe('Specifications1 item');
    expect(fold('documents').querySelector('summary')!.textContent).toBe('Source documents1 document');
    fold('specifications').open = true; fold('documents').open = true;
    expect(detail.getByText('Tyre pressure')).toBeTruthy();
    // U2-C78: the documents are stacked items (title, one info line, file name, actions), not a table.
    const docs = detail.getByRole('list', { name: 'Source references of Right front outer tyre' });
    const item = within(within(docs).getByRole('listitem'));
    expect(item.getByText('Tyre arrangement').tagName).toBe('STRONG');
    expect(item.getByText('drawing · ZP12-044-02 · pages cited 3')).toBeTruthy();
    expect(item.getByText('ZP12-044-02.pdf')).toBeTruthy();
    expect(fold('documents').querySelector('table')).toBeNull();
    expect(detail.getByRole('link', { name: 'View' }).getAttribute('href')).toContain(`/eq/files/${D2}`);
    expect(detail.getByRole('link', { name: 'Download' })).toBeTruthy();
    expect(detail.getByRole('link', { name: 'Open in Jobs' }).getAttribute('href')).toBe(`/eq/jobs/special?equipment=${E}&scope=part&target=${P2}`);
    expect(partTechnicalReads()).toEqual([`/equipment/${E}/current-state/technical?scope=part&targetId=${P2}`]); // only the line's record
    // Clearing the search shows the whole group list again with the line still open, and the group's own record below it.
    fireEvent.change(within(card()).getByRole('searchbox', { name: 'Search technical data' }), { target: { value: '' } });
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    expect(toggle(P2).getAttribute('aria-expanded')).toBe('true');
    expect(within(card()).getByText('Gantry travel speed')).toBeTruthy();

    fireEvent.click(line(/Left front outer tyre/));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K1]));
    expect(search(router)).toEqual({ part: P1, focus: 'part', card: 'group:g-tyres', panel: 'technical' });
    expect(components()).toEqual([P1, P2, U]);
    expect(toggle(P1).getAttribute('aria-expanded')).toBe('true');
    expect(toggle(P1).getAttribute('aria-current')).toBe('true');
    expect(toggle(P2).getAttribute('aria-expanded')).toBe('false'); // one open line at a time
    expect(toggle(P2).getAttribute('aria-current')).toBeNull();
    await within(component(P1)).findByText('Installed item unknown');

    act(() => { void router.navigate(-1); });
    await waitFor(() => expect(search(router).part).toBe(P2));
    await waitFor(() => expect(toggle(P2).getAttribute('aria-expanded')).toBe('true'));
    expect(toggle(P2).getAttribute('aria-current')).toBe('true');
    expect(card().querySelector('.technical-components')).toBe(list);
    await within(component(P2)).findByText(/SER-P2/);
    fireEvent.click(toggle(P2)); // the selected line folds in place; the 3D selection stays
    expect(toggle(P2).getAttribute('aria-expanded')).toBe('false');
    expect(toggle(P2).getAttribute('aria-current')).toBe('true');
    expect(search(router).part).toBe(P2);
  });

  it('a No visual part is records only (no camera move); without WebGL or a 3D view a line only opens with the record and the URL stays', async () => {
    const router = mount(`/eq/equipment/${E}?grp=g-tyres&panel=technical`, workbookRoutes('QC'));
    await ready();
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    const fits = recorded.fit.length;
    fireEvent.click(line(/Records-only tyre set/));
    await waitFor(() => expect(search(router)).toEqual({ part: U, focus: 'part', card: 'group:g-tyres', panel: 'technical' }));
    await waitFor(() => expect(recorded.cancels).toBeGreaterThan(0));
    expect(recorded.fit.length).toBe(fits); // nothing to frame: the camera stays
    expect(screen.getByText(/no visual binding in this model/)).toBeTruthy();
    expect(components()).toEqual([P1, P2, U]);
    expect(toggle(U).getAttribute('aria-expanded')).toBe('true');
    await within(component(U)).findByText(/SER-U/);
    cleanup();

    recorded.webgl = false;
    const noGl = mount(`/eq/equipment/${E}?grp=g-tyres&panel=technical`, workbookRoutes('QC'));
    await screen.findByText(/WebGL is unavailable/);
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    fireEvent.click(line(/Right front outer tyre/));
    expect(toggle(P2).getAttribute('aria-expanded')).toBe('true');
    expect(toggle(P2).getAttribute('aria-current')).toBeNull();
    await within(component(P2)).findByText(/SER-P2/);
    expect(noGl.state.location.search).toBe('?grp=g-tyres&panel=technical');
    cleanup();

    recorded.webgl = true;
    const get = workbookRoutes('QC', false);
    const noScene = mount(`/eq/equipment/${E}?grp=g-tyres&panel=technical`, get);
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    fireEvent.click(line(/Left front outer tyre/));
    expect(toggle(P1).getAttribute('aria-expanded')).toBe('true');
    await within(component(P1)).findByText('Installed item unknown');
    expect(noScene.state.location.search).toBe('?grp=g-tyres&panel=technical');
    expect(get.mock.calls.some(([path]) => path.endsWith('/scene'))).toBe(false);
  });

  it('the tree still narrows, Reset returns the card to the whole equipment, a saved link reopens the line, Management gets no Jobs link', async () => {
    const router = mount(`/eq/equipment/${E}?grp=g-tyres&panel=technical`, workbookRoutes('QC'));
    await ready();
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(search(router).card).toBe('group:g-tyres'));
    // Reset after a Component positions click: no selection, the whole-equipment Technical card (no group list), no breadcrumb.
    const resets = recorded.resets;
    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    await waitFor(() => expect(search(router)).toEqual({ panel: 'technical' }));
    await waitFor(() => expect(card().dataset.cardScope).toBe('equipment'));
    expect(recorded.resets).toBe(resets + 1);
    expect(card().querySelector('.technical-components')).toBeNull();
    expect(screen.queryByRole('navigation', { name: 'Selection breadcrumb' })).toBeNull();

    // The tree (U1 behaviour, user decision) narrows the card to the part.
    act(() => { void router.navigate(`/eq/equipment/${E}?grp=g-tyres&panel=technical`); });
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(search(router).card).toBe('group:g-tyres'));
    fireEvent.click(screen.getByRole('button', { name: 'Mechanisms' }));
    fireEvent.click(within(screen.getByRole('tree')).getByText('Left front outer tyre'));
    await waitFor(() => expect(search(router)).toEqual({ part: P1 }));
    await waitFor(() => expect(card().dataset.cardScope).toBe('part'));
    cleanup();

    // A saved link keeps the group list and reopens the marked line with its record.
    recorded.fit.length = 0; currentCalls.length = 0;
    mount(`/eq/equipment/${E}?part=${P2}&focus=part&card=group:g-tyres&panel=technical`, workbookRoutes('QC'));
    await ready();
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K2]));
    expect(toggle(P2).getAttribute('aria-expanded')).toBe('true');
    expect(toggle(P2).getAttribute('aria-current')).toBe('true');
    await within(component(P2)).findByText(/SER-P2/);
    cleanup();

    // Management (read-only, no crane-panel Jobs links, D-357): the record shows without the Jobs history link.
    mount(`/eq/equipment/${E}?grp=g-tyres&panel=technical`, workbookRoutes('QC'), ['eq-maintenance:management']);
    await ready();
    await waitFor(() => expect(components()).toEqual([P1, P2, U]));
    fireEvent.click(line(/Right front outer tyre/));
    await within(component(P2)).findByText(/SER-P2/);
    expect(within(component(P2)).getByRole('link', { name: 'View' })).toBeTruthy();
    expect(within(component(P2)).queryByRole('link', { name: 'Open in Jobs' })).toBeNull();
  });
});

// U2-C74: a part picked from the right card (D-412 keeps the card's list) and then the Technical tab: Technical shows that part's own technical
// data, follows a later selection and Reset, and with no card hold (nothing picked inside the card) the tab behaves as before.
describe('U2-C74 Technical follows the part picked in the right card', () => {
  it('releases the kept list when Technical opens, follows the next selection and Reset', async () => {
    const router = mount(`/eq/equipment/${E}`, workbookRoutes('QC'));
    await ready();
    await waitFor(() => expect(lines()).toEqual([P1, P2, M, U]));
    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(recorded.fit.at(-1)).toEqual([K2]));
    expect(search(router)).toEqual({ part: P2, focus: 'part', card: 'equipment' });

    fireEvent.click(screen.getByRole('tab', { name: 'Technical data' }));
    expect(search(router)).toEqual({ part: P2, focus: 'part', panel: 'technical' }); // the card hold is released
    await waitFor(() => expect(card().dataset.cardTargetId).toBe(P2));
    expect(card().dataset.cardScope).toBe('part');
    expect(card().dataset.cardHeld).toBeUndefined();
    expect(card().querySelector('.scope-context h2')!.textContent).toBe('Right front outer tyre');
    await waitFor(() => expect(card().textContent).toContain('SER-P2')); // the selected part's installed item
    expect(card().textContent).toContain('Tyre arrangement'); // and its own drawing
    expect(partTechnicalReads().at(-1)).toContain(`scope=part&targetId=${encodeURIComponent(P2)}`);

    // A new selection keeps Technical in step.
    await act(async () => { await router.navigate(`/eq/equipment/${E}?part=${P1}&panel=technical`); });
    await waitFor(() => expect(card().dataset.cardTargetId).toBe(P1));
    await waitFor(() => expect(card().textContent).toContain('Tyre pressure'));
    expect(card().textContent).not.toContain('SER-P2');

    // Reset clears the selection: Technical returns to the whole equipment.
    fireEvent.click(screen.getByRole('button', { name: /^Reset/ }));
    await waitFor(() => expect(card().dataset.cardScope).toBe('equipment'));
    expect(search(router)).toEqual({ panel: 'technical' });
  });

  it('keeps the earlier behaviour without a card hold and for other tabs', async () => {
    const router = mount(`/eq/equipment/${E}`, workbookRoutes('QC'));
    await ready();
    fireEvent.click(screen.getByRole('tab', { name: 'Technical data' }));
    expect(search(router)).toEqual({ panel: 'technical' });
    await waitFor(() => expect(card().dataset.cardScope).toBe('equipment'));

    await act(async () => { await router.navigate(`/eq/equipment/${E}`); });
    await waitFor(() => expect(lines()).toEqual([P1, P2, M, U]));
    fireEvent.click(line(/Right front outer tyre/));
    await waitFor(() => expect(search(router).card).toBe('equipment'));
    fireEvent.click(screen.getByRole('tab', { name: 'Special/Projects' }));
    expect(search(router)).toEqual({ part: P2, focus: 'part', card: 'equipment', panel: 'special' }); // Projects/Special keeps the list (D-412)
    expect(card().dataset.cardScope).toBe('equipment');
  });
});
