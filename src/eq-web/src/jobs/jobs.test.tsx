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

const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'];
const MANAGEMENT = ['eq.fleet.view', 'eq.jobs.view', 'fac.dashboard.view', 'fac.jobs.view', 'export.excel'];
const ME = '22222222-2222-4222-8222-222222222222';

function session(role: RoleCode, features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: ME, userName: 'u', displayName: 'Test User', email: null },
    roles: [role],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {},
    settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-11-22',
    serverTimeUtc: '2026-11-22T00:00:00.000Z',
  };
}

function mount(path: string, work: AdminClient, s: Session = session('eq-maintenance:eq-team', EQ_TEAM)) {
  const ds: EqDataSource = { getSession: async () => s, work };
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

const actor = { profileId: ME, displayName: 'Test User' };
const row = (over: object) => ({
  equipment: { id: 'e1', code: 'QC01', type: 'QC', lifecycle: 'active', commissionedOn: null },
  position: { id: 'p1', semanticKey: 'hoist.motor.a', displayName: 'Hoist motor A', mainCode: '01', subCode: '011', kind: 'serialized', uom: 'ea', state: 'active' },
  sparePartType: { id: 't1', code: 'motor', name: 'Motor' }, condition: 'original', brand: null, modelOrPartNumber: null, serialNumber: null, itemDescription: 'Motor',
  replacedOn: null, replacedPartial: false, expectedLifeMonths: 120, expectedLifeSource: 'type', nextPredictedReplacement: null, predictionUnavailableReason: 'commissioningDateUnknown',
  flag: null, predictionNote: '', remarks: null, currentInstallationId: 'i1', revision: 1, lastSource: 'registerAdd', updatedUtc: null, updatedBy: null, version: 'v1', ...over,
});
const job = (over: object) => ({
  id: 'j1', number: 'EQJ-2026-000001', version: 'jv1', equipment: { id: 'e1', code: 'QC01', type: 'QC' }, equipmentTypeCode: null,
  target: { level: 'equipment', mainInstanceId: null, subInstanceId: null, partPositionId: null, breadcrumb: [{ level: 'equipment', id: 'e1', code: 'QC01', name: 'QC01' }] },
  kind: 'replacement', title: 'Replace hoist motor', workStatus: 'pending', isCancelled: false, priority: null, plannedOn: null, completedOn: null, responsiblePerson: null,
  createdBy: actor, createdUtc: '2026-11-21T03:00:00Z', createdOn: '2026-11-21', updatedUtc: '2026-11-21T03:00:00Z', lineCount: 0, committedLineCount: 0,
  progressPercent: 0, progressUpdatedOn: null, progressNote: null, showOnDashboard: true, reopenCount: 0,
  description: null, completion: null, cancellation: null, lines: [], progress: [], corrections: [], members: null, ...over,
});

/** Row "Update" buttons of the EQ status board (accessible name "Update status of <code>"); found by their text for speed in jsdom. */
async function statusButtons(): Promise<HTMLButtonElement[]> {
  return (await screen.findAllByText(/^status of QC0\d$/)).map((span) => span.closest('button') as HTMLButtonElement);
}

function client(routes: Record<string, unknown>, command = vi.fn(async () => ({}))): AdminClient {
  return {
    get: vi.fn(async (path: string) => {
      const key = Object.keys(routes).find((k) => path.startsWith(k));
      if (!key) throw new ApiError(404, 'not_found', `no stub for ${path}`);
      return routes[key];
    }) as AdminClient['get'],
    command: command as unknown as AdminClient['command'],
  };
}

const componentGroups = [
  { id: 'mg1', name: 'Hoist', parentId: null, level: 1 },
  { id: 'ag1', name: 'Drive', parentId: 'mg1', level: 2 },
  { id: 'sg1', name: 'Motor', parentId: 'ag1', level: 3 },
  { id: 'sg2', name: 'Brake', parentId: 'ag1', level: 3 },
  { id: 'mg2', name: 'Trolley', parentId: null, level: 1 },
  { id: 'ag2', name: 'Travel', parentId: 'mg2', level: 2 },
];

describe('EQ Jobs: Spare parts condition', () => {
  it.each([
    ['main=m1', 'mainId=m1', ['Motor A', 'Motor B']],
    ['sub=s1', 'subId=s1', ['Motor A']],
    ['part=p1', 'positionId=p1', ['Motor A']],
  ])('requests rows and totals for the equipment scope %s', async (scope, serverScope, expected) => {
    const entries = [['p1', 'Motor A'], ['p2', 'Motor B'], ['p3', 'Brake C']].map(([id, displayName]) => row({ position: { ...row({}).position, id, displayName } }));
    const path = `/spare-parts?equipmentId=e1&${serverScope}`;
    const work = client({
      [path]: { rows: entries.filter(entry => expected.includes(entry.position.displayName!)),
        counts: { total: expected.length, ok: expected.length, overdue: 0, dueSoon: 0, notRecorded: 0 }, dueSoonDays: 90, businessDate: '2026-11-22' },
      '/equipment': { items: [] },
    });
    mount(`/eq/jobs/spare-parts?equipment=e1&${scope}`, work);
    const table = within(await screen.findByTestId('spare-parts-table'));
    for (const entry of entries) expect(!!table.queryByText(entry.position.displayName)).toBe(expected.includes(entry.position.displayName!));
    expect(screen.getByRole('option', { name: `OK (${expected.length})` })).toBeTruthy();
    expect(work.get).toHaveBeenCalledWith(path, expect.any(AbortSignal));
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Export' }).disabled).toBe(true);
  });

  it.each(['&main=m1', '&sub=s1', '&part=p1', '&part=registered', '', '&group=sg1'])('preselects the asset and constrains all three hierarchy levels for equipment=e1%s', async (scope) => {
    mount(`/eq/jobs/spare-parts?equipment=e1${scope}`, client({
      '/spare-parts': { rows: [], dueSoonDays: 90, businessDate: '2026-11-22' },
      '/equipment/e1/component-groups': { groups: componentGroups },
      '/equipment': { items: [row({}).equipment] },
      '/catalog/selectable': { equipmentId: 'e1', mains: [] },
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Add major component' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add major component - QC01' }));
    const equipment = dialog.getByLabelText<HTMLSelectElement>('Equipment');
    const mechanism = dialog.getByLabelText<HTMLSelectElement>('Mechanism');
    const assembly = dialog.getByLabelText<HTMLSelectElement>('Major Assembly');
    const sub = dialog.getByLabelText<HTMLSelectElement>('Sub Assembly');
    expect(equipment.value).toBe('e1');
    expect(assembly.disabled).toBe(true);
    expect(sub.disabled).toBe(true);
    await dialog.findByRole('option', { name: 'Hoist' });
    fireEvent.change(mechanism, { target: { value: 'mg1' } });
    expect([...assembly.options].slice(1).map(option => option.text)).toEqual(['Drive']);
    fireEvent.change(assembly, { target: { value: 'ag1' } });
    expect([...sub.options].slice(1).map(option => option.text)).toEqual(['Motor', 'Brake']);
    fireEvent.change(sub, { target: { value: 'sg2' } });
    fireEvent.change(mechanism, { target: { value: 'mg2' } });
    expect(assembly.value).toBe('');
    expect(sub.value).toBe('');
    expect(sub.disabled).toBe(true);
    expect([...assembly.options].slice(1).map(option => option.text)).toEqual(['Travel']);
    expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Add major component' }).disabled).toBe(true);
  });

  it('requires a component and replacement date, sends quantity and life, and displays the validation error', async () => {
    const command = vi.fn(async () => ({})).mockRejectedValueOnce(new ApiError(422, 'validation_failed', 'One or more fields are invalid.', null, { name: ['Component name is already in use.'] }));
    const work = client({
      '/spare-parts': { rows: [], dueSoonDays: 90, businessDate: '2026-11-22' },
      '/equipment/e1/component-groups': { groups: componentGroups },
      '/equipment': { items: [row({}).equipment] },
    }, command);
    mount('/eq/jobs/spare-parts?equipment=e1&part=p1', work);
    fireEvent.click(await screen.findByRole('button', { name: 'Add major component' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Add major component - QC01' }));
    await dialog.findByRole('option', { name: 'Hoist' });
    for (const [field, value] of [['Mechanism', 'mg1'], ['Major Assembly', 'ag1'], ['Sub Assembly', 'sg1'], ['Condition', 'replaced'],
      ['Qty', '2'], ['Expected life (months)', '59.6'], ['Type / Spec', 'ABC-123'], ['Brand', 'ZPMC'], ['Remarks', 'Fit checked']] as const) {
      fireEvent.change(dialog.getByLabelText(field), { target: { value } });
    }
    const add = dialog.getByRole<HTMLButtonElement>('button', { name: 'Add major component' });
    expect(add.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText('Major Component'), { target: { value: 'Sheave set' } });
    expect(add.disabled).toBe(true);
    fireEvent.change(dialog.getByLabelText('Replacement date'), { target: { value: '2026-07-29' } });
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    await dialog.findByText(/Component name is already in use/);
    expect(command).toHaveBeenCalledWith('POST', '/equipment/e1/spare-parts', {
      subAssemblyId: 'sg1', name: 'Sheave set', quantity: 2, specification: 'ABC-123', brand: 'ZPMC', expectedLifeMonths: 59.6,
      condition: 'replaced', replacedOn: '2026-07-29', remarks: 'Fit checked',
    });
  });

  it('registers the existing ES position ID and excludes workbook assets from the picker', async () => {
    const command = vi.fn(async () => ({}));
    const rtg = { ...row({}).equipment, id: 'rtg', code: 'RTG01', type: 'RTG', usesWorkbookRegister: true };
    const es = { ...row({}).equipment, id: 'es', code: 'ES01', type: 'ES' };
    const boundPosition = { id: 'bound', displayName: 'Existing ES motor', isMajorSparePart: false };
    mount('/eq/jobs/spare-parts?equipment=es&part=bound', client({
      '/spare-parts': { rows: [], dueSoonDays: 90, businessDate: '2026-11-22' },
      '/equipment': { items: [row({}).equipment, rtg, es] },
      '/catalog/selectable': { equipmentId: es.id, mains: [{ instanceId: 'm1', code: '09', name: 'Engine',
        subs: [{ instanceId: 's1', code: '091', name: 'Engine', positions: [boundPosition] }] }] },
      '/spare-part-types': [{ id: 't1', name: 'Motor', active: true, defaultExpectedLifeMonths: 120 }],
    }, command));
    expect(await screen.findByRole('button', { name: 'Add major component' })).toBeTruthy();
    fireEvent.click(await screen.findByRole('button', { name: 'Register existing position' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Register existing position - ES01' }));
    expect(dialog.queryByRole('option', { name: 'QC01' })).toBeNull();
    expect(dialog.queryByRole('option', { name: 'RTG01' })).toBeNull();
    await waitFor(() => expect(dialog.getByLabelText<HTMLInputElement>('Main-part position').value).toContain(boundPosition.displayName));
    fireEvent.click(dialog.getByRole('combobox', { name: 'Spare-part type *' }));
    fireEvent.click(await dialog.findByRole('option', { name: 'Motor (120 months)' }));
    fireEvent.click(dialog.getByRole('radio', { name: 'Original (installation date unknown)' }));
    fireEvent.change(dialog.getByLabelText(/^Item description/), { target: { value: 'Fitted motor' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Register position' }));
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/equipment/es/spare-parts', expect.objectContaining({
      positionId: boundPosition.id, sparePartTypeId: 't1', condition: 'original', itemDescription: 'Fitted motor',
    })));
  });

  it('offers legacy registration for an RTG that has no workbook rows', async () => {
    const legacy = { ...row({}).equipment, id: 'rtg-legacy', code: 'RTG01', type: 'RTG', usesWorkbookRegister: false };
    const imported = { ...legacy, id: 'rtg-imported', code: 'RTG02', usesWorkbookRegister: true };
    mount('/eq/jobs/spare-parts?type=RTG&equipment=rtg-legacy', client({
      '/spare-parts': { rows: [], dueSoonDays: 90, businessDate: '2026-12-02' },
      '/equipment': { items: [legacy, imported] },
      '/catalog/selectable': { equipmentId: legacy.id, mains: [] },
      '/spare-part-types': [],
    }));
    fireEvent.click(await screen.findByRole('button', { name: 'Register existing position' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Register existing position - RTG01' }));
    expect(dialog.queryByRole('option', { name: 'RTG02' })).toBeNull();
  });

  it('filters all five flag choices beside search with stable priority order and scoped counts', async () => {
    const part = (id: string, equipmentId: string, attributes: object) => row({
      equipment: { ...row({}).equipment, id: equipmentId, code: equipmentId === 'e1' ? 'QC01' : 'QC02' },
      position: { ...row({}).position, id, displayName: id }, ...attributes,
    });
    const rows = [
      part('no-date', 'e1', {}),
      part('soon-first', 'e1', { flag: 'dueSoon', nextPredictedReplacement: '2026-12-01' }),
      part('overdue-first', 'e1', { flag: 'overdue', nextPredictedReplacement: '2026-11-01' }),
      part('ok', 'e2', { nextPredictedReplacement: '2027-10-01' }),
      part('missing', 'e2', { condition: null }),
      part('soon-second', 'e2', { flag: 'dueSoon', nextPredictedReplacement: '2026-11-25' }),
      part('overdue-second', 'e2', { flag: 'overdue', nextPredictedReplacement: '2026-10-01' }),
    ];
    const response = { dueSoonDays: 90, businessDate: '2026-11-22' };
    const work = client({
      '/spare-parts?q=soon': { ...response, rows: rows.filter(item => item.position.id.startsWith('soon')), counts: { total: 2, overdue: 0, dueSoon: 2, ok: 0, notRecorded: 0 } },
      '/spare-parts': { ...response, rows, counts: { total: 7, overdue: 2, dueSoon: 2, ok: 2, notRecorded: 1 } }, '/equipment': { items: [] },
    });
    mount('/eq/jobs/spare-parts', work);
    await screen.findByTestId('spare-parts-table');
    const toolbar = within(screen.getByRole('search', { name: 'EQ Jobs filters' }));
    const flags = toolbar.getByRole('combobox', { name: 'Filter spare parts by flag' });
    const search = toolbar.getByRole('searchbox', { name: 'Search' });
    expect(flags.closest('.field')?.nextElementSibling).toBe(search.closest('.field'));
    const ids = () => Array.from(document.querySelectorAll('.spare-table tr[data-pos]'), item => item.getAttribute('data-pos'));
    const all = ['overdue-first', 'soon-first', 'no-date', 'overdue-second', 'soon-second', 'ok', 'missing'];
    expect(ids()).toEqual(all);
    expect(Array.from(document.querySelectorAll('.grp-row'), header =>
      ['.grp-code', '.g-n', '.over', '.soon'].map(selector => header.querySelector(selector)?.textContent?.trim()))).toEqual([
      ['QC01', '3', '1', '1'], ['QC02', '4', '1', '1'],
    ]);
    const options = () => within(flags).getAllByRole('option').map(option => option.textContent);
    for (const [value, expected] of [['overdue', ['overdue-first', 'overdue-second']], ['dueSoon', ['soon-first', 'soon-second']], ['ok', ['no-date', 'ok']], ['notRecorded', ['missing']], ['', all]] as const) {
      fireEvent.change(flags, { target: { value } });
      expect(ids()).toEqual(expected);
      expect(options()).toEqual(['All (7)', 'Overdue (2)', 'Due soon (2)', 'OK (2)', 'Not recorded (1)']);
      if (value === 'ok') {
        const disabled = toolbar.getByRole<HTMLButtonElement>('button', { name: 'Export' });
        expect(disabled.disabled).toBe(true);
        expect(disabled.title).toMatch(/OK filter/);
        expect(toolbar.queryByRole('link', { name: 'Export' })).toBeNull();
      } else {
        const link = toolbar.getByRole<HTMLAnchorElement>('link', { name: 'Export' });
        expect(new URL(link.href).searchParams.get('flag')).toBe(value || null);
      }
    }
    fireEvent.change(search, { target: { value: 'soon' } });
    await waitFor(() => expect(options()).toEqual(['All (2)', 'Overdue (0)', 'Due soon (2)', 'OK (0)', 'Not recorded (0)']));
    fireEvent.change(flags, { target: { value: 'overdue' } });
    expect(screen.getByText(/No major spare parts match/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^Due soon/ }));
    expect((flags as HTMLSelectElement).value).toBe('dueSoon');
    expect(ids()).toEqual(['soon-first', 'soon-second']);
    fireEvent.click(toolbar.getByRole('button', { name: 'Clear' }));
    expect(ids()).toEqual(all);
  });

  it('uses uncapped totals for the tiles and Flag options and shows the cap only on the list', async () => {
    const response = { rows: [row({})], dueSoonDays: 90, businessDate: '2026-11-22' };
    mount('/eq/jobs/spare-parts', client({
      '/spare-parts?type=QC': { ...response, truncated: false, counts: { total: 1, overdue: 0, dueSoon: 0, ok: 1, notRecorded: 0 } },
      '/spare-parts': { ...response, truncated: true, counts: { total: 4800, overdue: 110, dueSoon: 38, ok: 4000, notRecorded: 652 } },
      '/equipment': { items: [row({}).equipment] },
    }));
    await screen.findByTestId('spare-parts-table');
    expect(screen.getByRole('button', { name: /^Registered: 4800/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Overdue: 110/ })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Due soon (38)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'OK (4000)' })).toBeTruthy();
    expect(screen.getByRole('option', { name: 'Not recorded (652)' })).toBeTruthy();
    expect(screen.getByTestId('spare-lazy').textContent).toContain('1 equipment item. Open one to load its parts.'); // U2-C84 (D-587): over the limit every equipment is listed, parts load on open
    fireEvent.click(within(screen.getByRole('group', { name: 'Type' })).getByRole('button', { name: 'QC' }));
    await screen.findByRole('option', { name: 'OK (1)' });
    expect(screen.queryByTestId('spare-lazy')).toBeNull();
  });

  it('shows register rows with honest prediction states and offers writer actions only to writers', async () => {
    const data = { rows: [row({}), row({ position: { ...row({}).position, id: 'p2', displayName: 'Brake B' }, condition: 'replaced', replacedOn: '2016-01-01', nextPredictedReplacement: '2026-01-01', predictionUnavailableReason: null, flag: 'overdue' })], counts: { total: 2, overdue: 1, dueSoon: 0, notRecorded: 0 }, dueSoonDays: 90, businessDate: '2026-11-22' };
    mount('/eq/jobs/spare-parts', client({ '/spare-parts': data, '/equipment': { items: [] } }));
    const table = await screen.findByTestId('spare-parts-table');
    expect(within(table).getByTitle('No prediction (commissioning date unknown)')).toBeTruthy(); // U1 compact register: the reason is the cell tooltip, the cell shows a dash
    expect(within(table).getByText('Overdue')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Update condition' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Add major component' })).toBeTruthy();
    cleanup();
    mount('/eq/jobs/spare-parts', client({ '/spare-parts': data, '/equipment/e1/positions/p1/spare-part/history': {
      history: [{ id: 'h1', revision: 1, source: 'registerAdd', occurredUtc: '2026-11-22T04:00:00Z', actor, after: { itemDescription: 'Fitted hoist motor' } }],
    }, '/equipment': { items: [] } }), session('eq-maintenance:management', MANAGEMENT));
    await screen.findByTestId('spare-parts-table');
    expect(screen.queryByRole('button', { name: 'Update condition' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Add major component' })).toBeNull();
    expect(screen.getAllByRole('button', { name: 'History' })).toHaveLength(2);
    const partRow = screen.getByText('Hoist motor A').closest('tr')!;
    fireEvent.click(within(partRow).getByRole('button', { name: 'History' }));
    const historyLabel = 'History of Hoist motor A (QC01)';
    const history = within(partRow.nextElementSibling as HTMLElement).getByRole('region', { name: historyLabel });
    // U2-C86 (D-590): edits of the record ("Part added" here) are hidden until Show changes is pressed.
    expect(await within(history).findByText('No replacement history recorded. 1 change is hidden.')).toBeTruthy();
    fireEvent.click(within(history).getByRole('button', { name: 'Show changes (1)' }));
    expect(await within(history).findByText('Fitted hoist motor')).toBeTruthy();
    expect(within(history).getByRole('button', { name: 'Hide changes' }).getAttribute('aria-pressed')).toBe('true');
    expect(within(history).queryByText(historyLabel)).toBeNull();
  });
});

// U2-C84 (D-587): the server cuts the register at 1,000 positions; then every equipment is listed and loads its parts when opened.
describe('EQ Jobs: Spare parts condition over the row limit', () => {
  it('lists every equipment as a folded header and loads the parts of the one that is opened', async () => {
    const e2 = { id: 'e2', code: 'QC02', type: 'QC', lifecycle: 'active', commissionedOn: null };
    const response = { dueSoonDays: 90, businessDate: '2026-11-22' };
    const work = client({
      '/spare-parts?equipmentId=e2': { ...response, truncated: false, rows: [row({ equipment: e2, position: { ...row({}).position, id: 'p2', displayName: 'Boom motor' }, flag: 'overdue', nextPredictedReplacement: '2026-10-01' })], counts: { total: 1, overdue: 1, dueSoon: 0, ok: 0, notRecorded: 0 } },
      '/spare-parts': { ...response, truncated: true, rows: [row({})], counts: { total: 2000, overdue: 1, dueSoon: 0, ok: 0, notRecorded: 0 } },
      '/equipment': { items: [row({}).equipment, e2] },
    });
    mount('/eq/jobs/spare-parts', work);
    expect((await screen.findByTestId('spare-lazy')).textContent).toContain('2 equipment items. Open one to load its parts.');
    expect(document.querySelectorAll('tr[data-pos]')).toHaveLength(0); // the cut-off first page is not shown as if it were complete
    expect(screen.getByRole('link', { name: 'QC01' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show the parts of QC02' }));
    expect(await screen.findByText('Boom motor')).toBeTruthy();
    expect(work.get).toHaveBeenCalledWith('/spare-parts?equipmentId=e2', expect.anything());
    expect(Array.from(document.querySelectorAll('tr[data-pos]'), (item) => item.getAttribute('data-pos'))).toEqual(['p2']);
    fireEvent.click(screen.getByRole('button', { name: 'Collapse all' }));
    expect(document.querySelectorAll('tr[data-pos]')).toHaveLength(0);
  });
});

describe('EQ Jobs: Special/Projects', () => {
  it('opens a job with a retired target and keeps its scoped history available', async () => {
    mount('/eq/jobs/special/j1', client({ '/jobs/j1': job({
      target: { level: 'part', mainInstanceId: 'm1', subInstanceId: 's1', partPositionId: 'p1', partState: 'deactivated',
        breadcrumb: [{ level: 'equipment', id: 'e1', code: 'QC01', name: 'QC01' }, { level: 'part', id: 'p1', code: null, name: 'Old motor' }] },
    }) }));
    expect(await screen.findByText('Retired part · Read-only')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Work history of this target' }).getAttribute('href')).toContain('p1');
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Complete...' }).disabled).toBe(true);
  });

  // UI-15 (D-586): an unknown job is "not found" at once, with the way back and no Try again.
  it('shows an unknown job as not found with a link back to Jobs', async () => {
    mount('/eq/jobs/special/nope', client({}));
    expect(await screen.findByRole('heading', { name: 'This record was not found' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back to Jobs' }).getAttribute('href')).toBe('/eq/jobs/special');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  // UI-02 / UI-05 (D-585): plain labels in the timeline and Details, and Return to Pending asks first.
  it('shows plain labels and confirms Return to Pending before it is sent', async () => {
    const command = vi.fn(async () => ({}));
    mount('/eq/jobs/special/j1', client({ '/jobs/j1': job({ workStatus: 'current', priority: 'high',
      progress: [{ id: 'ev1', kind: 'started', fromStatus: 'pending', toStatus: 'current', reason: null, businessDate: null, percent: null, previousPercent: null, actor, occurredUtc: '2026-11-22T03:00:00Z' }] }) }, command));
    expect(await screen.findByText('Started · Pending → Current')).toBeTruthy();
    expect(screen.getByText('High')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Return to Pending...' }));
    expect(command).not.toHaveBeenCalled();
    const dialog = screen.getByRole('dialog', { name: 'Return EQJ-2026-000001 to Pending?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Keep as Current' }));
    expect(command).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Return to Pending...' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Return to Pending' }));
    await waitFor(() => expect(command).toHaveBeenCalledWith('POST', '/jobs/j1/return-to-pending', { version: 'jv1' }));
  });

  it('lists Pending, Current and Completed columns and keeps cancelled jobs out unless Include cancelled', async () => {
    const items = [job({}), job({ id: 'j2', number: 'EQJ-2026-000002', workStatus: 'current' }), job({ id: 'j3', number: 'EQJ-2026-000003', workStatus: 'completed', completedOn: '2026-11-20' }), job({ id: 'j4', number: 'EQJ-2026-000004', isCancelled: true })];
    const work = client({ '/jobs/board-counts': { pending: 1, current: 1, completed: 1, cancelled: 1 }, '/jobs': { items, total: 4 }, '/equipment': { items: [] } });
    mount('/eq/jobs/special', work);
    const board = await screen.findByTestId('job-board');
    const column = (name: string) => within(board).getByRole('region', { name });
    expect(within(column('Pending')).getByRole('article', { name: /EQJ-2026-000001/ })).toBeTruthy();
    expect(within(column('Current')).getByRole('article', { name: /EQJ-2026-000002/ })).toBeTruthy();
    expect(within(column('Completed')).getByRole('article', { name: /EQJ-2026-000003/ })).toBeTruthy();
    expect(within(board).queryByRole('article', { name: /EQJ-2026-000004/ })).toBeNull(); // the cancelled marker is not a fourth work column
    fireEvent.click(screen.getByRole('button', { name: /^Cancelled/ })); // U1-C79: the Cancelled tile lists them below the board
    expect(await screen.findByRole('region', { name: 'Cancelled' })).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Cancelled' })).getByRole('article', { name: /EQJ-2026-000004/ })).toBeTruthy();
    await waitFor(() => expect((work.get as ReturnType<typeof vi.fn>).mock.calls.some(([p]) => String(p).includes('includeCancelled=true'))).toBe(true));
  });
});

describe('EQ Jobs: EQ status', () => {
  it('clears an unsaved choice when switching equipment and reuses only identical retry payloads', async () => {
    const command = vi.fn(async () => { throw new ApiError(503, 'database_unavailable', 'Try again'); });
    const status = { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: 'c1', reason: null, relatedJob: null, changedBy: actor, durationSeconds: 90000, source: 'manual' };
    const items = ['01', '02'].map((n) => ({ equipment: { id: `e${n}`, code: `QC${n}`, name: null, type: 'QC' }, status, isolated: false }));
    mount('/eq/jobs/status', client({ '/status-board': { items, counts: { active: 2, readyForOps: 2, isolated: 0 }, generatedUtc: '' }, '/jobs': { items: [] } }, command));
    const buttons = await statusButtons();
    fireEvent.click(buttons[0]!);
    fireEvent.click(screen.getByRole('radio', { name: /Isolated/ }));
    fireEvent.change(screen.getByLabelText('Reason for Isolated (required)'), { target: { value: 'QC01 fault' } });
    fireEvent.click(buttons[1]!);
    expect((screen.getByRole('radio', { name: /Isolated/ }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Reason (required)') as HTMLInputElement).value).toBe('');
    fireEvent.click(screen.getByRole('radio', { name: /Isolated/ }));
    fireEvent.change(screen.getByLabelText('Reason for Isolated (required)'), { target: { value: 'QC02 fault' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(1));
    await waitFor(() => expect((screen.getByRole('button', { name: 'Save status' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
    const calls = command.mock.calls as unknown as Array<[string, string, object, string]>;
    expect(calls[0]![1]).toBe('/equipment/e02/status');
    expect(calls[0]![3]).toBe(calls[1]![3]);
    await waitFor(() => expect((screen.getByRole('button', { name: 'Save status' }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.change(screen.getByLabelText('Reason for Isolated (required)'), { target: { value: 'Revised QC02 reason' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(3));
    expect(calls[2]![3]).not.toBe(calls[1]![3]);
  });

  it('refreshes a stale board when the conflict panel is closed', async () => {
    const status = { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: 'c1', reason: null, relatedJob: null, changedBy: actor, durationSeconds: 90000, source: 'manual' };
    const data = { items: [{ equipment: { id: 'e1', code: 'QC01', name: null, type: 'QC' }, status, isolated: false }], counts: { active: 1, readyForOps: 1, isolated: 0 }, generatedUtc: '' };
    const command = vi.fn(async () => { throw new ApiError(409, 'status_changed', 'Reload'); });
    const work = client({ '/status-board': data, '/jobs': { items: [] } }, command);
    mount('/eq/jobs/status', work);
    fireEvent.click((await statusButtons())[0]!);
    fireEvent.click(screen.getByRole('radio', { name: /Isolated/ }));
    fireEvent.change(screen.getByLabelText('Reason for Isolated (required)'), { target: { value: 'Fault' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));
    await screen.findByText(/Someone changed the status meanwhile/);
    const before = (work.get as ReturnType<typeof vi.fn>).mock.calls.filter(([p]) => p === '/status-board').length;
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect((work.get as ReturnType<typeof vi.fn>).mock.calls.filter(([p]) => p === '/status-board').length).toBeGreaterThan(before));
  });

  it('offers no preselected status, needs a reason for Isolated and sends the expected current change', async () => {
    const command = vi.fn(async () => ({}));
    const status = { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: 'c1', reason: null, relatedJob: null, changedBy: actor, durationSeconds: 90000, source: 'manual' };
    mount('/eq/jobs/status', client({ '/status-board': { items: [{ equipment: { id: 'e1', code: 'QC01', name: null, type: 'QC' }, status, isolated: false }], counts: { active: 1, readyForOps: 1, isolated: 0 }, generatedUtc: '' }, '/jobs': { items: [] } }, command));
    fireEvent.click((await statusButtons())[0]!);
    const form = screen.getByRole('dialog', { name: 'Update status - QC01' });
    const radios = within(form).getAllByRole('radio') as HTMLInputElement[];
    expect(radios).toHaveLength(1); // only the other status can be chosen
    expect(radios[0]!.checked).toBe(false);
    const save = within(form).getByRole('button', { name: 'Save status' }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(radios[0]!);
    expect(save.disabled).toBe(true); // Isolated needs a reason
    fireEvent.change(within(form).getByLabelText('Reason for Isolated (required)'), { target: { value: 'Gearbox fault' } });
    fireEvent.click(save);
    await waitFor(() => expect(command).toHaveBeenCalled());
    expect(command).toHaveBeenCalledWith('POST', '/equipment/e1/status', { status: 'isolated', reason: 'Gearbox fault', relatedJobId: null, expectedCurrentStatusChangeId: 'c1' }, expect.any(String));
  });

  it('moves focus into the status dialog opened from its row and returns it to that row button on Cancel (P11 D-347, U1 dialog)', async () => {
    const status = { current: 'readyForOps', sinceUtc: '2026-11-20T00:00:00Z', currentChangeId: 'c1', reason: null, relatedJob: null, changedBy: actor, durationSeconds: 90000, source: 'manual' };
    const items = ['e1', 'e2'].map((id, i) => ({ equipment: { id, code: `QC0${i + 1}`, name: null, type: 'QC' }, status, isolated: false }));
    mount('/eq/jobs/status', client({ '/status-board': { items, counts: { active: 2, readyForOps: 2, isolated: 0 }, generatedUtc: '' }, '/jobs': { items: [] } }, vi.fn()));
    const opener = (await statusButtons())[1]!;
    opener.focus();
    fireEvent.click(opener);
    const dialog = await screen.findByRole('dialog', { name: 'Update status - QC02' });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('EQ Jobs: special job record', () => {
  it('offers Cancel to the creator only, and completion sends the shown installation and reuses the dialog key on resubmission', async () => {
    const command = vi.fn(async () => { throw new ApiError(503, 'database_unavailable', 'Try again'); });
    const selectable = { equipmentId: 'e1', code: 'QC01', lifecycle: 'active', mains: [{ instanceId: 'm1', code: '01', name: 'Main hoist', subs: [{ instanceId: 's1', code: '011', name: 'Drive', positions: [{ id: 'p1', semanticKey: 'hoist.motor.a', displayName: 'Hoist motor A', kind: 'serialized', uom: 'ea', nominalQuantity: 1, isMajorSparePart: true }] }] }] };
    const state = { position: selectable.mains[0]!.subs[0]!.positions[0], current: [{ id: 'inst-1', state: 'open', itemDescription: 'Old motor', manufacturer: null, modelOrPartNumber: null, serialNumber: null, installedQuantity: 1, remainingQuantity: 1, uom: 'ea', installedOn: '2020-01-01', closedOn: null, installedByJob: null }], newestOpenInstallationId: 'inst-1', knownInstalledQuantity: 1, latestEventDate: '2020-01-01', emptyState: null };
    mount('/eq/jobs/special/j1', client({ '/jobs/j1': job({}), '/catalog/selectable': selectable, '/equipment/e1/positions/p1/installations': state }, command));
    expect((await screen.findByRole('button', { name: 'Cancel...' })).getAttribute('aria-disabled')).toBeNull();
    expect(screen.queryByRole('button', { name: /Reopen \(Admin\)/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Complete...' })); // U1-C50: the progress dialog at 100 % completes the job
    const form = await screen.findByRole('dialog', { name: /Complete job/ });
    fireEvent.change(await within(form).findByLabelText('Completion note *'), { target: { value: 'Motor replaced' } });
    await within(form).findByRole('option', { name: /Hoist motor A/ });
    fireEvent.change(within(form).getByLabelText('Main-part position'), { target: { value: 'p1' } });
    await within(form).findByText(/Currently installed: Old motor/);
    expect(within(form).getByLabelText('Spare-part condition form')).toBeTruthy();
    fireEvent.change(within(form).getByLabelText('Installed item description'), { target: { value: 'New motor' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Complete job' }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(1));
    fireEvent.click(within(form).getByRole('button', { name: 'Complete job' }));
    await waitFor(() => expect(command).toHaveBeenCalledTimes(2));
    const calls = command.mock.calls as unknown as Array<[string, string, { lines: Array<{ expectedCurrentInstallationId: string | null; partPositionId: string }> }, string]>;
    expect(calls[0]![1]).toBe('/jobs/j1/complete');
    expect(calls[0]![2].lines[0]).toMatchObject({ partPositionId: 'p1', expectedCurrentInstallationId: 'inst-1' });
    expect(calls[0]![3]).toBeTruthy();
    expect(calls[1]![3]).toBe(calls[0]![3]); // same Idempotency-Key: a resubmission replays instead of duplicating
    cleanup();
    mount('/eq/jobs/special/j1', client({ '/jobs/j1': job({ createdBy: { profileId: 'someone-else', displayName: 'Other' } }) }));
    await screen.findByRole('heading', { name: /EQJ-2026-000001/ });
    expect(screen.getByRole('button', { name: 'Cancel...' }).getAttribute('aria-disabled')).toBe('true'); // EQ Team cancels only its own jobs (the server enforces it too)
  });
});
