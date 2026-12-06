import type { AdminClient, EqDataSource } from '../../src/api/dataSource';
import { ApiError } from '../../src/api/errors';
import type { Session } from '../../src/api/types';
import { splitPath } from './keys';
import type { Snapshot, SnapshotBundle } from './snapshot';
import {
  adminEquipmentView, auditView, equipmentListView, facDashboardView, facJobsView, fleetView, jobsView, sparePartsView, statusBoardView, statusChangesView,
  type FacAll, type FacCycle, type FacDashboardBase, type FacTimelineEntry, type FleetAll, type JobDetailLite, type JobItem, type Params, type SparePage, type SpareScope,
} from './filters';

/**
 * Demo-U2 (D-579..D-581): read-only data source of the static management demo. Reads come from the recorded snapshot: exact recorded
 * answers, or the full recorded sets filtered in the browser with the server's rules (filters.ts). Nothing is ever written: every command
 * and upload is refused with "Demo: changes are not saved.". A read that was not recorded answers "Not available in the demo." so the
 * screen shows its normal error card instead of a crash or a blank page.
 */
export const DEMO_READ_ONLY = 'Demo: changes are not saved.';
export const NOT_AVAILABLE = 'Not available in the demo.';
export const DEMO_ROLES = ['admin', 'management', 'eq-team', 'fac-team'] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];
export const DEFAULT_ROLE: DemoRole = 'admin';

const ROLE_KEY = 'eq-demo-role';
const GUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

/** ?role=admin|management|eq-team|fac-team picks the view; it is kept for the tab (session storage) so navigation does not lose it. */
export function demoRole(search: string = window.location.search, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): DemoRole {
  const asked = new URLSearchParams(search).get('role');
  if (asked && (DEMO_ROLES as readonly string[]).includes(asked)) { storage?.setItem(ROLE_KEY, asked); return asked as DemoRole; }
  const kept = storage?.getItem(ROLE_KEY);
  return kept && (DEMO_ROLES as readonly string[]).includes(kept) ? (kept as DemoRole) : DEFAULT_ROLE;
}
function safeStorage(): Storage | null { try { return window.sessionStorage; } catch { return null; } }

const notAvailable = () => new ApiError(404, 'demo_not_recorded', NOT_AVAILABLE);
const readOnly = () => new ApiError(400, 'demo_read_only', DEMO_READ_ONLY);
function checkAbort(signal?: AbortSignal) { if (signal?.aborted) throw new DOMException('Aborted', 'AbortError'); }

export function createDemoDataSource(snapshot: Snapshot, role: DemoRole = demoRole()): EqDataSource {
  const load = async (name: string): Promise<SnapshotBundle> => {
    const b = await snapshot.bundle(name);
    if (!b) throw notAvailable();
    return b;
  };
  /** The recorded answer of a path in a bundle: body, replayed error or "Not available in the demo". */
  const exact = async (name: string, path: string): Promise<unknown> => {
    const r = (await load(name)).read(path);
    if (!r) throw notAvailable();
    if (!r.ok) throw new ApiError(r.status, r.code ?? 'demo_recorded_error', r.title ?? NOT_AVAILABLE);
    return r.body;
  };
  const full = async <T>(name: string, key: string): Promise<T> => {
    const body = (await load(name)).body<T>(key);
    if (body === undefined) throw notAvailable();
    return body;
  };
  let callerId = '';
  const caller = async () => {
    if (!callerId) callerId = ((await exact(`role-${role}`, '/session')) as Session).profile?.profileId ?? '';
    return callerId;
  };
  const equipmentAll = () => full<{ items: Array<{ id: string; code: string; type: string; lifecycle: string }> }>('core', '/equipment?lifecycle=all');

  async function spareScope(p: Params): Promise<SpareScope> {
    if (!p.equipmentId || !(p.groupId || p.mainId || p.subId)) return {};
    type Group = { id: string; groups: Group[] };
    const tree = (await load(`eq/${p.equipmentId}`)).body<{ mains: Array<{ instanceId: string; subs: Array<{ instanceId: string; positions: Array<{ id: string }> }> }>; workbook?: Group[] | null }>(`/equipment/${p.equipmentId}/hierarchy`);
    if (!tree) throw notAvailable();
    const scope: SpareScope = {};
    if (p.mainId || p.subId) {
      scope.positionIds = new Set(tree.mains.filter((m) => !p.mainId || m.instanceId === p.mainId).flatMap((m) => m.subs).filter((s) => !p.subId || s.instanceId === p.subId).flatMap((s) => s.positions.map((x) => x.id)));
    }
    if (p.groupId) {
      const ids = new Set<string>();
      const add = (g: Group) => { ids.add(g.id); g.groups.forEach(add); };
      const find = (gs: Group[] | null | undefined): Group | undefined => { for (const g of gs ?? []) { if (g.id === p.groupId) return g; const hit = find(g.groups); if (hit) return hit; } return undefined; };
      const root = find(tree.workbook);
      if (root) add(root);
      scope.groupIds = ids;
    }
    return scope;
  }

  async function facAll() {
    const b = await load('fac');
    const all = b.body<FacAll>('/fac/jobs?$all=1');
    if (!all) throw notAvailable();
    return { b, all };
  }

  async function read(path: string, signal?: AbortSignal): Promise<unknown> {
    const { pathname, params: p } = splitPath(path);
    checkAbort(signal);
    // ------------------------------------------------------------ role-specific reads
    if (pathname === '/session') {
      const s = (await exact(`role-${role}`, '/session')) as Session & { portal?: unknown };
      const copy = { ...s } as Session & { portal?: unknown };
      delete copy.portal; // no Portal sign-in or sign-out in the demo
      return copy;
    }
    if (pathname === '/approvals' || pathname === '/approvals/pending-targets') return exact(`role-${role}`, path);
    // ------------------------------------------------------------ lists filtered in the browser
    if (pathname === '/fleet') return fleetView(await full<FleetAll>('core', '/fleet?lifecycle=all'), p);
    if (pathname === '/equipment') return equipmentListView(await equipmentAll(), p);
    if (pathname === '/status-board') return statusBoardView(await full('core', '/status-board'), p);
    if (pathname === '/status-changes') {
      const [all, eq] = await Promise.all([full<{ items: Array<{ equipment: { id: string; code: string }; event: { effectiveUtc: string } }> }>('core', '/status-changes?$all=1'), equipmentAll()]);
      return statusChangesView(all.items, p, new Map(eq.items.map((e) => [e.id, e.type])));
    }
    if (pathname === '/jobs') {
      const core = await load('core');
      const all = core.body<{ items: JobItem[] }>('/jobs?$all=1');
      if (!all) throw notAvailable();
      const details: Record<string, JobDetailLite | undefined> = {};
      for (const j of all.items) details[j.id] = core.body<JobDetailLite>(`/jobs/${j.id}`);
      return jobsView(all.items, p, { details, equipment: (await equipmentAll()).items, caller: await caller() });
    }
    if (pathname === '/spare-parts') {
      const spares = await load('spares');
      const eq = (await equipmentAll()).items.filter((e) => !p.equipmentId || e.id === p.equipmentId);
      const pages = eq.map((e) => spares.body<SparePage>(`/spare-parts?equipmentId=${e.id}`)).filter((x): x is SparePage => !!x);
      if (!pages.length) throw notAvailable();
      return sparePartsView(pages, p, await spareScope(p));
    }
    if (pathname === '/fac/jobs') { const { all } = await facAll(); return facJobsView(all, p, await caller()); }
    if (pathname === '/fac/dashboard') {
      const { b, all } = await facAll();
      const base = b.body<FacDashboardBase>('/fac/dashboard');
      if (!base) throw notAvailable();
      const cycles: Record<string, FacCycle[] | undefined> = {};
      const timelines: Record<string, FacTimelineEntry[] | undefined> = {};
      for (const j of all.items) {
        cycles[j.id] = b.body<{ items: FacCycle[] }>(`/fac/jobs/${j.id}/cycles?$all=1`)?.items;
        timelines[j.id] = b.body<{ timeline: FacTimelineEntry[] }>(`/fac/jobs/${j.id}`)?.timeline;
      }
      return facDashboardView(all, base, p, { cycles, timelines });
    }
    if (pathname === '/fac/lists' || new RegExp(`^/fac/jobs/${GUID}$`).test(pathname)) return exact('fac', path);
    if (new RegExp(`^/fac/jobs/${GUID}/cycles$`).test(pathname)) {
      const id = pathname.split('/')[3];
      const all = (await load('fac')).body<{ items: unknown[]; total: number }>(`/fac/jobs/${id}/cycles?$all=1`);
      if (!all) throw notAvailable();
      const limit = Math.min(Math.max(Number.parseInt(p.limit ?? '', 10) || 50, 1), 200); const offset = Number.parseInt(p.cursor ?? '0', 10) || 0;
      return { items: all.items.slice(offset, offset + limit), nextCursor: offset + limit < all.items.length ? String(offset + limit) : null, total: all.items.length };
    }
    if (pathname === '/admin/equipment') return adminEquipmentView(await full('admin', '/admin/equipment?$all=1'), p);
    if (pathname === '/admin/audit') return auditView((await full<{ items: Array<{ id: number; action: string }> }>('admin', '/admin/audit?$all=1')).items, p);
    // ------------------------------------------------------------ protected files: never in the demo
    if (new RegExp(`^/equipment/(${GUID})/documents$`).test(pathname)) {
      // The recorded list (privacy rules: at most one placeholder entry), else nothing from the demo.
      const recorded = (await snapshot.bundle(`eq/${pathname.split('/')[2]}`))?.read(path);
      if (recorded?.ok) return recorded.body;
      return { equipmentId: pathname.split('/')[2], positionId: p.positionId ?? null, available: false, reason: NOT_AVAILABLE, family: [], position: [] };
    }
    if (pathname.startsWith('/documents/') || pathname.startsWith('/fac/photos/') || pathname.startsWith('/exports/')) throw new ApiError(404, 'file_unavailable', NOT_AVAILABLE);
    // ------------------------------------------------------------ exact recorded answers
    const eq = new RegExp(`^/equipment/(${GUID})(/|$)`).exec(pathname);
    if (eq) {
      const name = `eq/${eq[1]}`;
      if (pathname.endsWith('/history') && p.limit && p.limit !== '20') {
        // "Show more" in the history list: the recorded first page is all the demo has.
        const b = await load(name);
        const r = b.read(path) ?? b.read(path.replace(/([?&])limit=\d+/, '$1limit=20'));
        if (r?.ok) return r.body;
      }
      return exact(name, path);
    }
    if (pathname === '/catalog/selectable' && p.equipmentId) return exact(`eq/${p.equipmentId}`, path);
    if (pathname.startsWith('/admin/') || pathname.startsWith('/equipment-types') || pathname.startsWith('/equipment-models') || pathname.startsWith('/catalog/mechanisms')) return exact('admin', path);
    return exact('core', path);
  }

  const client: AdminClient = {
    async get<T>(path: string, signal?: AbortSignal) {
      const value = await read(path, signal);
      checkAbort(signal);
      return value as T;
    },
    async getBytes(path: string, signal?: AbortSignal) {
      const m = new RegExp(`^/scene-model-versions/(${GUID})/(asset|manifest)$`).exec(path);
      const bytes = m ? await snapshot.bytes(`scene/${m[1]}/${m[2] === 'asset' ? 'asset.glb' : 'manifest.json'}`, signal) : null;
      if (!bytes) throw new ApiError(404, 'file_unavailable', NOT_AVAILABLE);
      return bytes;
    },
    async command() { throw readOnly(); },
    async upload() { throw readOnly(); },
  };
  return {
    getSession: (signal) => client.get<Session>('/session', signal),
    admin: client,
    work: client,
  };
}
