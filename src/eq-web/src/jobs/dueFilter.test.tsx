import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import { dueFromParams, dueIncomplete, dueParams, dueProblem } from './DueFilter';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const ID = '11111111-1111-4111-8111-111111111111';

function session(features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ID, userName: 'u', displayName: 'Test User', email: null }, roles: ['eq-maintenance:eq-team'],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['jobs'] }, { code: 'fac', tabs: ['jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/jobs/spare-parts' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-12-06', serverTimeUtc: '2026-12-06T00:00:00.000Z',
  } as Session;
}

function mount(path: string, routes: (p: string) => unknown, features = ['eq.jobs.view', 'fac.jobs.view', 'export.excel']) {
  const get = vi.fn(async (p: string) => routes(p));
  const work = { get, command: vi.fn() } as unknown as AdminClient;
  const s = session(features);
  const ds: EqDataSource = { getSession: async () => s, work };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { get, router };
}

const facLists = { disciplines: [], types: [], frequencies: [], picUsers: [], picNames: [], dueSoonDays: 7 };
const facRoutes = (p: string) => p === '/fac/lists' ? facLists : { items: [], nextCursor: null, total: 0, totals: {}, businessDate: '2026-12-06', dueSoonDays: 7 };
const spareRoutes = (p: string) => p.startsWith('/spare-parts') ? { rows: [], counts: { total: 0, overdue: 0, dueSoon: 0, notRecorded: 0, ok: 0 }, visibilityCounts: { all: 0, shown: 0, hidden: 0 }, dueSoonDays: 90, businessDate: '2026-12-06' } : { items: [] };
const lastCall = (get: ReturnType<typeof vi.fn>, prefix: string) => (get.mock.calls.map((c) => String(c[0])).filter((p) => p.startsWith(prefix)).at(-1) ?? '');

describe('Due filter helpers', () => {
  const from = (qs: string) => { const p = new URLSearchParams(qs); return dueFromParams((k) => p.get(k)); };
  it('keeps only known periods, dates with range, and 1 for overdue', () => {
    expect(from('due=3m&dueOverdue=1')).toEqual({ due: '3m', dueFrom: '', dueTo: '', dueOverdue: '1' });
    expect(from('due=3m&dueFrom=2026-12-01')).toEqual({ due: '3m', dueFrom: '', dueTo: '', dueOverdue: '' });
    expect(from('due=range&dueFrom=2026-12-01&dueTo=bad')).toEqual({ due: 'range', dueFrom: '2026-12-01', dueTo: '', dueOverdue: '' });
    expect(from('due=2m&dueOverdue=1')).toEqual({ due: '', dueFrom: '', dueTo: '', dueOverdue: '' });
    expect(from('dueOverdue=1').dueOverdue).toBe('');
  });
  it('builds request parameters only for a complete, valid choice', () => {
    expect(dueParams(from('due=6m&dueOverdue=1'))).toEqual({ due: '6m', dueOverdue: '1' });
    expect(dueParams(from('due=range&dueTo=2027-01-31'))).toEqual({ due: 'range', dueFrom: '', dueTo: '2027-01-31' });
    expect(dueParams(from('due=range'))).toEqual({});
    expect(dueIncomplete(from('due=range'))).toBe(true);
    expect(dueParams(from('due=range&dueFrom=2027-02-01&dueTo=2027-01-01'))).toEqual({});
    expect(dueProblem(from('due=range&dueFrom=2027-02-01&dueTo=2027-01-01'))).toMatch(/after the To date/);
    expect(dueParams(from(''))).toEqual({});
  });
});

describe('FAC Jobs: Due filter', () => {
  it('lists the periods, keeps the choice in the URL and sends it with the list and the export link', async () => {
    const { get, router } = mount('/fac/jobs?view=list', facRoutes);
    const due = await screen.findByLabelText('Due') as HTMLSelectElement;
    expect([...due.options].map((o) => [o.value, o.textContent])).toEqual([['', 'Any'], ['1m', 'Next 1 month'], ['3m', 'Next 3 months'], ['6m', 'Next 6 months'], ['12m', 'Next 12 months'], ['range', 'Between two dates']]);
    const overdue = screen.getByRole('checkbox', { name: 'Include overdue' }) as HTMLInputElement;
    expect(overdue.disabled).toBe(true);
    expect(screen.queryByLabelText('Due from')).toBeNull();
    fireEvent.change(due, { target: { value: '3m' } });
    await waitFor(() => expect(router.state.location.search).toContain('due=3m'));
    expect(overdue.disabled).toBe(false);
    fireEvent.click(overdue);
    await waitFor(() => expect(router.state.location.search).toContain('dueOverdue=1'));
    await waitFor(() => expect(lastCall(get, '/fac/jobs?')).toMatch(/due=3m.*dueOverdue=1|dueOverdue=1.*due=3m/));
    expect(screen.getByRole('link', { name: 'Export to Excel' }).getAttribute('href')).toMatch(/due=3m/);
    expect(screen.getByRole('link', { name: 'Export to Excel' }).getAttribute('href')).toMatch(/dueOverdue=1/);
    expect(screen.getByText('Filters (1 on)')).toBeTruthy();
  });

  it('shows From and To for a range, rejects From after To before any request, and clears everything with Clear filters', async () => {
    const { get, router } = mount('/fac/jobs?view=list&due=range&dueFrom=2026-12-10&dueTo=2026-12-31&dueOverdue=1', facRoutes);
    const from = await screen.findByLabelText('Due from') as HTMLInputElement;
    const to = screen.getByLabelText('Due to') as HTMLInputElement;
    expect(from.value).toBe('2026-12-10'); expect(to.value).toBe('2026-12-31');
    await waitFor(() => expect(lastCall(get, '/fac/jobs?')).toContain('dueFrom=2026-12-10'));
    expect(lastCall(get, '/fac/jobs?')).toContain('dueTo=2026-12-31');
    const calls = get.mock.calls.length;
    fireEvent.change(to, { target: { value: '2026-12-01' } });
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'The From date is after the To date.');
    expect(screen.getByText(/Change the Due dates to list jobs/)).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Export to Excel' }) as HTMLButtonElement).disabled).toBe(true);
    expect(get.mock.calls.slice(calls).some((c) => String(c[0]).startsWith('/fac/jobs?'))).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await waitFor(() => expect(router.state.location.search).toBe('?view=list'));
    expect((screen.getByLabelText('Due') as HTMLSelectElement).value).toBe('');
    expect(screen.queryByLabelText('Due from')).toBeNull();
    expect((screen.getByRole('checkbox', { name: 'Include overdue' }) as HTMLInputElement).disabled).toBe(true);
  });

  it('clears the dates when the period changes and the overdue choice when Due goes back to Any; a range waits for a date', async () => {
    const { get, router } = mount('/fac/jobs?view=board&due=range&dueFrom=2026-12-10&dueOverdue=1', facRoutes);
    await screen.findByLabelText('Due from');
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '12m' } });
    await waitFor(() => expect(router.state.location.search).not.toContain('dueFrom'));
    expect(router.state.location.search).toContain('due=12m');
    expect(router.state.location.search).toContain('dueOverdue=1');
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: 'range' } });
    expect(await screen.findByRole('status')).toHaveProperty('textContent', 'Choose a From date, a To date or both.');
    await waitFor(() => expect(lastCall(get, '/fac/jobs?')).not.toContain('due='));
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '' } });
    await waitFor(() => expect(router.state.location.search).not.toContain('due'));
  });
});

describe('EQ Jobs > Spare parts condition: Due filter', () => {
  it('sends the period to the register and the export, keeps it in the URL and clears it with Clear', async () => {
    const { get, router } = mount('/eq/jobs/spare-parts', spareRoutes);
    const due = await screen.findByLabelText('Due') as HTMLSelectElement;
    expect([...due.options].map((o) => o.value)).toEqual(['', '1m', '3m', '6m', '12m', 'range']);
    const overdue = screen.getByRole('checkbox', { name: 'Include overdue' }) as HTMLInputElement;
    expect(overdue.disabled).toBe(true);
    fireEvent.change(due, { target: { value: '6m' } });
    await waitFor(() => expect(router.state.location.search).toContain('due=6m'));
    fireEvent.click(overdue);
    await waitFor(() => expect(lastCall(get, '/spare-parts')).toMatch(/due=6m/));
    await waitFor(() => expect(lastCall(get, '/spare-parts')).toMatch(/dueOverdue=1/));
    expect(screen.getByRole('link', { name: 'Export' }).getAttribute('href')).toMatch(/due=6m.*dueOverdue=1|dueOverdue=1.*due=6m/);
    fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
    await waitFor(() => expect(router.state.location.search).toBe(''));
    expect((screen.getByLabelText('Due') as HTMLSelectElement).value).toBe('');
  });

  it('uses From and To for a range and holds the request while From is after To', async () => {
    const { get } = mount('/eq/jobs/spare-parts?due=range&dueFrom=2026-12-10&dueTo=2027-03-01', spareRoutes);
    const from = await screen.findByLabelText('Due from') as HTMLInputElement;
    await waitFor(() => expect(lastCall(get, '/spare-parts')).toContain('dueFrom=2026-12-10'));
    expect(lastCall(get, '/spare-parts')).toContain('dueTo=2027-03-01');
    const calls = get.mock.calls.length;
    fireEvent.change(from, { target: { value: '2027-04-01' } });
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'The From date is after the To date.');
    expect(get.mock.calls.slice(calls).some((c) => String(c[0]).startsWith('/spare-parts'))).toBe(false);
    expect((screen.getByRole('button', { name: 'Export' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
