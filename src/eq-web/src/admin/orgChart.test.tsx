// Admin rearrangement Stage C (D-559..D-563, U2-C71): the Org chart page, its menu entry and route, the tree with assigned, vacant and
// not-assigned cases, the unchanged assignment workflow (reason, version check, conflict reload), the loading / empty / error states, the
// Access matrix page without the panel, and a non-Admin denied on the direct link.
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
import { buildOrgChart } from './OrgChartPage';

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
function stub(routes: Record<string, Handler>, command: ReturnType<typeof vi.fn> = vi.fn(async () => ({}))): AdminClient & { get: ReturnType<typeof vi.fn>; command: ReturnType<typeof vi.fn> } {
  return {
    get: vi.fn(async (path: string) => {
      const key = Object.keys(routes).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      const v = routes[key];
      return typeof v === 'function' ? (v as (p: string) => unknown)(path) : v;
    }),
    command,
  } as unknown as AdminClient & { get: ReturnType<typeof vi.fn>; command: ReturnType<typeof vi.fn> };
}
function mount(path: string, admin: AdminClient, s: Session = session(['eq-maintenance:admin'], ADMIN)) {
  const ds: EqDataSource = { getSession: async () => s, admin };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  const client = createEqQueryClient();
  client.setDefaultOptions({ queries: { retry: false, refetchOnWindowFocus: false } });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { router, client };
}
beforeEach(() => { window.localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); window.localStorage.clear(); });

const P = (id: string, name: string, section: 'EQ' | 'FAC' | null, level: 'user' | 'sectionHead' | 'hod', extra: Record<string, unknown> = {}) =>
  ({ profileId: id, displayName: name, userName: name.toLowerCase().replace(/\s+/g, '.'), active: true, section, level, version: 1, ...extra });
const FULL = [
  P('p-hod', 'Hana HOD', 'EQ', 'hod'), P('p-eqh', 'Eric Head', 'EQ', 'sectionHead'),
  P('p-eq1', 'Una EQ', 'EQ', 'user'), P('p-eq2', 'Uma EQ', 'EQ', 'user'),
  P('p-new', 'Nia New', null, 'user'), P('p-off', 'Olly Off', 'FAC', 'user', { active: false }),
];
const hier = (items: unknown[]) => ({ department: 'Engineering', sections: ['EQ', 'FAC'], items });
const nav = async () => screen.findByRole('navigation', { name: 'Admin sections' });
const current = (n: HTMLElement) => [...n.querySelectorAll('a[aria-current="page"]')].map((a) => a.textContent);
const tree = async () => screen.findByTestId('org-tree');

describe('Org chart menu entry and route', () => {
  it('is the first entry under People & access and is highlighted when open (Access matrix is not)', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier(FULL) }));
    const n = await nav();
    await screen.findByRole('heading', { level: 1, name: 'Org chart' });
    const links = [...n.querySelectorAll('a')].map((a) => a.textContent);
    expect(links.slice(-3)).toEqual(['Org chart', 'Access matrix', 'Audit history']);
    expect(current(n)).toEqual(['Org chart']);
  });

  it('opens from the menu and from the link on the Access matrix page', async () => {
    const admin = stub({ '/admin/access/hierarchy': hier(FULL), '/admin/access/changes': { items: [] }, '/admin/access': { version: 'v', roles: [], features: [], cells: [] } });
    const { router } = mount('/admin/access', admin);
    await screen.findByRole('heading', { level: 1, name: 'Access' });
    fireEvent.click(within(document.querySelector('.admin-access-page') as HTMLElement).getByRole('link', { name: 'Org chart' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/access/org-chart'));
    await screen.findByRole('heading', { level: 1, name: 'Org chart' });
    // and back through the menu
    fireEvent.click(within(await nav()).getByRole('link', { name: 'Access matrix' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/access'));
    fireEvent.click(within(await nav()).getByRole('link', { name: 'Org chart' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/access/org-chart'));
  });
});

describe('Org chart tree', () => {
  it('shows Engineering > HOD > EQ and FAC Section Heads > users, with levels, Vacant and No users assigned', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier(FULL) }));
    const t = await tree();
    expect(within(t).getByText('Engineering')).toBeTruthy();
    expect(within(t).getByText('Hana HOD')).toBeTruthy();
    expect(within(t).getByText('Eric Head')).toBeTruthy();
    expect(within(t).getAllByText('HOD')).toHaveLength(2); // the position label and the person's level
    expect(within(t).getByText('Una EQ')).toBeTruthy();
    expect(within(t).getByText('Uma EQ')).toBeTruthy();
    // FAC has no Section Head and no users
    const vacant = within(t).getAllByText('Vacant');
    expect(vacant).toHaveLength(1);
    expect(vacant[0]!.closest('.org-box')!.textContent).toContain('FAC Section Head');
    expect(within(t).getByText('No users assigned')).toBeTruthy();
    expect(within(t).getByText('EQ users (2)')).toBeTruthy();
    expect(within(t).getByText('FAC users (0)')).toBeTruthy();
    // nested list structure for screen readers
    expect(t.querySelectorAll('ul ul').length).toBeGreaterThan(0);
    expect(within(t).getByRole('list', { name: 'EQ users (2)' })).toBeTruthy();
  });

  it('shows the HOD as Vacant when nobody holds it', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier([P('p-eq1', 'Una EQ', 'EQ', 'user')]) }));
    const t = await tree();
    const boxes = [...t.querySelectorAll('.org-vacant')].map((b) => b.textContent);
    expect(boxes.some((b) => b!.includes('HOD') && b!.includes('Vacant'))).toBe(true);
    expect(boxes.filter((b) => b!.includes('Section Head') && b!.includes('Vacant'))).toHaveLength(2);
  });

  it('lists people with no section in Not assigned and inactive profiles apart, so nobody disappears', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier(FULL) }));
    await tree();
    const na = screen.getByTestId('org-not-assigned');
    expect(within(na).getByRole('heading', { name: 'Not assigned' })).toBeTruthy();
    expect(within(na).getByText('Nia New')).toBeTruthy();
    const off = screen.getByTestId('org-inactive');
    expect(within(off).getByText('Olly Off')).toBeTruthy();
    expect(within(off).queryByRole('button', { name: /Edit hierarchy/ })).toBeNull(); // inactive profiles cannot be assigned
    // everyone in the data appears exactly once on the page
    for (const p of FULL) expect(screen.getAllByText(p.displayName as string)).toHaveLength(1);
  });

  it('buildOrgChart puts each profile in exactly one place', () => {
    const items = [...FULL, P('p-odd', 'Odd Head', null, 'sectionHead')] as Parameters<typeof buildOrgChart>[0];
    const c = buildOrgChart(items, '');
    const ids = [...c.hod, ...c.heads.EQ, ...c.heads.FAC, ...c.users.EQ, ...c.users.FAC, ...c.notAssigned, ...c.inactive].map((p) => p.profileId);
    expect(ids.sort()).toEqual(items.map((p) => p.profileId).sort());
    expect(c.notAssigned.map((p) => p.profileId).sort()).toEqual(['p-new', 'p-odd']);
  });

  it('the search narrows users and Not assigned but keeps the leadership boxes', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier(FULL) }));
    await tree();
    fireEvent.change(screen.getByLabelText('Find a profile'), { target: { value: 'nia' } });
    expect(screen.getByText('Nia New')).toBeTruthy();
    expect(screen.queryByText('Una EQ')).toBeNull();
    expect(screen.getByText('Hana HOD')).toBeTruthy();
  });
});

describe('Org chart assignment (workflow unchanged)', () => {
  it('saves with a reason, the version and the same PUT; closes the dialog and reloads the chart', async () => {
    let items = FULL;
    const command = vi.fn(async () => { items = FULL.map((p) => (p.profileId === 'p-new' ? { ...p, section: 'FAC', level: 'sectionHead', version: 2 } : p)); return {}; });
    const admin = stub({ '/admin/access/hierarchy': () => hier(items) }, command);
    mount('/admin/access/org-chart', admin);
    await tree();
    fireEvent.click(screen.getByRole('button', { name: 'Edit hierarchy for Nia New' }));
    const dlg = await screen.findByRole('dialog');
    const save = within(dlg).getByRole('button', { name: 'Save assignment' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true); // section and reason missing
    fireEvent.change(within(dlg).getByLabelText('Section'), { target: { value: 'FAC' } });
    fireEvent.change(within(dlg).getByLabelText('Level'), { target: { value: 'sectionHead' } });
    expect(save.disabled).toBe(true); // still no reason
    fireEvent.change(within(dlg).getByLabelText('Reason'), { target: { value: 'New FAC Section Head' } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => expect(command).toHaveBeenCalledTimes(1));
    expect(command.mock.calls[0]).toEqual(['PUT', '/admin/access/hierarchy/p-new', { section: 'FAC', level: 'sectionHead', version: 1, reason: 'New FAC Section Head' }]);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await screen.findByText('Assignment saved for Nia New.');
    await waitFor(() => expect(within(screen.getByTestId('org-tree')).queryByText('Vacant')).toBeNull()); // FAC now has a head
  });

  it('refuses a missing or blank reason: nothing is sent', async () => {
    const admin = stub({ '/admin/access/hierarchy': hier(FULL) });
    mount('/admin/access/org-chart', admin);
    await tree();
    fireEvent.click(screen.getByRole('button', { name: 'Edit hierarchy for Nia New' }));
    const dlg = await screen.findByRole('dialog');
    fireEvent.change(within(dlg).getByLabelText('Section'), { target: { value: 'EQ' } });
    fireEvent.change(within(dlg).getByLabelText('Reason'), { target: { value: '   ' } });
    expect((within(dlg).getByRole('button', { name: 'Save assignment' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(dlg.querySelector('form')!); // even a forced submit sends nothing
    await new Promise((r) => setTimeout(r, 20));
    expect(admin.command).not.toHaveBeenCalled();
  });

  it('a stale write shows the server conflict message, reloads the data and shows the current assignment', async () => {
    let items = FULL;
    const conflict = new ApiError(409, 'version_conflict', 'This assignment changed. Reload and review.');
    const command = vi.fn()
      .mockImplementationOnce(async () => { items = FULL.map((p) => (p.profileId === 'p-new' ? { ...p, section: 'FAC', level: 'user', version: 5 } : p)); throw conflict; })
      .mockImplementation(async () => ({}));
    const admin = stub({ '/admin/access/hierarchy': () => hier(items) }, command);
    mount('/admin/access/org-chart', admin);
    await tree();
    const getsBefore = admin.get.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Edit hierarchy for Nia New' }));
    const dlg = await screen.findByRole('dialog');
    fireEvent.change(within(dlg).getByLabelText('Section'), { target: { value: 'EQ' } });
    fireEvent.change(within(dlg).getByLabelText('Reason'), { target: { value: 'Place Nia' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save assignment' }));
    await within(dlg).findByText('This assignment changed. Reload and review.');
    await waitFor(() => expect(admin.get.mock.calls.length).toBeGreaterThan(getsBefore)); // reloaded
    await waitFor(() => expect((within(dlg).getByLabelText('Section') as HTMLSelectElement).value).toBe('FAC')); // the form shows what is stored now
    // a second save uses the fresh version
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save assignment' }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
    expect(command.mock.calls[1]![2]).toMatchObject({ version: 5, section: 'FAC' });
  });

  it('shows another refusal (taken slot) in the dialog and keeps it open', async () => {
    const command = vi.fn(async () => { throw new ApiError(409, 'hierarchy_slot_taken', 'An active profile already holds this leadership assignment.'); });
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier(FULL) }, command));
    await tree();
    fireEvent.click(screen.getByRole('button', { name: 'Edit hierarchy for Una EQ' }));
    const dlg = await screen.findByRole('dialog');
    fireEvent.change(within(dlg).getByLabelText('Level'), { target: { value: 'sectionHead' } });
    fireEvent.change(within(dlg).getByLabelText('Reason'), { target: { value: 'Try' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Save assignment' }));
    await within(dlg).findByText('An active profile already holds this leadership assignment.');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
});

describe('Org chart states', () => {
  it('shows a named loading state', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': () => new Promise(() => {}) }));
    await screen.findByText('Loading the org chart');
    expect(screen.queryByTestId('org-tree')).toBeNull();
  });

  it('shows an empty state when there are no profiles', async () => {
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': hier([]) }));
    const box = await screen.findByTestId('org-empty');
    expect(box.textContent).toContain('No user profiles exist yet');
    expect(screen.queryByTestId('org-tree')).toBeNull();
  });

  it('shows the error with Try again and recovers', async () => {
    let fail = true;
    mount('/admin/access/org-chart', stub({ '/admin/access/hierarchy': () => { if (fail) throw new ApiError(500, 'server_error', 'The hierarchy could not be read.'); return hier(FULL); } }));
    await screen.findByText('The hierarchy could not be read.');
    expect(screen.queryByTestId('org-tree')).toBeNull();
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await tree();
    expect(screen.queryByText('The hierarchy could not be read.')).toBeNull();
  });
});

describe('Access matrix page', () => {
  it('links to the Org chart and no longer holds the hierarchy panel', async () => {
    const admin = stub({ '/admin/access/hierarchy': hier(FULL), '/admin/access/changes': { items: [] }, '/admin/access': { version: 'v', roles: [], features: [], cells: [] } });
    mount('/admin/access', admin);
    await screen.findByRole('heading', { level: 1, name: 'Access' });
    const page = document.querySelector('.admin-access-page') as HTMLElement;
    const link = within(page).getByRole('link', { name: 'Org chart' });
    expect(link.getAttribute('href')).toContain('/admin/access/org-chart');
    expect(screen.queryByLabelText('Find a profile')).toBeNull();
    expect(screen.queryByText('Engineering hierarchy')).toBeNull();
    expect(screen.queryByRole('button', { name: /Edit hierarchy/ })).toBeNull();
    expect(admin.get.mock.calls.some(([p]) => String(p).startsWith('/admin/access/hierarchy'))).toBe(false);
  });
});

describe('Org chart access', () => {
  for (const [label, roles, features] of [['EQ Team', ['eq-maintenance:eq-team'], EQ_TEAM], ['Management', ['eq-maintenance:management'], ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view']]] as const) {
    it(`${label} is denied on the direct link, sees no Admin menu and nothing is requested`, async () => {
      const admin = stub({ '/admin/access/hierarchy': hier(FULL) });
      mount('/admin/access/org-chart', admin, session([...roles], [...features]));
      await screen.findByRole('heading', { name: 'This tab is not available for your role' });
      expect(screen.queryByRole('navigation', { name: 'Admin sections' })).toBeNull();
      expect(screen.queryByRole('heading', { name: 'Org chart' })).toBeNull();
      expect(admin.get.mock.calls.some(([p]) => String(p).startsWith('/admin/access/hierarchy'))).toBe(false);
    });
  }
});
