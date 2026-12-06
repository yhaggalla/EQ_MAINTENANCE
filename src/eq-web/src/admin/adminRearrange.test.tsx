// Admin rearrangement Stage B (D-555..D-558, U2-C70): the regrouped Admin menu and its Advanced sub-group, the equipment-row links to
// Main-part positions and Model bindings, the Models and specifications switcher, the Audit history states, the Access matrix change
// history error state, and the redirects / old addresses that must keep working.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';

const ADMIN = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'eq.work.admin', 'fac.dashboard.view', 'fac.jobs.view', 'fac.work', 'export.excel', 'admin.access'];
const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'export.excel'];

function session(roles: string[], features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: '11111111-1111-4111-8111-111111111111', userName: 'u', displayName: 'Test User', email: null }, roles: roles as Session['roles'],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: features.includes('admin.access'), noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-12-05', serverTimeUtc: '2026-12-05T00:00:00.000Z',
  } as Session;
}

type Handler = unknown | ((path: string) => unknown | Promise<unknown>);
function stub(routes: Record<string, Handler>, command = vi.fn(async () => ({}))): AdminClient & { get: ReturnType<typeof vi.fn> } {
  return {
    get: vi.fn(async (path: string) => {
      const key = Object.keys(routes).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      const v = routes[key];
      return typeof v === 'function' ? (v as (p: string) => unknown)(path) : v;
    }),
    command: command as unknown as AdminClient['command'],
  } as AdminClient & { get: ReturnType<typeof vi.fn> };
}
function mount(path: string, admin: AdminClient, s: Session = session(['eq-maintenance:admin'], ADMIN)) {
  const ds: EqDataSource = { getSession: async () => s, admin };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  const client = createEqQueryClient();
  client.setDefaultOptions({ queries: { retry: false, refetchOnWindowFocus: false } }); // a failed read shows its error at once
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { router, client };
}
beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); window.localStorage.clear(); });

const T_QC = { id: 't-qc', code: 'QC', name: 'Quay crane (QC)' };
const T_RTG = { id: 't-rtg', code: 'RTG', name: 'Rubber tyred gantry (RTG)' };
const MODEL_QC = { id: 'm-qc', code: 'CICT-J526A-STS', name: 'J526A', status: 'active', templateRevision: 1, type: T_QC, counts: { draftTemplates: 0, confirmedTemplates: 3, deactivatedTemplates: 0, applicableSubs: 5, associatedEquipment: 2 }, sceneVersions: [] };
const MODEL_RTG = { id: 'm-rtg', code: 'CICT-ZP12-1874-RTG-PROVISIONAL', name: 'ZP12', status: 'active', templateRevision: 1, type: T_RTG, counts: { draftTemplates: 0, confirmedTemplates: 1, deactivatedTemplates: 0, applicableSubs: 2, associatedEquipment: 1 }, sceneVersions: [] };
const row = (id: string, code: string, verified: boolean, lifecycle = 'active') => ({
  id, code, name: null, type: T_QC, model: verified ? { id: 'm-qc', code: MODEL_QC.code, name: 'J526A', status: 'active' } : null, modelAssociation: verified ? 'verified' : 'unassigned', modelAssociationNote: null,
  lifecycle, retiredReason: null, serialNumber: null, manufacturer: null, commissionedOn: null, status: { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: null, reason: null, changedBy: null, source: 'manual' },
  positions: { draft: 0, active: 4, deactivated: 0 }, dataOrigin: 'registered', lastActivityUtc: '2026-11-20T00:00:00Z', version: `v-${code}`, openJobs: 0,
});
const equipmentRoutes = (): Record<string, Handler> => ({
  '/admin/equipment/e1/structure': { equipmentId: 'e1', code: 'QC01', templateRevision: 1, modelAssociation: 'verified', mains: [] },
  '/admin/equipment/e1/scene-binding': [],
  '/admin/equipment': { items: [row('e1', 'QC01', true), row('e2', 'QC20', false), row('e3', 'QC02', true)], total: 3 },
  '/admin/spare-part-types': [], '/equipment-types': [T_QC], '/equipment-models': [MODEL_QC, MODEL_RTG],
});
const nav = async () => screen.findByRole('navigation', { name: 'Admin sections' });
const linkTexts = (n: HTMLElement) => [...n.querySelectorAll('a')].map((a) => a.textContent);
const current = (n: HTMLElement) => [...n.querySelectorAll('a[aria-current="page"]')].map((a) => a.textContent);

// ------------------------------------------------------------------ menu
describe('Admin menu (Stage B)', () => {
  it('has the three renamed groups and the target entries; positions, bindings and Specifications are not menu entries', async () => {
    mount('/admin/eq/equipment', stub(equipmentRoutes()));
    const n = await nav();
    expect([...n.querySelectorAll('h2')].map((h) => h.textContent)).toEqual(['EQ setup', 'FAC setup', 'People & access']);
    expect(linkTexts(n)).toEqual(['Equipment', 'Component hierarchy', 'Models and specifications', 'Spare parts', 'Mechanism catalogue', 'Manage FAC jobs', 'Lists and settings', 'Advanced import and history', 'Org chart', 'Access matrix', 'Audit history']);
    for (const gone of ['Main-part positions', 'Model bindings', 'Specifications', 'Models and applicability', 'Master job list', 'Import preview']) expect(within(n).queryByRole('link', { name: gone, hidden: true })).toBeNull();
    expect(current(n)).toEqual(['Equipment']);
  });

  it('every entry opens its page and is highlighted', async () => {
    const admin = stub({
      ...equipmentRoutes(),
      '/catalog/mechanisms': { counts: { referenceMain: 1, referenceSub: 1, referenceActiveSub: 1, reserved: 0, adminMain: 0, adminSub: 0 }, unassignedMainCodes: [], mains: [], subs: [] },
      '/admin/catalog/import-report': { available: false },
      '/admin/equipment-types/': { groups: [], legacySubCodes: [] },
      '/admin/settings/eq': { version: 'v', sparePartDueSoonDays: 30, fleetRefreshSeconds: 60, stored: true },
      '/admin/fac/settings': { version: 'v1', dueSoonDays: 7, dashboardRefreshSeconds: 60, dashboardScrollPixelsPerSecond: 20 },
      '/admin/fac/frequencies': { disciplines: [], types: [], frequencies: [] },
      '/admin/fac/import/batches': { locked: false, items: [] },
      '/admin/access/changes': { items: [] }, '/admin/access': { version: 'v', roles: [], features: [], cells: [] },
      '/admin/access/hierarchy': { department: 'Engineering', sections: ['EQ', 'FAC'], items: [] },
      '/admin/audit': { items: [] },
    });
    const { router } = mount('/admin/eq/equipment', admin);
    const n = await nav();
    const cases: Array<[string, string, string]> = [
      ['Component hierarchy', '/admin/eq/component-hierarchy', 'Component hierarchy'], ['Models and specifications', '/admin/eq/models', 'Models and specifications'],
      ['Spare parts', '/admin/eq/spare-parts', 'Spare parts and EQ settings'], ['Mechanism catalogue', '/admin/eq/catalogue', 'Mechanism catalogue'],
      ['Manage FAC jobs', '/admin/fac/master-list', 'Manage FAC jobs'], ['Lists and settings', '/admin/fac/settings', 'FAC lists and settings'],
      ['Advanced import and history', '/admin/fac/import', 'Advanced import and history'], ['Org chart', '/admin/access/org-chart', 'Org chart'], ['Access matrix', '/admin/access', 'Access'], ['Audit history', '/admin/eq/audit', 'Audit history'],
    ];
    for (const [label, path, heading] of cases) {
      fireEvent.click(within(n).getByRole('link', { name: label, hidden: true }));
      await waitFor(() => expect(router.state.location.pathname).toBe(path));
      await screen.findByRole('heading', { level: 1, name: heading });
      expect(current(n)).toEqual([label]);
    }
  });

  it('keeps Equipment highlighted on the positions and bindings pages opened from an equipment row', async () => {
    const { router } = mount('/admin/eq/positions?equipment=e1', stub(equipmentRoutes()));
    const n = await nav();
    await screen.findByRole('heading', { level: 1, name: 'Main-part positions' });
    expect(current(n)).toEqual(['Equipment']);
    await router.navigate('/admin/eq/scene-bindings?equipment=e1');
    await screen.findByRole('heading', { level: 1, name: 'Model bindings' });
    expect(current(n)).toEqual(['Equipment']);
  });
});

describe('Advanced sub-group', () => {
  const advToggle = async () => screen.findByRole('button', { name: 'Advanced' });
  const mechList = () => document.querySelector('.subnav-adv-list') as HTMLElement;

  it('is closed by default and its Mechanism catalogue entry is hidden', async () => {
    mount('/admin/eq/equipment', stub(equipmentRoutes()));
    const toggle = await advToggle();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(mechList().hasAttribute('hidden')).toBe(true);
    expect(screen.queryByRole('link', { name: 'Mechanism catalogue' })).toBeNull();
  });

  it('opens on click and remembers it per browser (local storage)', async () => {
    mount('/admin/eq/equipment', stub(equipmentRoutes()));
    fireEvent.click(await advToggle());
    expect((await advToggle()).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'Mechanism catalogue' })).toBeTruthy();
    expect(window.localStorage.getItem('eq-admin-advanced-open')).toBe('1');
    cleanup();
    mount('/admin/eq/equipment', stub(equipmentRoutes())); // a new visit
    expect((await advToggle()).getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(await advToggle());
    expect(window.localStorage.getItem('eq-admin-advanced-open')).toBe('0');
    expect(screen.queryByRole('link', { name: 'Mechanism catalogue' })).toBeNull();
  });

  it('opens by itself when its page is the current one, without storing that', async () => {
    mount('/admin/eq/catalogue', stub({ ...equipmentRoutes(), '/catalog/mechanisms': { counts: { referenceMain: 1, referenceSub: 1, referenceActiveSub: 1, reserved: 0, adminMain: 0, adminSub: 0 }, unassignedMainCodes: [], mains: [], subs: [] }, '/admin/catalog/import-report': { available: false } }));
    expect((await advToggle()).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'Mechanism catalogue' }).getAttribute('aria-current')).toBe('page');
    expect(window.localStorage.getItem('eq-admin-advanced-open')).toBeNull();
  });

  it('works without local storage', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
    mount('/admin/eq/equipment', stub(equipmentRoutes()));
    const toggle = await advToggle();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect((await advToggle()).getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByRole('link', { name: 'Mechanism catalogue' })).toBeTruthy();
  });
});

// ------------------------------------------------------------------ equipment row links
describe('Equipment row links to positions and bindings', () => {
  it('shows both links only for equipment with a verified model and opens the page with that equipment selected', async () => {
    const { router } = mount('/admin/eq/equipment', stub(equipmentRoutes()));
    const table = await screen.findByTestId('equipment-table');
    const r1 = table.querySelector('[data-equipment="QC01"]') as HTMLElement, r2 = table.querySelector('[data-equipment="QC20"]') as HTMLElement;
    expect(within(r1).getByRole('link', { name: /Main-part positions/ }).getAttribute('href')).toBe('/admin/eq/positions?equipment=e1');
    expect(within(r1).getByRole('link', { name: /Model bindings/ }).getAttribute('href')).toBe('/admin/eq/scene-bindings?equipment=e1');
    expect(within(r2).queryByRole('link', { name: /Main-part positions|Model bindings/ })).toBeNull();
    const r3 = table.querySelector('[data-equipment="QC02"]') as HTMLElement;
    fireEvent.click(within(r3).getByRole('link', { name: /Main-part positions/ }));
    await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe('/admin/eq/positions?equipment=e3'));
    await screen.findByRole('heading', { level: 1, name: 'Main-part positions' });
    const select = screen.getByRole('combobox', { name: 'Equipment' }) as HTMLSelectElement | HTMLElement;
    expect((select as HTMLSelectElement).value ?? select.textContent).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All equipment' }).getAttribute('href')).toBe('/admin/eq/equipment');
  });

  it('opens Model bindings with the chosen equipment selected', async () => {
    mount('/admin/eq/scene-bindings?equipment=e3', stub(equipmentRoutes()));
    await screen.findByRole('heading', { level: 1, name: 'Model bindings' });
    await waitFor(() => expect(screen.getByRole('heading', { name: '3D model binding' })).toBeTruthy());
    expect(document.body.textContent).toContain('QC02');
  });
});

// ------------------------------------------------------------------ models and specifications
describe('Models and specifications', () => {
  const params = { items: [], note: 'Values from the drawings.', conflicts: 0 };
  const routes = (): Record<string, Handler> => ({
    ...equipmentRoutes(),
    '/equipment-models/m-qc/parameters': params, '/equipment-models/m-rtg/parameters': params,
    '/equipment-models/m-qc': MODEL_QC, '/equipment-models/m-rtg': MODEL_RTG,
  });

  it('the model list page is titled Models and specifications and links each model to its Specifications', async () => {
    mount('/admin/eq/models', stub(routes()));
    await screen.findByRole('heading', { level: 1, name: 'Models and specifications' });
    const table = await screen.findByTestId('models-table');
    expect(within(table).getByRole('link', { name: /Specifications of CICT-J526A-STS/ }).getAttribute('href')).toBe('/admin/eq/models/m-qc/parameters');
    expect(within(table).getByRole('link', { name: /Specifications of CICT-ZP12-1874-RTG-PROVISIONAL/ }).getAttribute('href')).toBe('/admin/eq/models/m-rtg/parameters');
  });

  it('shows a visible QC / RTG switcher with QC (J526A) as the default of the Specifications address, the word Specifications, and the right menu entry', async () => {
    const { router } = mount('/admin/eq/parameters', stub(routes()));
    await screen.findByRole('heading', { name: /Specifications \(source parameters\)/ });
    expect(router.state.location.pathname).toBe('/admin/eq/models/m-qc/parameters');
    const group = screen.getByRole('group', { name: 'Model for Specifications' });
    const items = within(group).getAllByRole('link');
    expect(items.map((a) => a.textContent)).toEqual(['QC CICT-J526A-STS', 'RTG CICT-ZP12-1874-RTG-PROVISIONAL']);
    expect(items.map((a) => a.getAttribute('aria-current'))).toEqual(['true', null]);
    expect(screen.getByRole('link', { name: 'Specifications' }).getAttribute('aria-current')).toBe('page'); // the tab
    expect(current(await nav())).toEqual(['Models and specifications']);
    fireEvent.click(items[1]!);
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/eq/models/m-rtg/parameters'));
    await waitFor(() => expect(within(screen.getByRole('group', { name: 'Model for Specifications' })).getAllByRole('link').map((a) => a.getAttribute('aria-current'))).toEqual([null, 'true']));
    expect(await screen.findByText(/Rubber tyred gantry \(RTG\) model/)).toBeTruthy();
  });

  it('the old Specifications address honours ?model=<id>', async () => {
    const { router } = mount('/admin/eq/parameters?model=m-rtg', stub(routes()));
    await screen.findByRole('heading', { name: /Specifications \(source parameters\)/ });
    expect(router.state.location.pathname).toBe('/admin/eq/models/m-rtg/parameters');
  });

  it('the model tabs are a styled tab strip (not the Admin menu class) with Specifications as the third tab', async () => {
    mount('/admin/eq/models/m-qc/templates', stub({ ...routes(), '/admin/equipment-models/m-qc/position-templates': { items: [], revision: 1 } }));
    const tabs = await screen.findByRole('navigation', { name: 'Model sections' });
    expect(tabs.classList.contains('subtabs')).toBe(true);
    expect(tabs.classList.contains('admin-subnav')).toBe(false);
    expect([...tabs.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Position templates', 'Applicability', 'Specifications']);
  });
});

// ------------------------------------------------------------------ audit history
const audit = (id: number, action = 'access.update') => ({ id, occurredUtc: '2026-12-04T05:00:00Z', action, entityType: 'AccessMatrix', entityId: 'x', equipmentId: null, actor: { id: 'u', displayName: 'Admin User' }, reason: `reason ${id}`, before: null, after: '{"on":true}' });

describe('Audit history', () => {
  it('shows a named loading state, then the entries', async () => {
    let release: (v: unknown) => void = () => {};
    const gate = new Promise((r) => { release = r; });
    mount('/admin/eq/audit', stub({ '/admin/audit': () => gate }));
    expect(await screen.findByText('Loading audit history')).toBeTruthy();
    release({ items: [audit(2), audit(1)], nextCursor: null });
    await screen.findByTestId('audit-table');
    expect(screen.getAllByRole('row').length).toBe(3);
    expect(screen.getAllByText('Access: update')).toHaveLength(2); // UI-16 (D-586): the action reads as words, the code is the tooltip
    expect(screen.getByRole('heading', { level: 1, name: 'Audit history' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
    expect(screen.getByText(/this is the end of the history/)).toBeTruthy();
    expect(current(await nav())).toEqual(['Audit history']);
  });

  it('shows an empty state, with a Clear filter button when a filter is active', async () => {
    const { router } = mount('/admin/eq/audit', stub({ '/admin/audit': { items: [], nextCursor: null } }));
    expect((await screen.findByTestId('audit-empty')).textContent).toContain('No audit entries have been recorded yet.');
    await router.navigate('/admin/eq/audit?action=zzz');
    await waitFor(() => expect(screen.getByTestId('audit-empty').textContent).toContain('No audit entries start with zzz.'));
    fireEvent.click(within(screen.getByTestId('audit-empty')).getByRole('button', { name: 'Clear filter' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });

  it('shows an error with the server message and a Try again that reloads', async () => {
    let fail = true;
    const admin = stub({ '/admin/audit': () => { if (fail) throw new ApiError(500, 'server_error', 'The audit log could not be read.'); return { items: [audit(1)], nextCursor: null }; } });
    mount('/admin/eq/audit', admin);
    expect((await screen.findByRole('alert')).textContent).toContain('The audit log could not be read.');
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByTestId('audit-table');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Load more follows the server nextCursor and appends the next page', async () => {
    const admin = stub({ '/admin/audit': (path: string) => path.includes('cursor=40') ? { items: [audit(39), audit(38)], nextCursor: null } : { items: [audit(41), audit(40)], nextCursor: '40' } });
    mount('/admin/eq/audit', admin);
    await screen.findByTestId('audit-table');
    expect(screen.getAllByRole('row').length).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    await waitFor(() => expect(screen.getAllByRole('row').length).toBe(5));
    expect(admin.get.mock.calls.map((c) => c[0] as string)).toEqual(['/admin/audit?limit=100', '/admin/audit?limit=100&cursor=40']);
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('a failed Load more keeps the loaded entries and offers Try again', async () => {
    let fail = true;
    const admin = stub({ '/admin/audit': (path: string) => path.includes('cursor=') ? (fail ? (() => { throw new ApiError(500, 'server_error', 'More entries failed.'); })() : { items: [audit(1)], nextCursor: null }) : { items: [audit(2)], nextCursor: '2' } });
    mount('/admin/eq/audit', admin);
    await screen.findByTestId('audit-table');
    fireEvent.click(screen.getByRole('button', { name: 'Load more' }));
    const box = await screen.findByTestId('audit-more-error');
    expect(box.textContent).toContain('More entries failed.');
    expect(screen.getAllByRole('row').length).toBe(2); // header and the first page
    fail = false;
    fireEvent.click(within(box).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getAllByRole('row').length).toBe(3));
  });

  it('keeps the action filter in the address and reads it back from the address', async () => {
    const admin = stub({ '/admin/audit': (path: string) => ({ items: [audit(7, path.includes('action=approval') ? 'approval.decide' : 'access.update')], nextCursor: null }) });
    const { router } = mount('/admin/eq/audit?action=approval', admin);
    await screen.findByTestId('audit-table');
    expect((screen.getByLabelText(/^Action code starts with/) as HTMLInputElement).value).toBe('approval');
    expect(admin.get).toHaveBeenCalledWith('/admin/audit?limit=100&action=approval', expect.anything());
    fireEvent.change(screen.getByLabelText(/^Action code starts with/), { target: { value: 'access' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply filter' }));
    await waitFor(() => expect(router.state.location.search).toBe('?action=access'));
    await waitFor(() => expect(admin.get).toHaveBeenCalledWith('/admin/audit?limit=100&action=access', expect.anything()));
    await router.navigate('/admin/eq/audit?action=approval');
    await waitFor(() => expect((screen.getByLabelText(/^Action code starts with/) as HTMLInputElement).value).toBe('approval'));
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
  });
});

// ------------------------------------------------------------------ access matrix change history
describe('Access matrix change history', () => {
  const matrix = { version: 'v', roles: [], features: [], cells: [] };
  const hierarchy = { department: 'Engineering', sections: ['EQ', 'FAC'], items: [] };

  it('shows a real error with Try again when the read fails, not "No changes recorded"', async () => {
    let fail = true;
    mount('/admin/access', stub({ '/admin/access/hierarchy': hierarchy, '/admin/access/changes': () => { if (fail) throw new ApiError(500, 'server_error', 'The history could not be read.'); return { items: [] }; }, '/admin/access': matrix }));
    const box = await screen.findByTestId('access-changes-error');
    expect(box.textContent).toContain('The history could not be read.');
    expect(screen.queryByText(/No changes recorded/)).toBeNull();
    fail = false;
    fireEvent.click(within(box).getByRole('button', { name: 'Try again' }));
    await screen.findByText(/No changes recorded; the compiled defaults apply\./);
    expect(screen.queryByTestId('access-changes-error')).toBeNull();
  });

  it('shows a loading label while the history loads', async () => {
    const gate = new Promise(() => {});
    mount('/admin/access', stub({ '/admin/access/hierarchy': hierarchy, '/admin/access/changes': () => gate, '/admin/access': matrix }));
    await screen.findByText('Loading change history');
    expect(screen.queryByText(/No changes recorded/)).toBeNull();
  });
});

// ------------------------------------------------------------------ labels on pages that hold a second function
describe('Visible labels (decision 7)', () => {
  it('Component hierarchy names the QC / RTG workbook import', async () => {
    mount('/admin/eq/component-hierarchy', stub({ ...equipmentRoutes(), '/admin/equipment-types/': { groups: [], legacySubCodes: [] } }));
    expect((await screen.findByTestId('workbook-import-label')).textContent).toBe('QC part workbook import:');
    expect(document.body.textContent).toContain('The QC and RTG part workbook import is on this page');
  });

  it('Spare parts names the EQ settings form', async () => {
    mount('/admin/eq/spare-parts', stub({ '/admin/spare-part-types': [], '/admin/settings/eq': { version: 'v', sparePartDueSoonDays: 30, fleetRefreshSeconds: 60, stored: true } }));
    await screen.findByRole('heading', { level: 2, name: 'EQ settings' });
    expect(document.body.textContent).toContain('the EQ settings form (spare-part due-soon window and Fleet refresh)');
  });
});

// ------------------------------------------------------------------ redirects and old addresses
describe('Redirects and old addresses keep working', () => {
  const base = (): Record<string, Handler> => ({
    ...equipmentRoutes(),
    '/catalog/mechanisms': { counts: { referenceMain: 1, referenceSub: 1, referenceActiveSub: 1, reserved: 0, adminMain: 0, adminSub: 0 }, unassignedMainCodes: [], mains: [], subs: [] },
    '/admin/catalog/import-report': { available: false },
    '/admin/fac/settings': { version: 'v1', dueSoonDays: 7, dashboardRefreshSeconds: 60, dashboardScrollPixelsPerSecond: 20 },
    '/admin/fac/frequencies': { disciplines: [], types: [], frequencies: [] },
    '/admin/fac/import/batches': { locked: false, items: [] },
    '/equipment-models/m-qc/parameters': { items: [], note: 'n', conflicts: 0 }, '/equipment-models/m-qc': MODEL_QC,
  });
  const redirects: Array<[string, string]> = [
    ['/admin', '/admin/eq/equipment'],
    ['/admin/eq', '/admin/eq/equipment'],
    ['/admin/eq/bindings?equipment=e1', '/admin/eq/scene-bindings?equipment=e1'], // the equipment selection stays in the address
    ['/admin/eq/catalog', '/admin/eq/catalogue'],
    ['/admin/eq/parameters', '/admin/eq/models/m-qc/parameters'],
    ['/admin/fac', '/admin/fac/master-list'],
    ['/admin/fac/lists', '/admin/fac/settings'],
    ['/admin/eq/cmms', '/admin/eq/equipment'],
    ['/admin/eq/sync', '/admin/eq/equipment'],
    ['/admin/cmms', '/admin/eq/equipment'],
  ];
  for (const [from, to] of redirects) {
    it(`${from} redirects to ${to}`, async () => {
      const { router } = mount(from, stub(base()));
      await nav();
      await waitFor(() => expect(router.state.location.pathname + router.state.location.search).toBe(to));
    });
  }

  const direct: Array<[string, string]> = [
    ['/admin/access', 'Access'], ['/admin/access/org-chart', 'Org chart'], ['/admin/eq/equipment', 'Equipment register'], ['/admin/eq/positions?equipment=e1', 'Main-part positions'],
    ['/admin/eq/scene-bindings?equipment=e1', 'Model bindings'], ['/admin/eq/models', 'Models and specifications'], ['/admin/eq/models/m-qc', 'CICT-J526A-STS'],
    ['/admin/eq/catalogue', 'Mechanism catalogue'], ['/admin/eq/spare-parts', 'Spare parts and EQ settings'], ['/admin/eq/audit?action=access', 'Audit history'],
    ['/admin/fac/master-list', 'Manage FAC jobs'], ['/admin/fac/import', 'Advanced import and history'], ['/admin/fac/settings', 'FAC lists and settings'],
  ];
  for (const [path, heading] of direct) {
    it(`${path} still opens`, async () => {
      const { router } = mount(path, stub({ ...base(), '/admin/audit': { items: [], nextCursor: null }, '/admin/access/changes': { items: [] }, '/admin/access/hierarchy': { department: 'Engineering', sections: ['EQ', 'FAC'], items: [] }, '/admin/access': { version: 'v', roles: [], features: [], cells: [] }, '/admin/settings/eq': { version: 'v', sparePartDueSoonDays: 30, fleetRefreshSeconds: 60, stored: true } }));
      await screen.findByRole('heading', { level: 1, name: new RegExp(heading.replace(/[()]/g, '\\$&')) });
      expect(router.state.location.pathname + router.state.location.search).toBe(path);
    });
  }

  it('an unknown Admin address is Page not found', async () => {
    mount('/admin/eq/nothing', stub(base()));
    await screen.findByRole('heading', { name: 'Page not found' });
  });
});

// ------------------------------------------------------------------ roles
describe('Admin access', () => {
  it('a non-Admin role is denied on a direct link and sees no Admin menu', async () => {
    mount('/admin/eq/audit', stub({ '/admin/audit': { items: [], nextCursor: null } }), session(['eq-maintenance:eq-team'], EQ_TEAM));
    await screen.findByRole('heading', { name: 'This tab is not available for your role' });
    expect(screen.queryByRole('navigation', { name: 'Admin sections' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Audit history' })).toBeNull();
  });
});
