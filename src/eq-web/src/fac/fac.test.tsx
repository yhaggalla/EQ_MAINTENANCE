import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import type { FacJob } from './types';

afterEach(cleanup);
const ID = '11111111-1111-4111-8111-111111111111';
const job = {
  id: ID, number: 'FAC-00001', version: 'v1', discipline: { code: 'civil', name: 'Civil' }, type: { code: 'inspection', name: 'Inspection', icon: 'inspection' },
  name: 'Inspect bollards', frequency: { code: 'monthly', label: 'Monthly' }, quantity: 4, kind: 'recurring', pic: null, mode: null, state: 'active', status: 'completed',
  flags: [], holdReason: null, currentCycle: { id: ID, version: 'c1', basis: 'rolling', periodStart: null, periodEnd: null, dueOn: '2026-12-22', dueBasis: 'lastDonePlusInterval',
    noDueReason: null, daysOverdue: null, dueInDays: 30, completedQuantity: 4, targetQuantity: 4, progressQuantity: 0, progressTargetQuantity: 4, percent: 100, sequence: 2, awaitingConfirmation: false },
  lastDoneOn: '2026-11-22', openingLastDoneOn: '2026-10-01', canEditLastDoneOn: false, jobPicture: null, remarks: null, origin: 'user', sourceRow: null, sourceSplitIndex: null,
  updatedUtc: '2026-11-22T04:00:00Z', statusChangedUtc: null, showOnDashboard: true, doneAction: null, nextDueRequired: false, createdByProfileId: ID, hasProgress: true,
} satisfies FacJob;
const lists = { disciplines: [job.discipline], types: [job.type], frequencies: [{ code: 'monthly', label: 'Monthly' }], picUsers: [], picNames: [], dueSoonDays: 7 };
function mount(path: string, features: string[], fixture = job as FacJob) {
  const session = { application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ID, userName: 'test', displayName: 'Test', email: null }, roles: ['eq-maintenance:fac-team'],
    access: { policyVersion: 1, features, sections: [{ code: 'fac', tabs: ['jobs'] }], admin: false, noAccess: false, defaultLanding: '/fac/jobs' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-22', serverTimeUtc: '2026-11-22T04:00:00Z' } as Session;
  let currentJob: FacJob = fixture;
  const command = vi.fn(async () => { currentJob = { ...currentJob, version: 'v2' }; return {}; });
  const work = { get: vi.fn(async (p: string) => p === '/fac/lists' ? lists : p.startsWith('/fac/jobs?')
    ? { items: [job], nextCursor: null, total: 1, totals: { completed: 1 }, businessDate: '2026-11-22', dueSoonDays: 7 }
    : { job: currentJob, timeline: [], previousCycles: [], moreCycles: false, jobPictures: [], readOnly: !features.includes('fac.work') }), command } as unknown as AdminClient;
  const ds: EqDataSource = { getSession: async () => session, work };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { command, work, router };
}

it('uses next-cycle progress for the update form and asks before completion', async () => {
  const { command } = mount(`/fac/jobs/${ID}`, ['fac.jobs.view', 'fac.work']);
  fireEvent.click(await screen.findByRole('button', { name: 'Update progress' }));
  expect(screen.getByText(/4 remaining/)).toBeTruthy();
  fireEvent.click(screen.getByRole('checkbox', { name: 'All done (4)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save update' }));
  expect(command).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Confirm completion' }));
  await waitFor(() => expect(command).toHaveBeenCalled());
  expect(command.mock.calls[0]).toEqual(['POST', `/fac/jobs/${ID}/progress`, expect.objectContaining({ allDone: true, confirmCompletion: true, cycleVersion: 'c1' }), expect.any(String)]);
});

it('preserves opening last-done on a master edit after completion', async () => {
  const { command } = mount(`/fac/jobs/${ID}`, ['fac.jobs.view', 'fac.work', 'fac.masterList.manage']);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit job details' }));
  const opening = screen.getByLabelText(/^Opening last done date/) as HTMLInputElement;
  expect(opening.value).toBe('2026-10-01'); expect(opening.disabled).toBe(true);
  // U2-C01: the edit form is the approved dialog; Save changes sends the same body.
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(command).toHaveBeenCalledWith('PUT', `/fac/jobs/${ID}`, expect.objectContaining({ lastDoneOn: '2026-10-01' })));
});

it('hides writers from a reader and keeps filter/search values in the URL and export link', async () => {
  const { router } = mount('/fac/jobs?view=all&layout=list&discipline=civil&q=bollards', ['fac.jobs.view', 'export.excel']);
  await screen.findByText('Inspect bollards');
  expect(screen.queryByRole('button', { name: 'Update progress' })).toBeNull();
  expect(screen.getByRole('link', { name: 'Export to Excel' }).getAttribute('href')).toContain('discipline=civil');
  fireEvent.change(screen.getByLabelText('Search'), { target: { value: 'mooring' } });
  expect(router.state.location.search).toContain('q=mooring');
});

it('keeps one master editor after an Admin version refresh alongside the due-date editor', async () => {
  const { command } = mount(`/fac/jobs/${ID}`, ['fac.jobs.view', 'fac.work', 'fac.masterList.manage', 'fac.work.admin']);
  fireEvent.click(await screen.findByRole('button', { name: 'Edit job details' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(command).toHaveBeenCalled());
  await screen.findByRole('button', { name: 'Edit job details' });
  expect(screen.getAllByRole('button', { name: 'Edit job details' })).toHaveLength(1);
});

it('sends a next due date for an Admin running-hours completion correction', async () => {
  const { command } = mount(`/fac/jobs/${ID}`, ['fac.jobs.view', 'fac.work', 'fac.work.admin'], {
    ...job, frequency: { code: 'running-hours', label: 'Running hours' }, status: 'inProgress', nextDueRequired: true,
  });
  fireEvent.click(await screen.findByText('Correct the current cycle'));
  fireEvent.click(screen.getByLabelText('Complete'));
  const nextDue = screen.getByLabelText(/^Next due date/) as HTMLInputElement;
  expect(nextDue.required).toBe(true);
  fireEvent.change(nextDue, { target: { value: '2026-12-23' } });
  fireEvent.change(screen.getByLabelText('Reason (required)'), { target: { value: 'Verified completed work' } });
  fireEvent.submit(screen.getByRole('form', { name: 'Correct cycle' }));
  await waitFor(() => expect(command).toHaveBeenCalledWith('POST', `/admin/fac/cycles/${ID}/corrections`,
    expect.objectContaining({ cycle: expect.objectContaining({ complete: true, nextDueOn: '2026-12-23' }) })));
});
