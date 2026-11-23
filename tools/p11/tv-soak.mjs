// Repair-U2: U1 lanes render ol.lane-list plus an inert ol.lane-list.lane-duplicate copy (was .lane-copy).
// Repair-U2b (D-366): the T5 lane position is the viewport scroll offset plus the .lane-track translateY (lanes now move the track with a
// compositor-only transform); T4's frame window, thresholds, cadence, GPU mode and viewport are unchanged.
// P11 FAC Dashboard TV soak (FDB04, FDB05; AM03 motion; OPS01 freshness). Real EQ host, dedicated disposable LocalDB database,
// signed-in synthetic Management user (no anonymous URL), 1920x1080 TV mode, hardware-GPU headless Chrome on this machine.
// For P11_SOAK_SECONDS (default 1920 s, minimum 1800 s) it records, every 30 s after a forced GC: JS heap, DOM nodes, JS listeners,
// documents; every 2 minutes a 5-second requestAnimationFrame window (fps, p95 frame interval, long frames) and lane movement;
// every dashboard refresh (status, encoded bytes, duration); and every 5 minutes a real FAC progress update through the API that the
// next 60-second refresh must show. The 300-second access token is renewed by the app's own refresh flow throughout.
// Run: node tools/p11/tv-soak.mjs docs/evidence/P11/tv-soak
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, writeJson, colomboToday } from './harness.mjs';

const outDir = path.resolve(process.argv[2] ?? 'docs/evidence/P11/tv-soak');
fs.mkdirSync(outDir, { recursive: true });
const SOAK = Math.max(1800, Number(process.env.P11_SOAK_SECONDS ?? '1920'));
const results = []; const samples = []; const frames = []; const changes = [];
const check = (id, name, ok, detail = {}) => { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
const slope = (pts) => { const n = pts.length; const mx = pts.reduce((a, p) => a + p[0], 0) / n; const my = pts.reduce((a, p) => a + p[1], 0) / n; const num = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0); const den = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0); return den ? num / den : 0; };

const FRAME_WINDOW = `(async()=>{const t=[];await new Promise(r=>{const end=performance.now()+5000;const f=(ts)=>{t.push(ts);if(ts<end)requestAnimationFrame(f);else r();};requestAnimationFrame(f);});const d=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);const secs=(t.at(-1)-t[0])/1000;return {fps:+((t.length-1)/secs).toFixed(1),p95:+d[Math.floor(d.length*0.95)].toFixed(1),max:+d.at(-1).toFixed(1),long50:d.filter(x=>x>50).length,frames:d.length}})()`;

let env; const summary = { soakSeconds: SOAK };
try {
  env = await startEnv({ tag: 'Soak', portalPort: 5436, hostPort: 5437 });
  summary.database = env.DB; summary.localdbInstance = env.LOCALDB;
  await seedStandard(env);
  const jobs = (await env.need('mgmt', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.filter((j) => j.status !== 'onHold' && j.currentCycle && (j.quantity ?? 1) > 2 && j.currentCycle.basis !== 'runningHours');
  check('S0', 'Synthetic FAC import and active multi-quantity jobs available for live changes', jobs.length >= 6, { candidates: jobs.length });

  const b = await env.browser({ port: 9403, gpu: 'hardware', width: 1920, height: 1080 });
  const h = env.helpers(b);
  await h.signIn('mgmt', '/fac/dashboard?tv=1'); await h.waitFor("document.querySelector('.dashboard-job')", 30000);
  check('T1', 'Signed-in Management TV mode: navigation hidden, enlarged job text', await b.eval("document.body.classList.contains('dashboard-tv')&&getComputedStyle(document.querySelector('.topbar')).display==='none'&&parseFloat(getComputedStyle(document.querySelector('.dashboard-job')).fontSize)>16"));
  await b.screenshot(path.join(outDir, 'tv-start.png'));
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1910, y: 5 });
  await b.send('Performance.enable'); await b.send('HeapProfiler.enable');
  b.clearEvents();
  const started = Date.now(); let nextFrame = 0; let nextChange = 300; let changeIdx = 0;
  while ((Date.now() - started) / 1000 < SOAK) {
    const elapsed = Math.round((Date.now() - started) / 1000);
    await b.send('HeapProfiler.collectGarbage');
    const pm = Object.fromEntries((await b.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
    const page = await b.eval("({tv:document.body.classList.contains('dashboard-tv'),path:location.pathname+location.search,lanes:[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;return Math.round(e.scrollTop-(m?m.m42:0))}),stale:document.body.innerText.includes('Stale'),updated:document.querySelector('.freshness')?.innerText?.slice(0,40)??null})");
    samples.push({ elapsed, heapMB: +(pm.JSHeapUsedSize / 2 ** 20).toFixed(3), nodes: pm.Nodes, listeners: pm.JSEventListeners, documents: pm.Documents, layoutCount: pm.LayoutCount, ...page });
    if (elapsed >= nextFrame) { frames.push({ elapsed, ...(await b.eval(FRAME_WINDOW)) }); nextFrame += 120; }
    if (elapsed >= nextChange && changeIdx < jobs.length) {
      const j = (await env.need('mgmt', 'GET', `/fac/jobs/${jobs[changeIdx].id}`)); const c = j.currentCycle ?? j.cycle ?? jobs[changeIdx].currentCycle;
      const id = jobs[changeIdx].id; const before = await b.eval(`document.querySelector('.lane-list:not(.lane-duplicate) .dashboard-job[data-job="${id}"]')?.innerText ?? null`);
      const r = await env.api('fac', 'POST', `/fac/jobs/${jobs[changeIdx].id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: 1, allDone: false, workDate: colomboToday(), note: 'Synthetic P11 soak update', photoUploadIds: [], confirmCompletion: false, nextDueOn: null });
      changes.push({ elapsed, jobId: id, before, status: r.status, shownAt: null, after: null });
      changeIdx++; nextChange += 300;
    }
    // A change is "shown" once the job's rendered row (group/progress text) differs from what was on screen before the update.
    for (const ch of changes.filter((x) => x.status === 201 && x.shownAt === null)) {
      const now = await b.eval(`document.querySelector('.lane-list:not(.lane-duplicate) .dashboard-job[data-job="${ch.jobId}"]')?.innerText ?? null`);
      if (now !== null && now !== ch.before) { ch.shownAt = elapsed; ch.after = now.replace(/\s+/g, ' ').slice(0, 160); }
    }
    writeJson(path.join(outDir, 'samples.json'), { samples, frames, changes });
    console.log(`soak ${elapsed}/${SOAK}s heap ${samples.at(-1).heapMB} MB nodes ${samples.at(-1).nodes} listeners ${samples.at(-1).listeners}`);
    await b.wait(Math.max(1, Math.min(30000, SOAK * 1000 - (Date.now() - started))));
  }
  const actual = Math.round((Date.now() - started) / 1000);
  await b.screenshot(path.join(outDir, 'tv-end.png'));
  const net = b.events;
  const reqs = net.filter((e) => e.method === 'Network.responseReceived' && /\/api\/v1\/fac\/dashboard(\?|$)/.test(e.params.response.url));
  const finished = Object.fromEntries(net.filter((e) => e.method === 'Network.loadingFinished').map((e) => [e.params.requestId, e.params.encodedDataLength]));
  const refreshes = reqs.map((e) => ({ status: e.params.response.status, encodedBytes: finished[e.params.requestId] ?? null, ms: e.params.response.timing ? +(e.params.response.timing.receiveHeadersEnd - e.params.response.timing.sendStart).toFixed(1) : null }));
  const authRefresh = net.filter((e) => e.method === 'Network.responseReceived' && /\/auth\/session\/refresh$/.test(e.params.response.url)).map((e) => e.params.response.status);
  const foreign = net.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url).filter((u) => !(u.startsWith(env.ORIGIN) || u.startsWith('data:') || u.startsWith('blob:')));
  const warm = samples.filter((s) => s.elapsed >= 300); const first = warm[0], last = samples.at(-1);
  const heapSlopeKBPerMin = +(slope(warm.map((s) => [s.elapsed / 60, s.heapMB * 1024])) || 0).toFixed(2);
  summary.actualSeconds = actual;
  summary.memory = { first: samples[0], warmFirst: first, last, heapSlopeKBPerMinAfter5Min: heapSlopeKBPerMin, maxHeapMB: Math.max(...samples.map((s) => s.heapMB)), maxNodes: Math.max(...samples.map((s) => s.nodes)), maxListeners: Math.max(...samples.map((s) => s.listeners)) };
  summary.smoothness = { windows: frames.length, medianFps: median(frames.map((f) => f.fps)), minFps: Math.min(...frames.map((f) => f.fps)), worstP95Ms: Math.max(...frames.map((f) => f.p95)), totalLongFrames: frames.reduce((a, f) => a + f.long50, 0), totalFrames: frames.reduce((a, f) => a + f.frames, 0) };
  summary.refresh = { count: refreshes.length, statuses: refreshes.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}), maxEncodedBytes: Math.max(...refreshes.map((r) => r.encodedBytes ?? 0)), median200Bytes: median(refreshes.filter((r) => r.status === 200).map((r) => r.encodedBytes)), median304Bytes: median(refreshes.filter((r) => r.status === 304).map((r) => r.encodedBytes)), medianMs: median(refreshes.map((r) => r.ms).filter((x) => x !== null)), maxMs: Math.max(...refreshes.map((r) => r.ms ?? 0)) };
  summary.session = { authRefreshes: authRefresh.length, authRefreshStatuses: [...new Set(authRefresh)] };
  summary.changes = changes;
  check('T2', `Soak actually ran >= 1800 s in TV mode on the FAC Dashboard (actual ${actual} s)`, actual >= 1800 && samples.every((s) => s.tv && /\/fac\/dashboard\?tv=1/.test(s.path)), { actual });
  check('T3', 'No memory growth: warm heap bounded (last <= first*1.25+2 MB), slope small, DOM nodes and listeners bounded', last.heapMB <= first.heapMB * 1.25 + 2 && heapSlopeKBPerMin < 50 && last.nodes <= first.nodes * 1.1 + 100 && last.listeners <= first.listeners + 20, summary.memory);
  check('T4', 'Animation smoothness: median >= 50 fps, every window >= 30 fps, long frames < 2%', summary.smoothness.medianFps >= 50 && summary.smoothness.minFps >= 30 && summary.smoothness.totalLongFrames / summary.smoothness.totalFrames < 0.02, summary.smoothness);
  check('T5', 'Lanes kept moving throughout (motion not frozen) and no stale warning appeared', samples.slice(1).filter((s, i) => JSON.stringify(s.lanes) !== JSON.stringify(samples[i].lanes)).length >= samples.length * 0.8 && !samples.some((s) => s.stale), { stale: samples.filter((s) => s.stale).length });
  check('T6', 'Refreshes every ~60 s: all 200/304, unchanged polls revalidate with empty 304 bodies', refreshes.length >= Math.floor(actual / 60) - 2 && refreshes.every((r) => r.status === 200 || r.status === 304) && (summary.refresh.statuses[304] ?? 0) > 0, summary.refresh);
  check('T7', 'Every live FAC update appeared on the TV board within one refresh cycle (+30 s sample)', changes.length >= 5 && changes.every((c) => c.status === 201 && c.shownAt !== null && c.shownAt - c.elapsed <= 120), changes);
  check('T8', 'Session stayed signed in through the app refresh flow; no foreign requests', authRefresh.length >= Math.floor(actual / 300) - 1 && authRefresh.every((s) => s === 204) && foreign.length === 0, { ...summary.session, foreign: foreign.slice(0, 3) });
  const errors = b.errors().filter((e) => !/status of 401 |net::ERR_ABORTED/.test(e)); check('Z1', 'No browser exceptions during the soak (expected 401 before each session refresh excluded)', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (e) {
  check('X', 'Soak aborted', false, { error: String(e.stack ?? e.message).slice(0, 1500) });
} finally {
  if (env) Object.assign(summary, await env.stop(), { cli: env.cliLog });
  writeJson(path.join(outDir, 'samples.json'), { samples, frames, changes });
  writeJson(path.join(outDir, 'result.json'), { generatedUtc: new Date().toISOString(), summary, results });
  const failed = results.filter((r) => r.result === 'FAIL').length;
  console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`);
  process.exit(failed ? 1 : 0);
}
