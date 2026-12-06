/**
 * Demo-U2 (D-580): the list reads answered in the browser from the full recorded sets, with the server's rules (FleetRead.FleetAsync,
 * SparePartRegister.ListAsync + DueFilter, JobWork.Filtered/ListAsync, StatusWork.BoardAsync/ChangesAsync/EquipmentListAsync,
 * FacQuery.FilteredAsync/ListAsync, FacDashboardRead.ReadAsync, FleetAdmin.ListEquipmentAsync, AuditRead.AuditAsync). Text search uses
 * the SQL Server default collation behaviour (case-insensitive contains). Every function is pure: inputs are never changed.
 */
export type Params = Record<string, string>;

const has = (text: string | null | undefined, needle: string) => !!text && text.toLowerCase().includes(needle.toLowerCase());
const csv = (value: string | undefined) => (value ? value.split(',').map((s) => s.trim()).filter(Boolean) : []);

/** .NET Math.Round(decimal, 1): midpoint to even. */
export function round1(value: number): number {
  const scaled = value * 10;
  const floor = Math.floor(scaled);
  const diff = scaled - floor;
  const eps = 1e-9;
  const n = diff > 0.5 + eps ? floor + 1 : diff < 0.5 - eps ? floor : floor % 2 === 0 ? floor : floor + 1;
  return n / 10;
}

// ------------------------------------------------------------------------------------------------ dates (business dates, yyyy-MM-dd)
const toDays = (iso: string) => Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / 86400000;
const fromDays = (days: number) => new Date(days * 86400000).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => fromDays(toDays(iso) + days);
/** DateOnly.AddMonths: same day N months later, clamped to the month end. */
export function addMonths(iso: string, months: number): string {
  const y = Number(iso.slice(0, 4)); const m = Number(iso.slice(5, 7)) - 1 + months; const d = Number(iso.slice(8, 10));
  const year = y + Math.floor(m / 12); const month = ((m % 12) + 12) % 12;
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(d, last))).toISOString().slice(0, 10);
}
/** Business day of a UTC instant (Asia/Colombo, +05:30). */
export const colomboDay = (utc: string) => new Date(Date.parse(utc) + 330 * 60000).toISOString().slice(0, 10);
const dayOfWeek = (iso: string) => new Date(toDays(iso) * 86400000).getUTCDay();

// ------------------------------------------------------------------------------------------------ Due filter (DueFilter.cs)
export interface Due { period: string; from: string | null; to: string | null; includeOverdue: boolean }
export function parseDue(p: Params): Due | null {
  if (!p.due) return null;
  if (!['1m', '3m', '6m', '12m', 'range'].includes(p.due)) return null;
  return { period: p.due, from: p.due === 'range' ? p.dueFrom ?? null : null, to: p.due === 'range' ? p.dueTo ?? null : null, includeOverdue: p.dueOverdue === '1' };
}
export function dueMatches(due: Due, dueOn: string | null | undefined, overdue: boolean, today: string): boolean {
  if (!dueOn) return false;
  const lower = due.from && due.from > today ? due.from : today;
  const months = { '1m': 1, '3m': 3, '6m': 6, '12m': 12 }[due.period];
  const upper = due.period === 'range' ? due.to ?? '9999-12-31' : addMonths(today, months ?? 0);
  return (dueOn >= lower && dueOn <= upper) || (due.includeOverdue && overdue);
}

/** Offset cursor paging (the Jobs, status changes and FAC lists all use a numeric offset cursor). */
export function page<T>(items: T[], params: Params, max = 200, fallback = 50): { items: T[]; nextCursor: string | null } {
  const limit = Math.min(Math.max(Number.parseInt(params.limit ?? '', 10) || fallback, 1), max);
  const offset = Math.max(Number.parseInt(params.cursor ?? '0', 10) || 0, 0);
  const slice = items.slice(offset, offset + limit);
  return { items: slice, nextCursor: offset + slice.length < items.length ? String(offset + slice.length) : null };
}

// ------------------------------------------------------------------------------------------------ Fleet
interface FleetItem { id: string; code: string; name: string | null; lifecycle: string; status: { current: string }; overdueParts: number }
interface FleetGroup { type: { code: string }; counts: unknown; items: FleetItem[] }
export interface FleetAll { generatedUtc: string; refreshSeconds: number; totals: unknown; groups: FleetGroup[] }

export function fleetView(all: FleetAll, p: Params) {
  const lifecycle = p.lifecycle || 'active';
  const q = p.q?.trim();
  const keep = (e: FleetItem) => !q || has(e.code, q) || has(e.name, q);
  const counts = (items: FleetItem[]) => ({
    all: items.length, readyForOps: items.filter((e) => e.status.current === 'readyForOps').length, isolated: items.filter((e) => e.status.current === 'isolated').length,
    sparePartsOverdue: items.reduce((n, e) => n + (e.overdueParts ?? 0), 0),
  });
  const groups = all.groups.filter((g) => !p.type || g.type.code === p.type);
  const population = groups.flatMap((g) => g.items.filter(keep));
  const active = population.filter((e) => e.lifecycle === 'active');
  const ready = active.filter((e) => e.status.current === 'readyForOps').length;
  const shown = (e: FleetItem) => (lifecycle === 'all' || e.lifecycle === lifecycle) && (!p.status || e.status.current === p.status) && (p.flag !== 'overdue' || e.overdueParts > 0);
  return {
    generatedUtc: all.generatedUtc, refreshSeconds: all.refreshSeconds,
    totals: { all: active.length, readyForOps: ready, isolated: active.length - ready, readyPercent: active.length === 0 ? null : round1((100 * ready) / active.length), sparePartsOverdue: active.reduce((n, e) => n + (e.overdueParts ?? 0), 0) },
    groups: groups.map((g) => ({ ...g, counts: counts(g.items.filter((e) => keep(e) && e.lifecycle === 'active')), items: g.items.filter((e) => keep(e) && shown(e)) })),
  };
}

// ------------------------------------------------------------------------------------------------ /equipment (EQ Jobs equipment pickers)
interface EquipmentListItem { code: string; type: string; lifecycle: string }
export function equipmentListView<T extends EquipmentListItem>(all: { items: T[] }, p: Params) {
  const lifecycle = p.lifecycle ?? 'active';
  const q = p.q?.trim().toUpperCase();
  return { items: all.items.filter((e) => (lifecycle === 'all' || e.lifecycle === lifecycle) && (!p.type || e.type === p.type) && (!q || e.code.toUpperCase().includes(q))).slice(0, 1000) };
}

// ------------------------------------------------------------------------------------------------ EQ Jobs > Spare parts condition
export interface SpareRow {
  equipment: { id: string; code: string; type: string; lifecycle: string };
  position: { id: string; semanticKey: string; displayName: string; mechanism?: string | null; majorAssembly?: string | null; subAssembly?: string | null; subAssemblyId?: string | null; specification?: string | null };
  sparePartType: { name: string } | null; condition: string | null; brand: string | null; nextPredictedReplacement: string | null; flag: string | null; shownInRightCard?: boolean;
}
export interface SparePage { rows: SpareRow[]; businessDate: string; dueSoonDays: number }
/** Scope sets resolved from the equipment's hierarchy for groupId / mainId / subId (positions or component groups in the scope). */
export interface SpareScope { positionIds?: Set<string>; groupIds?: Set<string> }

export const spareCategory = (r: SpareRow) => r.flag === 'overdue' ? 'overdue' : r.flag === 'dueSoon' ? 'dueSoon' : r.condition == null ? 'notRecorded' : 'ok';

export function sparePartsView(pages: SparePage[], p: Params, scope: SpareScope = {}) {
  const first = pages[0];
  const today = first?.businessDate ?? '';
  const needle = p.q?.trim();
  const due = parseDue(p);
  const matches = pages.flatMap((page) => page.rows).filter((r) => {
    if (p.includeRetired !== 'true' && r.equipment.lifecycle !== 'active') return false;
    if (p.equipmentId && r.equipment.id !== p.equipmentId) return false;
    if (p.type && r.equipment.type !== p.type) return false;
    if (p.positionId && r.position.id !== p.positionId) return false;
    if (scope.positionIds && !scope.positionIds.has(r.position.id)) return false;
    if (scope.groupIds && !(r.position.subAssemblyId && scope.groupIds.has(r.position.subAssemblyId))) return false;
    if (p.condition && r.condition !== p.condition) return false;
    if (needle) {
      const path = [r.position.mechanism, r.position.majorAssembly, r.position.subAssembly].filter(Boolean).join(' ');
      if (!(has(r.equipment.code, needle) || has(r.position.displayName, needle) || has(r.position.semanticKey, needle) || has(r.position.specification, needle)
        || has(path, needle) || has(r.sparePartType?.name, needle) || has(r.brand, needle))) return false;
    }
    if (due && !dueMatches(due, r.nextPredictedReplacement, !!r.nextPredictedReplacement && r.nextPredictedReplacement < today, today)) return false;
    return true;
  });
  const visibility = p.visibility === 'all' ? '' : p.visibility ?? '';
  const inView = matches.filter((r) => !visibility || !!r.shownInRightCard === (visibility === 'shown'));
  const count = (c: string) => inView.filter((r) => spareCategory(r) === c).length;
  let visible = p.flag ? matches.filter((r) => spareCategory(r) === p.flag) : matches;
  if (visibility) visible = visible.filter((r) => !!r.shownInRightCard === (visibility === 'shown'));
  const capped = !p.equipmentId && !p.type && !needle && !p.flag && !p.condition;
  const truncated = capped && visible.length > 1000;
  return {
    rows: truncated ? visible.slice(0, 1000) : visible,
    counts: { total: inView.length, overdue: count('overdue'), dueSoon: count('dueSoon'), notRecorded: count('notRecorded'), ok: count('ok') },
    visibilityCounts: { all: matches.length, shown: matches.filter((r) => r.shownInRightCard).length, hidden: matches.filter((r) => !r.shownInRightCard).length },
    truncated, businessDate: today, dueSoonDays: first?.dueSoonDays ?? 0,
  };
}

// ------------------------------------------------------------------------------------------------ EQ Jobs > Special / Projects
interface Crumb { level: string; id: string; code: string | null; name: string }
export interface JobItem {
  id: string; number: string; title: string; kind: string; workStatus: string; isCancelled: boolean; showOnDashboard: boolean;
  equipment: { id: string; code: string; type: string } | null; equipmentTypeCode: string | null;
  target: { level: string; breadcrumb: Crumb[] }; plannedOn: string | null; completedOn: string | null; createdUtc: string; createdBy: { profileId: string } | null;
}
export interface JobDetailLite { description?: string | null; lines?: Array<{ state?: string; position?: { mainCode?: string | null; subCode?: string | null } | null; mainCode?: string | null; subCode?: string | null }> }

export function jobsView(all: JobItem[], p: Params, ctx: { details: Record<string, JobDetailLite | undefined>; equipment: Array<{ id: string; type: string; lifecycle: string }>; caller: string }) {
  const typeOf = new Map(ctx.equipment.map((e) => [e.id, e]));
  const status = csv(p.status); const kinds = csv(p.kind);
  const lineCodes = (j: JobItem, level: 'mainCode' | 'subCode') => (ctx.details[j.id]?.lines ?? [])
    .filter((l) => !l.state || l.state === 'committed').map((l) => l[level] ?? l.position?.[level] ?? null);
  const crumb = (j: JobItem, level: string) => j.target.breadcrumb.find((c) => c.level === level)?.code ?? null;
  const fromUtc = p.from ? Date.parse(`${p.from}T00:00:00Z`) - 330 * 60000 : -Infinity;
  const toUtc = p.to ? Date.parse(`${addDays(p.to, 1)}T00:00:00Z`) - 330 * 60000 : Infinity;
  const q = p.q?.trim();
  const items = all.filter((j) => {
    if (p.includeCancelled !== 'true' && j.isCancelled) return false;
    if (status.length && !status.includes(j.workStatus)) return false;
    if (p.equipmentId) {
      const e = typeOf.get(p.equipmentId);
      const typeWide = !!j.equipmentTypeCode && !!e && e.lifecycle === 'active' && e.type === j.equipmentTypeCode;
      if (j.equipment?.id !== p.equipmentId && !typeWide) return false;
    }
    if (p.type && j.equipmentTypeCode !== p.type && !(j.equipment && typeOf.get(j.equipment.id)?.type === p.type)) return false;
    if (kinds.length && !kinds.includes(j.kind)) return false;
    if (p.targetLevel && j.target.level !== p.targetLevel) return false;
    if (p.mainCode && crumb(j, 'main') !== p.mainCode && !lineCodes(j, 'mainCode').includes(p.mainCode)) return false;
    if (p.subCode && crumb(j, 'sub') !== p.subCode && !lineCodes(j, 'subCode').includes(p.subCode)) return false;
    if (p.mine === 'true' && j.createdBy?.profileId !== ctx.caller) return false;
    if (p.display === 'shown' && !j.showOnDashboard) return false;
    if (p.display === 'hidden' && j.showOnDashboard) return false;
    if (p.from || p.to) {
      const field = p.dateField === 'planned' ? j.plannedOn : p.dateField === 'completed' ? j.completedOn : null;
      if (p.dateField === 'planned' || p.dateField === 'completed') {
        if (!field || (p.from && field < p.from) || (p.to && field > p.to)) return false;
      } else {
        const t = Date.parse(j.createdUtc);
        if (!(t >= fromUtc && t < toUtc)) return false;
      }
    }
    if (q) {
      const part = j.target.level === 'part' ? j.target.breadcrumb.find((c) => c.level === 'part')?.name : null;
      if (!(has(j.number, q) || has(j.title, q) || has(ctx.details[j.id]?.description, q) || (j.equipment && j.equipment.code.toUpperCase().includes(q.toUpperCase())) || has(part, q))) return false;
    }
    return true;
  });
  const { items: pageItems, nextCursor } = page(items, p);
  return { items: pageItems, nextCursor, total: items.length };
}

// ------------------------------------------------------------------------------------------------ EQ Jobs > EQ status
interface BoardItem { equipment: { id: string; code: string; name: string | null; type: string }; isolated: boolean }
export function statusBoardView<T extends BoardItem>(all: { items: T[]; generatedUtc: string }, p: Params) {
  const q = p.q?.trim();
  const items = all.items.filter((i) => (!p.type || i.equipment.type === p.type) && (!q || i.equipment.code.toUpperCase().includes(q.toUpperCase()) || has(i.equipment.name, q)));
  return { items, counts: { active: items.length, readyForOps: items.filter((i) => !i.isolated).length, isolated: items.filter((i) => i.isolated).length }, generatedUtc: all.generatedUtc };
}

interface ChangeItem { equipment: { id: string; code: string }; event: { effectiveUtc: string } }
export function statusChangesView<T extends ChangeItem>(all: T[], p: Params, types: Map<string, string>) {
  const from = p.from ? Date.parse(`${p.from}T00:00:00Z`) - 330 * 60000 : -Infinity;
  const to = p.to ? Date.parse(`${addDays(p.to, 1)}T00:00:00Z`) - 330 * 60000 : Infinity;
  const items = all.filter((c) => (!p.equipmentId || c.equipment.id === p.equipmentId) && (!p.type || types.get(c.equipment.id) === p.type)
    && Date.parse(c.event.effectiveUtc) >= from && Date.parse(c.event.effectiveUtc) < to);
  const { items: pageItems, nextCursor } = page(items, p);
  return { items: pageItems, nextCursor, total: items.length };
}

// ------------------------------------------------------------------------------------------------ FAC Jobs
export interface FacSummary {
  id: string; number: string; name: string; kind: string; mode: string | null; state: string; status: string; flags: string[]; remarks: string | null;
  discipline: { code: string; name: string }; type: { code: string }; frequency: { code: string } | null; pic: { profileId: string | null; name: string } | null;
  showOnDashboard: boolean; lastDoneOn: string | null; doneAction: string | null;
  currentCycle: { basis: string; dueOn: string | null; daysOverdue: number | null; dueInDays: number | null; completedQuantity: number; targetQuantity: number; percent: number };
}
export interface FacAll { items: FacSummary[]; businessDate: string; dueSoonDays: number }

export const nameSlug = (name: string) => name.trim().toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '');
const picToken = (j: FacSummary) => (j.pic?.profileId ?? (j.pic?.name != null ? `name-${nameSlug(j.pic.name)}` : null));
const overdueOf = (j: FacSummary) => j.flags.includes('overdue');
const dueSoonOf = (j: FacSummary) => j.flags.includes('dueSoon');
const dueOnOf = (j: FacSummary) => (j.state === 'active' ? j.currentCycle.dueOn : null);
export const facGroup = (j: FacSummary) => overdueOf(j) ? 0 : j.status === 'onHold' ? 1 : j.status === 'inProgress' ? 2 : dueSoonOf(j) ? 3 : j.status === 'pending' ? 4 : 5;
const ordinalIgnoreCase = (a: string, b: string) => { const x = a.toUpperCase(); const y = b.toUpperCase(); return x < y ? -1 : x > y ? 1 : 0; };
const ordinal = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const nullsLast = (a: string | null, b: string | null) => (a === null) === (b === null) ? (a === null ? 0 : ordinal(a, b!)) : a === null ? 1 : -1;
export const laneOrder = (a: FacSummary, b: FacSummary) => facGroup(a) - facGroup(b) || (b.currentCycle.daysOverdue ?? 0) - (a.currentCycle.daysOverdue ?? 0)
  || nullsLast(dueOnOf(a), dueOnOf(b)) || ordinalIgnoreCase(a.name, b.name) || ordinal(a.number, b.number);

/** FacQuery.FilteredAsync: the filtered rows in display order and the totals (before Status / Flag). */
export function facFiltered(all: FacAll, p: Params, caller: string) {
  const view = p.view === 'mywork' ? 'mywork' : 'all';
  const state = view === 'mywork' ? 'active' : p.state || 'active';
  const display = p.display || 'all';
  const q = p.q?.trim();
  let rows = all.items.filter((j) => (state === 'all' || j.state === state) && (display === 'all' || j.showOnDashboard === (display === 'shown'))
    && (!p.kind || j.kind === p.kind) && (!p.mode || (p.mode === 'none' ? j.mode === null : j.mode === p.mode))
    && (!p.discipline || j.discipline.code === p.discipline) && (!p.type || j.type.code === p.type)
    && (!p.frequency || (p.frequency === 'none' ? j.frequency === null : j.frequency?.code === p.frequency))
    && (!q || has(j.name, q) || has(j.number, q) || has(j.remarks, q) || (!j.pic?.profileId && has(j.pic?.name, q))));
  if (p.pic) rows = rows.filter((j) => picToken(j) === p.pic || (p.pic === 'none' && picToken(j) === null));
  if (view === 'mywork') rows = rows.filter((j) => overdueOf(j) || dueSoonOf(j) || j.status === 'inProgress');
  const due = parseDue(p);
  if (due) rows = rows.filter((j) => dueMatches(due, dueOnOf(j), overdueOf(j), all.businessDate));
  const totals: Record<string, number> = {};
  for (const s of ['pending', 'inProgress', 'onHold', 'completed']) totals[s] = rows.filter((j) => j.status === s).length;
  totals.overdue = rows.filter(overdueOf).length;
  totals.dueSoon = rows.filter(dueSoonOf).length;
  const status = csv(p.status); const flags = csv(p.flag);
  if (status.length) rows = rows.filter((j) => status.includes(j.status));
  if (flags.length) rows = rows.filter((j) => (flags.includes('overdue') && overdueOf(j)) || (flags.includes('dueSoon') && dueSoonOf(j)));
  const sort = p.sort || 'lane';
  const sorted = [...rows].sort(sort === 'name' ? (a, b) => ordinalIgnoreCase(a.name, b.name) || ordinal(a.number, b.number)
    : sort === 'number' ? (a, b) => ordinal(a.number, b.number)
      : sort === 'due' ? (a, b) => nullsLast(dueOnOf(a), dueOnOf(b)) || ordinalIgnoreCase(a.name, b.name) || ordinal(a.number, b.number)
        : laneOrder);
  const ordered = view === 'mywork' ? [...sorted].sort((a, b) => (a.pic?.profileId === caller ? 0 : 1) - (b.pic?.profileId === caller ? 0 : 1)) : sorted;
  return { rows: ordered, totals };
}

export function facJobsView(all: FacAll, p: Params, caller: string) {
  const { rows, totals } = facFiltered(all, p, caller);
  const limit = Math.min(Math.max(Number.parseInt(p.limit ?? '', 10) || 50, 1), 200);
  const offset = Math.max(Number.parseInt(p.cursor ?? '0', 10) || 0, 0);
  return { items: rows.slice(offset, offset + limit), nextCursor: offset + limit < rows.length ? String(offset + limit) : null, total: rows.length, totals, businessDate: all.businessDate, dueSoonDays: all.dueSoonDays };
}

// ------------------------------------------------------------------------------------------------ FAC Dashboard
export interface FacCycle { basis: string; workState: string; completedOn: string | null; dueOn: string | null }
export interface FacTimelineEntry { entry: string; utc: string; who: { displayName: string } | null; kind?: string; quantity?: number; completesCycle?: boolean; state?: string }
export interface FacDashboardBase {
  generatedUtc: string; dataVersion: number;
  settings: { refreshSeconds: number; scrollPixelsPerSecond: number; reducedMotionPageSeconds: number; dueSoonDays: number };
  lanes: Array<{ discipline: { code: string; name: string } }>;
}
const GROUPS = ['overdue', 'onHold', 'inProgress', 'dueSoon', 'pending', 'completedRecently', 'upToDate'];

export function facDashboardView(all: FacAll, base: FacDashboardBase, p: Params, ctx: { cycles: Record<string, FacCycle[] | undefined>; timelines: Record<string, FacTimelineEntry[] | undefined> }) {
  const today = all.businessDate;
  const focus = p.focus ?? null;
  const { rows: population } = facFiltered(all, { discipline: p.discipline ?? '', type: p.type ?? '', mode: p.mode ?? '', pic: p.pic ?? '', q: p.q ?? '', view: 'all', state: 'all', display: 'shown' }, '');
  const active = population.filter((r) => r.state === 'active');
  const period = (r: FacSummary) => r.currentCycle.basis === 'period';
  const daily = (r: FacSummary) => period(r) && r.doneAction === 'doneToday';
  const monday = addDays(today, -((dayOfWeek(today) + 6) % 7));
  const trendStart = addDays(monday, -21);
  const start = addDays(today, -29) < trendStart ? addDays(today, -29) : trendStart;
  const completed = population.flatMap((r) => (ctx.cycles[r.id] ?? []).filter((c) => c.workState === 'completed' && c.basis === 'rolling' && !!c.completedOn && c.completedOn >= start && c.completedOn <= today)
    .map((c) => ({ ...c, discipline: r.discipline.code })));
  const onTimeCycles = completed.filter((c) => c.completedOn! >= addDays(today, -29) && c.dueOn !== null);
  const onTime = onTimeCycles.filter((c) => c.completedOn! <= c.dueOn!).length;
  const group = (r: FacSummary) => { const g = facGroup(r); return g < 5 ? GROUPS[g]! : (r.lastDoneOn ?? '') >= addDays(today, -6) && r.lastDoneOn !== null ? 'completedRecently' : 'upToDate'; };
  const inFocus = (r: FacSummary) => focus === 'overdue' ? overdueOf(r) : focus === 'dueSoon' ? dueSoonOf(r) : focus === 'inProgress' ? r.status === 'inProgress'
    : focus === 'completed' ? r.status === 'completed' : focus === 'onHold' ? r.status === 'onHold' : true;
  const weekStartUtc = Date.parse(`${addDays(today, -6)}T00:00:00Z`) - 330 * 60000;
  const ticker = active.flatMap((r) => (ctx.timelines[r.id] ?? []).flatMap((t) => {
    const at = Date.parse(t.utc);
    if (at < weekStartUtc) return [];
    if (t.entry === 'update') return t.state === 'active' && t.kind !== 'importOpening' ? [{ utc: t.utc, who: t.who?.displayName ?? 'Imported record', job: { id: r.id, name: r.name }, kind: t.completesCycle ? 'completed' : 'progress', quantity: t.quantity ?? null, sort: at }] : [];
    if (t.entry === 'hold' || t.entry === 'release') return [{ utc: t.utc, who: t.who?.displayName ?? 'Imported record', job: { id: r.id, name: r.name }, kind: t.entry, quantity: null, sort: at }];
    return [];
  })).sort((a, b) => b.sort - a.sort).slice(0, 20).map(({ sort: _sort, ...rest }) => { void _sort; return rest; });
  const codes = base.lanes.map((l) => l.discipline.code);
  const laneDefs = base.lanes.filter((l) => !p.discipline || l.discipline.code === p.discipline);
  return {
    generatedUtc: base.generatedUtc, businessDate: today, dataVersion: base.dataVersion,
    filters: { discipline: p.discipline ?? null, type: p.type ?? null, mode: p.mode ?? null, pic: p.pic ?? null, q: p.q ?? null, focus },
    settings: base.settings,
    kpis: {
      totalActive: active.length, completedThisCycle: active.filter((r) => r.status === 'completed').length, inProgress: active.filter((r) => r.status === 'inProgress').length,
      onHold: active.filter((r) => r.status === 'onHold').length, overdue: active.filter(overdueOf).length, dueSoon: active.filter(dueSoonOf).length,
      onTimePercent30d: onTimeCycles.length === 0 ? null : round1((100 * onTime) / onTimeCycles.length), onTimeBasis: { onTime, total: onTimeCycles.length },
      todaysChecks: { done: active.filter((r) => daily(r) && r.status === 'completed').length, total: active.filter(daily).length },
    },
    lanes: laneDefs.map((l) => {
      const lane = active.filter((r) => r.discipline.code === l.discipline.code);
      const done = lane.filter((r) => r.status === 'completed').length;
      const rows = [...lane].sort((a, b) => GROUPS.indexOf(group(a)) - GROUPS.indexOf(group(b)) || (b.currentCycle.daysOverdue ?? 0) - (a.currentCycle.daysOverdue ?? 0)
        || nullsLast(dueOnOf(a), dueOnOf(b)) || a.name.localeCompare(b.name, 'en') || a.number.localeCompare(b.number, 'en')).filter(inFocus);
      return {
        discipline: l.discipline, completionPercent: lane.length === 0 ? null : round1((100 * done) / lane.length), counts: { active: lane.length, completed: done },
        rows: rows.map((r) => ({
          group: group(r), job: r, progress: { completed: r.currentCycle.completedQuantity, target: r.currentCycle.targetQuantity, percent: r.currentCycle.percent },
          due: {
            label: overdueOf(r) ? 'overdueDays' : period(r) ? (daily(r) ? 'dueToday' : 'dueThisWeek') : dueOnOf(r) === null ? 'none' : r.currentCycle.dueInDays === 0 ? 'dueToday' : 'dueInDays',
            days: overdueOf(r) ? r.currentCycle.daysOverdue : r.currentCycle.dueInDays, dueOn: dueOnOf(r),
          },
        })),
      };
    }),
    ticker,
    latestProof: [],
    dueLoad: {
      excludes: 'dailyAndWeeklyChecks',
      weeks: Array.from({ length: 8 }, (_, w) => {
        const from = addDays(monday, w * 7); const end = addDays(from, 7);
        return { weekStart: from, byDiscipline: Object.fromEntries(codes.map((c) => [c, active.filter((r) => r.discipline.code === c && !period(r) && !!dueOnOf(r) && dueOnOf(r)! >= today && dueOnOf(r)! >= from && dueOnOf(r)! < end).length])) };
      }),
    },
    completionTrend: {
      excludes: 'dailyAndWeeklyChecks', includesCurrentWeekToDate: true,
      weeks: Array.from({ length: 4 }, (_, w) => {
        const from = addDays(trendStart, w * 7); const end = w === 3 ? today : addDays(from, 6);
        return { weekStart: from, weekEnd: end, byDiscipline: Object.fromEntries(codes.map((c) => [c, completed.filter((x) => x.completedOn! >= from && x.completedOn! <= end && x.discipline === c).length])) };
      }),
    },
  };
}

// ------------------------------------------------------------------------------------------------ Admin
interface AdminEquipment { code: string; name?: string | null; type?: { code: string } | string; lifecycle: string }
const typeCode = (e: AdminEquipment) => (typeof e.type === 'string' ? e.type : e.type?.code);
export function adminEquipmentView<T extends AdminEquipment>(all: { items: T[] }, p: Params) {
  const q = p.q?.trim();
  const items = all.items.filter((e) => (!p.type || typeCode(e) === p.type) && (!(p.lifecycle === 'active' || p.lifecycle === 'retired') || e.lifecycle === p.lifecycle)
    && (!q || e.code.toUpperCase().includes(q.toUpperCase()) || has(e.name, q))).slice(0, 500);
  return { items, total: items.length };
}

export function auditView<T extends { id: number; action: string }>(all: T[], p: Params) {
  const limit = Math.min(Math.max(Number.parseInt(p.limit ?? '', 10) || 50, 1), 200);
  const before = p.cursor ? Number(p.cursor) : null;
  const rows = all.filter((a) => (!p.action || a.action.toLowerCase().startsWith(p.action.toLowerCase())) && (before === null || a.id < before)).slice(0, limit + 1);
  return { items: rows.slice(0, limit), nextCursor: rows.length > limit ? String(rows[limit - 1]!.id) : null };
}
