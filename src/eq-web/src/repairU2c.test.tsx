// Repair-U2c (U2 parity review F1-F7, Q2): FAC Dashboard roving keyboard model and per-lane/ticker hover, phone Details drawer Escape,
// RTG/ES records card, Admin "Resolve..." in Jobs > Technical data, U1 Admin navigation/register, job dialog validation and guard,
// spare-line name paths and spare-part counts in the crane panel head.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from './api/dataSource';
import { ApiError } from './api/errors';
import type { Session } from './api/types';
import { createEqQueryClient } from './app/App';
import { DataSourceContext } from './app/DataSourceContext';
import { buildRoutes } from './app/routes';
import { TICKER_SPEED_FACTOR, rovingIndex, rovingKey, tickerLabel } from './fac/FacDashboardPage';
import type { DashboardData, DashboardRow } from './fac/dashboardTypes';
import { currentJobTarget, spareLineName } from './fleet/CurrentPanel';
import { targetText } from './jobs/JobDialogs';
import type { JobSummary } from './jobs/types';

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const ADMIN = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'eq.work.admin', 'fac.dashboard.view', 'fac.jobs.view', 'fac.work', 'export.excel', 'admin.access'];
const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'export.excel'];
const MANAGEMENT = ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'];

function session(roles: string[], features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ID(1), userName: 'u', displayName: 'Test User', email: null }, roles: roles as Session['roles'],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }, { code: 'fac', tabs: ['dashboard', 'jobs'] }], admin: features.includes('admin.access'), noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-24', serverTimeUtc: '2026-11-24T00:00:00.000Z',
  } as Session;
}
function stub(routes: Record<string, unknown | ((path: string) => unknown)>, command = vi.fn(async () => ({}))): AdminClient {
  return {
    get: vi.fn(async (path: string) => {
      const key = Object.keys(routes).filter((k) => path.startsWith(k)).sort((a, b) => b.length - a.length)[0];
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      const v = routes[key]; return typeof v === 'function' ? (v as (p: string) => unknown)(path) : v;
    }) as AdminClient['get'],
    command: command as unknown as AdminClient['command'],
  };
}
function mount(path: string, s: Session, work?: AdminClient, admin?: AdminClient) {
  const ds: EqDataSource = { getSession: async () => s, work, admin };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  const client = createEqQueryClient();
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { router, client };
}
beforeEach(() => { vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1)); vi.stubGlobal('cancelAnimationFrame', vi.fn()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

// ------------------------------------------------------------------ FAC Dashboard (F1, F2)
const facJob = (n: number, name: string) => ({ id: ID(100 + n), name, number: `FAC-${n}`, discipline: { code: 'civil', name: 'Civil' }, type: { code: 'inspection', name: 'Inspection', icon: 'inspection' }, frequency: { code: 'monthly', label: 'Monthly' }, quantity: 2, status: 'pending', flags: [], state: 'active', mode: null, pic: null, jobPicture: null, holdReason: null, currentCycle: { completedQuantity: 0, targetQuantity: 2, percent: 0, dueOn: null, daysOverdue: null } });
const row = (n: number, name: string) => ({ group: 'pending', job: facJob(n, name), progress: { completed: 0, target: 2, percent: 0 }, due: { label: 'none', days: null, dueOn: null } }) as unknown as DashboardRow;
const lane = (code: string, name: string, rows: DashboardRow[]) => ({ discipline: { code, name }, completionPercent: 0, counts: { active: rows.length, completed: 0 }, rows });
const tick = (n: number, kind: string, quantity: number | null) => ({ utc: `2026-11-24T0${n}:00:00Z`, who: `Tester ${n}`, job: { id: ID(100 + n), name: `Job ${n}` }, kind, quantity });
function dashboard(rows = [row(1, 'Civil job one'), row(2, 'Civil job two'), row(3, 'Civil job three')], ticker = [tick(1, 'completed', 3), tick(2, 'progress', 1), tick(3, 'hold', null)]): DashboardData {
  return {
    generatedUtc: '2026-11-24T04:00:00Z', businessDate: '2026-11-24', dataVersion: 1, settings: { refreshSeconds: 60, scrollPixelsPerSecond: 20, reducedMotionPageSeconds: 8, dueSoonDays: 7 },
    kpis: { totalActive: rows.length, inProgress: 0, onHold: 0, overdue: 0, dueSoon: 0, completedThisCycle: 0, onTimePercent30d: null, onTimeBasis: { total: 0, onTime: 0 }, todaysChecks: { total: 0, done: 0 } },
    lanes: [lane('electrical', 'Electrical', [row(9, 'Electrical job')]), lane('civil', 'Civil', rows)], ticker, latestProof: [],
    dueLoad: { excludes: 'dailyAndWeeklyChecks', weeks: [] }, completionTrend: { weeks: [] },
  } as unknown as DashboardData;
}
const facRoutes = (d: () => DashboardData) => ({ '/fac/lists': { disciplines: [], types: [], picUsers: [], picNames: [] }, '/fac/dashboard': () => d() });
const laneLinks = (code: string) => [...document.querySelectorAll<HTMLAnchorElement>(`[data-lane="${code}"] .lane-list:not(.dup) .row-link`)];
const tabStops = (links: HTMLElement[]) => links.filter((a) => a.tabIndex === 0);

describe('FAC Dashboard keyboard model (F1)', () => {
  it('gives each lane one roving Tab stop, moves with Up/Down/Home/End and keeps the stop over a refresh', async () => {
    let data = dashboard();
    const { client } = mount('/fac/dashboard?tv=1', session(['eq-maintenance:management'], MANAGEMENT), stub(facRoutes(() => data)));
    await screen.findAllByText('Civil job one');
    expect(document.querySelector('.lane-viewport')!.hasAttribute('tabindex')).toBe(false); // the viewport is no longer a stop
    expect(tabStops(laneLinks('civil')).length).toBe(1); expect(tabStops(laneLinks('electrical')).length).toBe(1);
    expect(laneLinks('civil')[0]!.tabIndex).toBe(0);
    for (const copy of document.querySelectorAll<HTMLAnchorElement>('.lane-duplicate .row-link')) expect(copy.tabIndex).toBe(-1);
    laneLinks('civil')[0]!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    await waitFor(() => expect(document.activeElement).toBe(laneLinks('civil')[1]));
    expect(laneLinks('civil')[1]!.tabIndex).toBe(0); expect(tabStops(laneLinks('civil')).length).toBe(1);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(laneLinks('civil')[2]));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' }); // the end clamps
    expect(document.activeElement).toBe(laneLinks('civil')[2]);
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    await waitFor(() => expect(document.activeElement).toBe(laneLinks('civil')[0]));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    await waitFor(() => expect(laneLinks('civil')[1]!.tabIndex).toBe(0));
    // A refresh with a new row above keeps the roving row (the second job), not the position.
    data = dashboard([row(4, 'Civil job new'), row(1, 'Civil job one'), row(2, 'Civil job two'), row(3, 'Civil job three')]);
    await act(async () => { await client.refetchQueries(); });
    await screen.findAllByText('Civil job new');
    const stop = tabStops(laneLinks('civil'));
    expect(stop.length).toBe(1); expect(stop[0]!.closest('[data-job]')!.getAttribute('data-job')).toBe(ID(102));
  });

  it('keeps every row tabbable in the static default view (D-553)', async () => {
    mount('/fac/dashboard', session(['eq-maintenance:management'], MANAGEMENT), stub(facRoutes(() => dashboard())));
    await screen.findAllByText('Civil job one');
    expect(tabStops(laneLinks('civil')).length).toBe(3);
  });
});

describe('FAC Dashboard hover and ticker (F2)', () => {
  it('hovering one lane does not pause the board; the ticker has one Tab stop, Left/Right/Home/End and one name per update', async () => {
    mount('/fac/dashboard?tv=1', session(['eq-maintenance:management'], MANAGEMENT), stub(facRoutes(() => dashboard())));
    await screen.findAllByText('Civil job one');
    const board = document.querySelector('.fac-dash')!;
    fireEvent.mouseEnter(document.querySelector('[data-lane="civil"] .lane-viewport')!);
    expect(board.classList.contains('motion-paused')).toBe(false); // only that lane stops (its own state); the board keeps moving
    fireEvent.mouseEnter(document.querySelector('.tick-view')!);
    expect(board.classList.contains('motion-paused')).toBe(false);
    const ticks = () => [...document.querySelectorAll<HTMLAnchorElement>('.tick-list:not(.dup) .tick-link')];
    expect(tabStops(ticks()).length).toBe(1);
    expect(ticks().map((a) => a.getAttribute('aria-label'))).toEqual(['01:00 Tester 1, Job 1, +3, completed', '02:00 Tester 2, Job 2, +1', '03:00 Tester 3, Job 3, put on hold'].map((s) => s.replace(/^0(\d):00/, (_, h) => `${String(Number(h) + 5).padStart(2, '0')}:30`)));
    ticks()[0]!.focus();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    await waitFor(() => expect(document.activeElement).toBe(ticks()[1]));
    expect(ticks()[1]!.tabIndex).toBe(0); expect(tabStops(ticks()).length).toBe(1);
    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    await waitFor(() => expect(document.activeElement).toBe(ticks()[2]));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowLeft' });
    await waitFor(() => expect(document.activeElement).toBe(ticks()[1]));
    // jsdom has no layout: the updates fit, so the loop copy is hidden (shown only when the ticker overflows) and never focusable.
    expect(document.querySelector('.tick-view')!.getAttribute('data-fits')).toBe('1');
    expect(document.querySelector('.ticker-duplicate')!.hasAttribute('inert')).toBe(true);
    // Pause freezes the ticker in place: no inline animation reset of the track.
    fireEvent.click(screen.getByRole('button', { name: 'Pause the moving lists' }));
    expect((document.querySelector('.tick-track') as HTMLElement).style.animation).toBe('');
  });

  it('pure helpers: roving index/key, ticker label and speed factor', () => {
    expect(rovingIndex('ArrowDown', 0, 3, 'vertical')).toBe(1); expect(rovingIndex('ArrowUp', 0, 3, 'vertical')).toBe(0);
    expect(rovingIndex('End', 0, 3, 'vertical')).toBe(2); expect(rovingIndex('Home', 2, 3, 'vertical')).toBe(0);
    expect(rovingIndex('ArrowRight', 1, 3, 'horizontal')).toBe(2); expect(rovingIndex('ArrowDown', 1, 3, 'horizontal')).toBeNull();
    expect(rovingIndex('Tab', 1, 3, 'vertical')).toBeNull(); expect(rovingIndex('ArrowDown', -1, 3, 'vertical')).toBeNull();
    expect(rovingKey(['a', 'b'], 'b')).toBe('b'); expect(rovingKey(['a', 'b'], 'x')).toBe('a'); expect(rovingKey([], null)).toBeNull();
    expect(tickerLabel({ utc: '2026-11-24T00:42:00Z', who: 'A', job: { id: 'j', name: 'Pump' }, kind: 'release', quantity: null } as DashboardData['ticker'][number])).toBe('06:12 A, Pump, released from hold');
    expect(TICKER_SPEED_FACTOR).toBe(2.5);
  });
});

// ------------------------------------------------------------------ Equipment page (F3, F4, F7 spare names, Q2)
const E = ID(10), P1 = ID(11), P2 = ID(12);
const equipment = (type: string, model: unknown) => ({ id: E, code: type === 'QC' ? 'QC09' : 'RTG01', name: null, type, lifecycle: 'active', dataOrigin: 'developmentFixture', model, lastActivityUtc: '2026-11-24T00:00:00Z',
  status: { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: ID(13), reason: null, durationSeconds: 100 },
  scene: { available: false, bindingId: null, versionId: null, reason: type === 'QC' ? 'No verified model binding. Equipment records remain available.' : 'Stage 1: 3D is unavailable for this equipment type.' } });
const spareRow = (id: string, displayName: string, flag: string | null, majorAssembly?: string) => ({ position: { id, displayName, semanticKey: 'k', mainCode: '01', subCode: '011', majorAssembly }, flag, condition: 'original', sparePartType: { name: 'Motor' }, nextPredictedReplacement: '2027-01-01' });
function equipmentRoutes(type: string, model: unknown) {
  return {
    [`/equipment/${E}/hierarchy`]: { equipmentId: E, mains: [] },
    [`/equipment/${E}/current-state/special`]: (p: string) => ({ equipmentId: E, scope: 'equipment', targetId: null, tab: 'special', jobs: [
      { id: ID(20), number: 'EQ-1', title: 'Open repair', kind: 'repair', workStatus: 'pending', plannedOn: null, completedOn: null },
      { id: ID(21), number: 'EQ-2', title: 'Done project', kind: 'project', workStatus: 'completed', plannedOn: null, completedOn: '2026-11-01' }], _p: p }),
    [`/equipment/${E}/current-state/spare-parts`]: { equipmentId: E, scope: 'equipment', targetId: null, tab: 'spare-parts', rows: [spareRow(P1, 'Brake (Hoist Drive > E-brake)', 'overdue'), spareRow(P2, 'Gearbox', null, 'Trolley Drive')] },
    [`/equipment/${E}`]: equipment(type, model),
  };
}

describe('Equipment page', () => {
  it('F3: Details moves focus into the drawer; Escape anywhere closes it and returns focus; an open dialog keeps it', async () => {
    mount(`/eq/equipment/${E}`, session(['eq-maintenance:eq-team'], EQ_TEAM), stub(equipmentRoutes('RTG', null)));
    const details = await screen.findByRole('button', { name: 'Details' });
    fireEvent.click(details);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close details' })));
    expect(document.getElementById('equipment-details')!.classList.contains('open')).toBe(true);
    const dialog = document.createElement('dialog'); dialog.setAttribute('open', ''); document.body.appendChild(dialog);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(document.getElementById('equipment-details')!.classList.contains('open')).toBe(true); // the dialog takes Escape
    dialog.remove();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(document.getElementById('equipment-details')!.classList.contains('open')).toBe(false));
    expect(document.activeElement).toBe(details);
    // The panel search's own Escape clears the term first and leaves the drawer open.
    fireEvent.click(details);
    const search = await screen.findByRole('searchbox', { name: 'Search spare parts' });
    fireEvent.change(search, { target: { value: 'brake' } }); search.focus();
    fireEvent.keyDown(search, { key: 'Escape' });
    expect((search as HTMLInputElement).value).toBe(''); expect(document.getElementById('equipment-details')!.classList.contains('open')).toBe(true);
  });

  it('F4 / U2-C33: unbound RTG shows the association reason and, like QC, no "Records for <code>" summary', async () => {
    mount(`/eq/equipment/${E}`, session(['eq-maintenance:eq-team'], EQ_TEAM), stub(equipmentRoutes('RTG', null)));
    await screen.findByText('No verified model association');
    expect(screen.getByText(/RTG01 has no verified model/)).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Records summary' })).toBeNull(); // open special jobs stay in the Projects/Special tab
  });

  it('F4: a QC without a verified model says so; Admin gets the Associate link', async () => {
    mount(`/eq/equipment/${E}`, session(['eq-maintenance:admin'], ADMIN), stub(equipmentRoutes('QC', null)));
    await screen.findByText('No verified model association');
    expect(screen.getByRole('link', { name: 'Associate a model in Admin' }).getAttribute('href')).toContain('/admin/eq/equipment');
    expect(screen.queryByRole('region', { name: 'Records summary' })).toBeNull();
  });

  it('D-552: puts the Major Assembly above the part name and finds parts by it', async () => {
    mount(`/eq/equipment/${E}`, session(['eq-maintenance:eq-team'], EQ_TEAM), stub(equipmentRoutes('RTG', null)));
    const search = await screen.findByRole('searchbox', { name: 'Search spare parts' });
    await waitFor(() => expect(document.querySelectorAll('.sp-line')).toHaveLength(2));
    const lines = [...document.querySelectorAll('.sp-line')];
    expect(lines[0]!.querySelector('.sp-line-major')).toBeNull();
    const major = lines[1]!.querySelector('.sp-line-major')!;
    expect(major.textContent).toBe('Trolley Drive');
    expect(major.nextElementSibling!.textContent).toBe('Gearbox');
    fireEvent.change(search, { target: { value: 'trolley drive' } });
    await waitFor(() => expect(document.querySelectorAll('.sp-line').length).toBe(1));
    expect(document.querySelector('.sp-line-name')!.textContent).toBe('Gearbox');
  });

  it('shows display-only count chips above spare search and splits only "(A > B)" name paths', async () => {
    mount(`/eq/equipment/${E}`, session(['eq-maintenance:eq-team'], EQ_TEAM), stub(equipmentRoutes('RTG', null)));
    const search = await screen.findByRole('searchbox', { name: 'Search spare parts' });
    const counts = await screen.findByRole('group', { name: 'Spare part counts' });
    const head = document.querySelector('#equipment-details .sp-head')!;
    expect(head.contains(counts)).toBe(true);
    expect(counts.nextElementSibling).toBe(search.closest('.panel-search'));
    expect(Array.from(counts.children, chip => chip.textContent)).toEqual(['2 registered', '1 overdue', '0 due soon']);
    expect(within(counts).queryByRole('button')).toBeNull();
    await waitFor(() => expect(document.querySelectorAll('.sp-line')).toHaveLength(2));
    expect(screen.queryByRole('combobox', { name: 'Filter spare parts by flag' })).toBeNull();
    const lines = [...document.querySelectorAll('.sp-line')];
    expect(lines[0]!.querySelector('.sp-line-name')!.textContent).toBe('Brake'); expect(lines[0]!.querySelector('.sp-line-path')!.textContent!.trim()).toBe('Hoist Drive / E-brake');
    expect(lines[1]!.querySelector('.sp-line-path')).toBeNull(); expect(lines[1]!.textContent).not.toContain('01 / 011');
    fireEvent.change(search, { target: { value: 'Brake' } });
    await waitFor(() => expect(document.querySelectorAll('.sp-line').length).toBe(1));
    expect(within(counts).getByText('2 registered')).toBeTruthy();
    expect(spareLineName('Gearbox')).toEqual({ name: 'Gearbox', path: null });
    expect(spareLineName('Rope (Hoist > Main hoist > Ropes)')).toEqual({ name: 'Rope', path: 'Hoist / Main hoist / Ropes' }); // prototype regex: any "A > B" path
    expect(spareLineName('Motor (spare)')).toEqual({ name: 'Motor (spare)', path: null }); // parentheses without a path stay in the name
  });
});

// ------------------------------------------------------------------ Jobs (F5, F7)
const MODEL = ID(30);
const technical = {
  models: [{ id: MODEL, code: 'CICT-J526A-STS', name: 'J526A' }], model: { id: MODEL, code: 'CICT-J526A-STS', name: 'J526A' }, groups: [],
  items: [
    { code: 'gantry-speed', label: 'Gantry speed', unit: 'm/min', use: 'technical', dataType: 'number', origin: 'referenceImport', condition: null, mechanismCode: null, conflict: true,
      effective: { value: null, unit: 'm/min', basis: 'unresolvedConflict' }, observations: [{ id: 'o2', value: 46, unit: 'm/min', condition: null, drawingNumber: 'J526A00', pdfPage: 1, verification: 'drawing', sources: [] }, { id: 'o3', value: 45.5, unit: 'm/min', condition: null, drawingNumber: 'J526A0300', pdfPage: 1, verification: 'drawing', sources: [] }],
      current: null, history: [] },
    { code: 'trolley-motor-power', label: 'Trolley motor power', unit: 'kW', use: 'technical', dataType: 'number', origin: 'referenceImport', condition: null, mechanismCode: null, conflict: true,
      effective: { value: 275, unit: 'kW', basis: 'resolvedConflict' }, observations: [{ id: 'o4', value: 275, unit: 'kW', condition: null, drawingNumber: 'J526A00', pdfPage: 1, verification: 'drawing', sources: [] }, { id: 'o5', value: 270, unit: 'kW', condition: null, drawingNumber: 'J526A0400', pdfPage: 1, verification: 'drawing', sources: [] }],
      current: { id: 'v9', value: 275, unit: 'kW', basis: 'resolvedConflict', reason: 'GA sheet', sourceNote: null, by: { profileId: ID(1), displayName: 'Admin' }, utc: '2026-11-23T05:00:00Z', supersededUtc: null }, history: [] },
  ],
};

describe('Jobs > Technical data Admin decision (F5)', () => {
  it('Admin gets "Resolve..." / "Revise decision" and records the existing Admin decision; EQ Team keeps "Admin decision"', async () => {
    const adminCommand = vi.fn(async () => ({}));
    const work = stub({ '/eq/technical-data': technical, '/equipment': { items: [] } });
    mount('/eq/jobs/technical', session(['eq-maintenance:admin'], ADMIN), work, stub({}, adminCommand));
    const table = await screen.findByTestId('technical-data');
    expect(within(within(table).getByText('Trolley motor power').closest('tr')!).getByRole('button', { name: /Revise decision/ })).toBeTruthy();
    fireEvent.click(within(within(table).getByText('Gantry speed').closest('tr')!).getByRole('button', { name: /Resolve\.\.\./ }));
    const dialog = await screen.findByRole('dialog', { name: 'Resolve source conflict - Gantry speed' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }));
    expect(within(dialog).getByText('Enter the chosen value.')).toBeTruthy(); expect(adminCommand).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/^Chosen value/), { target: { value: '46' } });
    fireEvent.change(within(dialog).getByLabelText(/^Reason/), { target: { value: 'GA sheet governs' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Record decision' }));
    await waitFor(() => expect(adminCommand).toHaveBeenCalledWith('POST', '/admin/parameters/values', expect.objectContaining({ parameterCode: 'gantry-speed', scopeType: 'equipmentModel', scopeId: MODEL, numericValue: 46, textValue: null, selectedObservationId: 'o2', reason: 'GA sheet governs' })));
    expect(work.command).not.toHaveBeenCalled(); // never the Jobs record path
    cleanup();
    mount('/eq/jobs/technical', session(['eq-maintenance:eq-team'], EQ_TEAM), stub({ '/eq/technical-data': technical, '/equipment': { items: [] } }));
    const t2 = await screen.findByTestId('technical-data');
    expect(within(t2).queryByRole('button', { name: /Resolve|Revise/ })).toBeNull(); expect(within(t2).getAllByText('Admin decision').length).toBe(2);
  });
});

describe('Add special job dialog (F7)', () => {
  const eqItems = { items: [{ id: 'q1', code: 'QC01', name: null, type: 'QC', lifecycle: 'active', model: 'CICT-J526A-STS' }, { id: 'q2', code: 'QC02', name: null, type: 'QC', lifecycle: 'active', model: null }] };
  const routes = { '/jobs/board-counts': { pending: 0, current: 0, completed: 0, cancelled: 0 }, '/jobs': { items: [], total: 0 }, '/equipment': eqItems, '/catalog/selectable': { equipmentId: 'q1', code: 'QC01', lifecycle: 'active', mains: [] } };

  it('keeps Create job enabled; a submit with missing fields shows field errors and a focused error summary and sends nothing', async () => {
    const command = vi.fn(async () => ({ id: 'new' }));
    mount('/eq/jobs/special', session(['eq-maintenance:eq-team'], EQ_TEAM), stub(routes, command));
    fireEvent.click((await screen.findByText('Add special job')).closest('button')!);
    const dialog = await screen.findByRole('dialog', { name: 'Add special job' });
    const create = within(dialog).getByRole('button', { name: 'Create job' }) as HTMLButtonElement;
    expect(create.disabled).toBe(false);
    fireEvent.click(create);
    const summary = await within(dialog).findByRole('alert');
    expect(summary.textContent).toContain('Nothing was saved. 3 items need attention:'); // as the prototype: no separate EQ type item
    await waitFor(() => expect(document.activeElement).toBe(summary));
    for (const msg of ['Choose an equipment item.', 'Choose Repair, Replacement or Project.', 'Enter a title.']) expect(within(summary).getByRole('link', { name: msg })).toBeTruthy();
    const title = within(dialog).getByLabelText(/^Title/);
    expect(title.getAttribute('aria-invalid')).toBe('true'); expect(document.getElementById(title.getAttribute('aria-describedby')!)!.textContent).toContain('Enter a title.');
    expect(command).not.toHaveBeenCalled();
    fireEvent.click(within(summary).getByRole('link', { name: 'Enter a title.' }));
    expect(document.activeElement).toBe(title);
    expect([...(within(dialog).getByLabelText(/^Equipment/) as HTMLSelectElement).options].map((o) => o.textContent)).toEqual(['Choose equipment', 'QC01', 'QC02 (no verified model)']);
  });

  it('asks before discarding unsaved input (Cancel, close and Escape) and closes at once when nothing was entered', async () => {
    mount('/eq/jobs/special', session(['eq-maintenance:eq-team'], EQ_TEAM), stub(routes));
    const add = (await screen.findByText('Add special job')).closest('button')!;
    fireEvent.click(add);
    let dialog = await screen.findByRole('dialog', { name: 'Add special job' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add special job' })).toBeNull()); // pristine: no question
    fireEvent.click(add);
    dialog = await screen.findByRole('dialog', { name: 'Add special job' });
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Half typed' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    let confirm = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
    await waitFor(() => expect(document.activeElement).toBe(within(confirm).getByRole('button', { name: 'Keep editing' })));
    fireEvent.click(within(confirm).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Discard unsaved changes?' })).toBeNull());
    expect((within(dialog).getByLabelText(/^Title/) as HTMLInputElement).value).toBe('Half typed');
    fireEvent(dialog, new Event('cancel', { cancelable: true })); // Escape on the native dialog
    confirm = await screen.findByRole('dialog', { name: 'Discard unsaved changes?' });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Discard changes' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Add special job' })).toBeNull());
  });

  it('current-state job cards use the U1 target wording from the equipment tree', () => {
    const tree = { equipmentId: 'e', mains: [{ instanceId: 'm', code: '01', name: 'Hoist', openJobCount: 0, subs: [{ instanceId: 's', code: '011', name: 'Hoist drive', openJobCount: 0, positions: [{ id: 'p', semanticKey: 'k', displayName: 'Motor A', kind: 'serialized', state: 'active', visual: 'bound', nodeKey: null, openJobCount: 0, current: { summary: '', unknown: true } }] }] }] };
    const job = (level: string, extra = {}) => ({ id: 'j', number: 'EQ-1', title: 't', kind: 'repair', workStatus: 'pending', plannedOn: null, completedOn: null, target: { level, mainInstanceId: 'm', subInstanceId: 's', partPositionId: 'p' }, ...extra });
    expect(currentJobTarget(job('equipment'), 'QC06', tree)).toBe('Whole equipment (QC06)');
    expect(currentJobTarget(job('equipment', { equipmentTypeCode: 'QC' }), 'QC06', tree)).toBe('Whole fleet · QC');
    expect(currentJobTarget(job('main'), 'QC06', tree)).toBe('Hoist (01)');
    expect(currentJobTarget(job('sub'), 'QC06', tree)).toBe('Hoist (01) / Hoist drive (011)');
    expect(currentJobTarget(job('part'), 'QC06', tree)).toBe('Hoist (01) / Hoist drive (011) / Motor A');
    expect(currentJobTarget(job('part'), 'QC06', undefined)).toBeNull(); // falls back to the job number until the tree loads
  });

  it('job targets use the U1 wording', () => {
    const base = { equipmentTypeCode: null } as Pick<JobSummary, 'target' | 'equipment' | 'equipmentTypeCode'>;
    const eq = { id: 'q6', code: 'QC06', type: 'QC' } as JobSummary['equipment'];
    expect(targetText({ ...base, equipment: eq, target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null, breadcrumb: [{ level: 'equipment', id: 'q6', code: 'QC06', name: 'QC06' }] } })).toBe('Whole equipment (QC06)');
    expect(targetText({ equipment: null, equipmentTypeCode: 'QC', target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null, breadcrumb: [{ level: 'equipmentType', id: null, code: 'QC', name: 'All active QC equipment' }] } })).toBe('Whole fleet · QC');
    expect(targetText({ ...base, equipment: eq, target: { level: 'part', mainInstanceId: 'm', subInstanceId: 's', partPositionId: 'p', breadcrumb: [{ level: 'equipment', id: 'q6', code: 'QC06', name: 'QC06' }, { level: 'main', id: 'm', code: '01', name: 'Hoist' }, { level: 'sub', id: 's', code: '011', name: 'Hoist drive' }, { level: 'part', id: 'p', code: null, name: 'Motor A' }] } })).toBe('Hoist (01) / Hoist drive (011) / Motor A');
  });
});

// ------------------------------------------------------------------ Admin (F6)
const types = [{ id: 't-qc', code: 'QC', name: 'Quay crane (QC)', active: true, sortOrder: 10, origin: 'referenceImport', version: 'v' }];
const adminRow = (id: string, code: string, model: unknown, lifecycle: string, openJobs: number) => ({ id, code, name: null, type: { id: 't-qc', code: 'QC', name: 'Quay crane (QC)' }, model, modelAssociation: model ? 'verified' : 'unassigned', modelAssociationNote: null,
  lifecycle, retiredReason: null, serialNumber: null, manufacturer: null, commissionedOn: null, status: { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: null, reason: null, changedBy: null, source: 'manual' },
  positions: { draft: 0, active: 388, deactivated: 0 }, dataOrigin: 'registered', lastActivityUtc: '2026-11-20T00:00:00Z', version: `ver-${code}`, openJobs });

describe('Admin as in U1 (F6)', () => {
  it('has the Stage B navigation, the U1 register columns and inline Associate model... / Retire', async () => {
    const command = vi.fn(async () => ({}));
    const admin = stub({
      '/admin/equipment': { items: [adminRow('e3', 'QC99', null, 'retired', 0), adminRow('e2', 'QC20', null, 'active', 0), adminRow('e1', 'QC01', { id: 'm1', code: 'CICT-J526A-STS', name: 'J526A', status: 'active' }, 'active', 2)], total: 3 },
      '/equipment-types': types, '/equipment-models': [{ id: 'm1', code: 'CICT-J526A-STS', name: 'J526A', status: 'active', type: { id: 't-qc', code: 'QC' } }],
    }, command);
    mount('/admin/eq/equipment', session(['eq-maintenance:admin'], ADMIN), undefined, admin);
    const nav = await screen.findByRole('navigation', { name: 'Admin sections' });
    expect([...nav.querySelectorAll('a')].map((a) => a.textContent)).toEqual(['Equipment', 'Component hierarchy', 'Models and specifications', 'Spare parts', 'Mechanism catalogue', 'Manage FAC jobs', 'Lists and settings', 'Advanced import and history', 'Org chart', 'Access matrix', 'Audit history']); // Admin rearrangement Stage B (D-555), Org chart added in Stage C (D-559)
    const table = await screen.findByTestId('equipment-table');
    expect([...table.querySelectorAll('thead th')].map((th) => th.textContent)).toEqual(['Code', 'Type', 'Model association', 'Status', 'Lifecycle', 'Open jobs', 'Actions']);
    expect([...table.querySelectorAll('tbody tr')].map((r) => r.getAttribute('data-equipment'))).toEqual(['QC01', 'QC20', 'QC99']); // U1 order: type, then code
    const r1 = table.querySelector('[data-equipment="QC01"]')!, r2 = table.querySelector('[data-equipment="QC20"]')!, r3 = table.querySelector('[data-equipment="QC99"]')!;
    expect(r1.textContent).toContain('CICT-J526A-STS'); expect(r1.querySelectorAll('td')[4]!.textContent).toBe('2');
    expect(within(r1 as HTMLElement).queryByRole('button', { name: /Associate model/ })).toBeNull(); expect(within(r1 as HTMLElement).getByRole('button', { name: /Retire/ })).toBeTruthy();
    expect(r3.classList.contains('inactive')).toBe(true); expect(within(r3 as HTMLElement).queryByRole('button')).toBeNull();
    fireEvent.click(within(r2 as HTMLElement).getByRole('button', { name: /Associate model/ }));
    const assoc = await screen.findByRole('dialog', { name: 'Verify model association - QC20' });
    await within(assoc).findByText(/Available QC models: CICT-J526A-STS/);
    fireEvent.change(within(assoc).getByLabelText(/^Verification note/), { target: { value: 'Checked against the GA drawing' } });
    fireEvent.click(within(assoc).getByRole('button', { name: 'Verify association' }));
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/admin/equipment/e2/model-association', { version: 'ver-QC20', equipmentModelId: 'm1', note: 'Checked against the GA drawing' }));
    fireEvent.click(within(r1 as HTMLElement).getByRole('button', { name: /Retire/ }));
    const retire = await screen.findByRole('dialog', { name: 'Retire QC01' });
    expect((within(retire).getByRole('button', { name: 'Retire' }) as HTMLButtonElement).disabled).toBe(true); // reason required
    fireEvent.change(within(retire).getByLabelText(/^Reason/), { target: { value: 'Decommissioned' } });
    fireEvent.click(within(retire).getByRole('button', { name: 'Retire' }));
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/admin/equipment/e1/retire', { version: 'ver-QC01', reason: 'Decommissioned' }));
  });

  it('opens one FAC "Lists and settings" page (the earlier lists link redirects) and keeps the audit log reachable from Access', async () => {
    const admin = stub({
      '/admin/fac/settings': { version: 'v1', dueSoonDays: 7, dashboardRefreshSeconds: 60, dashboardScrollPixelsPerSecond: 20 },
      '/admin/fac/frequencies': { disciplines: [], types: [], frequencies: [] },
      '/admin/access/changes': { items: [] }, '/admin/access': { version: 'v', roles: [], features: [], cells: [] },
    });
    const { router } = mount('/admin/fac/lists', session(['eq-maintenance:admin'], ADMIN), undefined, admin);
    await screen.findByRole('heading', { name: 'FAC lists and settings' });
    expect(router.state.location.pathname).toBe('/admin/fac/settings');
    expect(screen.getByRole('heading', { name: 'Dashboard and due dates' })).toBeTruthy();
    await screen.findByRole('heading', { name: 'Disciplines' });
    await router.navigate('/admin/access');
    expect((await screen.findByRole('link', { name: 'Full Admin audit log' })).getAttribute('href')).toContain('/admin/eq/audit');
  });
});
