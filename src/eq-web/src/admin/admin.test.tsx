import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';

const ADMIN_FEATURES = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'eq.work.admin', 'fac.dashboard.view', 'fac.jobs.view', 'fac.work', 'export.excel', 'admin.access'];

function adminSession(): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: '11111111-1111-4111-8111-111111111111', userName: 'admin', displayName: 'Admin User', email: null },
    roles: ['eq-maintenance:admin'],
    access: { policyVersion: 1, features: ADMIN_FEATURES, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }, { code: 'fac', tabs: ['dashboard', 'jobs'] }], admin: true, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {},
    settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-22',
    serverTimeUtc: '2026-11-22T00:00:00.000Z',
  };
}

function mount(path: string, admin: AdminClient) {
  const ds: EqDataSource = { getSession: async () => adminSession(), admin };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(
    <DataSourceContext.Provider value={ds}>
      <QueryClientProvider client={createEqQueryClient()}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </DataSourceContext.Provider>,
  );
}

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const types = [{ id: 't-qc', code: 'QC', name: 'Quay crane (QC)', active: true, sortOrder: 10, origin: 'referenceImport', version: 'v' }];

describe('Admin equipment registration', () => {
  it('has no preselected status and sends the explicit choice with the Isolated reason', async () => {
    const command = vi.fn(async () => ({}));
    const admin: AdminClient = {
      get: vi.fn(async (path: string) => (path.startsWith('/admin/equipment') ? { items: [], total: 0 } : path === '/equipment-types' ? types : [])) as AdminClient['get'],
      command: command as unknown as AdminClient['command'],
    };
    mount('/admin/eq/equipment', admin);
    fireEvent.click(await screen.findByRole('button', { name: 'Register equipment' }));
    const form = screen.getByRole('heading', { name: 'Register equipment' }).closest('form')!;
    const submit = within(form).getByRole('button', { name: 'Register' }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const radios = within(form).getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(2);
    expect(radios.every((r) => !r.checked)).toBe(true);
    fireEvent.change(within(form).getByLabelText('Equipment code'), { target: { value: 'QC-TEST-1' } });
    await within(form).findByRole('option', { name: /QC - Quay crane/ });
    fireEvent.change(within(form).getByLabelText('Type'), { target: { value: 't-qc' } });
    fireEvent.click(within(form).getByLabelText(/Isolated/));
    fireEvent.change(within(form).getByLabelText('Reason for Isolated'), { target: { value: 'Synthetic reason' } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    await waitFor(() => expect(command).toHaveBeenCalledOnce());
    const [method, path, body] = command.mock.calls[0] as unknown as [string, string, Record<string, unknown>];
    expect([method, path]).toEqual(['POST', '/admin/equipment']);
    expect(body).toMatchObject({ code: 'QC-TEST-1', equipmentTypeId: 't-qc', initialStatus: 'isolated', initialStatusReason: 'Synthetic reason', commissionedOn: null });
  });
});

describe('Admin Access matrix', () => {
  const roles = [{ code: 'eq-maintenance:admin', label: 'Admin' }, { code: 'eq-maintenance:management', label: 'Management' }];
  const features = [{ key: 'eq.jobs.view', label: 'EQ Jobs tab' }, { key: 'eq.work', label: 'EQ work and manual status' }];
  const matrix = {
    version: 3, policyVersion: 3, roles, features,
    cells: [
      { roleCode: 'eq-maintenance:admin', featureKey: 'eq.jobs.view', state: 'fixedOn', isOn: true, isDefault: true, defaultOn: true, updatedBy: null, updatedUtc: null },
      { roleCode: 'eq-maintenance:management', featureKey: 'eq.jobs.view', state: 'toggle', isOn: true, isDefault: true, defaultOn: true, updatedBy: null, updatedUtc: null },
      { roleCode: 'eq-maintenance:admin', featureKey: 'eq.work', state: 'fixedOn', isOn: true, isDefault: true, defaultOn: true, updatedBy: null, updatedUtc: null },
      { roleCode: 'eq-maintenance:management', featureKey: 'eq.work', state: 'notAllowed', isOn: false, isDefault: true, defaultOn: false, updatedBy: null, updatedUtc: null },
    ],
  };

  it('offers only toggleable cells and saves the change set with the matrix version', async () => {
    const command = vi.fn(async () => matrix);
    const admin: AdminClient = {
      get: vi.fn(async (path: string) => (path.startsWith('/admin/access/changes') ? { items: [] } : matrix)) as AdminClient['get'],
      command: command as unknown as AdminClient['command'],
    };
    mount('/admin/access', admin);
    const table = await screen.findByTestId('access-matrix');
    expect(within(table).getAllByRole('checkbox')).toHaveLength(1);
    expect(within(table).getByText('Not allowed')).toBeTruthy();
    expect(within(table).getAllByText('Always')).toHaveLength(2);
    fireEvent.click(within(table).getByLabelText('EQ Jobs tab for Management'));
    fireEvent.click(screen.getByRole('button', { name: 'Save 1 change' }));
    await waitFor(() => expect(command).toHaveBeenCalledOnce());
    expect(command.mock.calls[0]).toEqual(['PUT', '/admin/access', { version: 3, changes: [{ roleCode: 'eq-maintenance:management', featureKey: 'eq.jobs.view', isOn: false }], reason: null }]);
  });
});

describe('Admin template review', () => {
  it('lists draft templates with their drawing and manifest sources and confirms the selection', async () => {
    const model = {
      id: 'm1', code: 'CICT-J526A-STS', name: 'J526A', description: null, status: 'draft', templateRevision: 1, origin: 'referenceImport',
      type: { id: 't-qc', code: 'QC', name: 'Quay crane' }, version: 'mv',
      counts: { draftTemplates: 1, confirmedTemplates: 0, deactivatedTemplates: 0, applicableSubs: 1, associatedEquipment: 0 },
      sceneVersions: [{ id: 'sv1', sceneModelCode: 'cict-j526a-sts-scene', version: 1, revision: 20, status: 'validated', registeredUtc: '2026-11-22T00:00:00Z' }],
    };
    const templates = {
      model: { id: 'm1', code: 'CICT-J526A-STS', status: 'draft', templateRevision: 1, version: 'mv' },
      templates: [{
        id: 'tp1', semanticKey: 'hoist.drive.motor.a', subDefinitionId: 's011', subCode: '011', subName: 'Hoist', mainCode: '01', mainName: 'Hoist', displayName: 'Main hoist motor A',
        kind: 'serialized', category: 'component', uom: 'ea', nominalQuantity: 1,
        sources: { origin: 'sceneManifest', nodeKey: 'hoist.drive.motor.a', sceneVersion: 1, provenance: { kind: 'drawing-derived', sources: [{ drawing: 'J526A0300', pdfPage: 1 }] } },
        status: 'draft', sortOrder: 10, sparePartTypeId: null, applicability: 'applicable', instantiatedPositions: 0, version: 'tv',
      }],
    };
    const command = vi.fn(async () => ({ confirmed: 1 }));
    const admin: AdminClient = {
      get: vi.fn(async (path: string) => (path.includes('position-templates') ? templates : path.includes('spare-part-types') ? [] : model)) as AdminClient['get'],
      command: command as unknown as AdminClient['command'],
    };
    mount('/admin/eq/models/m1/templates', admin);
    const table = await screen.findByTestId('template-review');
    expect(within(table).getByText('hoist.drive.motor.a')).toBeTruthy();
    expect(within(table).getByText(/J526A0300 p1/)).toBeTruthy();
    fireEvent.click(within(table).getByLabelText('Select hoist.drive.motor.a'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm 1 selected' }));
    await waitFor(() => expect(command).toHaveBeenCalledOnce());
    expect(command.mock.calls[0]).toEqual(['POST', '/admin/equipment-models/m1/position-templates/confirm', { templateIds: ['tp1'] }]);
  });
});
