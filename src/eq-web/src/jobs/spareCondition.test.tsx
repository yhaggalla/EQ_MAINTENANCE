import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { ApprovalsPage } from '../approvals/ApprovalsPage';
import type { ApprovalItem } from '../approvals/approvalData';
import { RowPanel } from './SparePartsPart';
import type { SparePartRow } from './types';

const row: SparePartRow = {
  equipment: { id: 'eq1', code: 'QC01', type: 'QC', lifecycle: 'active', commissionedOn: null },
  position: { id: 'p1', semanticKey: 'bearing', displayName: 'Bearing', mainCode: '01', subCode: '011', kind: 'serialized', uom: 'ea', state: 'active' },
  sparePartType: null, condition: 'replaced', brand: 'Old brand', modelOrPartNumber: 'B-1', serialNumber: 'S-1', itemDescription: 'Bearing',
  replacedOn: '2026-04-30', fittedOn: '2026-04-30', replacedPartial: false, expectedLifeMonths: 12, expectedLifeSource: 'workbook',
  nextPredictedReplacement: '2026-10-30', predictionSource: 'workbook', predictionUnavailableReason: null, flag: 'overdue', predictionNote: '',
  remarks: 'Inspected', currentInstallationId: null, revision: 1, lastSource: 'qcWorkbook', updatedUtc: null, updatedBy: null, version: 'v1',
};

function session(role: 'member' | 'sectionHead' | 'admin'): Session {
  const admin = role === 'admin';
  return {
    application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' },
    profile: { profileId: 'me', userName: 'u', displayName: 'Test User', email: null },
    roles: [admin ? 'eq-maintenance:admin' : 'eq-maintenance:eq-team'],
    access: { policyVersion: 1, features: ['eq.work', ...(admin ? ['eq.work.admin'] : [])], sections: [], admin, noAccess: false, defaultLanding: '/eq/jobs/spare-parts' },
    capabilities: {}, settings: { fleetRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo', sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60 },
    engineering: { department: 'Engineering', section: 'EQ', level: role === 'sectionHead' ? 'sectionHead' : 'user', approvals: true },
    businessDate: '2026-12-03', serverTimeUtc: '2026-12-03T00:00:00.000Z',
  };
}

function openRow(role: Parameters<typeof session>[0], part = row, dateFloor?: { latestRecordedOn: string | null; eventFloorOn: string | null; commissionedOn: string | null }) {
  const currentSession = session(role);
  const command = vi.fn(async () => ({}));
  // Repair-U2ac2: the position's date floor (GET .../installations); without it the row's own dates are used.
  const get = vi.fn(async () => { if (!dateFloor) throw new Error('no stub'); return { position: { id: part.position.id }, current: [], newestOpenInstallationId: part.currentInstallationId, knownInstalledQuantity: 1, latestEventDate: dateFloor.eventFloorOn, emptyState: null, dateFloor }; });
  const ds: EqDataSource = { getSession: async () => currentSession, work: { command, get } as unknown as AdminClient };
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}>
    <MemoryRouter><Routes><Route element={<Outlet context={currentSession} />}>
      <Route index element={<RowPanel row={part} onClose={vi.fn()} />} />
    </Route></Routes></MemoryRouter>
  </QueryClientProvider></DataSourceContext.Provider>);
  return command;
}

const choose = (label: string) => fireEvent.click(screen.getByRole('radio', { name: label }));
const enter = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
// UI-04 (D-585): the save button is named after the chosen action.
const save = (label: string | RegExp = /^(Record replacement|Save next replacement|Save changes|Save remarks|Void latest entry|Record Original)$/) => screen.getByRole<HTMLButtonElement>('button', { name: label });

afterEach(cleanup);

it('keeps the documented action order and offers Void only to Admin', () => {
  openRow('admin');
  const actions = () => screen.getAllByRole('radio').map(input => input.closest('label')?.textContent);
  expect(actions()).toEqual(['Record replacement', 'Change next replacement', 'Edit current data', 'Edit remarks only', 'Void latest entry (Admin)']);
  cleanup();
  openRow('member', { ...row, condition: null });
  expect(actions()).toEqual(['Record replacement', 'Change next replacement', 'Edit current data', 'Edit remarks only', 'Record Original']);
});

// UI-04 (D-585): a replacement needs its date; the button is named after the action and one line says what is missing.
it('keeps Record replacement disabled until the Replaced on date is entered and says so', () => {
  openRow('admin');
  expect(save('Record replacement').disabled).toBe(true);
  expect(screen.getByTestId('spare-missing').textContent).toContain('enter the Replaced on date');
  enter(/^Replaced on/, '2026-12-03');
  expect(save('Record replacement').disabled).toBe(false);
  expect(screen.queryByTestId('spare-missing')).toBeNull();
  choose('Void latest entry (Admin)');
  expect(save('Void latest entry').disabled).toBe(true);
  expect(screen.getByTestId('spare-missing').textContent).toContain('give a reason');
});

it.each(['member', 'sectionHead', 'admin'] as const)('detects a later date and shows the right action for %s', (role) => {
  openRow(role);
  choose('Change next replacement');
  enter(/^New next replacement date/, '2026-10-29');
  expect(save().disabled).toBe(false);
  expect(screen.queryByLabelText(/^Reason \(required\)/)).toBeNull();
  enter(/^New next replacement date/, '2026-11-01');
  const button = save(role === 'member' ? 'Send for approval' : 'Save next replacement');
  expect(button.disabled).toBe(true);
  enter(/^Reason \(required\)/, 'Window confirmed');
  expect(button.disabled).toBe(false);
});

it('detects both a longer life and a shorter life that pushes a workbook due date later', () => {
  openRow('member');
  choose('Change next replacement');
  enter('Change by', 'life');
  enter(/^Expected life \(months\)/, '5');
  expect(save().disabled).toBe(false);
  enter(/^Expected life \(months\)/, '10');
  expect(save('Send for approval').disabled).toBe(true);
  expect(screen.getByLabelText(/^Reason \(required\)/)).toBeTruthy();
  cleanup();
  openRow('member', { ...row, predictionSource: 'manual', nextPredictedReplacement: '2090-01-01' });
  choose('Change next replacement');
  enter('Change by', 'life');
  enter(/^Expected life \(months\)/, '13');
  expect(save('Send for approval').disabled).toBe(true);
});

it('submits only changed amendment fields, including intentional clearing', async () => {
  const command = openRow('member');
  choose('Edit current data');
  enter(/^Reason \(required\)/, 'Verified at the equipment');
  expect(save('Send for approval').disabled).toBe(true);
  enter('Brand', 'New brand');
  enter('Serial number (optional)', '');
  fireEvent.click(save('Send for approval'));
  await waitFor(() => expect(command).toHaveBeenCalledExactlyOnceWith('POST', '/equipment/eq1/positions/p1/spare-part/amend', {
    version: 'v1', brand: 'New brand', serialNumber: '', reason: 'Verified at the equipment',
  }));
});

it('explains and blocks a fixed date before the fitted date', () => {
  const command = openRow('member');
  choose('Change next replacement');
  enter(/^New next replacement date/, '2026-04-29');
  expect(screen.getByText('The next replacement date cannot be before the current fitted or replaced date.')).toBeTruthy();
  expect(screen.getByLabelText(/^New next replacement date/).getAttribute('aria-invalid')).toBe('true');
  expect(save().disabled).toBe(true);
  fireEvent.click(save());
  expect(command).not.toHaveBeenCalled();
  enter(/^New next replacement date/, '2026-04-30');
  expect(save().disabled).toBe(false);
});

it('sends an earlier replacement date for approval with a reason (Repair-U2ac, D-528, revises D-515)', async () => {
  const command = openRow('member');
  expect(screen.getByRole('radio', { name: 'Record replacement' })).toHaveProperty('checked', true);
  const input = screen.getByLabelText(/^Replaced on/);
  expect(input.getAttribute('min')).toBeNull();
  expect(input.getAttribute('max')).toBe('2026-12-03');
  enter('Item description', 'Bearing found in the 2026 work order');
  enter(/^Replaced on/, '2026-04-29');
  expect(screen.queryByText(/Not before the latest recorded date/)).toBeNull();
  expect(screen.getByTestId('backdated-note').textContent).toBe('Earlier than the latest recorded date (30 Apr 2026). This back-dated replacement is sent for approval; the register stays unchanged until it is approved.');
  expect(input.getAttribute('aria-invalid')).not.toBe('true');
  const button = save('Send for approval');
  expect(button.disabled).toBe(true);
  enter(/^Reason \(required\)/, 'Work order 2026-118');
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await waitFor(() => expect(command).toHaveBeenCalledExactlyOnceWith('POST', '/equipment/eq1/positions/p1/spare-part/record-replacement', expect.objectContaining({
    version: 'v1', replacedOn: '2026-04-29', itemDescription: 'Bearing found in the 2026 work order', reason: 'Work order 2026-118',
  })));
  cleanup();
  // On or after the latest recorded date: immediate, no reason, no reason in the body.
  const sameDay = openRow('member');
  enter('Item description', 'Bearing');
  enter(/^Replaced on/, '2026-04-30');
  expect(screen.queryByTestId('backdated-note')).toBeNull();
  expect(screen.queryByLabelText(/^Reason \(required\)/)).toBeNull();
  fireEvent.click(save());
  await waitFor(() => expect(sameDay).toHaveBeenCalledOnce());
  expect(Object.keys((sameDay.mock.calls[0] as unknown as [string, string, object])[2])).not.toContain('reason');
});

it.each(['admin', 'sectionHead'] as const)('lets %s save an earlier replacement date directly with a reason', (role) => {
  openRow(role);
  enter('Item description', 'Bearing');
  enter(/^Replaced on/, '2026-04-29');
  expect(screen.getByTestId('backdated-note').textContent).toContain('You save this back-dated replacement directly; the reason is recorded (self-authorised).');
  const button = save();
  expect(button.disabled).toBe(true);
  enter(/^Reason \(required\)/, 'Record found');
  expect(button.disabled).toBe(false);
});

it('keeps the date floor of a part with an app installation for everyone', () => {
  const command = openRow('admin', { ...row, currentInstallationId: 'i1', lastSource: 'registerReplacement' });
  const input = screen.getByLabelText(/^Replaced on/);
  expect(input.getAttribute('min')).toBe('2026-04-30');
  enter(/^Replaced on/, '2026-04-29');
  expect(screen.getByText('Not before the latest recorded date (30 Apr 2026).')).toBeTruthy();
  expect(input.getAttribute('aria-invalid')).toBe('true');
  expect(screen.queryByTestId('backdated-note')).toBeNull();
  fireEvent.click(save());
  expect(command).not.toHaveBeenCalled();
  enter(/^Replaced on/, '2026-04-30');
  expect(screen.queryByText(/Not before the latest recorded date/)).toBeNull();
  cleanup();
  // A part without any date has no floor.
  openRow('member', { ...row, condition: null, replacedOn: null, fittedOn: null });
  choose('Record replacement');
  enter(/^Replaced on/, '2000-01-01');
  expect(screen.queryByTestId('backdated-note')).toBeNull();
});

it('uses the server date floor: the workbook date gates after an app event, the event date and Commissioned on refuse (Repair-U2ac2, D-532, D-533)', async () => {
  // An approved back-dated event on 30 Apr 2026 below a workbook date of 30 Jun 2026.
  const command = openRow('member', { ...row, currentInstallationId: 'i1', lastSource: 'registerReplacement' }, { latestRecordedOn: '2026-06-30', eventFloorOn: '2026-04-30', commissionedOn: '2026-01-15' });
  const input = screen.getByLabelText(/^Replaced on/);
  await waitFor(() => expect(input.getAttribute('min')).toBe('2026-04-30'));
  enter('Item description', 'Bearing');
  enter(/^Replaced on/, '2026-05-15');
  expect(screen.getByTestId('backdated-note').textContent).toBe('Earlier than the latest recorded date (30 Jun 2026). This back-dated replacement is sent for approval; the register stays unchanged until it is approved.');
  const button = save('Send for approval');
  expect(button.disabled).toBe(true);
  enter(/^Reason \(required\)/, 'Work order 2026-201');
  expect(button.disabled).toBe(false);
  fireEvent.click(button);
  await waitFor(() => expect(command).toHaveBeenCalledExactlyOnceWith('POST', '/equipment/eq1/positions/p1/spare-part/record-replacement', expect.objectContaining({
    expectedCurrentInstallationId: 'i1', replacedOn: '2026-05-15', reason: 'Work order 2026-201',
  })));
  enter(/^Replaced on/, '2026-04-29');
  expect(screen.getByText('Not before the latest recorded date (30 Apr 2026).')).toBeTruthy();
  expect(screen.queryByTestId('backdated-note')).toBeNull();
  cleanup();
  // A workbook part without app events: a back-dated date before the Commissioned on is refused for everyone, also for an Admin.
  const admin = openRow('admin', row, { latestRecordedOn: '2026-04-30', eventFloorOn: null, commissionedOn: '2026-03-01' });
  await waitFor(() => expect(screen.getByLabelText(/^Replaced on/).getAttribute('min')).toBeNull());
  enter('Item description', 'Bearing');
  enter(/^Replaced on/, '2026-02-27');
  await screen.findByText("Not before the equipment's Commissioned on date (01 Mar 2026).");
  expect(screen.queryByTestId('backdated-note')).toBeNull();
  expect(save().disabled).toBe(true);
  fireEvent.click(save());
  expect(admin).not.toHaveBeenCalled();
  enter(/^Replaced on/, '2026-03-01');
  expect(screen.getByTestId('backdated-note').textContent).toContain('You save this back-dated replacement directly');
});

it('shows current and requested dates, life and amended fields in the approvals inbox', async () => {
  const base: Omit<ApprovalItem, 'id' | 'operation' | 'label' | 'oldValue' | 'requestedValue'> = {
    section: 'EQ', state: 'pending', requestedUtc: '2026-12-03T01:00:00Z', requester: 'Planner', reason: 'Verified',
    decidedBy: null, decidedUtc: null, decisionReason: null,
  };
  const pending: ApprovalItem[] = [
    { ...base, id: '1', operation: 'sparepart.changeNextReplacement', label: 'Extend fixed date', oldValue: { nextReplacementOn: '2026-10-30' }, requestedValue: { nextReplacementOn: '2026-12-03' } },
    { ...base, id: '2', operation: 'sparepart.changeNextReplacement', label: 'Extend life', oldValue: { expectedLifeMonths: 12 }, requestedValue: { expectedLifeMonths: 18 } },
    { ...base, id: '3', operation: 'sparepart.amend', label: 'Amend current data', oldValue: { brand: 'Old brand', serialNumber: 'S-1', modelOrPartNumber: 'B-1' }, requestedValue: { brand: 'New brand', serialNumber: '', reason: 'Verified', version: 'v1' } },
    { ...base, id: '4', operation: 'sparepart.recordReplacement', label: 'Back-dated replacement: QC01 · Bearing', oldValue: { replacedOn: '2026-04-30', condition: 'replaced', brand: 'Old brand', itemDescription: 'Bearing' },
      requestedValue: { replacedOn: '2026-03-01', itemDescription: 'New bearing', brand: 'New brand', modelOrPartNumber: null, serialNumber: null, remarks: null } },
  ];
  const get = vi.fn(async () => ({ count: pending.length, pending, mine: [] }));
  const ds: EqDataSource = { getSession: async () => session('sectionHead'), work: { get } as unknown as AdminClient };
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}>
    <ApprovalsPage />
  </QueryClientProvider></DataSourceContext.Provider>);
  const [date, life, amend, backdated] = await screen.findAllByRole('article');
  // U2-C80 (D-577): a "What changes" table, one row per field: label, current, requested (with the date shift).
  const rows = (card: HTMLElement) => within(card).getAllByRole('row').slice(1).map((row) =>
    [...row.querySelectorAll('th, td')].map((cell) => cell.querySelector('strong')?.textContent ?? cell.textContent));
  expect(rows(date!)).toEqual([['Next replacement date', '30 Oct 2026', '03 Dec 2026']]);
  expect(within(date!).getByText('34 days later')).toBeTruthy();
  expect(rows(life!)).toEqual([['Expected life', '12 months', '18 months']]);
  expect(rows(amend!)).toEqual([['Brand', 'Old brand', 'New brand'], ['Serial number', 'S-1', 'Not recorded']]);
  expect(rows(backdated!)).toEqual([['Replaced on (latest recorded → requested)', '30 Apr 2026', '01 Mar 2026'],
    ['Item description', 'Bearing', 'New bearing'], ['Brand', 'Old brand', 'New brand']]);
  expect(within(backdated!).getByRole('heading', { name: 'QC01 · Bearing' })).toBeTruthy();
  expect(within(backdated!).getByText('Back-dated replacement')).toBeTruthy();
});

it('shows a job due-date extension as one changed field, the current record and the other request details without ids', async () => {
  const pending: ApprovalItem[] = [{
    id: '9', section: 'EQ', state: 'pending', operation: 'job.edit', label: 'Extend job due date: EQJ-2026-000050', requestedUtc: '2026-12-06T13:28:00Z',
    requester: 'testEQ', reason: 'qc', decidedBy: null, decidedUtc: null, decisionReason: null,
    oldValue: { plannedOn: '2026-11-18', workStatus: 'current', isCancelled: false },
    requestedValue: { target: { level: 'part', mainInstanceId: '01a20788-9784-7280-a6c4-2cf21f726f22' }, kind: 'replacement', title: 'Replace main hoist motor B',
      priority: 'high', plannedOn: '2026-12-25', responsiblePerson: 'fitter team', expectedVersion: 'AAAA', reason: 'qc' },
  }];
  const get = vi.fn(async () => ({ count: 1, pending, mine: [] }));
  const ds: EqDataSource = { getSession: async () => session('sectionHead'), work: { get } as unknown as AdminClient };
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}>
    <ApprovalsPage />
  </QueryClientProvider></DataSourceContext.Provider>);
  const card = await screen.findByRole('article');
  expect(within(card).getByRole('heading', { name: 'EQJ-2026-000050' })).toBeTruthy();
  expect(within(card).getByText('Extend job due date')).toBeTruthy();
  const rows = within(card).getAllByRole('row').slice(1).map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.querySelector('strong')?.textContent ?? cell.textContent));
  expect(rows).toEqual([['Due date (planned on)', '18 Nov 2026', '25 Dec 2026']]);
  expect(within(card).getByText('37 days later')).toBeTruthy();
  const current = within(card).getByRole('region', { name: 'Current record' });
  expect(within(current).getAllByRole('definition').map((value) => value.textContent)).toEqual(['Current', 'No']);
  const other = card.querySelector('details.approval-other')!;
  expect(other.querySelector('summary')!.textContent).toBe('Other details in the request (4)');
  expect([...other.querySelectorAll('dd')].map((value) => value.textContent)).toEqual(['Replacement', 'Replace main hoist motor B', 'High', 'fitter team']);
  expect(card.textContent).not.toMatch(/01a20788|mainInstanceId|AAAA/);
});
