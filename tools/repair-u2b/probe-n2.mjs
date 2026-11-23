// Repair-U2b probe for VIS10 / perf N2 (task-owned environment only; investigation, not a check).
// N2 compares the heap back on Fleet with the FIRST IN-ROUTE sample (equipment page). Repair-U2 measured them equal (8.55 MB). This probe
// repeats the perf driver's 40 in-app QC navigations (same pushState/popstate, readiness wait, GC cadence, hardware GPU 1920x1080) and adds:
//   F0 the Fleet heap BEFORE any navigation (3 GC'd samples), F1 the Fleet heap after returning (3 samples), F2 after the TanStack Query
//   default gcTime (5 min) has evicted the visited equipment queries, plus heap snapshots at F0/F1/F2 aggregated by constructor, with
//   detached DOM nodes, so a retained viewer/listener/DOM leak would show up by class.
// Data: seedStandard + the perf driver's 57 extra synthetic equipment and 30 jobs (20 completed) on SYN-QC01/02 (the equipment pages visited).
// Usage: EQ_ARTIFACTS=... EQ_WEBROOT=... EQ_LOCALDB_INSTANCE=<task instance> EQ_CHROME_LOCAL_ONLY=1 node tools/repair-u2b/probe-n2.mjs <out.json>
import path from 'node:path';
import { startEnv, seedStandard, writeJson, colomboToday } from '../p11/harness.mjs';

const [outFile] = process.argv.slice(2);
if (!outFile) throw new Error('Usage: node tools/repair-u2b/probe-n2.mjs <out.json>');
const WAIT_GC_S = Number(process.env.N2_WAIT_SECONDS ?? '330');
const r = { generatedUtc: new Date().toISOString(), webroot: process.env.EQ_WEBROOT ?? null, waitSeconds: WAIT_GC_S };
let env;
try {
  env = await startEnv({ tag: 'U2BN2', portalPort: 5383, hostPort: 5384 });
  const seed = await seedStandard(env);
  const qc1 = seed.byCode['SYN-QC01'], qc2 = seed.byCode['SYN-QC02'];
  const types = await env.need('admin', 'GET', '/equipment-types'); const list = Array.isArray(types) ? types : types.items;
  for (const [code, count] of [['QC', 9], ['RTG', 39], ['ES', 9]]) for (let i = 1; i <= count; i++) {
    const isolated = i % 5 === 0;
    await env.need('admin', 'POST', '/admin/equipment', { code: `SYN-P11-${code}${String(i).padStart(2, '0')}`, name: `Synthetic P11 ${code} ${i}`, equipmentTypeId: list.find((t) => t.code === code).id, initialStatus: isolated ? 'isolated' : 'readyForOps', initialStatusReason: isolated ? 'Synthetic P11 long-term isolation' : null }, 201);
  }
  for (const [n, q] of [qc1, qc2].entries()) for (let j = 0; j < 30; j++) {
    const job = await env.need('eq', 'POST', '/jobs', { equipmentId: q.id, target: { level: 'equipment' }, kind: j % 3 === 0 ? 'project' : 'repair', title: `Synthetic P11 work ${n}-${j}`, description: 'Synthetic profiling record. '.repeat(4), initialStatus: j % 2 ? 'current' : 'pending' }, 201);
    if (j < 20) await env.need('eq', 'POST', `/jobs/${job.id}/complete`, { version: job.version, completedOn: colomboToday(-1 - j), completionNote: 'Synthetic completion', lines: [] });
  }
  r.fleetSize = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items).length;

  const b = await env.browser({ port: 9412, gpu: 'hardware', width: 1920, height: 1080 });
  const h = env.helpers(b);
  const diag = () => b.eval('(()=>{const d=globalThis.__EQ_QC_DIAG__;return d?{created:d.created,disposed:d.disposed,active:d.active,listeners:d.listeners}:null})()');
  const ready = (id) => h.waitFor(`document.querySelector('.unified-qc')?.dataset.qcPhase==='ready' && document.querySelector('.equipment-record-view')?.dataset.equipmentId===${JSON.stringify(id)}`, 60000);
  const metrics = async () => Object.fromEntries((await b.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const sample = async () => { await b.send('HeapProfiler.collectGarbage'); await b.wait(300); await b.send('HeapProfiler.collectGarbage'); const pm = await metrics(); return { heapMB: +(pm.JSHeapUsedSize / 2 ** 20).toFixed(3), nodes: pm.Nodes, jsListeners: pm.JSEventListeners, documents: pm.Documents, canvases: await b.eval("document.querySelectorAll('canvas').length"), ...(await diag()) }; };
  const samples3 = async () => { const s = []; for (let i = 0; i < 3; i++) { s.push(await sample()); await b.wait(500); } return s; };
  async function snapshot() {
    b.clearEvents();
    await b.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false, captureNumericValue: false });
    const json = b.events.filter((e) => e.method === 'HeapProfiler.addHeapSnapshotChunk').map((e) => e.params.chunk).join('');
    b.clearEvents();
    const s = JSON.parse(json); const f = s.snapshot.meta.node_fields; const types = s.snapshot.meta.node_types[0];
    const W = f.length, iType = f.indexOf('type'), iName = f.indexOf('name'), iSize = f.indexOf('self_size');
    const by = new Map(); let detached = 0, total = 0;
    for (let i = 0; i < s.nodes.length; i += W) {
      const type = types[s.nodes[i + iType]]; const name = s.strings[s.nodes[i + iName]]; const size = s.nodes[i + iSize]; total += size;
      if (type === 'object' && name.startsWith('Detached ')) detached++;
      if (type !== 'object' && type !== 'closure' && type !== 'array') continue;
      const key = `${type}:${name.length > 60 ? name.slice(0, 60) : name}`; const v = by.get(key) ?? { count: 0, size: 0 }; v.count++; v.size += size; by.set(key, v);
    }
    return { totalMB: +(total / 2 ** 20).toFixed(3), nodeCount: s.nodes.length / W, detachedDomObjects: detached, by };
  }
  const diff = (a, z) => [...new Set([...a.by.keys(), ...z.by.keys()])].map((k) => ({ key: k, dCount: (z.by.get(k)?.count ?? 0) - (a.by.get(k)?.count ?? 0), dKB: +(((z.by.get(k)?.size ?? 0) - (a.by.get(k)?.size ?? 0)) / 1024).toFixed(1) })).filter((x) => x.dCount || x.dKB).sort((x, y) => Math.abs(y.dKB) - Math.abs(x.dKB)).slice(0, 25);
  const watch = ['object:WebGLRenderer', 'object:Scene', 'object:Mesh', 'object:BufferGeometry', 'object:OrbitControls', 'object:QueryObserver', 'object:Query', 'object:ResizeObserver', 'object:HTMLCanvasElement', 'object:WebGL2RenderingContext'];
  const pick = (snap) => Object.fromEntries(watch.map((k) => [k, snap.by.get(k)?.count ?? 0]));

  await b.send('Performance.enable'); await b.send('HeapProfiler.enable');
  await h.signIn('mgmt', '/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')"); await b.wait(1500);
  r.F0 = await samples3(); const s0 = await snapshot(); r.snapshotF0 = { totalMB: s0.totalMB, nodeCount: s0.nodeCount, detachedDomObjects: s0.detachedDomObjects, watch: pick(s0) };
  const cycles = [];
  for (let i = 0; i < 40; i++) {
    const target = i % 2 ? qc2.id : qc1.id;
    await b.eval(`(()=>{history.pushState({},'',${JSON.stringify('/eq-maintenance/eq/equipment/' + target)});dispatchEvent(new PopStateEvent('popstate'))})()`);
    await ready(target); await b.wait(150);
    if (i % 5 === 4) { await b.send('HeapProfiler.collectGarbage'); const pm = await metrics(); cycles.push({ i, heapMB: +(pm.JSHeapUsedSize / 2 ** 20).toFixed(3), nodes: pm.Nodes, jsListeners: pm.JSEventListeners, ...(await diag()) }); }
  }
  r.inRoute = cycles;
  await b.eval("(()=>{history.pushState({},'','/eq-maintenance/eq/fleet');dispatchEvent(new PopStateEvent('popstate'))})()"); await h.waitFor("document.querySelector('.equipment-card')"); await b.wait(1500);
  r.F1 = await samples3(); const s1 = await snapshot(); r.snapshotF1 = { totalMB: s1.totalMB, nodeCount: s1.nodeCount, detachedDomObjects: s1.detachedDomObjects, watch: pick(s1) };
  r.diffF0toF1 = diff(s0, s1);
  console.log('F0', JSON.stringify(r.F0.map((x) => x.heapMB)), 'c0', cycles[0].heapMB, 'cN', cycles.at(-1).heapMB, 'F1', JSON.stringify(r.F1.map((x) => x.heapMB)));
  await b.wait(WAIT_GC_S * 1000);
  r.F2 = await samples3(); const s2 = await snapshot(); r.snapshotF2 = { totalMB: s2.totalMB, nodeCount: s2.nodeCount, detachedDomObjects: s2.detachedDomObjects, watch: pick(s2) };
  r.diffF0toF2 = diff(s0, s2);
  const avg = (a) => +(a.reduce((x, y) => x + y.heapMB, 0) / a.length).toFixed(3);
  r.summary = { fleetBeforeMB: avg(r.F0), firstInRouteMB: cycles[0].heapMB, lastInRouteMB: cycles.at(-1).heapMB, fleetAfterMB: avg(r.F1), fleetAfterQueryGcMB: avg(r.F2),
    n2AsDefined: { fleetAfterMB: r.F1[0].heapMB, firstInRouteMB: cycles[0].heapMB, below: r.F1[0].heapMB < cycles[0].heapMB },
    viewerAfter: { canvases: r.F1[0].canvases, active: r.F1[0].active, listeners: r.F1[0].listeners, created: r.F1[0].created, disposed: r.F1[0].disposed },
    detached: [r.snapshotF0.detachedDomObjects, r.snapshotF1.detachedDomObjects, r.snapshotF2.detachedDomObjects] };
  r.errors = b.errors().filter((e) => !/status of 401 |net::ERR_ABORTED/.test(e)).slice(0, 5);
} catch (e) {
  r.error = String(e.stack ?? e.message).slice(0, 1500);
} finally {
  if (env) r.cleanup = await env.stop();
  writeJson(path.resolve(outFile), r);
  console.log(JSON.stringify(r.summary ?? r.error));
}
