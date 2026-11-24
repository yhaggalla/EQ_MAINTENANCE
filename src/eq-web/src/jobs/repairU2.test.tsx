// Repair-U2: EQ Jobs > Technical data (U2-C02, D-353) and the U1-C51 Add special job dialog (U2-C03).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import { ApiError } from '../api/errors';
import type { RoleCode, Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';

const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'export.excel'];
const MANAGEMENT = ['eq.fleet.view', 'eq.jobs.view', 'export.excel'];
const ME = '22222222-2222-4222-8222-222222222222';
const MODEL = '33333333-3333-4333-8333-333333333333';

function session(role: RoleCode, features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ME, userName: 'u', displayName: 'Test User', email: null }, roles: [role],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-23', serverTimeUtc: '2026-11-23T00:00:00.000Z',
  };
}
function client(routes: Record<string, unknown>, command = vi.fn(async () => ({}))): AdminClient {
  return {
    get: vi.fn(async (path: string) => { const key = Object.keys(routes).find((k) => path.startsWith(k)); if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`); return routes[key]; }) as AdminClient['get'],
    command: command as unknown as AdminClient['command'],
  };
}
function mount(path: string, work: AdminClient, s: Session) {
  const ds: EqDataSource = { getSession: async () => s, work };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return router;
}
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const by = { profileId: ME, displayName: 'Test User' };
const technical = {
  models: [{ id: MODEL, code: 'CICT-J526A-STS', name: 'CICT 12 STS crane drawing family (J526A)' }], model: { id: MODEL, code: 'CICT-J526A-STS', name: 'CICT 12 STS crane drawing family (J526A)' }, groups: [],
  items: [
    { code: 'total-lift-height', label: 'Total lift height', unit: 'm', use: 'major', dataType: 'number', origin: 'referenceImport', condition: 'Not overall crane height', mechanismCode: null, conflict: false,
      effective: { value: 63.5, unit: 'm', basis: 'recordedValue' }, observations: [{ id: 'o1', value: 63, unit: 'm', condition: null, drawingNumber: 'J526A00', pdfPage: 1, verification: 'drawing', sources: [] }],
      current: { id: 'v2', value: 63.5, unit: 'm', basis: 'recordedValue', reason: 'Measured after rail works', sourceNote: 'Survey sheet 4', by, utc: '2026-11-23T05:00:00Z', supersededUtc: null },
      history: [{ id: 'v1', value: 63.2, unit: 'm', basis: 'recordedValue', reason: 'First survey', sourceNote: null, by, utc: '2026-11-22T05:00:00Z', supersededUtc: '2026-11-23T05:00:00Z' }] },
    { code: 'gantry-speed', label: 'Gantry speed', unit: 'm/min', use: 'technical', dataType: 'number', origin: 'referenceImport', condition: null, mechanismCode: null, conflict: true,
      effective: { value: null, unit: 'm/min', basis: 'unresolvedConflict' }, observations: [{ id: 'o2', value: 46, unit: 'm/min', condition: null, drawingNumber: 'J526A00', pdfPage: 1, verification: 'drawing', sources: [] }, { id: 'o3', value: 45.5, unit: 'm/min', condition: null, drawingNumber: 'J526A0300', pdfPage: 1, verification: 'drawing', sources: [] }],
      current: null, history: [] },
  ],
};

describe('EQ Jobs > Technical data (U2-C02)', () => {
  it('EQ Team records a value with reason and source against the current value; conflicts stay an Admin decision', async () => {
    const command = vi.fn(async () => ({}));
    mount('/eq/jobs/technical', client({ '/eq/technical-data': technical, '/equipment': { items: [] } }, command), session('eq-maintenance:eq-team', EQ_TEAM));
    const table = await screen.findByTestId('technical-data');
    const conflictRow = within(table).getByText('Gantry speed').closest('tr')!;
    expect(within(conflictRow).getByText('Unresolved conflict')).toBeTruthy();
    expect(within(conflictRow).getByText('Admin decision')).toBeTruthy();
    expect(within(conflictRow).queryByRole('button')).toBeNull();
    const row = within(table).getByText('Total lift height').closest('tr')!;
    expect(within(row).getByText(/Recorded value: 63.5/)).toBeTruthy();
    expect(within(table).getByText('Earlier values and edits (1)')).toBeTruthy(); // the earlier value is kept and listed
    fireEvent.click(within(row).getByRole('button', { name: /Adjust value/ }));
    const dialog = await screen.findByRole('dialog', { name: /Change value - Total lift height/ });
    const save = within(dialog).getByRole('button', { name: 'Record value' }) as HTMLButtonElement;
    fireEvent.change(within(dialog).getByLabelText(/^Value/), { target: { value: '63' } });
    expect(save.disabled).toBe(true); // a reason is required
    fireEvent.change(within(dialog).getByLabelText(/^Source/), { target: { value: 'J526A00 p1' } });
    fireEvent.change(within(dialog).getByLabelText(/^Reason/), { target: { value: 'Back to the drawing value' } });
    fireEvent.click(save);
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/eq/technical-data/values', { modelId: MODEL, parameterCode: 'total-lift-height', value: '63', sourceNote: 'J526A00 p1', reason: 'Back to the drawing value', expectedCurrentValueId: 'v2' }));
  });

  it('Management reads the same table without any action', async () => {
    mount('/eq/jobs/technical', client({ '/eq/technical-data': technical, '/equipment': { items: [] } }), session('eq-maintenance:management', MANAGEMENT));
    const table = await screen.findByTestId('technical-data');
    expect(within(table).queryByRole('button', { name: /Adjust value/ })).toBeNull();
    expect(within(table).queryByText('Action')).toBeNull();
  });
});

describe('Add special job dialog (U1-C51, U2-C03)', () => {
  const equipment = { items: [{ id: 'q1', code: 'SYN-QC01', name: null, type: 'QC', lifecycle: 'active', model: 'CICT-J526A-STS' }, { id: 'q2', code: 'SYN-QC02', name: null, type: 'QC', lifecycle: 'active', model: null }, { id: 'r1', code: 'SYN-RTG01', name: null, type: 'RTG', lifecycle: 'active', model: null }] };
  const routes = { '/jobs/board-counts': { pending: 0, current: 0, completed: 0, cancelled: 0 }, '/jobs': { items: [], total: 0 }, '/equipment': equipment, '/catalog/selectable': { equipmentId: 'q1', code: 'SYN-QC01', lifecycle: 'active', mains: [] } };

  it('EQ type then Equipment with "All <type> equipment" creates one type-wide Project', async () => {
    const command = vi.fn(async () => ({ id: 'new' }));
    mount('/eq/jobs/special', client(routes, command), session('eq-maintenance:eq-team', EQ_TEAM));
    fireEvent.click((await screen.findByText('Add special job')).closest('button')!);
    const dialog = await screen.findByRole('dialog', { name: 'Add special job' });
    fireEvent.change(within(dialog).getByLabelText(/^EQ type/), { target: { value: 'QC' } });
    const eq = within(dialog).getByLabelText(/^Equipment/) as HTMLSelectElement;
    expect([...eq.options].map((o) => o.textContent)).toEqual(['Choose equipment', 'All QC equipment', 'SYN-QC01', 'SYN-QC02 (no verified model)']); // Repair-U2c F7
    fireEvent.change(eq, { target: { value: 'all' } });
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Project' }));
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'LED floodlight upgrade' } });
    expect(within(dialog).getByText(/One shared job for all active QC equipment/)).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create job' }));
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/jobs', expect.objectContaining({ equipmentId: null, equipmentTypeCode: 'QC', kind: 'project', title: 'LED floodlight upgrade', target: { level: 'equipment' }, initialStatus: 'pending' })));
  });

  it('one equipment Project keeps the equipment and its whole-equipment target; Management gets no add action', async () => {
    const command = vi.fn(async () => ({ id: 'new' }));
    mount('/eq/jobs/special', client(routes, command), session('eq-maintenance:eq-team', EQ_TEAM));
    fireEvent.click((await screen.findByText('Add special job')).closest('button')!);
    const dialog = await screen.findByRole('dialog', { name: 'Add special job' });
    fireEvent.change(within(dialog).getByLabelText(/^Equipment/), { target: { value: 'q2' } });
    expect((within(dialog).getByLabelText(/^EQ type/) as HTMLSelectElement).value).toBe('QC');
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Project' }));
    fireEvent.change(within(dialog).getByLabelText(/^Title/), { target: { value: 'Boom cable renewal' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create job' }));
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/jobs', expect.objectContaining({ equipmentId: 'q2', equipmentTypeCode: null, kind: 'project', target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null } })));
    cleanup();
    mount('/eq/jobs/special', client(routes), session('eq-maintenance:management', MANAGEMENT));
    await screen.findByTestId('job-board');
    expect(screen.queryByText('Add special job')).toBeNull();
    expect(screen.getByText('Read-only')).toBeTruthy();
  });
});
