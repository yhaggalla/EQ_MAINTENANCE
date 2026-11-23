// P11 performance/profiling driver (OPS03, OPS04 local part, VIS08, VIS10, FDB05 payload part, SRC/FILE regression support).
// 1) Builds a representative SYNTHETIC fleet and work history in a dedicated disposable LocalDB database through the real API.
// 2) Profiles API latency/payload (warm, sequential, local loopback) for the main read models, conditional FAC refresh and exports.
// 3) Measures the QC viewer against the provisional brief budgets on this machine's hardware GPU (headless Chrome, 1920x1080):
//    triangles/draw calls, GLB size, cold usable load, ten-second orbit FPS, idle demand rendering and repeated navigation.
// 4) Missing/corrupt model responses, Fleet without canvases and every browser request staying on the same origin.
// Run: node tools/p11/perf-profile.mjs docs/evidence/P11/perf
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startEnv, seedStandard, writeJson, colomboToday, sleep } from './harness.mjs';

const outDir = path.resolve(process.argv[2] ?? 'docs/evidence/P11/perf');
fs.mkdirSync(outDir, { recursive: true });
const results = []; const metrics = {};
const check = (id, name, ok, detail = {}) => { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };
const pct = (arr, p) => { const s = [...arr].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))].toFixed(1); };
const today = colomboToday();
const daysAgo = (n) => colomboToday(-n);

let env; const summary = {};
try {
  env = await startEnv({ tag: 'Perf', portalPort: 5418, hostPort: 5419 });
  summary.database = env.DB; summary.localdbInstance = env.LOCALDB;
  summary.machine = { cpu: os.cpus()[0]?.model, logicalCores: os.cpus().length, memoryGB: +(os.totalmem() / 2 ** 30).toFixed(1), os: `${os.type()} ${os.release()}`, node: process.version };
  const seed = await seedStandard(env);
  const qc1 = seed.byCode['SYN-QC01'], qc2 = seed.byCode['SYN-QC02'];

  // -------------------------------------------------------------- 1. representative synthetic data set
  const t0 = Date.now();
  const types = (await env.need('admin', 'GET', '/equipment-types')).items ?? (await env.need('admin', 'GET', '/equipment-types'));
  const typeId = (code) => (Array.isArray(types) ? types : types.items).find((t) => t.code === code).id;
  const created = [];
  const plan = [['QC', 9], ['RTG', 39], ['ES', 9]];
  for (const [code, count] of plan) for (let i = 1; i <= count; i++) {
    const isolated = i % 5 === 0;
    const e = await env.need('admin', 'POST', '/admin/equipment', { code: `SYN-P11-${code}${String(i).padStart(2, '0')}`, name: `Synthetic P11 ${code} ${i}`, equipmentTypeId: typeId(code), initialStatus: isolated ? 'isolated' : 'readyForOps', initialStatusReason: isolated ? 'Synthetic P11 long-term isolation' : null }, 201);
    created.push(e);
  }
  const fleetIds = [...seed.equipment.map((e) => e.id), ...created.map((e) => e.id)];
  let jobsCreated = 0, jobsCompleted = 0, statusChanges = 0;
  for (const [n, id] of fleetIds.entries()) {
    for (let j = 0; j < 30; j++) {
      const job = await env.need('eq', 'POST', '/jobs', { equipmentId: id, target: { level: 'equipment' }, kind: j % 3 === 0 ? 'project' : 'repair', title: `Synthetic P11 work ${n}-${j}`, description: 'Synthetic profiling record. '.repeat(4), initialStatus: j % 2 ? 'current' : 'pending' }, 201);
      jobsCreated++;
      if (j < 20) { await env.need('eq', 'POST', `/jobs/${job.id}/complete`, { version: job.version, completedOn: daysAgo(1 + ((n * 7 + j) % 700)), completionNote: 'Synthetic completion', lines: [] }); jobsCompleted++; }
    }
    for (let s = 0; s < 4; s++) {
      const d = await env.need('eq', 'GET', `/equipment/${id}`);
      const next = d.status.current === 'isolated' ? 'readyForOps' : 'isolated';
      await env.need('eq', 'POST', `/equipment/${id}/status`, { status: next, reason: next === 'isolated' ? 'Synthetic P11 profiling isolation' : null, expectedCurrentStatusChangeId: d.status.currentChangeId }, 201); statusChanges++;
    }
  }
  // Replacement history on QC01's real positions (exact-position history and installation reads).
  const hierarchy = await env.need('mgmt', 'GET', `/equipment/${qc1.id}/hierarchy`);
  const positions = hierarchy.mains.flatMap((m) => m.subs.flatMap((s) => s.positions)).filter((p) => p.kind === 'serialized' && p.state === 'active').slice(0, 40);
  let replacements = 0;
  for (const [i, pos] of positions.entries()) for (let r = 0; r < 3; r++) {
    const inst = await env.need('eq', 'GET', `/equipment/${qc1.id}/positions/${pos.id}/installations`);
    const job = await env.need('eq', 'POST', '/jobs', { equipmentId: qc1.id, target: { level: 'part', partPositionId: pos.id }, kind: 'replacement', title: `Synthetic P11 replacement ${i}-${r}`, initialStatus: 'current' }, 201);
    await env.need('eq', 'POST', `/jobs/${job.id}/complete`, { version: job.version, completedOn: daysAgo(300 - r * 90 - (i % 30)), completionNote: 'Synthetic replacement', lines: [{ partPositionId: pos.id, mode: 'full', expectedCurrentInstallationId: inst.newestOpenInstallationId ?? null, removedQuantity: null, removedItemKnown: false, removedItemDescription: null, removedItemSerial: null, itemDescription: 'Synthetic item', manufacturer: null, modelOrPartNumber: null, serialNumber: `SYN-P11-${i}-${r}`, quantity: 1, uom: 'ea', replacedOn: daysAgo(300 - r * 90 - (i % 30)), note: null, conditionRemarks: null }] });
    replacements++;
  }
  // FAC progress on the imported list.
  const facJobs = (await env.need('mgmt', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items;
  let facUpdates = 0, facRefused = 0;
  for (const j of facJobs) {
    const c = j.currentCycle; if (!c || j.status === 'onHold') continue;
    const partial = (j.quantity ?? 1) > 1;
    const r = await env.api('fac', 'POST', `/fac/jobs/${j.id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: partial ? 1 : null, allDone: !partial, workDate: today, note: 'Synthetic P11 progress', photoUploadIds: [], confirmCompletion: !partial, nextDueOn: c.basis === 'runningHours' ? colomboToday(60) : null });
    if (r.status === 201) facUpdates++; else facRefused++;
  }
  metrics.dataset = { equipment: fleetIds.length, jobsCreated, jobsCompleted, statusChanges, replacements, facJobs: facJobs.length, facUpdates, facRefused, seconds: Math.round((Date.now() - t0) / 1000) };
  check('D1', 'Representative synthetic data set created through the real API', fleetIds.length >= 60 && jobsCreated >= 1800 && replacements >= 100 && facUpdates >= 80, metrics.dataset);

  // -------------------------------------------------------------- 2. API latency / payload
  const scene = await env.need('mgmt', 'GET', `/equipment/${qc1.id}/scene`);
  const assetPath = (scene.modelVersion?.assetUrl ?? scene.assetUrl ?? '').replace(/^.*\/api\/v1/, '');
  const firstPos = positions[0];
  const rtgBig = created.find((e) => e.code === 'SYN-P11-RTG01');
  const endpoints = [
    ['fleet', 'mgmt', '/fleet'], ['fleet-rtg', 'mgmt', '/fleet?type=RTG'], ['equipment-detail', 'mgmt', `/equipment/${qc1.id}`],
    ['hierarchy', 'mgmt', `/equipment/${qc1.id}/hierarchy`], ['scene', 'mgmt', `/equipment/${qc1.id}/scene`],
    ['current-summary', 'mgmt', `/equipment/${qc1.id}/current-state/summary?scope=equipment`], ['current-spares', 'mgmt', `/equipment/${qc1.id}/current-state/spare-parts?scope=equipment`],
    ['current-special', 'mgmt', `/equipment/${qc1.id}/current-state/special?scope=equipment`], ['current-technical', 'mgmt', `/equipment/${qc1.id}/current-state/technical?scope=equipment`],
    ['history-equipment', 'mgmt', `/equipment/${qc1.id}/history?scope=equipment&limit=50`], ['history-part', 'mgmt', `/equipment/${qc1.id}/history?scope=part&targetId=${firstPos.id}`],
    ['history-rtg', 'mgmt', `/equipment/${rtgBig.id}/history?scope=equipment&limit=50`], ['installations', 'mgmt', `/equipment/${qc1.id}/positions/${firstPos.id}/installations`],
    ['status-history', 'mgmt', `/equipment/${qc1.id}/status-history`], ['jobs-list', 'mgmt', '/jobs?status=pending,current,completed&limit=50'], ['jobs-board-counts', 'mgmt', '/jobs/board-counts?status=pending,current,completed'],
    ['fac-dashboard', 'mgmt', '/fac/dashboard'], ['fac-jobs-all', 'mgmt', '/fac/jobs?view=all&limit=200'], ['fac-mywork', 'fac', '/fac/jobs?view=mywork&limit=200'], ['fac-lists', 'mgmt', '/fac/lists'],
    ['export-eq-special', 'mgmt', '/exports/eq-special-jobs.xlsx'], ['export-fac', 'mgmt', '/exports/fac-jobs.xlsx'], ['export-status', 'mgmt', '/exports/eq-status.xlsx'],
    ...(assetPath ? [['glb-asset', 'mgmt', assetPath]] : []),
  ];
  const api = {};
  for (const [name, user, p] of endpoints) {
    for (let w = 0; w < 3; w++) await env.api(user, 'GET', p, undefined, { raw: true });
    const ms = []; let last;
    for (let i = 0; i < 20; i++) { last = await env.api(user, 'GET', p, undefined, { raw: true }); ms.push(last.ms); }
    api[name] = { path: p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '{id}'), status: last.status, bytes: last.bytes, wireBytes: last.headers['content-length'] ? +last.headers['content-length'] : null, encoding: last.headers['content-encoding'] ?? 'identity', p50: pct(ms, 50), p95: pct(ms, 95), max: +Math.max(...ms).toFixed(1) };
  }
  // Conditional FAC refresh (what the TV dashboard does every 60 seconds).
  const first = await env.api('mgmt', 'GET', '/fac/dashboard', undefined, { raw: true });
  const etag = first.headers.etag; const cond = [];
  for (let i = 0; i < 20; i++) cond.push(await env.api('mgmt', 'GET', '/fac/dashboard', undefined, { raw: true, headers: { 'If-None-Match': etag } }));
  metrics.api = api;
  const slow = Object.entries(api).filter(([n, v]) => !n.startsWith('export') && n !== 'glb-asset' && v.p95 > 300);
  check('A1', 'All profiled reads return 200 on the representative data set', Object.values(api).every((v) => v.status === 200), Object.fromEntries(Object.entries(api).filter(([, v]) => v.status !== 200)));
  check('A2', 'Interactive read models p95 <= 300 ms on local loopback (bottleneck screen)', slow.length === 0, Object.fromEntries(slow));
  metrics.facRefresh = { etag: !!etag, fullBytes: first.bytes, fullMs: +first.ms.toFixed(1), conditional304: cond.filter((r) => r.status === 304).length, conditionalBytes: Math.max(...cond.map((r) => r.bytes)), conditionalP50: pct(cond.map((r) => r.ms), 50), conditionalP95: pct(cond.map((r) => r.ms), 95) };
  check('A3', 'Unchanged FAC Dashboard refresh revalidates with 304 and an empty body', metrics.facRefresh.conditional304 === 20 && metrics.facRefresh.conditionalBytes === 0, metrics.facRefresh);

  // -------------------------------------------------------------- 3. QC viewer budgets on hardware GPU
  const b = await env.browser({ port: 9402, gpu: 'hardware', width: 1920, height: 1080 });
  const h = env.helpers(b);
  const probe = (expr) => b.eval(`(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;return p?(${expr}):null})()`);
  const diag = () => b.eval('(()=>{const d=globalThis.__EQ_QC_DIAG__;return d?{created:d.created,disposed:d.disposed,active:d.active,frames:d.frames,listeners:d.listeners}:null})()');
  // Repair-U2: with an equipment id, also require that equipment's record, so the previous route's still-mounted "ready" viewer is not sampled.
  const ready = (id) => h.waitFor(`document.querySelector('.unified-qc')?.dataset.qcPhase==='ready'${id ? ` && document.querySelector('.equipment-record-view')?.dataset.equipmentId===${JSON.stringify(id)}` : ''}`, 60000);
  await h.signIn('mgmt', '/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')");
  check('V0', 'Fleet has zero canvases and no live viewer', await b.eval("document.querySelectorAll('canvas').length===0") && ((await diag())?.active ?? 0) === 0);
  metrics.viewer = { browser: b.browser, renderer: await b.eval("(()=>{const c=document.createElement('canvas').getContext('webgl2');const e=c?.getExtension('WEBGL_debug_renderer_info');return e?c.getParameter(e.UNMASKED_RENDERER_WEBGL):c?.getParameter(c.RENDERER)})()"), viewport: '1920x1080 DPR 1', mode: 'headless=new, ANGLE D3D11' };
  const cold = [];
  for (let i = 0; i < 3; i++) {
    await b.send('Network.clearBrowserCache'); await b.send('Network.setCacheDisabled', { cacheDisabled: true });
    b.clearEvents(); const ts = Date.now(); await b.goto(env.ORIGIN + `/eq-maintenance/eq/equipment/${qc1.id}`); const ok = await ready(); cold.push(ok ? Date.now() - ts : null);
  }
  await b.send('Network.setCacheDisabled', { cacheDisabled: false });
  const reqs = b.events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
  await b.wait(800);
  const overall = await probe('p.info()');
  const idle0 = (await diag()).frames; await b.wait(5000); const idle1 = (await diag()).frames;
  const orbit = await probe('p.orbit(10)');
  await h.go(`/eq/equipment/${qc1.id}?mode=technical`); await ready(); await b.wait(800);
  const technical = await probe('p.info()');
  const glbBytes = api['glb-asset']?.bytes ?? null;
  metrics.viewer = { ...metrics.viewer, coldUsableLoadMs: cold, overall, technical, orbit, idleFramesIn5s: idle1 - idle0, glbBytes, glbMiB: glbBytes ? +(glbBytes / 2 ** 20).toFixed(2) : null };
  check('B1', `Triangles <= 150,000 and draw calls <= 200 in the normal (Overall) QC scene`, overall && overall.triangles <= 150000 && overall.calls <= 200, { overall, technical });
  check('B2', 'Overview GLB asset <= 8 MiB', glbBytes !== null && glbBytes <= 8 * 2 ** 20, { glbBytes });
  check('B3', 'Usable model within 5 s from a cold cache (local host)', cold.every((ms) => ms !== null && ms <= 5000), { cold });
  check('B4', 'Ten-second orbit >= 30 FPS on this machine', orbit && orbit.fps >= 30, orbit);
  check('B5', 'Demand rendering: no frames while idle for 5 s', idle1 - idle0 === 0, { idleFrames: idle1 - idle0 });
  check('O1', 'Every request during cold QC loads stayed on the app origin (no CDN, font, decoder or texture host)', reqs.length > 0 && reqs.every((u) => u.startsWith(env.ORIGIN) || u.startsWith('data:') || u.startsWith('blob:')), { requests: reqs.length, foreign: reqs.filter((u) => !(u.startsWith(env.ORIGIN) || u.startsWith('data:') || u.startsWith('blob:'))).slice(0, 5) });
  const fonts = await b.eval("(()=>{const faces=[...document.fonts].map(f=>f.family);const sheets=[...document.styleSheets].flatMap(s=>{try{return [...s.cssRules].filter(r=>r.constructor.name==='CSSFontFaceRule').map(r=>r.cssText.slice(0,120))}catch{return ['cross-origin sheet']}});return {faces,fontFaceRules:sheets,body:getComputedStyle(document.body).fontFamily}})()");
  const csp = (await env.api('mgmt', 'GET', '/fleet', undefined, { raw: true })).headers['content-security-policy'] ?? null;
  const docResp = b.events.filter((e) => e.method === 'Network.responseReceived' && e.params.type === 'Document').at(-1);
  const shellCsp = docResp ? Object.entries(docResp.params.response.headers).find(([k]) => k.toLowerCase() === 'content-security-policy')?.[1] ?? null : null;
  check('O2', 'No external font faces; shell CSP restricts resources to self', fonts.fontFaceRules.length === 0 && !!shellCsp && !/https?:\/\//.test(shellCsp ?? ''), { fonts, shellCsp, apiCsp: csp });

  // Repeated navigation (resource behaviour)
  await b.send('Performance.enable'); await b.send('HeapProfiler.enable');
  const cycles = [];
  for (let i = 0; i < 40; i++) {
    const target = i % 2 ? qc2.id : qc1.id;
    await b.eval(`(()=>{history.pushState({},'',${JSON.stringify('/eq-maintenance/eq/equipment/' + target)});dispatchEvent(new PopStateEvent('popstate'))})()`);
    await ready(target); await b.wait(150);
    if (i % 5 === 4) { await b.send('HeapProfiler.collectGarbage'); const pm = Object.fromEntries((await b.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value])); cycles.push({ i, ...(await diag()), memory: await probe('p.memory()'), heapMB: +(pm.JSHeapUsedSize / 2 ** 20).toFixed(2), jsListeners: pm.JSEventListeners, nodes: pm.Nodes }); }
  }
  const c0 = cycles[0], cN = cycles.at(-1);
  metrics.navigation = { cycles, heapSlopeKBPerNav: +(((cN.heapMB - c0.heapMB) * 1024) / (cN.i - c0.i)).toFixed(1) };
  check('N1', '40 in-app QC navigations: one live viewer, replaced viewers disposed, GPU/listener counts flat', cycles.every((c) => c.active === 1 && Math.abs(c.memory.geometries - c0.memory.geometries) <= 3 && c.memory.textures === c0.memory.textures && c.memory.programs === c0.memory.programs) && cN.created - cN.disposed === 1 && cN.listeners === c0.listeners && cN.jsListeners <= c0.jsListeners + 2, { first: c0, last: cN, slope: metrics.navigation.heapSlopeKBPerNav });
  await b.eval("(()=>{history.pushState({},'','/eq-maintenance/eq/fleet');dispatchEvent(new PopStateEvent('popstate'))})()"); await h.waitFor("document.querySelector('.equipment-card')");
  await b.send('HeapProfiler.collectGarbage'); await b.wait(300);
  const fleetAfter = { ...(await diag()), canvases: await b.eval("document.querySelectorAll('canvas').length"), heapMB: +((await b.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize').value / 2 ** 20).toFixed(2) };
  check('N2', 'Back on Fleet: zero canvases and zero live viewers; heap released below the first in-route sample', fleetAfter.canvases === 0 && fleetAfter.active === 0 && fleetAfter.heapMB < c0.heapMB, { ...fleetAfter, firstInRouteHeapMB: c0.heapMB, lastInRouteHeapMB: cN.heapMB });

  // Missing and corrupt model assets (real HTTP responses from the local proxy)
  for (const mode of ['missing', 'corrupt']) {
    env.control.modelMode = mode;
    await b.send('Network.setCacheDisabled', { cacheDisabled: true });
    await h.go(`/eq/equipment/${qc1.id}`);
    const err = await h.waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='error'", 30000);
    const txt = await b.eval("document.querySelector('.qc-notice')?.textContent ?? document.body.innerText.slice(0,400)");
    const usable = await b.eval("!!document.querySelector('[role=tabpanel]')&&!!document.querySelector('.mechanism-drawer')&&[...document.querySelectorAll('button')].some(x=>/Retry/.test(x.textContent))");
    await b.screenshot(path.join(outDir, `model-${mode}.png`));
    env.control.modelMode = null;
    // missing: transient -> Retry offered; corrupt: checksum mismatch -> no Retry (same file would fail again), a reload recovers
    let recovered;
    if (mode === 'missing') { await b.clickText('button', 'Retry'); recovered = await ready(); }
    else { await b.send('Page.reload', { ignoreCache: true }); recovered = await ready(); }
    const expectText = mode === 'missing' ? /SYN-QC01/.test(txt) && usable : /SYN-QC01/.test(txt) && /checksum differs/.test(txt) && !usable && await b.eval("!!document.querySelector('[role=tabpanel]')");
    check('M-' + mode, mode === 'missing' ? 'Model missing (404): actionable error naming the equipment, tree/tabs usable, Retry recovers' : 'Model corrupt: checksum mismatch detected before parsing, honest message without Retry, tree/tabs usable, reload after repair recovers', err && expectText && recovered && !/at \w+ \(|stack|[A-Z]:[\\/]/.test(txt), { text: txt.slice(0, 200), recovered });
  }
  await b.send('Network.setCacheDisabled', { cacheDisabled: false });
  const allReqs = b.events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
  check('O3', 'Whole profiling browser session made no request outside the app origin', allReqs.every((u) => u.startsWith(env.ORIGIN) || u.startsWith('data:') || u.startsWith('blob:')), { requests: allReqs.length });
  await b.screenshot(path.join(outDir, 'qc-hardware-1920.png'));
  const errors = b.errors().filter((e) => !/status of (40[1349]|41[35]|422|503) |net::ERR_ABORTED|glTF|Unexpected|JSON|model|Invalid typed array/i.test(e));
  check('Z1', 'No unexpected browser exceptions (expected model-failure diagnostics excluded)', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (e) {
  check('X', 'Profiling aborted', false, { error: String(e.stack ?? e.message).slice(0, 1500) });
} finally {
  if (env) Object.assign(summary, await env.stop(), { cli: env.cliLog });
  writeJson(path.join(outDir, 'result.json'), { generatedUtc: new Date().toISOString(), summary, metrics, results });
  const failed = results.filter((r) => r.result === 'FAIL').length;
  console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`);
  await sleep(10);
  process.exit(failed ? 1 : 0);
}
