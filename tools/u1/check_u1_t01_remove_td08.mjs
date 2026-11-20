// U1-T01 REMOVE / TD08: fresh browser context after cleanup. The plain root opens the cleaned EQ/FAC app
// default directly (no login, no launcher), with no wrapper requests, storage or console errors, then a
// short EQ/FAC/viewer browse. Local synthetic prototype only; no authentication, no external service.
// Usage: node tools/u1/check_u1_t01_remove_td08.mjs [server root, e.g. http://127.0.0.1:5341/] [output folder]
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { launch } from '../p03/cdp.mjs';

const root = (process.argv[2] || 'http://127.0.0.1:5341/').replace(/\/?$/, '/');
const out = process.argv[3] || 'docs/evidence/U1/temp-management-walkthrough/td08';
fs.mkdirSync(out, { recursive: true });
const origin = new URL(root).origin;
const results = [], traffic = [];
const check = (id, name, pass, detail) => { results.push({ id, name, pass: !!pass, ...(detail === undefined ? {} : { detail }) }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + name); };
const WRAPPER = ['form.login-form', '#userName', '#password', '.login-submit', '.app-tile', '.tile-grid', '[data-enter-eq]', '[data-placeholder]', '#placeholder-status', '#walkthrough', '[href*="temp-management"]', '[src*="temp-management"]'];
const noWrapperDom = `(${JSON.stringify(WRAPPER)}).every(s=>!document.querySelector(s))`;
let b;
const ev = (x) => b.eval(x);
const settle = async () => { for (let n = 0; n < 80; n++) { if (await ev('!!window.EQ?.state?.D && !!document.querySelector("#app")?.children.length')) break; await b.wait(150); } await b.wait(400); };
const collect = (label) => {
  const reqs = b.events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
  const failures = b.events.filter((e) => e.method === 'Network.responseReceived' && e.params.response.status >= 400).map((e) => ({ status: e.params.response.status, url: e.params.response.url }));
  const loadFail = b.events.filter((e) => e.method === 'Network.loadingFailed' && !e.params.canceled).map((e) => e.params.errorText);
  const external = reqs.filter((u) => !u.startsWith(origin) && !/^(data|blob|about|chrome):/.test(u));
  const wrapper = reqs.filter((u) => /temp-management|walkthrough|portal-source|cict-umms/.test(u));
  const errors = b.errors();
  const rec = { label, requests: reqs.length, failures, loadFail, external, wrapper, consoleErrors: errors };
  traffic.push(rec); b.clearEvents();
  return rec;
};
const portalStatus = () => { try { return { head: execFileSync('git', ['-C', 'F:/CODEX/CICT-ENG_MAIN_PAGE', 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), status: execFileSync('git', ['-C', 'F:/CODEX/CICT-ENG_MAIN_PAGE', 'status', '--porcelain'], { encoding: 'utf8' }).trim() }; } catch (e) { return { error: e.message }; } };
const portalBefore = portalStatus();

try {
  b = await launch({ port: 9431, gpu: 'swiftshader' });
  await b.send('Network.enable');
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });

  // 1. Fresh root at three viewports, each in the same fresh profile (storage cleared between sizes)
  for (const [w, h] of [[1920, 1080], [1366, 768], [375, 812]]) {
    await b.viewport(w, h, w === 375);
    await b.goto('about:blank'); b.clearEvents();
    await b.goto(root); await settle();
    const s = await ev(`({href:location.href,path:location.pathname,title:document.title,route:EQ.route.path,role:EQ.state.role,cards:document.querySelectorAll('.eq-card').length,noWrapper:${noWrapperDom},inputs:document.querySelectorAll('input[type=password]').length,overflow:document.documentElement.scrollWidth-innerWidth,keys:Object.keys(localStorage),session:Object.keys(sessionStorage).length,cookies:document.cookie})`);
    const t = collect('root-' + w);
    check('TD08-' + w + '-a', w + 'px fresh root opens the cleaned app default directly: path /, EQ Fleet, EQ Team persona, 67 cards', s.path === '/' && s.route === '/eq/fleet' && s.role === 'eqTeam' && s.cards === 67 && /EQ & FAC Asset Management/.test(s.title), s);
    check('TD08-' + w + '-b', w + 'px no login, launcher, placeholder cards, password field or wrapper asset in the document', s.noWrapper && s.inputs === 0);
    check('TD08-' + w + '-c', w + 'px no wrapper/external request, no HTTP failure, no console error', t.wrapper.length === 0 && t.external.length === 0 && t.failures.length === 0 && t.loadFail.length === 0 && t.consoleErrors.length === 0, t);
    check('TD08-' + w + '-d', w + 'px only app-owned storage keys, no session storage or cookie', s.keys.every((k) => k.startsWith('eq-maintenance:') || k.startsWith('cict.eq.asset-management.')) && s.session === 0 && s.cookies === '', { keys: s.keys });
    if (w === 375) check('TD08-375-e', '375px phone view has no horizontal page overflow', s.overflow <= 1, { overflow: s.overflow });
    await b.screenshot(out + '/td08-root-' + w + '.png');
    await ev('localStorage.clear();sessionStorage.clear();true');
  }

  // 2. Removed paths 404; root serves exactly the app document; saved links still resolve
  await b.viewport(1366, 768);
  const probe = await ev(`(async()=>{const g=async u=>{const r=await fetch(u,{cache:'no-store'});return {u,status:r.status,text:r.status===200?await r.text():''}};const a=await g('/'),i=await g('/index.html');const gone=[];for(const u of ['/temp-management/index.html','/temp-management/walkthrough.js','/temp-management/walkthrough.css','/temp-management/portal-source.css','/temp-management/assets/cict-logo.png','/temp-management/assets/cict-umms-background.jpg'])gone.push({u,status:(await fetch(u,{cache:'no-store'})).status});return {rootStatus:a.status,indexStatus:i.status,same:a.text===i.text&&a.text.length>0,gone}})()`);
  collect('probe');
  check('TD08-02', 'root and /index.html serve the identical app document; every former wrapper path returns 404', probe.rootStatus === 200 && probe.indexStatus === 200 && probe.same && probe.gone.every((g) => g.status === 404), probe);
  const links = [];
  for (const [label, url, want] of [['root hash link', root + '#/fac/dashboard', '/fac/dashboard'], ['explicit index link', root + 'index.html?role=eqTeam#/eq/fleet', '/eq/fleet'], ['legacy equipment link', root + 'index.html?role=eqTeam#/equipment/eq-qc-demo-01', '/eq/equipment']]) {
    await b.goto(url); await settle();
    const r = await ev(`({path:location.pathname,route:EQ.route.path,noWrapper:${noWrapperDom}})`);
    links.push({ label, url, ...r, ok: r.route.startsWith(want) && r.noWrapper });
  }
  collect('saved-links');
  check('TD08-03', 'saved root-hash, explicit index and legacy equipment links open the app directly', links.every((l) => l.ok), links);

  // 3. Keyboard entry: first Tab focus lands on an app control, not a sign-in field
  await ev('localStorage.clear();true');
  await b.goto(root); await settle();
  await b.key('Tab');
  const focus = await ev(`({tag:document.activeElement.tagName,type:document.activeElement.type||'',inApp:!!document.activeElement.closest('#app'),text:(document.activeElement.textContent||document.activeElement.getAttribute('aria-label')||'').trim().slice(0,60)})`);
  check('TD08-04', 'keyboard: first Tab focuses an app control (no sign-in field exists)', focus.inApp && focus.type !== 'password' && !/sign in/i.test(focus.text), focus);
  collect('keyboard');

  // 4. Affected EQ/FAC/viewer browse from the direct entry (fresh default persona)
  await ev(`EQ.nav('/eq/jobs/special')`); await b.wait(700);
  check('TD08-05', 'EQ Jobs opens with EQ Team writer actions', await ev(`EQ.route.path.startsWith('/eq/jobs')&&EQ.access.has('eq.work')&&!!document.querySelector('.eqjobs-page')`));
  await ev(`EQ.nav('/eq/equipment/eq-qc-demo-01')`);
  for (let n = 0; n < 160; n++) { if (await ev('!!window.EQ?.qc?.session?.ready')) break; await b.wait(150); }
  await b.wait(800);
  const viewer = await ev(`({ready:!!EQ.qc?.session?.ready,checksum:!!EQ.qc?.session?.viewer?.checksumVerified,canvases:document.querySelectorAll('canvas').length,id:EQ.route.segs[2],full:!!document.querySelector('[data-fk="fullscreen"]')})`);
  check('TD08-06', 'QC01 equipment page loads the checksum-verified shared 3D model with the C84 full-screen control', viewer.ready && viewer.checksum && viewer.canvases >= 1 && viewer.id === 'eq-qc-demo-01' && viewer.full, viewer);
  await b.screenshot(out + '/td08-equipment-3d-1366.png');
  await ev(`EQ.nav('/fac/dashboard')`); await b.wait(900);
  check('TD08-07', 'FAC Dashboard keeps the 114-job register, KPIs and TV control', await ev(`EQ.state.D.fac.jobs.length===114&&!!document.querySelector('.kpis')&&!!document.querySelector('[data-fk="dash-tv"]')`));
  await b.screenshot(out + '/td08-fac-dashboard-1366.png');
  await ev(`EQ.nav('/fac/jobs')`); await b.wait(700);
  check('TD08-08', 'FAC Jobs opens', await ev(`EQ.route.path.startsWith('/fac/jobs')&&document.querySelector('#app').textContent.length>200`));
  const browse = collect('browse');
  check('TD08-09', 'browse produced no wrapper/external request, no HTTP failure and no console error', browse.wrapper.length === 0 && browse.external.length === 0 && browse.failures.length === 0 && browse.loadFail.length === 0 && browse.consoleErrors.length === 0, browse);
} catch (e) {
  check('TD08-ERR', 'runner error', false, e.stack || e.message);
} finally {
  if (b) await b.close();
}
const portalAfter = portalStatus();
check('TD08-10', 'Portal repository unchanged and clean (read-only)', JSON.stringify(portalBefore) === JSON.stringify(portalAfter) && portalAfter.status === '', { before: portalBefore, after: portalAfter });
const servePath = new URL('../../artifacts/prototypes/p02-ui/serve.mjs', import.meta.url);
check('TD08-11', 'server binds 127.0.0.1 only and maps / to /index.html', (() => { const s = fs.readFileSync(servePath, 'utf8'); return s.includes(".listen(port, '127.0.0.1'") && s.includes("if (rel === '/') rel = '/index.html';"); })());
const report = { phase: 'U1-T01 REMOVE', case: 'TD08', dateUtc: new Date().toISOString(), method: 'Fresh throwaway headless Chrome profile (tools/p03/cdp.mjs), CDP network/console capture, SwiftShader WebGL; local serve.mjs on ' + origin, root, browser: b?.browser, results, passed: results.filter((r) => r.pass).length, total: results.length, traffic };
fs.writeFileSync(out + '/td08-direct-entry.json', JSON.stringify(report, null, 2));
console.log(`${report.passed}/${report.total} -> ${out}/td08-direct-entry.json`);
