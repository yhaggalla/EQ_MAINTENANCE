import { canonicalKey } from './keys';

/** Demo-U2 (D-579): the recorded snapshot (tools/demo/record.mjs) served as static files next to the demo site. */
export interface DemoManifest {
  schema: number;
  recordedUtc: string;
  businessDate: string;
  mainCommit: string;
  partial?: string[] | null;
  files: Array<{ file: string; responses: number; gzipBytes: number }>;
  scene: Array<{ versionId: string; modelCode: string; version: number }>;
  roles: Record<string, { profile: string }>;
}

/** A recorded answer: the JSON body, or a non-200 status replayed as an error. */
export type Recorded = { ok: true; body: unknown } | { ok: false; status: number; code: string | null; title: string | null };

interface RawBundle { schema: number; pool: unknown[]; responses: Record<string, unknown> }

/** One bundle: references into the shared pool are resolved on first read of each response (and each pool entry once). */
export class SnapshotBundle {
  private readonly resolvedPool = new Map<number, unknown>();
  private readonly cache = new Map<string, Recorded>();
  constructor(private readonly raw: RawBundle) {}

  static fromJson(raw: unknown): SnapshotBundle {
    const r = raw as RawBundle;
    if (!r || typeof r !== 'object' || !Array.isArray(r.pool) || !r.responses) throw new Error('Invalid demo bundle');
    return new SnapshotBundle(r);
  }

  private resolve(value: unknown): unknown {
    if (Array.isArray(value)) return value.map((v) => this.resolve(v));
    if (value && typeof value === 'object') {
      const ref = (value as { $demoRef?: number }).$demoRef;
      if (typeof ref === 'number') {
        if (!this.resolvedPool.has(ref)) this.resolvedPool.set(ref, this.resolve(this.raw.pool[ref]));
        return this.resolvedPool.get(ref);
      }
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) out[k] = this.resolve(v);
      return out;
    }
    return value;
  }

  /** The recorded answer for a path (any query order), or undefined when the path was not recorded. */
  read(path: string): Recorded | undefined {
    const key = canonicalKey(path);
    const hit = this.cache.get(key);
    if (hit) return hit;
    if (!(key in this.raw.responses)) return undefined;
    const value = this.raw.responses[key] as { $demoStatus?: number; $demoProblem?: { code: string | null; title: string | null } };
    const recorded: Recorded = value && typeof value === 'object' && typeof value.$demoStatus === 'number'
      ? { ok: false, status: value.$demoStatus, code: value.$demoProblem?.code ?? null, title: value.$demoProblem?.title ?? null }
      : { ok: true, body: this.resolve(value) };
    this.cache.set(key, recorded);
    return recorded;
  }

  /** The body of a recorded 200 answer, or undefined. */
  body<T>(path: string): T | undefined {
    const r = this.read(path);
    return r?.ok ? (r.body as T) : undefined;
  }

  keys(): string[] { return Object.keys(this.raw.responses); }
}

/** gzip (1f 8b) is inflated in the browser; a host that already decoded it (Content-Encoding) hands over plain JSON. */
export async function readJsonMaybeGzip(response: Response): Promise<unknown> {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text());
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}

/** Loads the manifest and bundles on demand (each file once). */
export class Snapshot {
  private readonly bundles = new Map<string, Promise<SnapshotBundle | null>>();
  constructor(readonly baseUrl: string, readonly manifest: DemoManifest) {}

  /** U2-C90 (D-595): file names stay the same across refreshes and GitHub Pages lets browsers keep them for 10 minutes, so every
   * request carries the recording time; a refresh can then never mix old and new bundles. */
  private url(file: string): string { return `${this.baseUrl}${file}?v=${encodeURIComponent(this.manifest.recordedUtc ?? '')}`; }

  static async load(baseUrl: string): Promise<Snapshot | null> {
    try {
      const r = await fetch(`${baseUrl}manifest.json`, { cache: 'no-cache' });
      if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return null;
      const manifest = (await r.json()) as DemoManifest;
      return manifest?.schema === 1 ? new Snapshot(baseUrl, manifest) : null;
    } catch {
      return null;
    }
  }

  has(name: string): boolean { return this.manifest.files.some((f) => f.file === `${name}.json.gz`); }

  /** The named bundle, or null when it is not part of this snapshot. */
  bundle(name: string): Promise<SnapshotBundle | null> {
    let p = this.bundles.get(name);
    if (!p) {
      p = this.has(name)
        ? fetch(this.url(`${name}.json.gz`)).then(async (r) => (r.ok ? SnapshotBundle.fromJson(await readJsonMaybeGzip(r)) : null))
        : Promise.resolve(null);
      p.catch(() => this.bundles.delete(name));
      this.bundles.set(name, p);
    }
    return p;
  }

  async bytes(file: string, signal?: AbortSignal): Promise<ArrayBuffer | null> {
    const r = await fetch(this.url(file), { signal: signal ?? null });
    return r.ok ? r.arrayBuffer() : null;
  }
}
