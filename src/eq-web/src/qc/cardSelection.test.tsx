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
import type { Hierarchy } from '../fleet/types';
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
function routes(type: string, scene = true) {
  return vi.fn(async (path: string) => {
    if (path.endsWith('/scene')) return binding;
    if (path.endsWith('/hierarchy')) return tree;
    if (path.includes('/current-state/')) {
      currentCalls.push(path);
      const params = new URLSearchParams(path.split('?')[1] ?? '');
      const scope = params.get('scope') ?? 'equipment', targetId = params.get('targetId');
      const tab = path.split('/current-state/')[1]!.split('?')[0];
      const rows = [M, P1, P2, U].filter((id) => inScope(scope, targetId, id, where[id]!.main, where[id]!.sub)).map((id) => {
        const p = tree.mains.flatMap((m) => m.subs.flatMap((s) => s.positions)).find((x) => x.id === id)!;
        return { position: { ...p, mainCode: id === M ? '01' : '04', subCode: id === M ? '011' : '044' }, flag: flags[id], condition: 'original', nextPredictedReplacement: '2027-01-01' };
      });
      const list = jobs.filter((j) => !j.target ? scope === 'equipment' : inScope(scope, targetId, j.target.partPositionId, j.target.mainInstanceId, j.target.subInstanceId));
      return { equipmentId: E, scope, targetId, tab, rows, jobs: list, parameters: [], sourceReferences: { available: false, family: [], position: [] } };
    }
    if (path.includes('/jobs')) return { items: [], total: 0 };
    return detail(type, scene);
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

describe('U2-C13 a click inside the right card keeps its list', () => {
  it.each(['QC', 'RTG'])('%s: a spare line frames its part, keeps the whole list, search and DOM, and opens and marks the line in place', async (type) => {
    const router = mount(`/eq/equipment/${E}`, routes(type));
    await ready();
    await waitFor(() => expect(lines()).toEqual([P1, P2, M, U])); // overdue, due soon, then register order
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

  it('keeps the spare flag filter, folds the selected line in place and reloads a saved link with the same card', async () => {
    const router = mount(`/eq/equipment/${E}`, routes('QC'));
    await ready();
    fireEvent.click(await within(card()).findByRole('button', { name: '1 overdue' }));
    await waitFor(() => expect(lines()).toEqual([P1]));
    fireEvent.click(line(/Left front outer tyre/));
    await waitFor(() => expect(search(router).part).toBe(P1));
    expect(lines()).toEqual([P1]);
    expect(within(card()).getByRole('button', { name: '1 overdue' }).getAttribute('aria-pressed')).toBe('true');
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
    expect(screen.getByRole('tab', { name: 'Projects/Special' }).getAttribute('aria-selected')).toBe('true');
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
      fireEvent.click(screen.getByRole('tab', { name: 'Spare part status' }));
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
  });
});
