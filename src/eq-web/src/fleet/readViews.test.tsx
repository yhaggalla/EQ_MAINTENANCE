import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import type { FleetData } from './types';
import type { DashboardData } from '../fac/dashboardTypes';
import type { FacJob } from '../fac/types';

const E = '11111111-1111-4111-8111-111111111111', P = '22222222-2222-4222-8222-222222222222', P2 = '33333333-3333-4333-8333-333333333333';
const fleet = { generatedUtc: '2026-11-22T04:00:00Z', refreshSeconds: 60, totals: { all: 2, readyForOps: 1, isolated: 1, readyPercent: 50, sparePartsOverdue: 3 }, groups: [{ type: { code: 'QC', name: 'QC' }, counts: { all: 2, readyForOps: 1, isolated: 1, sparePartsOverdue: 3 }, items: [{ id: E, code: 'QC01', name: null, lifecycle: 'active', dataOrigin: 'developmentFixture', status: { current: 'isolated', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: P, reason: 'Manual test isolation', durationSeconds: 90000 }, lastActivityUtc: '2026-11-22T04:00:00Z', overdueParts: 3, openJobs: { pending: 2, current: 1 }, has3dView: true }] }] } satisfies FleetData;
const job = { id: E, name: 'Synthetic facility inspection', number: 'FAC-TEST', discipline: { code: 'civil', name: 'Civil' }, type: { code: 'inspection', name: 'Inspection', icon: 'inspection' }, frequency: { code: 'monthly', label: 'Monthly' }, quantity: 2, status: 'pending', flags: [], state: 'active', mode: null, pic: null, jobPicture: null, currentCycle: { completedQuantity: 0, targetQuantity: 2, percent: 0, dueOn: null } } as unknown as FacJob;
const dashboard = { generatedUtc: '2026-11-22T04:00:00Z', businessDate: '2026-11-22', dataVersion: 1, settings: { refreshSeconds: 60, scrollPixelsPerSecond: 20, reducedMotionPageSeconds: 8, dueSoonDays: 7 }, kpis: { totalActive: 1, inProgress: 0, onHold: 0, overdue: 0, dueSoon: 0, completedThisCycle: 0, onTimePercent30d: null, onTimeBasis: { total: 0, onTime: 0 }, todaysChecks: { total: 0, done: 0 } }, lanes: [{ discipline: { code: 'civil', name: 'Civil' }, completionPercent: 0, counts: { active: 1, completed: 0 }, rows: [{ group: 'pending', job, progress: { completed: 0, target: 2, percent: 0 }, due: { label: 'none', days: null, dueOn: null } }] }], ticker: [], latestProof: [], dueLoad: { excludes: 'dailyAndWeeklyChecks', weeks: Array.from({ length: 8 }, (_, i) => ({ weekStart: `2026-12-${String(i + 1).padStart(2, '0')}`, byDiscipline: { civil: 0 } })) }, completionTrend: { weeks: [] } } satisfies DashboardData;
function mount(path: string, get: (path: string, signal?: AbortSignal) => Promise<unknown>, features = ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view'], roles = ['eq-maintenance:management']) {
  const session = { application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' }, profile: { profileId: E, displayName: 'Test', userName: 'test', email: null }, roles, access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }, { code: 'fac', tabs: ['dashboard', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' }, capabilities: {}, settings: { fleetRefreshSeconds: 60, sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo' }, businessDate: '2026-11-22', serverTimeUtc: '2026-11-22T04:00:00Z' } as Session;
  const work = { get, command: vi.fn() } as unknown as AdminClient; const ds: EqDataSource = { getSession: async () => session, work }; const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] }); const client = createEqQueryClient();
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={client}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { router, client };
}
beforeEach(() => { vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1)); vi.stubGlobal('cancelAnimationFrame', vi.fn()); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('keeps the last good Fleet rows visibly stale after a failed refresh', async () => {
  let failed = false; mount('/eq/fleet', async () => { if (failed) throw new ApiError(503, 'unavailable', 'failed'); return fleet; });
  await screen.findByRole('link', { name: /^QC01/ }); failed = true; fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await screen.findByText(/Stale — refresh failed/); expect(screen.getByRole('link', { name: /^QC01/ })).toBeTruthy(); expect(screen.queryByRole('link', { name: 'Update status' })).toBeNull();
});
it('has five KPIs, scopes overdue to equipment and preserves URL filters/back', async () => {
  const get = vi.fn(async () => fleet); const { router } = mount('/eq/fleet?type=QC&q=QC01', get); await screen.findByRole('link', { name: /^QC01/ });
  expect(document.querySelectorAll('.fleet-kpis .kpi').length).toBe(5); fireEvent.click(screen.getByRole('button', { name: /Spare parts overdue/ }));
  await waitFor(() => expect(get).toHaveBeenCalledWith(expect.stringContaining('flag=overdue'), expect.any(AbortSignal))); expect(router.state.location.search).toContain('type=QC');
  await router.navigate(-1); expect(router.state.location.search).not.toContain('flag='); expect(router.state.location.search).toContain('q=QC01');
});
it('cancels obsolete Fleet filters and ignores an out-of-order answer', async () => {
  let slowResolve: ((v: unknown) => void) | undefined; let oldSignal: AbortSignal | undefined;
  const { router } = mount('/eq/fleet', async (path, signal) => { if (path.includes('type=QC')) { oldSignal = signal; return new Promise(resolve => { slowResolve = resolve; }); } return fleet; });
  await screen.findByRole('link', { name: /^QC01/ }); void router.navigate('/eq/fleet?type=QC'); await waitFor(() => expect(oldSignal).toBeTruthy()); await router.navigate('/eq/fleet?type=ES');
  await waitFor(() => expect(oldSignal?.aborted).toBe(true)); slowResolve?.({ ...fleet, groups: [] }); await screen.findByRole('link', { name: /^QC01/ });
});
it('renders an empty register with no invented readiness percentage', async () => {
  mount('/eq/fleet', async () => ({ ...fleet, totals: { all: 0, readyForOps: 0, isolated: 0, readyPercent: null, sparePartsOverdue: 0 }, groups: [] })); await screen.findByText('No equipment matches these filters.'); expect(screen.getByText('—')).toBeTruthy();
});
function equipmentGet(path: string) {
  if (path.endsWith('/hierarchy')) return { equipmentId: E, mains: [] };
  if (path.includes('/current-state/')) { const tab = path.split('/current-state/')[1]!.split('?')[0]; return { equipmentId: E, scope: path.includes('scope=part') ? 'part' : 'equipment', targetId: path.includes('targetId=') ? new URLSearchParams(path.split('?')[1]).get('targetId') : null, tab, rows: [], parameters: [], sourceReferences: { available: false, family: [], position: [] } }; }
  return { ...fleet.groups[0]!.items[0], type: 'RTG', model: null, scene: { available: false, bindingId: null, versionId: null, reason: 'No verified model binding. Equipment records remain available.' } };
}
it('uses a real record fallback, collapsed mechanisms and the scoped Jobs destination for each tab', async () => {
  // U1-C78 follow-up: the Management view has no Open in Jobs in the crane panel; an EQ Team reader gets the scoped link.
  // An unbound RTG does not start a viewer and, like QC, shows no records summary (U2-C33 / D-447).
  mount(`/eq/equipment/${E}?part=${P}`, async path => equipmentGet(path)); await screen.findByText('No verified model association');
  expect(screen.queryByRole('group', { name: 'Equipment view' })).toBeNull(); expect(screen.queryByRole('heading', { name: /^Records for / })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Open in Jobs' })).toBeNull(); cleanup();
  const get = vi.fn(async path => equipmentGet(path)); mount(`/eq/equipment/${E}?part=${P}`, get, undefined, ['eq-maintenance:eq-team']); await screen.findByText('No verified model association');
  expect((document.getElementById('equipment-mechanisms') as HTMLElement).hidden).toBe(true); expect(screen.getByRole('button', { name: 'Mechanisms' }).getAttribute('aria-expanded')).toBe('false'); expect(screen.getByRole('tab', { name: 'Spare parts condition' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByRole('link', { name: 'Open in Jobs' }).getAttribute('href')).toBe(`/eq/jobs/spare-parts?equipment=${E}&part=${P}`);
  fireEvent.click(screen.getByRole('tab', { name: 'Special/Projects' }));
  expect((await screen.findByRole('link', { name: 'View in Jobs' })).getAttribute('href')).toBe(`/eq/jobs/special?equipment=${E}&scope=part&target=${P}`);
  expect(get.mock.calls.every(([path]) => !path.includes('/history'))).toBe(true);
});
it('never renders an echoed current response for another selected part', async () => {
  mount(`/eq/equipment/${E}?part=${P}`, async path => path.includes('/current-state/') ? { ...equipmentGet(path), targetId: P2, rows: [{ position: { id: P2, displayName: 'WRONG PART' } }] } : equipmentGet(path));
  await screen.findByText('Loading current selection'); expect(screen.queryByText('WRONG PART')).toBeNull();
});
it('current-only Fleet readers get no history/writer link and removed panels fall back to Spare', async () => {
  mount(`/eq/equipment/${E}?panel=maintenance`, async path => equipmentGet(path), ['eq.fleet.view'], ['eq-maintenance:eq-team']); await screen.findByText('No verified model association');
  expect(screen.queryByRole('link', { name: 'Open in Jobs' })).toBeNull(); expect(screen.queryByRole('link', { name: 'Update status' })).toBeNull(); expect(screen.getByRole('tab', { name: 'Spare parts condition' }).getAttribute('aria-selected')).toBe('true');
  expect(screen.getByText(/The EQ Jobs tab is not available for your role/)).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Special/Projects' }));
  await screen.findByText('No special jobs');
  expect(screen.queryByRole('link', { name: 'View in Jobs' })).toBeNull();
  expect(screen.getByText(/The EQ Jobs tab is not available for your role/)).toBeTruthy();
});
it('retains FAC last-good lanes on failure and offers a static accessible alternative', async () => {
  let failed = false; mount('/fac/dashboard', async path => path === '/fac/lists' ? { disciplines: [], types: [], picUsers: [], picNames: [] } : failed ? Promise.reject(new ApiError(503, 'unavailable', 'failed')) : dashboard);
  await screen.findAllByText(job.name); failed = true; fireEvent.click(screen.getByRole('button', { name: 'Refresh' })); await screen.findByText(/Stale — refresh failed/); expect(screen.getAllByText(job.name).length).toBeGreaterThan(0);
  expect(document.querySelectorAll('.fac-kpis .kpi').length).toBe(7); expect(document.querySelectorAll('.fac-kpis .kpi')[1]!.textContent).toContain('In progress'); expect(screen.queryByRole('button', { name: 'Static view' })).toBeNull(); expect(document.querySelectorAll('.lane-duplicate').length).toBe(0); expect(document.querySelectorAll('.frow.is-compact .thumb').length).toBe(0); expect(document.querySelector('.frow.is-compact .row-top .pill')).toBeTruthy();
});
it('keeps FAC filters and KPI focus in the URL and normal signed-in TV route', async () => {
  const get = vi.fn(async (path: string) => path === '/fac/lists' ? { disciplines: [], types: [], picUsers: [], picNames: [] } : dashboard); const { router } = mount('/fac/dashboard?mode=outsource&tv=1', get);
  await screen.findAllByText(job.name); expect(document.body.classList.contains('dashboard-tv')).toBe(true); expect(document.querySelectorAll('.lane-list:not(.dup) .frow .thumb').length).toBeGreaterThan(0); expect(document.querySelector('.frow.is-compact')).toBeNull(); expect(screen.getByRole('button', { name: 'Pause the moving lists' })).toBeTruthy(); fireEvent.click(screen.getByRole('button', { name: /^Overdue/ })); await waitFor(() => expect(router.state.location.search).toContain('focus=overdue')); expect(router.state.location.search).toContain('mode=outsource'); expect(get).toHaveBeenCalledWith(expect.stringContaining('mode=outsource'), expect.any(AbortSignal));
});
it('server denials surface through an error state without fabricated Fleet or FAC data', async () => {
  mount('/eq/fleet', async () => { throw new ApiError(403, 'feature_disabled', 'This feature was switched off.'); }); await screen.findByText(/This tab is not available|This feature was switched off/); expect(document.querySelectorAll('.equipment-card').length).toBe(0);
});
it('Fleet TV mode is a signed-in read-only wall display with Pause/motion-off and exit', async () => {
  const get = vi.fn<(path: string, signal?: AbortSignal) => Promise<unknown>>(async () => fleet); const { router } = mount('/eq/fleet?tv=1&flag=overdue&lifecycle=all', get, ['eq.fleet.view', 'eq.jobs.view', 'eq.work']);
  await screen.findByText('QC01'); expect(document.body.classList.contains('dashboard-tv')).toBe(true);
  expect(get).toHaveBeenCalledWith(expect.not.stringContaining('flag='), expect.any(AbortSignal)); expect(get.mock.calls.every(([p]) => !String(p).includes('lifecycle=all'))).toBe(true);
  expect(screen.queryByRole('link', { name: /^QC01/ })).toBeNull(); expect(screen.queryByRole('link', { name: 'Update status' })).toBeNull();
  expect(document.querySelectorAll('.tv-fleet .kpi').length).toBe(5); expect(document.querySelectorAll('button.kpi').length).toBe(0);
  expect(document.querySelectorAll('.active-isolated').length).toBe(1); fireEvent.click(screen.getByRole('button', { name: 'Pause' })); expect(document.querySelector('.fleet-page')!.classList.contains('motion-paused')).toBe(true);
  fireEvent.keyDown(window, { key: 'Escape' }); await waitFor(() => expect(router.state.location.search).not.toContain('tv=1')); await screen.findByRole('link', { name: /^QC01/ }); expect(document.body.classList.contains('dashboard-tv')).toBe(false);
});
it('motion=off disables the Fleet Pause control and stops the Isolated pulse', async () => {
  mount('/eq/fleet?motion=off', async () => fleet); await screen.findByRole('link', { name: /^QC01/ });
  expect((screen.getByRole('button', { name: 'Motion off' }) as HTMLButtonElement).disabled).toBe(true); expect(document.querySelector('.fleet-page')!.classList.contains('motion-paused')).toBe(true);
});
it('FAC ticker labels time, who, quantity, job and completion', async () => {
  mount('/fac/dashboard', async path => path === '/fac/lists' ? { disciplines: [], types: [], picUsers: [], picNames: [] } : { ...dashboard, ticker: [{ utc: '2026-11-22T05:12:00Z', who: 'Tester', job: { id: E, name: 'Synthetic facility inspection' }, kind: 'completed', quantity: 3 }, { utc: '2026-11-22T05:00:00Z', who: 'Tester', job: { id: E, name: 'Synthetic facility inspection' }, kind: 'hold', quantity: null }] });
  // Repair-U2c F2: one accessible name per update (no repeated sr-only text); one Tab stop for the ticker; the loop copy is inert.
  const done = await screen.findByRole('link', { name: '10:42 Tester, Synthetic facility inspection, +3, completed' });
  const hold = screen.getByRole('link', { name: '10:30 Tester, Synthetic facility inspection, put on hold' });
  expect(done.getAttribute('tabindex')).toBe('0'); expect(hold.getAttribute('tabindex')).toBe('-1');
  expect(document.querySelectorAll('.ticker .sr-only').length).toBe(0); expect(document.querySelector('.ticker-duplicate')!.hasAttribute('inert')).toBe(true);
});
it('a changed Fleet filter keeps the toolbar and previous cards visible (marked refreshing) until the new population arrives', async () => {
  let release!: (value: unknown) => void;
  const response = new Promise<unknown>(resolve => { release = resolve; });
  const get = vi.fn(async (path: string) => path.includes('type=ES') ? response : fleet);
  const { router } = mount('/eq/fleet', get);

  await screen.findByRole('link', { name: /^QC01/ });
  await act(async () => { await router.navigate('/eq/fleet?type=ES'); });
  await waitFor(() => expect(get).toHaveBeenCalledWith(expect.stringContaining('type=ES'), expect.any(AbortSignal)));
  await screen.findByText(/Refreshing/);
  expect(screen.getByLabelText('Equipment type')).toBeTruthy();
  expect(screen.getByRole('link', { name: /^QC01/ })).toBeTruthy();
  expect(screen.queryByText('Loading fleet')).toBeNull();

  await act(async () => { release({ ...fleet, groups: [] }); });
  await screen.findByText('No equipment matches these filters.');
});
it('shows the status reason only for Isolated equipment (U2-C56)', async () => {
  const isolated = fleet.groups[0]!.items[0]!;
  const ready = { ...isolated, id: P2, code: 'QC02', status: { ...isolated.status, current: 'readyForOps' as const, reason: 'ok' } };
  const data = { ...fleet, groups: [{ ...fleet.groups[0]!, items: [isolated, ready] }] };
  mount('/eq/fleet', async () => data);
  await screen.findByRole('link', { name: /^QC02/ });
  const titles = [...document.querySelectorAll('[title]')].map((el) => el.getAttribute('title') ?? '');
  expect(titles.some((t) => t.includes('Reason: Manual test isolation'))).toBe(true);
  expect(titles.some((t) => t.includes('Reason: ok'))).toBe(false);
  expect(document.body.textContent).not.toContain('Reason: ok');
});
it('steps to the previous and next equipment of the same type, wrapping and keeping the panel (U2-C57)', async () => {
  const first = fleet.groups[0]!.items[0]!;
  const ids = ['44444444-4444-4444-8444-444444444444', '55555555-5555-4555-8555-555555555555'];
  const items = [first, { ...first, id: ids[0]!, code: 'QC02' }, { ...first, id: ids[1]!, code: 'QC14' }];
  const data = { ...fleet, groups: [{ ...fleet.groups[0]!, items }] };
  const { router } = mount(`/eq/equipment/${E}?panel=technical`, async path => path.startsWith('/fleet') ? data : equipmentGet(path));
  const next = await screen.findByRole('link', { name: 'Next equipment QC02' });
  expect(screen.getByRole('link', { name: 'Previous equipment QC14' }).getAttribute('href')).toBe(`/eq/equipment/${ids[1]}?panel=technical`);
  expect(next.textContent).toContain('QC02');
  fireEvent.click(next); await waitFor(() => expect(router.state.location.pathname).toBe(`/eq/equipment/${ids[0]}`));
  expect(router.state.location.search).toBe('?panel=technical');
});
