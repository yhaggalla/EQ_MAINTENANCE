// Demo-U2 snapshot bundles: { schema, pool, responses } as gzip JSON. Large repeated sub-values (spare-part rows, parameter lists,
// tree branches) are stored once in `pool` and referenced as { "$demoRef": n }; the browser (prototype/demo/snapshot.ts) resolves them.
// Keys use the same canonical form as prototype/demo/keys.ts: path + query sorted by name, empty values dropped.
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export function canonicalKey(path) {
  const at = path.indexOf('?');
  if (at < 0) return path;
  const params = [...new URLSearchParams(path.slice(at + 1)).entries()].filter(([, v]) => v !== '');
  params.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const q = new URLSearchParams(params).toString();
  return q ? `${path.slice(0, at)}?${q}` : path.slice(0, at);
}

const MIN_SHARED = 400; // characters of JSON

export class Bundle {
  constructor(name) { this.name = name; this.pool = []; this.index = new Map(); this.responses = {}; this.count = 0; }

  encode(value) {
    if (Array.isArray(value) || (value && typeof value === 'object')) {
      const out = Array.isArray(value) ? value.map((v) => this.encode(v)) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, this.encode(v)]));
      const json = JSON.stringify(out);
      if (json.length < MIN_SHARED) return out;
      const hash = crypto.createHash('sha1').update(json).digest('base64');
      let at = this.index.get(hash);
      if (at === undefined) { at = this.pool.length; this.pool.push(out); this.index.set(hash, at); }
      return { $demoRef: at };
    }
    return value;
  }

  /** body: the cleaned JSON body; status: HTTP status (non-200 bodies are replayed as errors). */
  put(path, body, status = 200) {
    const key = canonicalKey(path);
    this.responses[key] = status === 200 ? this.encode(body) : { $demoStatus: status, $demoProblem: { code: body?.code ?? null, title: body?.title ?? null } };
    this.count++;
  }

  has(path) { return canonicalKey(path) in this.responses; }

  serialize() { return JSON.stringify({ schema: 1, name: this.name, pool: this.pool, responses: this.responses }); }
}

export function gzip(text) { return zlib.gzipSync(Buffer.from(text, 'utf8'), { level: 9 }); }
