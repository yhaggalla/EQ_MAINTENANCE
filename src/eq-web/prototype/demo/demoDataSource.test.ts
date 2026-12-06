import { describe, expect, it } from 'vitest';
import { ApiError } from '../../src/api/errors';
import { DEFAULT_ROLE, DEMO_READ_ONLY, NOT_AVAILABLE, createDemoDataSource, demoRole } from './demoDataSource';
import { canonicalKey } from './keys';
import { SnapshotBundle, type Snapshot } from './snapshot';

// Demo-U2 (D-579): the read-only demo data source against a tiny in-memory snapshot.

const QC01 = '11111111-1111-4111-8111-111111111111';
function bundle(responses: Record<string, unknown>, pool: unknown[] = []) {
  return SnapshotBundle.fromJson({ schema: 1, pool, responses: Object.fromEntries(Object.entries(responses).map(([k, v]) => [canonicalKey(k), v])) });
}
const BUNDLES: Record<string, SnapshotBundle> = {
  'role-admin': bundle({ '/session': { profile: { profileId: 'p-admin' }, portal: { signOutUrl: 'x' } }, '/approvals': { items: [] } }),
  'role-management': bundle({ '/session': { profile: { profileId: 'p-mgmt' } } }),
  core: bundle({
    '/equipment?lifecycle=all': { items: [{ id: QC01, code: 'QC01', type: 'QC', lifecycle: 'active' }] },
    '/fleet?lifecycle=all': { generatedUtc: 'g', refreshSeconds: 60, totals: null, groups: [{ type: { code: 'QC' }, counts: null, items: [{ id: QC01, code: 'QC01', name: null, lifecycle: 'active', status: { current: 'isolated' }, overdueParts: 2 }] }] },
    '/spare-part-types': { $demoRef: 0 },
  }, [[{ id: 't1', name: 'Bearing' }]]),
  [`eq/${QC01}`]: bundle({
    [`/equipment/${QC01}`]: { id: QC01, code: 'QC01' },
    [`/equipment/${QC01}/history?limit=20&scope=equipment`]: { items: [{ id: 'h1' }], nextCursor: 'c' },
    [`/equipment/${QC01}/scene`]: { $demoStatus: 404, $demoProblem: { code: 'scene_unavailable', title: 'No scene' } },
  }),
};
const snapshot = {
  manifest: { schema: 1, businessDate: '2026-12-06' },
  bundle: async (name: string) => BUNDLES[name] ?? null,
  bytes: async () => null,
} as unknown as Snapshot;

async function rejection(p: Promise<unknown>): Promise<ApiError> {
  try { await p; } catch (e) { return e as ApiError; }
  throw new Error('expected a rejection');
}

describe('demo data source', () => {
  const ds = createDemoDataSource(snapshot, 'admin');
  it('answers the role session without the Portal links', async () => {
    const s = await ds.getSession() as unknown as Record<string, unknown>;
    expect(s.profile).toEqual({ profileId: 'p-admin' });
    expect(s).not.toHaveProperty('portal');
    expect((await createDemoDataSource(snapshot, 'management').getSession()).profile).toEqual({ profileId: 'p-mgmt' });
  });
  it('filters lists in the browser and resolves pooled values', async () => {
    const fleet = await ds.work!.get<{ totals: { isolated: number; sparePartsOverdue: number } }>('/fleet?type=QC');
    expect(fleet.totals).toMatchObject({ isolated: 1, sparePartsOverdue: 2 });
    expect(await ds.work!.get('/spare-part-types')).toEqual([{ id: 't1', name: 'Bearing' }]);
  });
  it('answers recorded equipment reads, in any query order, and the first history page for Show more', async () => {
    expect(await ds.work!.get(`/equipment/${QC01}`)).toEqual({ id: QC01, code: 'QC01' });
    expect(await ds.work!.get(`/equipment/${QC01}/history?scope=equipment&limit=20`)).toMatchObject({ items: [{ id: 'h1' }] });
    expect(await ds.work!.get(`/equipment/${QC01}/history?scope=equipment&limit=40`)).toMatchObject({ items: [{ id: 'h1' }] });
  });
  it('replays recorded errors and says "Not available in the demo" for anything not recorded', async () => {
    expect(await rejection(ds.work!.get(`/equipment/${QC01}/scene`))).toMatchObject({ status: 404, code: 'scene_unavailable' });
    const miss = await rejection(ds.work!.get('/something/else'));
    expect(miss).toBeInstanceOf(ApiError);
    expect(miss).toMatchObject({ status: 404, message: NOT_AVAILABLE });
  });
  it('never serves protected files, photos or exports', async () => {
    expect(await ds.work!.get(`/equipment/${QC01}/documents?positionId=x`)).toMatchObject({ available: false, reason: NOT_AVAILABLE, family: [], position: [] });
    for (const p of ['/documents/abc/content', '/fac/photos/abc/full', '/exports/fac-jobs.xlsx']) expect(await rejection(ds.work!.get(p))).toMatchObject({ message: NOT_AVAILABLE });
    expect(await rejection(ds.work!.getBytes!(`/documents/${QC01}/content`))).toMatchObject({ message: NOT_AVAILABLE });
  });
  it('refuses every change with "Demo: changes are not saved."', async () => {
    expect(await rejection(ds.work!.command('POST', '/fac/jobs', {}))).toMatchObject({ status: 400, code: 'demo_read_only', message: DEMO_READ_ONLY });
    expect(await rejection(ds.admin!.upload!('/admin/documents', new FormData(), 'k'))).toMatchObject({ message: DEMO_READ_ONLY });
  });
});

describe('demoRole', () => {
  const store = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('takes ?role=, keeps it for the tab and defaults to admin', () => {
    const s = store();
    expect(demoRole('', s)).toBe(DEFAULT_ROLE);
    expect(demoRole('?role=fac-team', s)).toBe('fac-team');
    expect(demoRole('', s)).toBe('fac-team');
    expect(demoRole('?role=root', s)).toBe('fac-team');
    expect(demoRole('', null)).toBe('admin');
  });
});
