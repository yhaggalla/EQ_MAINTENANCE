// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { createDemoDataSource } from './demoDataSource';
import { SnapshotBundle, type DemoManifest, type Snapshot } from './snapshot';

/**
 * Demo-U2 (D-580): the browser filters against the real server. tools/demo/record.mjs saves ~80 server answers of the filtered list
 * reads (parity.json.gz) next to the snapshot; each is asked again through the demo data source and must match (only the generation time and the running status durations differ).
 * Runs when DEMO_SNAPSHOT and DEMO_PARITY name a recording (tools/demo/refresh.ps1 sets both); skipped otherwise.
 */
const snapshotDir = process.env.DEMO_SNAPSHOT;
const parityFile = process.env.DEMO_PARITY;
const enabled = !!snapshotDir && !!parityFile && fs.existsSync(parityFile);

interface Sample { user: string; path: string; status: number; body: unknown }
const VOLATILE = new Set(['generatedUtc', 'durationSeconds']);
function strip(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => !VOLATILE.has(k)).map(([k, v]) => [k, strip(v)]));
  return value;
}

/**
 * Status changes are ordered by effective time, then by a per-equipment sequence the answer does not carry, so the server's order of
 * changes with the same effective time is not fixed (it can differ between two server queries). Those ties are compared by event id.
 */
function tiesSorted(p: string, value: unknown): unknown {
  if (p.startsWith('/fac/dashboard')) {
    // The FAC Dashboard ticker is ordered by time only; entries with the same time come in database order.
    type Tick = { utc: string; job: { id: string }; kind: string };
    const v = value as { ticker: Tick[] };
    const key = (t: Tick) => `${t.job.id}|${t.kind}`;
    return { ...v, ticker: [...v.ticker].sort((a, b) => (a.utc < b.utc ? 1 : a.utc > b.utc ? -1 : key(a) < key(b) ? -1 : 1)) };
  }
  if (!p.startsWith('/status-changes')) return value;
  type Change = { event: { effectiveUtc: string; id: string } };
  const v = value as { items: Change[] };
  return { ...v, items: [...v.items].sort((a, b) => (a.event.effectiveUtc < b.event.effectiveUtc ? 1 : a.event.effectiveUtc > b.event.effectiveUtc ? -1 : a.event.id < b.event.id ? -1 : 1)) };
}

describe.skipIf(!enabled)('demo filters match the recorded server answers', () => {
  const dir = snapshotDir ?? '';
  const manifest = (enabled ? JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8')) : {}) as DemoManifest;
  const cache = new Map<string, SnapshotBundle | null>();
  const snapshot = {
    manifest,
    bundle: async (name: string) => {
      if (!cache.has(name)) {
        const file = path.join(dir, `${name}.json.gz`);
        cache.set(name, fs.existsSync(file) ? SnapshotBundle.fromJson(JSON.parse(gunzipSync(fs.readFileSync(file)).toString('utf8'))) : null);
      }
      return cache.get(name)!;
    },
    bytes: async () => null,
  } as unknown as Snapshot;
  const samples = enabled ? (JSON.parse(gunzipSync(fs.readFileSync(parityFile!)).toString('utf8')) as { samples: Sample[] }).samples : [];
  const ds = createDemoDataSource(snapshot, 'admin');

  it('has samples', () => { expect(samples.length).toBeGreaterThan(20); });
  for (const s of samples) {
    it(`${s.path}`, async () => {
      expect(s.user).toBe('admin');
      if (s.status !== 200) {
        await expect(ds.work!.get(s.path)).rejects.toMatchObject({ status: s.status });
        return;
      }
      expect(tiesSorted(s.path, strip(await ds.work!.get(s.path)))).toEqual(tiesSorted(s.path, strip(s.body)));
    });
  }
});
