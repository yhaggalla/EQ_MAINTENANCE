import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import { classifyBackdate } from './backdate';

/**
 * Repair-U2ac2 A4 (D-534): back-dated job completion lines follow the register's direct rule. An Admin, HOD or EQ Section Head
 * completes them with a required reason (sent as `reason`); an EQ Team member is told to use the register request. Lines before an
 * app event's date, or back-dated before the Commissioned on, are refused for everyone (D-532, D-533).
 */
const ME = '22222222-2222-4222-8222-222222222222';
const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'];

function session(level: 'user' | 'sectionHead'): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ME, userName: 'u', displayName: 'Test User', email: null },
    roles: ['eq-maintenance:eq-team'],
    engineering: { department: 'Engineering', section: 'EQ', level, approvals: true },
    access: { policyVersion: 1, features: EQ_TEAM, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {},
    settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-22',
    serverTimeUtc: '2026-11-22T00:00:00.000Z',
  };
}

const actor = { profileId: ME, displayName: 'Test User' };
const job = {
  id: 'j1', number: 'EQJ-2026-000001', version: 'jv1', equipment: { id: 'e1', code: 'QC01', type: 'QC' }, equipmentTypeCode: null,
  target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null, breadcrumb: [{ level: 'equipment', id: 'e1', code: 'QC01', name: 'QC01' }] },
  kind: 'replacement', title: 'Replace hoist motor', workStatus: 'pending', isCancelled: false, priority: null, plannedOn: null, completedOn: null, responsiblePerson: null,
  createdBy: actor, createdUtc: '2026-11-21T03:00:00Z', createdOn: '2026-11-21', updatedUtc: '2026-11-21T03:00:00Z', lineCount: 0, committedLineCount: 0,
  progressPercent: 0, progressUpdatedOn: null, progressNote: null, showOnDashboard: true, reopenCount: 0,
  description: null, completion: null, cancellation: null, lines: [], progress: [], corrections: [], members: null,
};
const position = { id: 'p1', semanticKey: 'hoist.motor.a', displayName: 'Hoist motor A', kind: 'serialized', uom: 'ea', nominalQuantity: 1, isMajorSparePart: true };
const selectable = { equipmentId: 'e1', code: 'QC01', lifecycle: 'active', mains: [{ instanceId: 'm1', code: '01', name: 'Main hoist', subs: [{ instanceId: 's1', code: '011', name: 'Drive', positions: [position] }] }] };
type Floor = { latestRecordedOn: string | null; eventFloorOn: string | null; commissionedOn: string | null };
const floor: Floor = { latestRecordedOn: '2026-06-01', eventFloorOn: '2025-01-01', commissionedOn: '2024-01-01' };

function mount(level: 'user' | 'sectionHead', dateFloor: Floor = floor) {
  const command = vi.fn(async () => ({}));
  const state = { position, current: [], newestOpenInstallationId: null, knownInstalledQuantity: 0, latestEventDate: dateFloor.eventFloorOn, emptyState: null, dateFloor };
  const routes: Record<string, unknown> = { '/jobs/j1': job, '/catalog/selectable': selectable, '/equipment/e1/positions/p1/installations': state };
  const work = {
    get: vi.fn(async (path: string) => {
      const key = Object.keys(routes).find((k) => path.startsWith(k));
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      return routes[key];
    }) as AdminClient['get'],
    command: command as unknown as AdminClient['command'],
  };
  const s = session(level);
  const ds: EqDataSource = { getSession: async () => s, work };
  render(
    <DataSourceContext.Provider value={ds}>
      <QueryClientProvider client={createEqQueryClient()}>
        <RouterProvider router={createMemoryRouter(buildRoutes(), { initialEntries: ['/eq/jobs/special/j1'] })} />
      </QueryClientProvider>
    </DataSourceContext.Provider>,
  );
  return command;
}

async function completeForm(replacedOn: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Complete...' }));
  const form = within(await screen.findByRole('dialog', { name: /Complete job/ }));
  fireEvent.change(await form.findByLabelText('Completion note *'), { target: { value: 'Motor replaced' } });
  await form.findByRole('option', { name: /Hoist motor A/ });
  fireEvent.change(form.getByLabelText('Main-part position'), { target: { value: 'p1' } });
  await form.findByText(/Currently installed:/);
  fireEvent.change(form.getByLabelText('Installed item description'), { target: { value: 'New motor' } });
  fireEvent.change(form.getByLabelText(/^Replaced on/), { target: { value: replacedOn } });
  return form;
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('classifies a date against the floor', () => {
  expect(['2026-06-01', '2026-05-31', '2024-12-31', '2023-12-31', ''].map((d) => classifyBackdate(d, floor))).toEqual(['none', 'backdated', 'belowEvent', 'belowEvent', 'none']);
  expect(classifyBackdate('2023-12-31', { ...floor, eventFloorOn: null })).toBe('beforeCommissioning');
  expect(classifyBackdate('2023-12-31', { ...floor, eventFloorOn: null, commissionedOn: null })).toBe('backdated');
  expect(classifyBackdate('2000-01-01', { latestRecordedOn: null, eventFloorOn: null, commissionedOn: null })).toBe('none');
});

it('lets an EQ Section Head complete a back-dated line with a required reason sent with the completion', async () => {
  const command = mount('sectionHead');
  const form = await completeForm('2026-05-01');
  expect((await form.findByTestId('backdated-lines-note')).textContent).toContain('you record it directly (self-authorised)');
  expect(form.getByTestId('line-backdated').textContent).toBe('Back-dated: before the latest recorded date of this part (2026-06-01).');
  const button = form.getByRole<HTMLButtonElement>('button', { name: 'Complete job' });
  expect(button.disabled).toBe(true);
  fireEvent.change(form.getByLabelText('Reason for the back-dated line *'), { target: { value: 'Job card 2026-118 found' } });
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await waitFor(() => expect(command).toHaveBeenCalledTimes(1));
  const body = (command.mock.calls[0] as unknown as [string, string, { reason?: string; lines: Array<{ replacedOn: string }> }])[2];
  expect((command.mock.calls[0] as unknown as [string, string])[1]).toBe('/jobs/j1/complete');
  expect(body.lines[0]!.replacedOn).toBe('2026-05-01');
  expect(body.reason).toBe('Job card 2026-118 found');
});

it('tells an EQ Team member to use the register request and blocks the completion of a back-dated line', async () => {
  const command = mount('user');
  const form = await completeForm('2026-05-01');
  expect((await form.findByTestId('backdated-lines-note')).textContent).toContain('Only an Admin, HOD or EQ Section Head completes such a line');
  expect(form.queryByLabelText('Reason for the back-dated line *')).toBeNull();
  expect(form.getByRole<HTMLButtonElement>('button', { name: 'Complete job' }).disabled).toBe(true);
  // On the latest recorded date: no reason, no reason in the body.
  fireEvent.change(form.getByLabelText(/^Replaced on/), { target: { value: '2026-06-01' } });
  expect(form.queryByTestId('backdated-lines-note')).toBeNull();
  fireEvent.click(form.getByRole('button', { name: 'Complete job' }));
  await waitFor(() => expect(command).toHaveBeenCalledTimes(1));
  expect(Object.keys((command.mock.calls[0] as unknown as [string, string, object])[2])).not.toContain('reason');
});

it('refuses a line before the latest app event or before the Commissioned on, for a Section Head too', async () => {
  mount('sectionHead');
  let form = await completeForm('2024-12-31');
  expect(await form.findByText('Not before the latest recorded replacement at this position (2025-01-01).')).toBeTruthy();
  expect(form.getByLabelText(/^Replaced on/).getAttribute('min')).toBe('2025-01-01');
  expect(form.queryByLabelText('Reason for the back-dated line *')).toBeNull();
  expect(form.getByRole<HTMLButtonElement>('button', { name: 'Complete job' }).disabled).toBe(true);
  cleanup();
  mount('sectionHead', { ...floor, eventFloorOn: null });
  form = await completeForm('2023-12-31');
  expect(await form.findByText("Not before the equipment's Commissioned on date (2024-01-01).")).toBeTruthy();
  expect(form.getByRole<HTMLButtonElement>('button', { name: 'Complete job' }).disabled).toBe(true);
});
