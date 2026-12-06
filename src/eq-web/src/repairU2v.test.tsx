// Repair-U2v (U2-C50, D-472): the "show in the right card" tick of a spare part. Jobs > Spare parts condition shows a tick per row, a
// Hidden tag and a Right card filter; the equipment page's Spare part status list leaves hidden parts out unless the part is selected.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from './api/dataSource';
import { ApiError } from './api/errors';
import type { Session } from './api/types';
import { createEqQueryClient } from './app/App';
import { DataSourceContext } from './app/DataSourceContext';
import { buildRoutes } from './app/routes';
import { CurrentPanel } from './fleet/CurrentPanel';
import type { CurrentState, Selection } from './fleet/types';
import type { SparePartRow } from './jobs/types';

const EQ_TEAM = ['eq.fleet.view', 'eq.jobs.view', 'eq.work', 'export.excel'];
const ADMIN = [...EQ_TEAM, 'eq.work.admin'];
const MANAGEMENT = ['eq.fleet.view', 'eq.jobs.view', 'export.excel'];

function session(features: string[]): Session {
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: 'me', userName: 'u', displayName: 'Test User', email: null }, roles: ['eq-maintenance:eq-team'] as Session['roles'],
    access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    businessDate: '2026-12-02', serverTimeUtc: '2026-12-02T00:00:00.000Z',
  } as Session;
}

const row = (id: string, over: Partial<SparePartRow> = {}): SparePartRow => ({
  equipment: { id: 'e1', code: 'QC01', type: 'QC', lifecycle: 'active', commissionedOn: null },
  position: { id, semanticKey: `key.${id}`, displayName: `Part ${id}`, mainCode: '01', subCode: '011', kind: 'serialized', uom: 'ea', state: 'active' },
  sparePartType: null, condition: 'original', brand: null, modelOrPartNumber: null, serialNumber: null, itemDescription: 'Item',
  replacedOn: null, replacedPartial: false, expectedLifeMonths: null, expectedLifeSource: null, nextPredictedReplacement: null, predictionUnavailableReason: 'expectedLifeNotSet',
  flag: null, predictionNote: '', remarks: null, currentInstallationId: null, revision: 1, lastSource: 'registerAdd', updatedUtc: null, updatedBy: null, version: 'v1',
  shownInRightCard: true, rightCard: { shown: true, choice: null, basis: 'default', changedUtc: null, changedBy: null }, ...over,
});

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('Right card Spare part status list (U2-C50)', () => {
  const rows = [row('shown'), row('hidden', { shownInRightCard: false }), row('legacy', { shownInRightCard: undefined })];
  const panel = (data: Partial<CurrentState>, picked: Selection | null = null) => render(
    <QueryClientProvider client={createEqQueryClient()}>
      <MemoryRouter>
        <CurrentPanel data={{ equipmentId: 'e1', equipmentType: 'QC', tab: 'spare-parts', scope: 'equipment', targetId: null, rows, ...data } as CurrentState} term="" canJobs canWrite={false}
          managementOnly={false} today="2026-12-02" jobsLink={() => '/eq/jobs/spare-parts'} partJobsLink={() => '/eq/jobs/history'} onAddJob={null}
          onHistory={() => undefined} historyOpen={null} picked={picked} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const listed = () => Array.from(document.querySelectorAll('.sp-row'), (item) => item.getAttribute('data-pos'));

  it('lists only shown parts and says how many are not listed', () => {
    panel({});
    expect(listed()).toEqual(['shown', 'legacy']);
    expect(screen.getByRole('note').textContent).toMatch(/^1 part not listed here/);
  });

  it('always lists a hidden part that is selected in 3D or the tree', () => {
    panel({ scope: 'part', targetId: 'hidden', rows: [rows[1]!] });
    expect(listed()).toEqual(['hidden']);
    expect(screen.queryByRole('note')).toBeNull();
    cleanup();
    panel({}, { scope: 'part', targetId: 'hidden' });
    expect(listed()).toEqual(['shown', 'hidden', 'legacy']);
  });

  it('explains an empty card when every part is hidden', () => {
    panel({ rows: [rows[1]!] });
    expect(screen.getByText('No spare parts are shown in this card')).toBeTruthy();
  });

  it('stars the expected life when it is set for this equipment', () => {
    panel({ rows: [
      row('position', { expectedLifeMonths: 12, expectedLifeSource: 'position' }),
      row('override', { expectedLifeMonths: 18, expectedLifeSource: 'override' }),
      row('workbook', { expectedLifeMonths: 24, expectedLifeSource: 'workbook' }),
    ] });
    for (const name of ['position', 'override', 'workbook']) fireEvent.click(screen.getByRole('button', { name: new RegExp(`Part ${name}`) }));
    expect(screen.getByText('12 months* (set for this equipment)')).toBeTruthy();
    expect(screen.getByText('18 months* (set for this equipment)')).toBeTruthy();
    expect(screen.getByText('24 months (QC workbook)')).toBeTruthy();
  });
});

describe('Jobs > Spare parts condition right card tick (U2-C50)', () => {
  const register = {
    rows: [
      row('ok'),
      row('missing', { condition: null, shownInRightCard: false, rightCard: { shown: false, choice: null, basis: 'default', changedUtc: null, changedBy: null } }),
      row('late', { flag: 'overdue', nextPredictedReplacement: '2026-01-01', rightCard: { shown: true, choice: 'hidden', basis: 'flagged', changedUtc: '2026-11-30T05:00:00Z', changedBy: { profileId: 'p9', displayName: 'Planner' } } }),
    ],
    counts: { total: 3, overdue: 1, dueSoon: 0, ok: 1, notRecorded: 1 }, visibilityCounts: { all: 3, shown: 2, hidden: 1 }, truncated: false, dueSoonDays: 90, businessDate: '2026-12-02',
  };
  function mount(features: string[], command = vi.fn(async () => ({}))) {
    const get = vi.fn(async (path: string) => {
      if (path.startsWith('/spare-parts?visibility=hidden')) return { ...register, rows: [register.rows[1]], counts: { total: 1, overdue: 0, dueSoon: 0, ok: 0, notRecorded: 1 } };
      if (path.startsWith('/spare-parts')) return register;
      if (path.startsWith('/equipment')) return { items: [] };
      throw new ApiError(404, 'not_found', `no stub for ${path}`);
    });
    const work = { get, command } as unknown as AdminClient;
    const ds: EqDataSource = { getSession: async () => session(features), work };
    render(
      <DataSourceContext.Provider value={ds}>
        <QueryClientProvider client={createEqQueryClient()}>
          <RouterProvider router={createMemoryRouter(buildRoutes(), { initialEntries: ['/eq/jobs/spare-parts'] })} />
        </QueryClientProvider>
      </DataSourceContext.Provider>,
    );
    return { get, command };
  }
  const tick = (id: string) => screen.getByRole<HTMLInputElement>('checkbox', { name: `Show Part ${id} (QC01) on the equipment page` });

  it('shows the tick column, the Hidden tag and the Right card filter with counts', async () => {
    const { get } = mount(EQ_TEAM);
    const table = within(await screen.findByTestId('spare-parts-table'));
    expect(table.getByRole('columnheader', { name: 'Card' })).toBeTruthy();
    expect(tick('ok').checked).toBe(true);
    expect(tick('missing').checked).toBe(false);
    expect(within(document.querySelector('tr[data-pos="missing"]') as HTMLElement).getByText('Hidden')).toBeTruthy();
    expect(within(document.querySelector('tr[data-pos="ok"]') as HTMLElement).queryByText('Hidden')).toBeNull();
    const filter = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Filter spare parts by whether they are listed on the equipment page' });
    expect(within(filter).getAllByRole('option').map((option) => option.textContent)).toEqual(['All (3)', 'Shown (2)', 'Hidden (1)']);
    fireEvent.change(filter, { target: { value: 'hidden' } });
    await waitFor(() => expect(Array.from(document.querySelectorAll('tr[data-pos]'), (item) => item.getAttribute('data-pos'))).toEqual(['missing']));
    expect(get).toHaveBeenCalledWith('/spare-parts?visibility=hidden', expect.anything());
    expect(screen.getByRole('button', { name: /^Registered: 1/ })).toBeTruthy();
    // Exports stay unchanged: the export link carries no visibility filter.
    expect(new URL(screen.getByRole<HTMLAnchorElement>('link', { name: 'Export' }).href).searchParams.has('visibility')).toBe(false);
  });

  it('lets EQ writers tick and untick but keeps a flagged part for Admin, with the reason in the tooltip', async () => {
    const { command } = mount(EQ_TEAM);
    await screen.findByTestId('spare-parts-table');
    expect(tick('late').disabled).toBe(true);
    const note = (tick('late').closest('label') as HTMLElement).title;
    expect(note).toMatch(/Only an Admin can hide them/);
    expect(note).toMatch(/Shown again automatically: it became Overdue or Due soon/);
    expect(note).toMatch(/Last changed by Planner/);
    fireEvent.click(tick('ok'));
    await waitFor(() => expect(command).toHaveBeenCalledWith('PUT', '/equipment/e1/positions/ok/spare-part/visibility', { shown: false }));
    fireEvent.click(tick('missing'));
    await waitFor(() => expect(command).toHaveBeenCalledWith('PUT', '/equipment/e1/positions/missing/spare-part/visibility', { shown: true }));
  });

  it('lets Admin untick a flagged part and keeps read-only roles read-only', async () => {
    const { command } = mount(ADMIN);
    await screen.findByTestId('spare-parts-table');
    expect(tick('late').disabled).toBe(false);
    fireEvent.click(tick('late'));
    await waitFor(() => expect(command).toHaveBeenCalledWith('PUT', '/equipment/e1/positions/late/spare-part/visibility', { shown: false }));
    cleanup();
    mount(MANAGEMENT);
    await screen.findByTestId('spare-parts-table');
    expect(tick('ok').disabled).toBe(true);
    expect((tick('ok').closest('label') as HTMLElement).title).toMatch(/Read-only for your role/);
  });

  it('shows the server refusal when a change is refused', async () => {
    mount(EQ_TEAM, vi.fn(async () => { throw new ApiError(403, 'visibility_admin_only', 'Overdue and Due soon parts stay in the right card. Only an Admin can hide them.'); }));
    await screen.findByTestId('spare-parts-table');
    fireEvent.click(tick('ok'));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Only an Admin can hide them/);
  });
});
