import { describe, expect, it } from 'vitest';
import {
  addMonths, adminEquipmentView, auditView, colomboDay, dueMatches, equipmentListView, facDashboardView, facJobsView, fleetView, jobsView, page, parseDue, round1,
  sparePartsView, statusBoardView, statusChangesView,
  type FacAll, type FacDashboardBase, type FacSummary, type FleetAll, type JobItem, type SparePage, type SpareRow,
} from './filters';
import { canonicalKey, splitPath } from './keys';

// Demo-U2 (D-580): the browser filters of the static demo, each against a small fixture (server rules named in filters.ts).

describe('helpers', () => {
  it('rounds like .NET Math.Round (midpoint to even)', () => {
    expect(round1(91.04478)).toBe(91);
    expect(round1(12.25)).toBe(12.2);
    expect(round1(12.35)).toBe(12.4);
    expect(round1(66.666)).toBe(66.7);
  });
  it('adds months like DateOnly.AddMonths (clamped to the month end)', () => {
    expect(addMonths('2026-12-06', 1)).toBe('2027-01-06');
    expect(addMonths('2026-08-31', 6)).toBe('2027-02-28');
    expect(addMonths('2026-12-06', 12)).toBe('2027-12-06');
  });
  it('takes the Asia/Colombo business day of a UTC instant', () => {
    expect(colomboDay('2026-12-05T18:29:00Z')).toBe('2026-12-05');
    expect(colomboDay('2026-12-05T18:31:00Z')).toBe('2026-12-06');
  });
  it('applies the Due filter window (today .. today + N months, range, include overdue)', () => {
    const today = '2026-12-06';
    expect(parseDue({})).toBeNull();
    expect(parseDue({ due: 'bogus' })).toBeNull();
    const m1 = parseDue({ due: '1m' })!;
    expect(dueMatches(m1, '2027-01-06', false, today)).toBe(true);
    expect(dueMatches(m1, '2027-01-07', false, today)).toBe(false);
    expect(dueMatches(m1, '2026-12-01', true, today)).toBe(false);
    expect(dueMatches(parseDue({ due: '1m', dueOverdue: '1' })!, '2026-12-01', true, today)).toBe(true);
    expect(dueMatches(m1, null, false, today)).toBe(false);
    const range = parseDue({ due: 'range', dueFrom: '2026-01-01', dueTo: '2027-03-31' })!;
    expect(dueMatches(range, '2026-12-05', true, today)).toBe(false); // lower bound is never before today
    expect(dueMatches(range, '2027-03-31', false, today)).toBe(true);
    expect(dueMatches(range, '2027-04-01', false, today)).toBe(false);
  });
  it('pages with an offset cursor and clamps the limit', () => {
    const items = Array.from({ length: 7 }, (_, i) => i);
    expect(page(items, { limit: '3' })).toEqual({ items: [0, 1, 2], nextCursor: '3' });
    expect(page(items, { limit: '3', cursor: '6' })).toEqual({ items: [6], nextCursor: null });
    expect(page(items, { limit: '0' }).items).toHaveLength(7);
    expect(page(items, { limit: '999' }, 5).items).toHaveLength(5);
  });
  it('keys a path by its sorted, non-empty query', () => {
    expect(canonicalKey('/fleet?type=QC&q=&lifecycle=all')).toBe('/fleet?lifecycle=all&type=QC');
    expect(canonicalKey('/session')).toBe('/session');
    expect(splitPath('/jobs?status=open&q=')).toEqual({ pathname: '/jobs', params: { status: 'open' } });
  });
});

const fleetItem = (code: string, status: string, overdueParts = 0, lifecycle = 'active') => ({ id: code, code, name: `${code} crane`, lifecycle, status: { current: status }, overdueParts });
const FLEET: FleetAll = {
  generatedUtc: 'g', refreshSeconds: 60, totals: null,
  groups: [
    { type: { code: 'QC' }, counts: null, items: [fleetItem('QC01', 'isolated', 3), fleetItem('QC02', 'readyForOps'), fleetItem('QC09', 'readyForOps', 1, 'retired')] },
    { type: { code: 'RTG' }, counts: null, items: [fleetItem('RTG01', 'readyForOps', 2), fleetItem('RTG02', 'readyForOps')] },
  ],
};

describe('fleetView (FleetRead.FleetAsync)', () => {
  it('counts the active fleet and keeps the groups', () => {
    const v = fleetView(FLEET, {});
    expect(v.totals).toEqual({ all: 4, readyForOps: 3, isolated: 1, readyPercent: 75, sparePartsOverdue: 5 });
    expect(v.groups.map((g) => g.items.map((e) => e.code))).toEqual([['QC01', 'QC02'], ['RTG01', 'RTG02']]);
    expect(v.groups[0]!.counts).toEqual({ all: 2, readyForOps: 1, isolated: 1, sparePartsOverdue: 3 });
  });
  it('filters by type, search, status, overdue and lifecycle', () => {
    expect(fleetView(FLEET, { type: 'RTG' }).groups).toHaveLength(1);
    expect(fleetView(FLEET, { q: 'rtg0' }).totals).toMatchObject({ all: 2 });
    expect(fleetView(FLEET, { status: 'isolated' }).groups[0]!.items.map((e) => e.code)).toEqual(['QC01']);
    expect(fleetView(FLEET, { flag: 'overdue' }).groups.flatMap((g) => g.items.map((e) => e.code))).toEqual(['QC01', 'RTG01']);
    expect(fleetView(FLEET, { lifecycle: 'all' }).groups[0]!.items).toHaveLength(3);
    expect(fleetView(FLEET, { lifecycle: 'retired' }).groups[0]!.items.map((e) => e.code)).toEqual(['QC09']);
  });
});

describe('equipmentListView (EquipmentListAsync)', () => {
  const all = { items: [{ code: 'QC01', type: 'QC', lifecycle: 'active' }, { code: 'RTG01', type: 'RTG', lifecycle: 'active' }, { code: 'QC09', type: 'QC', lifecycle: 'retired' }] };
  it('defaults to active and filters type and code', () => {
    expect(equipmentListView(all, {}).items.map((e) => e.code)).toEqual(['QC01', 'RTG01']);
    expect(equipmentListView(all, { lifecycle: 'all', type: 'QC' }).items.map((e) => e.code)).toEqual(['QC01', 'QC09']);
    expect(equipmentListView(all, { q: 'rtg' }).items.map((e) => e.code)).toEqual(['RTG01']);
  });
});

const spare = (id: string, eq: string, over: Partial<SpareRow> = {}): SpareRow => ({
  equipment: { id: eq, code: eq, type: eq.startsWith('QC') ? 'QC' : 'RTG', lifecycle: 'active' },
  position: { id, semanticKey: `${eq}.${id}`, displayName: `Part ${id}`, mechanism: 'Hoist', majorAssembly: 'Hoist drive', subAssembly: 'Gearbox', subAssemblyId: `g-${id}` },
  sparePartType: { name: 'Bearing' }, condition: 'good', brand: 'SKF', nextPredictedReplacement: '2027-06-01', flag: null, shownInRightCard: true, ...over,
});
const SPARES: SparePage[] = [
  { businessDate: '2026-12-06', dueSoonDays: 30, rows: [
    spare('a', 'QC01', { flag: 'overdue', nextPredictedReplacement: '2026-11-01' }),
    spare('b', 'QC01', { flag: 'dueSoon', nextPredictedReplacement: '2026-12-20', brand: 'Siemens' }),
    spare('c', 'QC01', { condition: null, nextPredictedReplacement: null, shownInRightCard: false }),
  ] },
  { businessDate: '2026-12-06', dueSoonDays: 30, rows: [spare('d', 'RTG01', { nextPredictedReplacement: '2027-02-10' }), spare('e', 'RTG01', { equipment: { id: 'RTG01', code: 'RTG01', type: 'RTG', lifecycle: 'retired' } })] },
];

describe('sparePartsView (SparePartRegister.ListAsync)', () => {
  it('counts the tiles and the right-card visibility of the active fleet', () => {
    const v = sparePartsView(SPARES, {});
    expect(v.rows.map((r) => r.position.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(v.counts).toEqual({ total: 4, overdue: 1, dueSoon: 1, notRecorded: 1, ok: 1 });
    expect(v.visibilityCounts).toEqual({ all: 4, shown: 3, hidden: 1 });
    expect(v.truncated).toBe(false);
  });
  it('filters by equipment, type, flag, search and visibility', () => {
    expect(sparePartsView(SPARES, { equipmentId: 'RTG01' }).rows.map((r) => r.position.id)).toEqual(['d']);
    expect(sparePartsView(SPARES, { type: 'QC', flag: 'overdue' }).rows.map((r) => r.position.id)).toEqual(['a']);
    expect(sparePartsView(SPARES, { q: 'siemens' }).rows.map((r) => r.position.id)).toEqual(['b']);
    expect(sparePartsView(SPARES, { q: 'hoist drive' }).rows).toHaveLength(4);
    expect(sparePartsView(SPARES, { visibility: 'hidden' }).rows.map((r) => r.position.id)).toEqual(['c']);
    expect(sparePartsView(SPARES, { includeRetired: 'true' }).rows).toHaveLength(5);
  });
  it('applies the Due filter with Include overdue', () => {
    expect(sparePartsView(SPARES, { due: '1m' }).rows.map((r) => r.position.id)).toEqual(['b']);
    expect(sparePartsView(SPARES, { due: '1m', dueOverdue: '1' }).rows.map((r) => r.position.id)).toEqual(['a', 'b']);
    expect(sparePartsView(SPARES, { due: '3m' }).rows.map((r) => r.position.id)).toEqual(['b', 'd']);
    expect(sparePartsView(SPARES, { due: 'range', dueFrom: '2027-01-01', dueTo: '2027-12-31' }).rows.map((r) => r.position.id)).toEqual(['d']);
  });
  it('limits to the hierarchy scope', () => {
    expect(sparePartsView(SPARES, { equipmentId: 'QC01', mainId: 'm' }, { positionIds: new Set(['a', 'c']) }).rows.map((r) => r.position.id)).toEqual(['a', 'c']);
    expect(sparePartsView(SPARES, { equipmentId: 'QC01', groupId: 'g' }, { groupIds: new Set(['g-b']) }).rows.map((r) => r.position.id)).toEqual(['b']);
  });
});

const job = (n: number, over: Partial<JobItem> = {}): JobItem => ({
  id: `j${n}`, number: `EQJ-${n}`, title: `Job ${n}`, kind: 'special', workStatus: 'open', isCancelled: false, showOnDashboard: true,
  equipment: { id: 'QC01', code: 'QC01', type: 'QC' }, equipmentTypeCode: null,
  target: { level: 'equipment', breadcrumb: [] }, plannedOn: '2026-12-20', completedOn: null, createdUtc: '2026-12-01T04:00:00Z', createdBy: { profileId: 'p1' }, ...over,
});
const JOBS = [
  job(1),
  job(2, { kind: 'project', workStatus: 'completed', completedOn: '2026-11-30', equipment: { id: 'RTG01', code: 'RTG01', type: 'RTG' }, createdBy: { profileId: 'p2' } }),
  job(3, { isCancelled: true }),
  job(4, { equipment: null, equipmentTypeCode: 'QC', title: 'All QC lube', showOnDashboard: false, target: { level: 'main', breadcrumb: [{ level: 'main', id: 'x', code: 'HOIST', name: 'Hoist' }] } }),
];
const EQUIPMENT = [{ id: 'QC01', type: 'QC', lifecycle: 'active' }, { id: 'RTG01', type: 'RTG', lifecycle: 'active' }];

describe('jobsView (JobWork.ListAsync)', () => {
  const ctx = { details: { j1: { description: 'Replace festoon cable', lines: [] } }, equipment: EQUIPMENT, caller: 'p1' };
  it('hides cancelled jobs unless asked and pages', () => {
    expect(jobsView(JOBS, {}, ctx).total).toBe(3);
    expect(jobsView(JOBS, { includeCancelled: 'true' }, ctx).total).toBe(4);
    expect(jobsView(JOBS, { limit: '2' }, ctx)).toMatchObject({ nextCursor: '2', total: 3 });
  });
  it('filters by status, kind, equipment (incl. type-wide jobs), type, mine, display, level and search', () => {
    const ids = (p: Record<string, string>) => jobsView(JOBS, p, ctx).items.map((j) => j.id);
    expect(ids({ status: 'completed' })).toEqual(['j2']);
    expect(ids({ kind: 'project' })).toEqual(['j2']);
    expect(ids({ equipmentId: 'QC01' })).toEqual(['j1', 'j4']);
    expect(ids({ type: 'RTG' })).toEqual(['j2']);
    expect(ids({ mine: 'true' })).toEqual(['j1', 'j4']);
    expect(ids({ display: 'hidden' })).toEqual(['j4']);
    expect(ids({ targetLevel: 'main', mainCode: 'HOIST' })).toEqual(['j4']);
    expect(ids({ q: 'festoon' })).toEqual(['j1']);
    expect(ids({ dateField: 'completed', from: '2026-11-01', to: '2026-11-30' })).toEqual(['j2']);
    expect(ids({ from: '2026-12-01', to: '2026-12-01' })).toEqual(['j1', 'j2', 'j4']);
  });
});

describe('EQ status board and changes', () => {
  const board = { generatedUtc: 'g', items: [
    { equipment: { id: 'QC01', code: 'QC01', name: null, type: 'QC' }, isolated: true },
    { equipment: { id: 'RTG01', code: 'RTG01', name: 'Yard crane', type: 'RTG' }, isolated: false },
  ] };
  it('filters the board and counts', () => {
    expect(statusBoardView(board, {}).counts).toEqual({ active: 2, readyForOps: 1, isolated: 1 });
    expect(statusBoardView(board, { q: 'yard' }).items.map((i) => i.equipment.code)).toEqual(['RTG01']);
    expect(statusBoardView(board, { type: 'QC' }).counts.isolated).toBe(1);
  });
  it('filters the changes by equipment, type and Colombo day range', () => {
    const changes = [
      { equipment: { id: 'QC01', code: 'QC01' }, event: { effectiveUtc: '2026-12-05T19:00:00Z' } }, // 6 Dec in Colombo
      { equipment: { id: 'RTG01', code: 'RTG01' }, event: { effectiveUtc: '2026-12-01T10:00:00Z' } },
    ];
    const types = new Map([['QC01', 'QC'], ['RTG01', 'RTG']]);
    expect(statusChangesView(changes, { from: '2026-12-06', to: '2026-12-06' }, types).items.map((c) => c.equipment.code)).toEqual(['QC01']);
    expect(statusChangesView(changes, { type: 'RTG' }, types).total).toBe(1);
    expect(statusChangesView(changes, { equipmentId: 'QC01' }, types).total).toBe(1);
  });
});

const fac = (n: number, over: Partial<FacSummary> = {}, cycle: Partial<FacSummary['currentCycle']> = {}): FacSummary => ({
  id: `f${n}`, number: `FAC-${String(n).padStart(5, '0')}`, name: `Job ${String.fromCharCode(64 + n)}`, kind: 'recurring', mode: 'inHouse', state: 'active', status: 'pending', flags: [], remarks: null,
  discipline: { code: 'mechanical', name: 'Mechanical' }, type: { code: 'inspection' }, frequency: { code: 'monthly' }, pic: null, showOnDashboard: true, lastDoneOn: null, doneAction: null,
  currentCycle: { basis: 'rolling', dueOn: '2027-03-01', daysOverdue: null, dueInDays: 85, completedQuantity: 0, targetQuantity: 1, percent: 0, ...cycle }, ...over,
});
const FAC: FacAll = {
  businessDate: '2026-12-06', dueSoonDays: 7,
  items: [
    fac(1, { flags: ['overdue'] }, { dueOn: '2026-11-20', daysOverdue: 16, dueInDays: null }),
    fac(2, { flags: ['dueSoon'], pic: { profileId: 'me', name: 'FAC user' } }, { dueOn: '2026-12-10', dueInDays: 4 }),
    fac(3, { status: 'inProgress', discipline: { code: 'electrical', name: 'Electrical' }, pic: { profileId: null, name: 'Fitter team' } }),
    fac(4, { status: 'completed', lastDoneOn: '2026-12-04', mode: null }),
    fac(5, { state: 'inactive' }),
    fac(6, { showOnDashboard: false, status: 'onHold' }),
  ],
};

describe('facJobsView (FacQuery.ListAsync)', () => {
  const ids = (p: Record<string, string>, caller = 'me') => facJobsView(FAC, p, caller).items.map((j) => j.id);
  it('lists active jobs in lane order and totals before Status / Flag', () => {
    expect(ids({})).toEqual(['f1', 'f6', 'f3', 'f2', 'f4']);
    const v = facJobsView(FAC, { status: 'completed' }, 'me');
    expect(v.items.map((j) => j.id)).toEqual(['f4']);
    expect(v.totals).toMatchObject({ pending: 2, inProgress: 1, onHold: 1, completed: 1, overdue: 1, dueSoon: 1 });
  });
  it('My work keeps overdue, due soon and in progress, the caller first', () => {
    expect(ids({ view: 'mywork' })).toEqual(['f2', 'f1', 'f3']);
  });
  it('filters discipline, mode, PIC (profile, name token, none), state, search, Due and sort', () => {
    expect(ids({ discipline: 'electrical' })).toEqual(['f3']);
    expect(ids({ mode: 'none' })).toEqual(['f4']);
    expect(ids({ pic: 'me' })).toEqual(['f2']);
    expect(ids({ pic: 'name-fitter-team' })).toEqual(['f3']);
    expect(ids({ pic: 'none' })).toEqual(['f1', 'f6', 'f4']);
    expect(ids({ state: 'all' })).toHaveLength(6);
    expect(ids({ q: 'fitter' })).toEqual(['f3']);
    expect(ids({ due: '1m' })).toEqual(['f2']);
    expect(ids({ due: '1m', dueOverdue: '1' })).toEqual(['f1', 'f2']);
    expect(ids({ flag: 'overdue,dueSoon' })).toEqual(['f1', 'f2']);
    expect(ids({ sort: 'number' })).toEqual(['f1', 'f2', 'f3', 'f4', 'f6']);
    expect(ids({ sort: 'due' })[0]).toBe('f1');
  });
  it('pages with an offset cursor', () => {
    expect(facJobsView(FAC, { limit: '2' }, 'me')).toMatchObject({ nextCursor: '2', total: 5 });
    expect(facJobsView(FAC, { limit: '2', cursor: '4' }, 'me')).toMatchObject({ nextCursor: null });
  });
});

describe('facDashboardView (FacDashboardRead.ReadAsync)', () => {
  const base: FacDashboardBase = {
    generatedUtc: 'g', dataVersion: 3, settings: { refreshSeconds: 60, scrollPixelsPerSecond: 30, reducedMotionPageSeconds: 10, dueSoonDays: 7 },
    lanes: [{ discipline: { code: 'electrical', name: 'Electrical' } }, { discipline: { code: 'mechanical', name: 'Mechanical' } }],
  };
  const ctx = {
    cycles: { f4: [{ basis: 'rolling', workState: 'completed', completedOn: '2026-12-04', dueOn: '2026-12-05' }, { basis: 'rolling', workState: 'completed', completedOn: '2026-11-20', dueOn: '2026-11-10' }] },
    timelines: { f3: [{ entry: 'update', utc: '2026-12-05T05:00:00Z', who: { displayName: 'FAC user' }, state: 'active', quantity: 1, completesCycle: false }, { entry: 'hold', utc: '2026-11-01T05:00:00Z', who: null }] },
  };
  it('builds the KPIs, lanes, ticker and on-time rate from the dashboard jobs', () => {
    const v = facDashboardView(FAC, base, {}, ctx);
    expect(v.kpis).toMatchObject({ totalActive: 4, completedThisCycle: 1, inProgress: 1, overdue: 1, dueSoon: 1, onTimePercent30d: 50, onTimeBasis: { onTime: 1, total: 2 } });
    expect(v.lanes.map((l) => [l.discipline.code, l.rows.map((r) => `${r.job.id}:${r.group}`)])).toEqual([
      ['electrical', ['f3:inProgress']],
      ['mechanical', ['f1:overdue', 'f2:dueSoon', 'f4:completedRecently']],
    ]);
    expect(v.lanes[1]!.completionPercent).toBe(33.3);
    expect(v.ticker).toEqual([{ utc: '2026-12-05T05:00:00Z', who: 'FAC user', job: { id: 'f3', name: 'Job C' }, kind: 'progress', quantity: 1 }]);
    expect(v.latestProof).toEqual([]);
    expect(v.dueLoad.weeks).toHaveLength(8);
    expect(v.completionTrend.weeks.reduce((n, w) => n + (w.byDiscipline.mechanical ?? 0), 0)).toBe(2);
  });
  it('focus and discipline narrow the lanes', () => {
    const v = facDashboardView(FAC, base, { focus: 'overdue', discipline: 'mechanical' }, ctx);
    expect(v.lanes.map((l) => l.rows.map((r) => r.job.id))).toEqual([['f1']]);
    expect(v.kpis.totalActive).toBe(3);
  });
});

describe('Admin lists', () => {
  it('filters the Admin equipment list', () => {
    const all = { items: [{ code: 'QC01', name: 'Quay crane 1', type: { code: 'QC' }, lifecycle: 'active' }, { code: 'RTG46', name: null, type: 'RTG', lifecycle: 'retired' }] };
    expect(adminEquipmentView(all, { type: 'RTG' }).items.map((e) => e.code)).toEqual(['RTG46']);
    expect(adminEquipmentView(all, { lifecycle: 'active' }).total).toBe(1);
    expect(adminEquipmentView(all, { q: 'quay' }).items.map((e) => e.code)).toEqual(['QC01']);
  });
  it('pages the audit log by id and filters by action prefix', () => {
    const all = [5, 4, 3, 2, 1].map((id) => ({ id, action: id % 2 ? 'fac.job.update' : 'equipment.status' }));
    expect(auditView(all, { limit: '2' })).toEqual({ items: all.slice(0, 2), nextCursor: '4' });
    expect(auditView(all, { limit: '2', cursor: '4' }).items.map((a) => a.id)).toEqual([3, 2]);
    expect(auditView(all, { action: 'FAC.' }).items.map((a) => a.id)).toEqual([5, 3, 1]);
  });
});
