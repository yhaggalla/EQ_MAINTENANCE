// Repair-U2b probe for VIS10 / perf N2 (task-owned environment only; investigation). After N in-app QC navigations and the return to
// Fleet, takes a heap snapshot and prints the shortest retaining path (GC root -> ... -> object) for objects that should be gone with
// each disposed viewer: three.js WebGLState buffer closures (`setLocked`) and HTMLCanvasElement wrappers. Weak edges are ignored.
// Usage: EQ_ARTIFACTS=... EQ_WEBROOT=... EQ_LOCALDB_INSTANCE=<task instance> EQ_CHROME_LOCAL_ONLY=1 node tools/repair-u2b/probe-n2-retainers.mjs <out.json> [navigations]
import path from 'node:path';
import { startEnv, seedStandard, writeJson } from '../p11/harness.mjs';

const [outFile, navArg = '10'] = process.argv.slice(2);
const NAV = Math.max(2, Number(navArg));
const r = { generatedUtc: new Date().toISOString(), webroot: process.env.EQ_WEBROOT ?? null, navigations: NAV };
let env;
try {
  env = await startEnv({ tag: 'U2BRET', portalPort: 5387, hostPort: 5388 });
  const seed = await seedStandard(env);
  const qc1 = seed.byCode['SYN-QC01'], qc2 = seed.byCode['SYN-QC02'];
  const b = await env.browser({ port: 9414, gpu: 'hardware', width: 1920, height: 1080 });
  const h = env.helpers(b);
  const ready = (id) => h.waitFor(`document.querySelector('.unified-qc')?.dataset.qcPhase==='ready' && document.querySelector('.equipment-record-view')?.dataset.equipmentId===${JSON.stringify(id)}`, 60000);
  await b.send('HeapProfiler.enable');
  await h.signIn('mgmt', '/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')");
  for (let i = 0; i < NAV; i++) { const t = i % 2 ? qc2.id : qc1.id; await b.eval(`(()=>{history.pushState({},'',${JSON.stringify('/eq-maintenance/eq/equipment/' + t)});dispatchEvent(new PopStateEvent('popstate'))})()`); await ready(t); await b.wait(150); }
  await b.eval("(()=>{history.pushState({},'','/eq-maintenance/eq/fleet');dispatchEvent(new PopStateEvent('popstate'))})()"); await h.waitFor("document.querySelector('.equipment-card')"); await b.wait(1500);
  await b.send('HeapProfiler.collectGarbage'); await b.wait(300); await b.send('HeapProfiler.collectGarbage');
  r.diag = await b.eval('(()=>{const d=globalThis.__EQ_QC_DIAG__;return d?{created:d.created,disposed:d.disposed,active:d.active,listeners:d.listeners,probe:!!d.probe}:null})()');
  b.clearEvents();
  await b.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  const s = JSON.parse(b.events.filter((e) => e.method === 'HeapProfiler.addHeapSnapshotChunk').map((e) => e.params.chunk).join('')); b.clearEvents();
  const m = s.snapshot.meta, NF = m.node_fields.length, EF = m.edge_fields.length;
  const nType = m.node_fields.indexOf('type'), nName = m.node_fields.indexOf('name'), nEdges = m.node_fields.indexOf('edge_count'), nSize = m.node_fields.indexOf('self_size');
  const eType = m.edge_fields.indexOf('type'), eName = m.edge_fields.indexOf('name_or_index'), eTo = m.edge_fields.indexOf('to_node');
  const nodeTypes = m.node_types[0], edgeTypes = m.edge_types[0];
  const N = s.nodes.length / NF;
  const label = (n) => `${nodeTypes[s.nodes[n * NF + nType]]}:${String(s.strings[s.nodes[n * NF + nName]]).slice(0, 70)}`;
  const firstEdge = new Int32Array(N + 1); for (let n = 0, e = 0; n < N; n++) { firstEdge[n] = e; e += s.nodes[n * NF + nEdges] * EF; } firstEdge[N] = s.edges.length;
  const revCount = new Int32Array(N + 1);
  const usable = (e) => { const t = edgeTypes[s.edges[e + eType]]; return t !== 'weak' && t !== 'shortcut'; };
  for (let n = 0; n < N; n++) for (let e = firstEdge[n]; e < firstEdge[n + 1]; e += EF) if (usable(e)) revCount[s.edges[e + eTo] / NF + 1]++;
  for (let n = 0; n < N; n++) revCount[n + 1] += revCount[n];
  const revFrom = new Int32Array(revCount[N]), revEdge = new Int32Array(revCount[N]), fill = revCount.slice(0, N);
  for (let n = 0; n < N; n++) for (let e = firstEdge[n]; e < firstEdge[n + 1]; e += EF) if (usable(e)) { const to = s.edges[e + eTo] / NF; revFrom[fill[to]] = n; revEdge[fill[to]] = e; fill[to]++; }
  const edgeLabel = (e) => { const t = edgeTypes[s.edges[e + eType]]; const v = s.edges[e + eName]; return `${t}:${t === 'element' || t === 'hidden' ? v : String(s.strings[v]).slice(0, 50)}`; };
  function pathToRoot(target) {
    const prev = new Int32Array(N).fill(-2), via = new Int32Array(N).fill(-1); prev[target] = -1; const q = [target];
    for (let qi = 0; qi < q.length; qi++) { const n = q[qi]; if (n === 0) break; for (let k = revCount[n]; k < revCount[n + 1]; k++) { const f = revFrom[k]; if (prev[f] !== -2) continue; prev[f] = n; via[f] = revEdge[k]; q.push(f); } }
    if (prev[0] === -2) return null;
    const out = []; for (let n = 0; n !== target && n >= 0; n = prev[n]) out.push(`${label(n)} --${edgeLabel(via[n])}-->`); out.push(label(target)); return out;
  }
  const find = (pred) => { const a = []; for (let n = 0; n < N; n++) if (pred(n)) a.push(n); return a; };
  const setLocked = find((n) => nodeTypes[s.nodes[n * NF + nType]] === 'closure' && s.strings[s.nodes[n * NF + nName]] === 'setLocked');
  const canvases = find((n) => /HTMLCanvasElement|WebGL2RenderingContext/.test(s.strings[s.nodes[n * NF + nName]]) && nodeTypes[s.nodes[n * NF + nType]] !== 'string');
  r.counts = { setLocked: setLocked.length, canvasOrContext: canvases.map((n) => label(n)) };
  r.paths = { setLocked: setLocked.slice(0, 3).map(pathToRoot), canvas: canvases.slice(0, 3).map(pathToRoot) };
  r.heapNodes = N;
  // Objects holding three.js EventDispatcher listeners (`_listeners.dispose` arrays): their own property names and the listener count,
  // to identify the shared object that every renderer subscribes to.
  const props = (n) => { const out = {}; for (let e = firstEdge[n]; e < firstEdge[n + 1]; e += EF) { const t = edgeTypes[s.edges[e + eType]]; if (t !== 'property') continue; out[String(s.strings[s.edges[e + eName]])] = s.edges[e + eTo] / NF; } return out; };
  const childCount = (n) => { let c = 0; for (let e = firstEdge[n]; e < firstEdge[n + 1]; e += EF) if (edgeTypes[s.edges[e + eType]] === 'element') c++; return c; };
  const valueOf = (n) => { const t = nodeTypes[s.nodes[n * NF + nType]]; return t === 'string' || t === 'number' || t === 'concatenated string' ? String(s.strings[s.nodes[n * NF + nName]]).slice(0, 60) : label(n); };
  r.dispatchers = [];
  for (let n = 0; n < N && r.dispatchers.length < 20; n++) {
    if (nodeTypes[s.nodes[n * NF + nType]] !== 'object') continue;
    const p = props(n); if (p._listeners === undefined) continue; const lp = props(p._listeners); const disposeArr = lp.dispose;
    if (disposeArr === undefined) continue; const k = childCount(disposeArr); if (k < 3) continue;
    r.dispatchers.push({ node: label(n), disposeListeners: k, listenerTypes: Object.keys(lp), props: Object.keys(p).slice(0, 40), uuid: p.uuid !== undefined ? valueOf(p.uuid) : null, name: p.name !== undefined ? valueOf(p.name) : null, type: p.type !== undefined ? valueOf(p.type) : null });
  }
  void nSize;
  r.errors = b.errors().filter((e) => !/status of 401 |net::ERR_ABORTED/.test(e)).slice(0, 5);
} catch (e) {
  r.error = String(e.stack ?? e.message).slice(0, 1500);
} finally {
  if (env) r.cleanup = await env.stop();
  writeJson(path.resolve(outFile), r);
  console.log(JSON.stringify({ counts: r.counts, diag: r.diag, error: r.error }));
  console.log(JSON.stringify(r.dispatchers ?? [], null, 1));
  for (const [k, list] of Object.entries(r.paths ?? {})) for (const p of list ?? []) { console.log(`--- ${k}`); console.log((p ?? ['(no path to root)']).join('\n')); }
}
