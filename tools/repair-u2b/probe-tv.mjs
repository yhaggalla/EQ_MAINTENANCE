// Repair-U2b probe (task-owned environment only): FAC Dashboard lane smoothness in TV and normal mode.
// Starts the P11 harness (marked disposable database, test-only issuer stand-in, synthetic roles, bundled FAC list), signs in the
// synthetic Management user and measures 5-second requestAnimationFrame windows with the same expression as the P11 soak (T4),
// a 5-second Chrome trace (main-thread and raster/compositor work by event name), lane offsets and the paused control case.
// Usage: EQ_ARTIFACTS=<isolated backend> EQ_WEBROOT=<isolated SPA> EQ_LOCALDB_INSTANCE=<task instance> EQ_CHROME_LOCAL_ONLY=1
//        node tools/repair-u2b/probe-tv.mjs <out.json> [label]
import path from 'node:path';
import { startEnv, seedStandard, writeJson } from '../p11/harness.mjs';

const [outFile, label = 'probe'] = process.argv.slice(2);
if (!outFile) throw new Error('Usage: node tools/repair-u2b/probe-tv.mjs <out.json> [label]');
const FRAME_WINDOW = `(async()=>{const t=[];await new Promise(r=>{const end=performance.now()+5000;const f=(ts)=>{t.push(ts);if(ts<end)requestAnimationFrame(f);else r();};requestAnimationFrame(f);});const d=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);const secs=(t.at(-1)-t[0])/1000;return {fps:+((t.length-1)/secs).toFixed(1),p95:+d[Math.floor(d.length*0.95)].toFixed(1),max:+d.at(-1).toFixed(1),long50:d.filter(x=>x>50).length,frames:d.length}})()`;
// Visible lane position whatever the mechanism: native scroll offset plus the track's translateY (transform-based lanes).
const LANE_OFFSETS = "[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;return Math.round(e.scrollTop-(m?m.m42:0))})";
const r = { label, generatedUtc: new Date().toISOString(), webroot: process.env.EQ_WEBROOT ?? null, windows: {} };
let env;
try {
  env = await startEnv({ tag: 'U2BPRB', portalPort: 5381, hostPort: 5382 });
  await seedStandard(env);
  const b = await env.browser({ port: 9411, gpu: 'hardware', width: 1920, height: 1080 });
  const h = env.helpers(b);
  r.browser = b.browser;
  async function settle(p) {
    await h.signIn('mgmt', p); await h.waitFor("document.querySelector('.dashboard-job')", 30000);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1910, y: 5 }); await b.eval('document.activeElement?.blur()'); await b.wait(3000);
  }
  async function windows(name, n) {
    r.windows[name] = [];
    for (let i = 0; i < n; i++) { const before = await b.eval(LANE_OFFSETS); const w = await b.eval(FRAME_WINDOW); const after = await b.eval(LANE_OFFSETS); r.windows[name].push({ ...w, lanesBefore: before, lanesAfter: after }); console.log(name, i, JSON.stringify(w)); await b.wait(1000); }
  }
  async function trace(name) {
    b.clearEvents();
    await b.send('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'disabled-by-default-devtools.timeline.frame', 'cc', 'viz', 'gpu', 'blink'] } });
    await b.wait(5000);
    await b.send('Tracing.end');
    for (let i = 0; i < 200 && !b.events.some((e) => e.method === 'Tracing.tracingComplete'); i++) await b.wait(100);
    const ev = b.events.filter((e) => e.method === 'Tracing.dataCollected').flatMap((e) => e.params.value);
    const totals = {};
    for (const e of ev) if (e.ph === 'X' && typeof e.dur === 'number') { const t = (totals[e.name] ??= { count: 0, ms: 0, maxMs: 0 }); t.count++; t.ms += e.dur / 1000; t.maxMs = Math.max(t.maxMs, e.dur / 1000); }
    const pick = ['Paint', 'PaintImage', 'RasterTask', 'GPUTask', 'PrePaint', 'Layerize', 'UpdateLayerTree', 'Layout', 'UpdateLayoutTree', 'Commit', 'ProxyMain::BeginMainFrame', 'ThreadProxy::BeginMainFrame', 'TileManager::AssignGpuMemoryToTiles', 'ScrollLayer', 'FunctionCall', 'FireAnimationFrame', 'HitTest'];
    const top = Object.entries(totals).sort((a, b2) => b2[1].ms - a[1].ms).slice(0, 25).map(([k, v]) => ({ name: k, count: v.count, ms: +v.ms.toFixed(1), maxMs: +v.maxMs.toFixed(1) }));
    r.windows[`${name}-trace`] = { events: ev.length, selected: Object.fromEntries(pick.filter((k) => totals[k]).map((k) => [k, { count: totals[k].count, ms: +totals[k].ms.toFixed(1), maxMs: +totals[k].maxMs.toFixed(1) }])), top };
    b.clearEvents();
  }
  await settle('/fac/dashboard?tv=1');
  r.tvLayout = await b.eval("({rows:[...document.querySelectorAll('.lane-list:not(.lane-duplicate)')].map(l=>l.children.length),viewH:[...document.querySelectorAll('.lane-viewport')].map(e=>e.clientHeight),rowH:document.querySelector('.dashboard-job')?.getBoundingClientRect().height,trackWillChange:getComputedStyle(document.querySelector('.lane-track')).willChange,overflowY:getComputedStyle(document.querySelector('.lane-viewport')).overflowY})");
  await windows('tv', 6);
  await trace('tv');
  await b.clickText('button', 'Pause'); await b.wait(800);
  await windows('tv-paused', 2);
  await trace('tv-paused');
  await b.clickText('button', 'Resume'); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1910, y: 5 }); await b.wait(1500);
  await settle('/fac/dashboard');
  await windows('normal-1920', 3);
  await b.viewport(1440, 900); await settle('/fac/dashboard');
  await windows('normal-1440', 3);
  const all = (k) => r.windows[k] ?? [];
  const med = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };
  r.summary = Object.fromEntries(['tv', 'tv-paused', 'normal-1920', 'normal-1440'].map((k) => [k, { medianFps: med(all(k).map((w) => w.fps)), minFps: Math.min(...all(k).map((w) => w.fps)), long50: all(k).reduce((a, w) => a + w.long50, 0), frames: all(k).reduce((a, w) => a + w.frames, 0), moved: all(k).every((w) => w.lanesAfter.some((v, i) => v !== w.lanesBefore[i])) }]));
  r.errors = b.errors().filter((e) => !/status of 401 |net::ERR_ABORTED/.test(e)).slice(0, 5);
} catch (e) {
  r.error = String(e.stack ?? e.message).slice(0, 1500);
} finally {
  if (env) r.cleanup = await env.stop();
  writeJson(path.resolve(outFile), r);
  console.log(JSON.stringify(r.summary ?? r.error));
}
