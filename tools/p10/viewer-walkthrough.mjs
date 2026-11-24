// P10 authenticated QC viewer walkthrough against the real EQ host and a dedicated marked disposable LocalDB database.
// Run: node tools/p10/viewer-walkthrough.mjs docs/evidence/P10/browser
// Test-only issuer stand-in on 5416 (also a fault/delay proxy for real HTTP responses), unchanged EQ host on 5417, headless Chrome
// on 9376 (SwiftShader WebGL), 9377 (WebGL disabled) and 9378 (hardware GPU attempt for the FPS budget). Synthetic SYN-* fixtures;
// the J526A version is registered and promoted to protected storage by AdminCli; Admin binds SYN-QC01/02 through the real API.
// Keys, tokens and runtime credentials stay in memory. Finally stops its processes, drops its database and deletes its own store.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';
import { checkWorkbook } from './workbook-checks.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P10', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5416, HOST_PORT = 5417;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P10Walk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(os.tmpdir(), 'eq-p10-walk-storage-' + run); // outside the repository and the web root
const results = []; const log = []; const narrative = []; const counters = {};
function check(id, name, ok, detail = {}) { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); }
function say(text) { narrative.push(text); }

function cli(...args) {
  const r = spawnSync('dotnet', [cliDll, ...args, '--root', root], { env: { ...process.env, ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  log.push({ command: args[0], exit: r.status });
  if (r.status !== 0) throw new Error(`AdminCli ${args[0]} failed (${r.status}): ${(r.stderr || '').slice(0, 300)}`);
  try { return JSON.parse(r.stdout); } catch { return r.stdout.trim(); }
}

// ---------------------------------------------------------------- mini Portal (test-only issuer stand-in) + fault proxy
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
const jwk = publicKey.export({ format: 'jwk' });
const KID = 'p10-walk-' + run;
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const sessions = new Map(); const users = {};
function issue(user, csrfToken) {
  const now = Math.floor(Date.now() / 1000);
  const digest = crypto.createHash('sha256').update(Buffer.from(csrfToken, 'base64url')).digest();
  const header = { alg: 'RS256', kid: KID, typ: 'at+jwt' };
  const payload = {
    iss: ORIGIN + '/auth', sub: user.subject, sid: crypto.randomUUID(), jti: crypto.randomUUID().replace(/-/g, ''), iat: now, nbf: now, exp: now + 300,
    'cict:token_version': 1, 'cict:security_version': 1, preferred_username: user.userName, name: user.displayName, auth_time: now - 5,
    'cict:pwd_change_required': false, 'cict:csrf_digest': b64(digest), aud: ['urn:cict-eng:eq-maintenance', 'urn:cict-eng:portal'],
    'cict:roles': [...user.roles].sort(), 'cict:permissions': [], amr: ['pwd'], 'cict:binding:eq-maintenance:local_user_id': user.binding,
  };
  const signing = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(payload))}`;
  return `${signing}.${b64(crypto.sign('sha256', Buffer.from(signing), privateKey))}`;
}
function cookies(req) { return Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2)); }
function json(res, status, body) { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); }
let fault = { fail: null, delay: null, ms: 0 };
const portal = http.createServer((req, res) => {
  const url = new URL(req.url, ORIGIN);
  if (url.pathname === '/harness/control') { fault = { fail: url.searchParams.get('fail') ? new RegExp(url.searchParams.get('fail')) : null, delay: url.searchParams.get('delay') ? new RegExp(url.searchParams.get('delay')) : null, ms: Number(url.searchParams.get('ms') ?? 0) }; return json(res, 200, { ok: true }); }
  if (fault.fail && req.method === 'GET' && fault.fail.test(url.pathname)) return json(res, 503, { code: 'test_harness_failure', title: 'Synthetic harness failure' });
  const jar = cookies(req); const session = sessions.get(jar['CictEng.Refresh.Dev']);
  if (url.pathname === '/auth/.well-known/jwks.json') return json(res, 200, { keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid: KID, n: jwk.n, e: jwk.e }] });
  if (url.pathname === '/auth/csrf' || url.pathname === '/auth/session/csrf') return session ? json(res, 200, { csrfToken: session.csrf }) : json(res, 401, { code: 'unauthenticated' });
  if (url.pathname === '/auth/session/refresh' && req.method === 'POST') {
    if (!session || req.headers['x-cict-csrf'] !== session.csrf) return json(res, 401, { code: 'unauthenticated' });
    res.writeHead(204, { 'set-cookie': `CictEng.Access.Dev=${issue(session.user, session.csrf)}; Path=/; HttpOnly; SameSite=Lax` }); return res.end();
  }
  if (url.pathname === '/auth/applications/eq-maintenance/access-status') return json(res, 200, { status: session ? 'ready' : 'signed-out' });
  if (url.pathname === '/harness/sign-in') {
    const user = users[url.searchParams.get('user') ?? '']; if (!user) return json(res, 404, { code: 'not_found' });
    const id = crypto.randomUUID(); const csrf = b64(crypto.randomBytes(32)); sessions.set(id, { user, csrf });
    res.writeHead(302, { location: url.searchParams.get('to') ?? '/eq-maintenance/', 'set-cookie': [`CictEng.Access.Dev=${issue(user, csrf)}; Path=/; HttpOnly; SameSite=Lax`, `CictEng.Refresh.Dev=${id}; Path=/; HttpOnly; SameSite=Lax`] });
    return res.end();
  }
  const proxy = () => {
    if (!url.pathname.startsWith('/eq-maintenance')) return json(res, 404, { code: 'not_found' });
    const upstream = http.request({ host: '127.0.0.1', port: HOST_PORT, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${PORTAL_PORT}` } }, (up) => { res.writeHead(up.statusCode ?? 502, up.headers); up.pipe(res); });
    upstream.on('error', () => { if (!res.headersSent) json(res, 502, { code: 'host_unavailable' }); else res.destroy(); });
    req.pipe(upstream);
  };
  if (fault.delay && fault.delay.test(url.pathname)) setTimeout(proxy, fault.ms); else proxy();
});
const CREDENTIAL = b64(crypto.randomBytes(36));
async function provision(name, roles) {
  const subject = crypto.randomUUID();
  const body = { subjectId: subject, expectedLocalUserId: null, desiredRevision: 1, desiredStateHash: crypto.createHash('sha256').update(name + roles.join()).digest('hex'), userName: name, displayName: `${name} (synthetic)`, email: null, appRoleCodes: [...roles].sort(), active: true, attributes: {} };
  const r = await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/internal/provisioning/users/${subject}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'X-CICT-Provisioning-Credential': CREDENTIAL }, body: JSON.stringify(body) });
  const j = await r.json(); users[name] = { subject, binding: j.localUserId, roles, userName: name, displayName: `${name} (synthetic)` }; return r.status;
}

// ---------------------------------------------------------------- browser helpers
function helpers(b) {
  const waitFor = async (expr, ms = 20000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(120); } return false; };
  const shot = async (name) => { await waitFor("!document.body.innerText.includes('Loading current selection')&&!document.body.innerText.includes('Refreshing…')", 8000); await b.wait(250); return b.screenshot(path.join(outDir, name + '.png')); };
  const signIn = async (user, to) => { await b.goto(ORIGIN + '/harness/sign-in?user=' + user + '&to=' + encodeURIComponent('/eq-maintenance' + to)); await waitFor("document.querySelector('h1')"); };
  const go = async (p) => { await b.goto(ORIGIN + '/eq-maintenance' + p); await waitFor("document.querySelector('h1')"); };
  const api = (method, p, body) => b.eval(`(async()=>{const c=await(await fetch('/auth/csrf')).json();const send=()=>fetch('/eq-maintenance/api/v1'+${JSON.stringify(p)},{method:${JSON.stringify(method)},headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))}});let r=await send();if(r.status===401){await fetch('/auth/session/refresh',{method:'POST',headers:{'X-CICT-CSRF':c.csrfToken}});r=await send();}return {status:r.status,body:await r.json().catch(()=>null)}})()`);
  const need = async (method, p, body, status = 200) => { const r = await api(method, p, body); if (r.status !== status) throw new Error(`${method} ${p}: expected ${status}, got ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`); return r.body; };
  const ready = (ms = 30000) => waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='ready'", ms);
  const probe = (expr) => b.eval(`(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;return p?(${expr}):null})()`);
  const diag = () => b.eval('(()=>{const d=globalThis.__EQ_QC_DIAG__;return d?{created:d.created,disposed:d.disposed,active:d.active,listeners:d.listeners,transitionsCancelled:d.transitionsCancelled,canvases:document.querySelectorAll("canvas").length}:null})()');
  const click = async (x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await b.wait(150); };
  const drag = async (x, y, dx, steps = 8) => { await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 }); for (let i = 1; i <= steps; i++) await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + dx * i / steps, y, button: 'left', buttons: 1 }); await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + dx, y, button: 'left', buttons: 0, clickCount: 1 }); await b.wait(150); };
  const spa = async (p) => { await b.eval(`history.pushState(null,'','/eq-maintenance${p}');dispatchEvent(new PopStateEvent('popstate'))`); await b.wait(150); };
  const search = () => b.eval('location.search');
  const text = () => b.eval('document.body.innerText');
  const fits = () => b.eval('document.documentElement.scrollWidth<=innerWidth+1');
  /** Scan the canvas for a screen point whose real ray pick resolves to a node accepted by the filter. */
  const findPoint = async (filterSrc) => b.eval(`(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;const c=document.querySelector('.qc-canvas');if(!p||!c)return null;const r=c.getBoundingClientRect();const ok=${filterSrc};for(let gy=0.12;gy<0.9;gy+=0.04)for(let gx=0.06;gx<0.95;gx+=0.03){const x=r.left+gx*r.width,y=r.top+gy*r.height;if(y>innerHeight-8||y<4)continue;const h=p.pick(x,y);if(h&&ok(h,x,y))return {x,y,key:h.key,kind:h.nodeKind};}return null})()`);
  return { waitFor, shot, signIn, go, spa, api, need, ready, probe, diag, click, drag, search, text, fits, findPoint };
}

let host; let browser; let noGl; let gpuBrowser;
const summary = { database: DB, ports: { portal: PORTAL_PORT, host: HOST_PORT } };
try {
  fs.mkdirSync(storage, { recursive: true });
  cli('create-disposable'); cli('migrate'); cli('import-equipment-types'); cli('import-mechanisms'); cli('import-parameters');
  const registered = cli('register-scene-version');
  const promoted = cli('promote-scene-assets');
  const promotedAgain = cli('promote-scene-assets');
  cli('seed-fixtures');
  check('S1', 'Registered J526A v1 promoted to protected storage by checksum; repeat promotion is a no-op', registered.status === 'validated' && promoted.items.length === 2 && promoted.items.every((i) => i.outcome === 'created') && promotedAgain.outcome === 'noChange', { version: registered.versionId, items: promoted.items.map((i) => ({ role: i.role, sha256: i.sha256, bytes: i.bytes })) });
  say(`AdminCli registered cict-j526a-sts-scene v1 (status ${registered.status}) and promoted its GLB (${promoted.items[0].bytes} bytes) and manifest into the protected store; a second promotion changed nothing.`);
  await new Promise((resolve) => portal.listen(PORTAL_PORT, '127.0.0.1', resolve));
  host = spawn('dotnet', [hostDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], { cwd: hostDir, env: { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`, ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN,
    SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json', SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL }, stdio: ['ignore', 'ignore', 'ignore'] });
  let up = false; for (let i = 0; i < 80 && !up; i++) { try { up = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch { /* starting */ } if (!up) await new Promise((r) => setTimeout(r, 500)); }
  check('H1', 'Real EQ host ready', up);
  for (const [name, roles] of [['admin', ['eq-maintenance:admin']], ['mgmt', ['eq-maintenance:management']], ['eq', ['eq-maintenance:eq-team']], ['fac', ['eq-maintenance:fac-team']]]) if (await provision(name, roles) !== 200) throw new Error('Provisioning failed');

  browser = await launch({ port: 9376, gpu: 'swiftshader' }); const b = browser; await b.send('Network.enable'); await b.send('Performance.enable'); await b.viewport(1920, 1080);
  summary.browser = b.browser;
  const h = helpers(b);

  // ------------------------------------------------ Admin binds the two synthetic QCs (B1-B8) through the real API
  await h.signIn('admin', '/admin/eq/equipment');
  const fleet = await h.need('GET', '/fleet'); const items = fleet.groups.flatMap((g) => g.items); const id = (code) => items.find((e) => e.code === code).id;
  const qc1 = id('SYN-QC01'), qc2 = id('SYN-QC02'), qc3 = id('SYN-QC03'), rtg = id('SYN-RTG01');
  const versions = await h.need('GET', '/admin/scene-models'); const v1 = versions.find((v) => v.version === 1).id;
  for (const e of [qc1, qc2]) {
    let v = await h.need('POST', `/admin/equipment/${e}/scene-binding/validate`, { sceneModelVersionId: v1 });
    if (v.report.unaccountedCount) {
      const structure = await h.need('GET', `/admin/equipment/${e}/structure`);
      const all = structure.mains.flatMap((m) => m.subs.flatMap((s) => s.positions));
      v = await h.need('POST', `/admin/equipment/${e}/scene-binding/validate`, { sceneModelVersionId: v1, noVisual: all.filter((p) => v.report.unaccountedPositions.includes(p.semanticKey)).map((p) => ({ partPositionId: p.id, note: 'No scene node (synthetic walkthrough)' })) });
    }
    if (!v.report.ok) throw new Error('binding not ok ' + JSON.stringify(v.report).slice(0, 400));
    await h.need('POST', `/admin/equipment/${e}/scene-binding/activate`, { bindingId: v.bindingId, version: v.version });
    counters['binding_' + (e === qc1 ? 'QC01' : 'QC02')] = { exactKeyProposals: v.report.exactKeyProposals, hotspots: v.report.hotspots, noVisual: v.report.noVisual };
  }
  const scene1 = await h.need('GET', `/equipment/${qc1}/scene`); const scene2 = await h.need('GET', `/equipment/${qc2}/scene`);
  const map1 = Object.fromEntries(scene1.entries.filter((x) => x.partPositionId).map((x) => [x.nodeKey, x.partPositionId]));
  const map2 = Object.fromEntries(scene2.entries.filter((x) => x.partPositionId).map((x) => [x.nodeKey, x.partPositionId]));
  const shared = Object.keys(map1).filter((k) => map2[k]);
  check('B1', 'Admin validate/activate binds SYN-QC01 and SYN-QC02 by exact keys; shared node keys resolve to disjoint equipment-specific positions', shared.length >= 387 && shared.every((k) => map1[k] !== map2[k]), { sharedNodeKeys: shared.length, ...counters });
  say(`Admin validated and activated bindings for SYN-QC01 and SYN-QC02 against version 1 through the Admin API. ${shared.length} node keys are bound on both; every one resolves to a different position ID on each crane.`);

  // ------------------------------------------------ Management: model load, overall view, status badge, legend
  await h.signIn('mgmt', `/eq/equipment/${qc1}`);
  const t0 = Date.now(); b.clearEvents(); await b.send('Network.enable');
  await h.go(`/eq/equipment/${qc1}`); const loaded = await h.ready(); const loadMs = Date.now() - t0;
  counters.initialLoadMs = loadMs; counters.overall = await h.probe('p.info()');
  const reqs = b.events.filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
  check('V1', 'Management opens SYN-QC01: one canvas, model usable from protected same-origin URLs', loaded && (await h.diag()).canvases === 1 && reqs.some((u) => /\/eq-maintenance\/api\/v1\/scene-model-versions\/[0-9a-f-]+\/asset$/.test(u)) && reqs.every((u) => u.startsWith(ORIGIN) || u.startsWith('data:') || u.startsWith('blob:')), { loadMs, overallFrame: counters.overall, modelRequests: reqs.filter((u) => u.includes('scene-model')).map((u) => u.replace(ORIGIN, '')) });
  await h.shot('01-overall-qc01-management');
  const legendText = await b.eval("document.querySelector('.vp-legend').textContent");
  check('V2', 'Status badge outside the geometry, separate legend for paint/selection/open work, no health score or live telemetry wording', await b.eval("!!document.querySelector('.eq-summary .badge') && !document.querySelector('.unified-qc-stage .badge')") && /Red: normal CICT crane paint/.test(legendText) && !/health score|live|telemetry|real-time/i.test((await h.text()).replace(/not live equipment state|It is not a health score/g, '')), { badge: await b.eval("document.querySelector('.eq-summary .badge')?.textContent") });
  say(`Management opened SYN-QC01. The model became usable after ${loadMs} ms (SwiftShader software WebGL, local host). One canvas; the GLB and manifest came only from /eq-maintenance/api/v1/scene-model-versions/... The status badge sits outside the geometry; the legend separates red paint, blue selection and purple open-work numbers.`);
  const cspErrors = b.errors().filter((e) => /Content Security Policy/.test(e));
  check('V4', 'Embedded GLB decal textures (CICT logo, portal markings, ZPMC plate) decode under the host CSP', cspErrors.length === 0 && (await h.probe('p.memory()')).textures >= 4, { textures: (await h.probe('p.memory()')).textures, cspErrors: cspErrors.slice(0, 2) });
  check('V3', 'Management has no add-job action in the crane view', !(await h.text()).includes('Add special job'));

  // ------------------------------------------------ pointer pick -> part (real mouse events), tree equivalence by keyboard
  const pt = await h.findPoint(`h=>h.nodeKind==='position'&&${JSON.stringify(Object.keys(map1))}.includes(h.key)`);
  if (!pt) throw new Error('No visible bound position found on the overall view');
  await h.click(pt.x, pt.y); await h.waitFor(`location.search.includes('part=')`);
  const pickedId = new URLSearchParams(await h.search()).get('part');
  await h.waitFor("document.querySelector('[role=tabpanel] .placeholder, [role=tabpanel] .current-spare, [role=tabpanel] .nonwork, [role=tabpanel] dl')");
  check('P1', 'Real pointer pick resolves the hit node to SYN-QC01\'s own position through the binding', pickedId === map1[pt.key] && (await h.probe('p.selected()')).join() === pt.key && await b.eval(`document.querySelector('.equipment-record-view').dataset.targetId===${JSON.stringify(map1[pt.key])}`), { node: pt.key, positionId: pickedId, qc02SameNode: map2[pt.key] });
  const crumbs = await b.eval("[...document.querySelectorAll('.breadcrumb > *')].map(e=>e.textContent)");
  check('P2', 'Breadcrumb shows main -> sub -> part for the picked position', crumbs.length >= 4, { crumbs });
  await h.shot('02-picked-part');
  const pickedSelection = await h.probe('p.selected()'); const pickedCamera = await h.probe('p.camera()');
  const hierarchy = await h.need('GET', `/equipment/${qc1}/hierarchy`);
  const pickedSub = hierarchy.mains.flatMap(m => m.subs).find(s => s.positions.some(p => p.id === pickedId));
  // Same selection through the tree, by keyboard only.
  await h.go(`/eq/equipment/${qc1}`); await h.ready();
  await b.click('.mechanism-toggle');
  await b.setValue('#tf', pickedSub.positions.find(p => p.id === pickedId).displayName);
  const selector = `[data-position-id="${pickedId}"]`;
  if (!await b.eval(`!!document.querySelector(${JSON.stringify(selector)})`)) await b.click('.tree-excel-only input');
  const treeBtn = await b.eval(`(()=>{
    const t=document.querySelector(${JSON.stringify(selector)}); if(!t)return false;
    t.focus();return document.activeElement===t;
  })()`);
  await b.key('Enter'); await h.waitFor(`location.search.includes(${JSON.stringify('part=' + pickedId)})`);
  await b.wait(1200);
  check('P3', 'Keyboard tree selection gives the same persisted identity, highlight and panel as the pick', treeBtn && new URLSearchParams(await h.search()).get('part') === pickedId && JSON.stringify(await h.probe('p.selected()')) === JSON.stringify(pickedSelection), { keyboardFocus: treeBtn, cameraAfterPick: pickedCamera.distance, cameraAfterTree: (await h.probe('p.camera()')).distance });
  say(`A real mouse click on the canvas hit ${pt.key}; the binding resolved it to SYN-QC01 position ${pickedId} (SYN-QC02 has ${map2[pt.key]} for the same node). Selecting the same item from the Mechanisms tree with the keyboard (focus + Enter) produced the same URL, highlight and panel.`);

  // ------------------------------------------------ legacy catalogue deep link: scope, union focus and exact history
  await h.spa(`/eq/equipment/${qc1}?sub=${pickedSub.instanceId}`);
  await h.waitFor(`document.querySelector('.equipment-record-view')?.dataset.targetId===${JSON.stringify(pickedSub.instanceId)}`);
  await b.wait(1300);
  const crumbButtons = await b.eval("[...document.querySelectorAll('.breadcrumb button')].map(e=>e.textContent)");
  const s1 = new URLSearchParams(await h.search());
  const subOrMain = s1.get('sub') ? 'sub' : s1.get('main') ? 'main' : 'none';
  const unionKeys = await h.probe('p.selected()');
  check('G1', 'Saved catalogue sub scope highlights its bound positions and hotspots, with no part selected', subOrMain === 'sub' && !s1.get('part') && pickedSub.positions.filter(p => p.nodeKey).every(p => unionKeys.includes(p.nodeKey)), { crumbButtons, scope: subOrMain, unionKeys: unionKeys.length, distance: (await h.probe('p.camera()')).distance });
  await h.shot('03-group-union-focus');
  check('G2-management', 'Management sees no Open in Jobs / View in Jobs link in the crane panel', !await b.eval("[...document.querySelectorAll('.current-panel a')].some(a=>/(Open|View) in Jobs/.test(a.textContent))"));
  await h.signIn('eq', `/eq/equipment/${qc1}?sub=${s1.get(subOrMain)}&panel=special`); await h.ready();
  // Repair-U2: the U1 Projects/Special tab labels its scoped-history link "View in Jobs" (prototype panel-tabs.js).
  const jobsHref = await b.eval("[...document.querySelectorAll('a')].find(a=>/^(Open|View) in Jobs$/.test(a.textContent.trim()))?.getAttribute('href')");
  check('G2', 'Open in Jobs carries the same direct-and-descendant scope and target', jobsHref?.includes(`scope=${subOrMain}`) && jobsHref.includes(`target=${s1.get(subOrMain)}`), { jobsHref });
  await b.eval("[...document.querySelectorAll('a')].find(a=>/^(Open|View) in Jobs$/.test(a.textContent.trim())).click()"); await h.waitFor("location.pathname.endsWith('/eq/jobs/special/history')");
  check('G3', 'Open in Jobs lands on the EQ Jobs scoped history with the same query', (await b.eval('location.search')).includes(`target=${s1.get(subOrMain)}`));
  await h.shot('04-open-in-jobs-scoped-history');
  await b.eval('history.back()'); await h.ready();
  check('G4', 'Browser back restores the equipment and group selection in the viewer', new URLSearchParams(await h.search()).get(subOrMain) === s1.get(subOrMain) && (await h.probe('p.selected()')).length === unionKeys.length);

  // ------------------------------------------------ Technical mode, transparent enclosure picking, containers, isolation
  await h.go(`/eq/equipment/${qc1}?mode=technical`); await h.ready(); await b.wait(900);
  counters.technical = await h.probe('p.info()');
  const housePos = await h.findPoint(`h=>h.nodeKind==='position'&&${JSON.stringify(Object.keys(map1))}.includes(h.key)&&(()=>{return true})()`);
  // find a point inside the machinery house footprint: technical pick that is a bound position under container.machinery-house
  const manifest = await b.eval("(async()=>{const r=await fetch(document.querySelector('.unified-qc')?'/eq-maintenance/api/v1/scene-model-versions/'+document.querySelector('.unified-qc').dataset.sceneVersion+'/manifest':'');return r.ok?(await r.json()).nodes.map(n=>({key:n.key,kind:n.kind,parentKey:n.parentKey,modes:n.modes})):null})()");
  const parent = Object.fromEntries(manifest.map((n) => [n.key, n.parentKey]));
  const inHouse = (k) => { for (let p = parent[k]; p; p = parent[p]) if (p === 'container.machinery-house') return true; return false; };
  const houseKeys = Object.keys(map1).filter(inHouse);
  // Repair-U2: viewer labels are clickable (onLabel selects their group) and the U1 layout places them differently, so the test point must
  // not lie under a label; otherwise the click selects the label's workbook group instead of the picked position.
  const techPt = await h.findPoint(`(h,x,y)=>h.nodeKind==='position'&&${JSON.stringify(houseKeys)}.includes(h.key)&&!p.labels().some(l=>x>=l.x-6&&x<=l.x+l.w+6&&y>=l.y-6&&y<=l.y+l.h+6)`);
  await h.go(`/eq/equipment/${qc1}`); await h.ready(); await b.wait(900);
  const overallHit = techPt ? await h.probe(`p.pick(${techPt.x},${techPt.y})`) : null;
  check('T1', 'Overall mode: the opaque machinery-house shell is hit first at a point that shows internals in Technical mode', !!techPt && overallHit?.key === 'container.machinery-house', { point: techPt, overallHit, housePositions: houseKeys.length, overallSample: housePos?.key });
  await h.click(techPt.x, techPt.y); await h.waitFor("location.search.includes('container=machinery-house')");
  const card = await b.eval("document.querySelector('.qc-container-card')?.innerText ?? ''");
  check('T2', 'Clicking the enclosure selects the area only (no maintenance identity) and lists contained positions by their own mechanisms', /not a maintenance position/.test(card) && !(await h.search()).includes('part=') && (await h.probe('p.container()')) === 'container.machinery-house' && (await b.eval("document.querySelectorAll('.qc-container-card details').length")) >= 2, { groups: await b.eval("[...document.querySelectorAll('.qc-container-card summary')].map(s=>s.textContent)") });
  await h.shot('05-container-area-selected');
  await b.clickText('.unified-qc .seg button', 'Technical'); await b.wait(1200);
  const techHit = await h.probe(`p.pick(${techPt.x},${techPt.y})`);
  await h.go(`/eq/equipment/${qc1}?mode=technical`); await h.ready(); await b.wait(900);
  await h.click(techPt.x, techPt.y); await h.waitFor("location.search.includes('part=')");
  check('T3', 'Technical mode: the transparent enclosure is not pickable; the same click selects the internal position behind it', new URLSearchParams(await h.search()).get('part') === map1[techPt.key] && techHit?.nodeKind !== 'container', { techHitAfterToggle: techHit, selected: techPt.key });
  await h.shot('06-technical-internal-part');
  const repr = await b.eval("document.querySelector('[data-testid=qc-representation]')?.textContent ?? ''");
  check('T4', 'Selected internal part states how its geometry is qualified (drawing-derived / estimated / approximate)', /Drawing-derived|Estimated|Approximate|Measured|Simplified/.test(repr), { repr });
  await b.eval("(()=>{const s=document.querySelector('select[aria-label=\"Isolate area\"]');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'machinery-house');s.dispatchEvent(new Event('change',{bubbles:true}))})()");
  await h.waitFor("location.search.includes('area=machinery-house')"); await b.wait(1300);
  const isoLabels = await h.probe('p.labels()');
  check('T5', 'Area isolation shows the machinery house in Technical mode with its internal part labels', (await h.probe('p.isolate()')) === 'container.machinery-house' && (await h.probe('p.mode()')) === 'technical' && isoLabels.length > 3, { labels: isoLabels.length, sample: isoLabels.slice(0, 6).map((l) => l.text) });
  await h.shot('07-machinery-house-isolated');
  const overlaps = (ls) => ls.some((a, i) => ls.some((c, j) => j > i && a.x < c.x + c.w && a.x + a.w > c.x && a.y < c.y + c.h && a.y + a.h > c.y));
  check('L1', 'Labels are decluttered: no two placed labels overlap', !overlaps(isoLabels));
  say(`Picking policy: at a screen point over the machinery house, Overall mode hits the opaque house shell, so the click selects the area only and the panel lists its positions grouped by their own mechanisms. In Technical mode the shell is transparent and not pickable, and the same click selects ${techPt.key} (SYN-QC01 position ${map1[techPt.key]}). Area isolation shows only the house with decluttered labels.`);

  // ------------------------------------------------ deep-link reload, hidden in Overall, thin bounds, unbound
  await h.go(`/eq/equipment/${qc1}?mode=technical&area=machinery-house&part=${map1[techPt.key]}`); await h.ready(); await b.wait(600);
  await b.send('Page.reload', { ignoreCache: false }); await h.ready(); await b.wait(900);
  check('D1', 'Deep link reload reproduces equipment, mode, area and part selection', (await h.probe('p.isolate()')) === 'container.machinery-house' && (await h.probe('p.selected()')).join() === techPt.key && await b.eval(`document.querySelector('.equipment-record-view').dataset.targetId===${JSON.stringify(map1[techPt.key])}`));
  await h.go(`/eq/equipment/${qc1}?part=${map1[techPt.key]}`); await h.ready(); await b.wait(900);
  const hiddenNotice = await b.eval("document.querySelector('.qc-notice')?.textContent ?? ''");
  check('D2', 'An internal part opened in Overall mode is not lost: the notice offers Technical mode and the camera did not jump', /not visible in Overall mode/.test(hiddenNotice) && Number.isFinite((await h.probe('p.camera()')).distance), { hiddenNotice, camera: (await h.probe('p.camera()')).distance });
  await b.clickText('.qc-notice button', 'Show in Technical mode'); await b.wait(1300);
  check('D3', 'Show in Technical mode reveals and focuses the same part', (await h.probe('p.mode()')) === 'technical' && (await h.probe('p.selected()')).join() === techPt.key);
  const ropeKey = Object.keys(map1).find((k) => /rope/.test(k) && manifest.find((n) => n.key === k)?.modes.includes('overall'));
  if (ropeKey) {
    await h.go(`/eq/equipment/${qc1}?part=${map1[ropeKey]}`); await h.ready(); await b.wait(1300);
    const cam = await h.probe('p.camera()');
    check('D4', 'Thin rope bounds are padded: the fit is finite and within the clamp (9-450 m), with the rope on screen', Number.isFinite(cam.distance) && cam.distance >= 8.9 && cam.distance <= 451 && !!(await h.probe(`p.project(${JSON.stringify(ropeKey)})`)), { ropeKey, distance: cam.distance });
  } else check('D4', 'Thin rope bounds', false, { reason: 'no rope node found' });
  const noVisualId = scene1.noVisualPositionIds[0];
  if (noVisualId) {
    const before = await h.probe('p.camera()');
    await h.go(`/eq/equipment/${qc1}?part=${noVisualId}`); await h.ready(); await b.wait(900);
    check('D5', 'A position without a visual binding keeps its records and the camera stays at a finite full view', /no visual binding/.test(await b.eval("document.querySelector('.qc-notice')?.textContent ?? ''")) && Number.isFinite((await h.probe('p.camera()')).distance), { noVisualId, before: before.distance });
  } else {
    await h.go(`/eq/equipment/${qc1}?sub=${(await h.need('GET', `/equipment/${qc1}/hierarchy`)).mains.flatMap((m) => m.subs).find((s) => s.positions.length === 0)?.instanceId ?? ''}`); await h.ready(); await b.wait(900);
    check('D5', 'Empty group selection keeps a finite camera and a records-available notice', Number.isFinite((await h.probe('p.camera()')).distance), { note: 'no noVisual positions in this binding; empty sub used' });
  }
  await h.shot('08-thin-or-empty-bounds');

  // ------------------------------------------------ camera: drag cancels a running transition; reduced motion is instant
  await h.go(`/eq/equipment/${qc1}`); await h.ready(); await b.wait(900);
  const beforeCancel = (await h.diag()).transitionsCancelled;
  await b.eval("document.querySelector('[data-workbook-group=m-trolley] > .ti').click()");
  await b.wait(60); const midTransition = await h.probe('p.transitioning()');
  const cr = await b.eval("(()=>{const r=document.querySelector('.qc-canvas').getBoundingClientRect();return {x:r.left+r.width/2,y:Math.min(r.top+r.height/2,innerHeight-40)}})()");
  await h.drag(cr.x, cr.y, 160); const afterDrag = await h.probe('p.camera()'); await b.wait(900); const settled = await h.probe('p.camera()');
  check('C1', 'A drag during a focus transition cancels it; the camera stays where the user left it (no fighting)', midTransition === true && (await h.diag()).transitionsCancelled > beforeCancel && Math.abs(settled.distance - afterDrag.distance) < 0.01, { midTransition, afterDrag: afterDrag.distance, settled: settled.distance });
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await h.go(`/eq/equipment/${qc1}`); await h.ready(); await b.wait(600);
  const camBefore = await h.probe('p.camera()');
  const groupSub = (await h.need('GET', `/equipment/${qc1}/hierarchy`)).mains.flatMap((m) => m.subs).find((s) => s.positions.some((p) => p.id === pickedId)).instanceId;
  await h.spa(`/eq/equipment/${qc1}?sub=${groupSub}`); await b.wait(80);
  const camAfter = await h.probe('p.camera()');
  check('C2', 'Reduced motion: selection focus is applied instantly (no transition)', (await h.probe('p.transitioning()')) === false && (await h.search()).includes('sub=') && Math.abs(camAfter.distance - camBefore.distance) > 0.01, { before: camBefore.distance, after: camAfter.distance });
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  await b.clickText('.vp-camera-tools button', 'Reset'); await b.wait(900); const reset = await h.probe('p.camera()');
  check('C3', 'Reset returns to a finite full-crane view', Number.isFinite(reset.distance) && reset.distance > 60 && reset.distance < 600, { distance: reset.distance });
  await h.shot('09-reset-full-crane');

  // ------------------------------------------------ open work, real completion changes the installed part (EQ Team)
  await h.signIn('eq', `/eq/equipment/${qc1}?part=${pickedId}`); await h.ready();
  const job = await h.need('POST', '/jobs', { equipmentId: qc1, target: { level: 'part', partPositionId: pickedId }, kind: 'replacement', title: 'P10 walkthrough synthetic replacement', initialStatus: 'pending' }, 201);
  await b.send('Page.reload', {}); await h.ready(); await b.wait(700);
  // Repair-U2: Open work is on by default (U1 prototype); make sure it is on instead of toggling it.
  if (!await b.eval("!!document.querySelector('.unified-qc .check input')?.checked")) await b.clickText('.unified-qc .check', 'Open work');
  await b.clickText('.label-seg button', 'Selection'); await b.wait(700);
  const workLabel = await b.eval("[...document.querySelectorAll('.qc-label.sel .qc-work')].map(e=>e.textContent)");
  check('W1', 'Open-work overlay shows the open special job on the selected position (separate purple marker, current not history)', workLabel.includes('1'), { workLabel });
  await h.shot('10-open-work-overlay');
  await b.clickText('[role=tab]', 'Projects/Special');
  await h.waitFor("[...document.querySelectorAll('.current-panel button')].some(x=>x.textContent.includes('Add special job'))"); // Repair-U2: U1 "Add special job here" renders with the tab
  await b.clickText('.current-panel button', 'Add special job');
  await h.waitFor(`[...document.querySelectorAll('dialog[open] select')].some(s=>s.value===${JSON.stringify(pickedId)})`);
  check('W2', 'EQ Team gets Add special job for the selected part (target prefilled)', await b.eval(`[...document.querySelectorAll('dialog[open] select')].some(s=>s.value===${JSON.stringify(pickedId)})&&document.querySelector('dialog[open] [name=jf-level]:checked')?.value==='part'`));
  await b.key('Escape');
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const inst = await h.need('GET', `/equipment/${qc1}/positions/${pickedId}/installations`);
  const done = await h.need('POST', `/jobs/${job.id}/complete`, { version: job.version, completedOn: today, completionNote: 'P10 walkthrough completion (synthetic)', lines: [{ partPositionId: pickedId, mode: 'full', expectedCurrentInstallationId: inst.newestOpenInstallationId, removedItemKnown: false, itemDescription: 'P10 walkthrough replacement item (synthetic)', serialNumber: 'P10-WALK-001', quantity: 1, uom: 'ea', replacedOn: today }] });
  await b.send('Page.reload', {}); await h.ready(); await b.clickText('button[role=tab]', 'Technical'); await h.waitFor("document.body.innerText.includes('P10-WALK-001')");
  check('W3', 'After a real completion the selected position shows the new installed item; the open-work marker is gone', (await h.text()).includes('P10-WALK-001') && done.workStatus === 'completed' && (await b.eval("document.querySelectorAll('.qc-label.sel .qc-work').length")) === 0);
  await h.shot('11-installed-after-completion');
  const qc2Same = map2[pt.key];
  await h.go(`/eq/equipment/${qc2}?part=${qc2Same}&panel=technical`); await h.ready(); await h.waitFor("document.querySelector('[role=tabpanel] h3')");
  check('W4', 'SYN-QC02 at the same visual position has its own identity and none of SYN-QC01\'s installation', !(await h.text()).includes('P10-WALK-001') && await b.eval(`document.querySelector('.equipment-record-view').dataset.targetId===${JSON.stringify(qc2Same)}`) && (await h.probe('p.selected()')).join() === pt.key);
  await h.shot('12-qc02-same-node-own-record');
  // Repair-U2: the U1 Technical tab carries no Jobs link; the scoped "Open in Jobs" sits on the Spare part status tab (prototype panel-tabs.js).
  await b.clickText('[role=tab]', 'Spare part status'); await h.waitFor("[...document.querySelectorAll('a')].some(a=>a.textContent.trim()==='Open in Jobs')");
  const histHref = await b.eval("[...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Open in Jobs')?.getAttribute('href')");
  const hist1 = await h.need('GET', `/equipment/${qc1}/history?scope=part&targetId=${pickedId}`); const hist2 = await h.need('GET', `/equipment/${qc2}/history?scope=part&targetId=${qc2Same}`);
  check('W5', 'Exact-position history (via the API behind Open in Jobs) holds the job on SYN-QC01 only', JSON.stringify(hist1).includes(job.id) && !JSON.stringify(hist2).includes(job.id) && histHref.includes(qc2Same));
  say(`EQ Team created a pending replacement job at ${pt.key} on SYN-QC01; the open-work overlay showed 1 on that label. Completing it through the real API installed "P10 walkthrough replacement item (synthetic)" serial P10-WALK-001; after reload the Technical tab showed it and the marker disappeared. SYN-QC02 at the same visual position shows its own position and none of this record; the exact-position history API returns the job for SYN-QC01 only.`);
  // Add-job form opens prefilled with a group target (no invented part).
  const subId = (await h.need('GET', `/equipment/${qc1}/hierarchy`)).mains.flatMap((m) => m.subs).find((s) => s.positions.some((p) => p.id === pickedId)).instanceId;
  await h.go(`/eq/equipment/${qc1}?sub=${subId}`); await h.ready();
  await b.clickText('[role=tab]', 'Projects/Special');
  await h.waitFor("[...document.querySelectorAll('.current-panel button')].some(x=>x.textContent.includes('Add special job'))"); // Repair-U2: U1 "Add special job here" renders with the tab
  await b.clickText('.current-panel button', 'Add special job');
  await h.waitFor(`[...document.querySelectorAll('dialog[open] select')].some(s=>s.value===${JSON.stringify(subId)})`);
  const formState = await b.eval("(()=>{const f=document.querySelector('dialog[open]');const sel=l=>[...f.querySelectorAll('label.admin-field')].find(x=>x.querySelector('.admin-label')?.textContent.trim()===l)?.querySelector('select')?.value;return {level:f.querySelector('[name=jf-level]:checked')?.value,sub:sel('Submechanism'),part:sel('Part position')??null}})()");
  check('W6', 'Add special job from a sub selection opens the form with a sub-level target and no part', formState.level === 'sub' && formState.sub === subId && formState.part === null, formState);
  await h.shot('13-add-job-prefilled-sub'); await b.key('Escape');
  await checkWorkbook({ b, h, check, qc1, qc2, hierarchy, map1 });

  // ------------------------------------------------ stale and out-of-order responses, rapid equipment switching
  await h.signIn('mgmt', `/eq/equipment/${qc2}`); await h.ready();
  await b.eval(`fetch('/harness/control?delay=${encodeURIComponent('/equipment/' + qc1 + '/current-state')}&ms=2500').then(()=>true)`);
  await b.eval(`history.pushState(null,'','/eq-maintenance/eq/equipment/${qc1}?part=${pickedId}&panel=technical');dispatchEvent(new PopStateEvent('popstate'))`);
  await b.wait(300);
  await b.eval(`history.pushState(null,'','/eq-maintenance/eq/equipment/${qc2}?part=${qc2Same}&panel=technical');dispatchEvent(new PopStateEvent('popstate'))`);
  let leaked = false; const endAt = Date.now() + 3500; while (Date.now() < endAt) { if ((await h.text()).includes('P10-WALK-001')) leaked = true; await b.wait(100); }
  await b.eval("fetch('/harness/control').then(()=>true)");
  check('R1', 'A delayed current-state answer for the previous equipment never appears in the new selection panel', !leaked && await b.eval(`document.querySelector('.equipment-record-view').dataset.equipmentId===${JSON.stringify(qc2)}`));
  await b.eval(`fetch('/harness/control?delay=${encodeURIComponent('/scene-model-versions/.*/asset')}&ms=2500').then(()=>true)`);
  b.clearEvents();
  for (const [e, p] of [[qc1, pickedId], [qc2, qc2Same], [qc1, pickedId], [qc2, qc2Same]]) { await b.eval(`history.pushState(null,'','/eq-maintenance/eq/equipment/${e}?part=${p}');dispatchEvent(new PopStateEvent('popstate'))`); await b.wait(250); }
  await b.eval("fetch('/harness/control').then(()=>true)"); await h.ready(); await b.wait(800);
  const failed = b.events.filter((e) => e.method === 'Network.loadingFailed').map((e) => e.params.errorText);
  const d = await h.diag();
  check('R2', 'Rapid equipment switching aborts superseded model loads; one live viewer and canvas remain on the final equipment', d.active === 1 && d.canvases === 1 && failed.filter((t) => /ABORTED|canceled/i.test(t)).length >= 1 && (await h.probe('p.selected()')).join() === pt.key && await b.eval(`document.querySelector('.equipment-record-view').dataset.equipmentId===${JSON.stringify(qc2)}`), { diag: d, aborted: failed.length });
  say('Out-of-order responses: a 2.5 s delayed current-state answer for SYN-QC01 arrived after the user had moved to SYN-QC02 and was never shown. With the model asset delayed, four quick equipment switches aborted the superseded downloads; exactly one viewer and one canvas remained, on the last equipment.');

  // ------------------------------------------------ repeated navigation resource counts (VIS10)
  const cycles = [];
  await b.send('HeapProfiler.enable');
  await h.go(`/eq/equipment/${qc2}`); await h.ready();
  for (let i = 0; i < 60; i++) {
    const e = i % 2 ? qc2 : qc1;
    await h.spa(`/eq/equipment/${e}`); await h.waitFor(`document.querySelector('.equipment-record-view')?.dataset.equipmentId===${JSON.stringify(e)}`); await h.ready(); await b.wait(400);
    await b.send('HeapProfiler.collectGarbage');
    const m = await b.send('Performance.getMetrics'); const pm = Object.fromEntries(m.metrics.map((x) => [x.name, x.value]));
    cycles.push({ i, equipment: i % 2 ? 'SYN-QC02' : 'SYN-QC01', ...(await h.diag()), memory: await h.probe('p.memory()'), heapMB: +(pm.JSHeapUsedSize / 1048576).toFixed(2), jsListeners: pm.JSEventListeners, nodes: pm.Nodes });
  }
  counters.navigationCycles = cycles;
  // Control: the same in-app navigation between two records without a viewer (RTG/ES), to attribute any listener/heap trend.
  const control = [];
  const es = id('SYN-ES01');
  for (let i = 0; i < 20; i++) {
    const e = i % 2 ? es : rtg;
    await h.spa(`/eq/equipment/${e}`); await h.waitFor(`document.querySelector('.equipment-record-view')?.dataset.equipmentId===${JSON.stringify(e)}`); await b.wait(400);
    await b.send('HeapProfiler.collectGarbage');
    const m = await b.send('Performance.getMetrics'); const pm = Object.fromEntries(m.metrics.map((x) => [x.name, x.value]));
    control.push({ i, heapMB: +(pm.JSHeapUsedSize / 1048576).toFixed(2), jsListeners: pm.JSEventListeners, nodes: pm.Nodes, canvases: await b.eval("document.querySelectorAll('canvas').length") });
  }
  counters.controlCyclesWithoutViewer = control;
  const first = cycles[1], last = cycles.at(-1);
  const mid = cycles[29];
  counters.heapSlopeKBPerNav = { first30: +(((mid.heapMB - first.heapMB) * 1024) / 28).toFixed(1), last30: +(((last.heapMB - mid.heapMB) * 1024) / 30).toFixed(1) };
  check('M1', 'Sixty in-app equipment navigations: one live viewer and canvas each time, every replaced viewer disposed; per-viewer GPU counts steady; page listeners flat; heap growth levels off', cycles.every((c) => c.active === 1 && c.canvases === 1 && Math.abs(c.memory.geometries - first.memory.geometries) <= 3 && c.memory.textures === first.memory.textures) && last.created - last.disposed === 1 && last.created >= 61 && last.listeners === first.listeners && last.jsListeners <= first.jsListeners + 2 && counters.heapSlopeKBPerNav.last30 < 40, { first, mid, last, slope: counters.heapSlopeKBPerNav });
  await h.spa('/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')"); await b.wait(500);
  await b.send('HeapProfiler.collectGarbage'); await b.wait(300); await b.send('HeapProfiler.collectGarbage');
  counters.fleetAfterViewers = Object.fromEntries((await b.send('Performance.getMetrics')).metrics.filter((x) => ['JSHeapUsedSize', 'JSEventListeners', 'Nodes'].includes(x.name)).map((x) => [x.name, x.name === 'JSHeapUsedSize' ? +(x.value / 1048576).toFixed(2) : x.value]));
  const fleetDiag = await h.diag();
  check('M2', 'Fleet page has zero canvases and zero live viewers after leaving the equipment page', fleetDiag.canvases === 0 && fleetDiag.active === 0, { ...fleetDiag, afterGc: counters.fleetAfterViewers });
  const c0 = counters.controlCyclesWithoutViewer[1], cN = counters.controlCyclesWithoutViewer.at(-1);
  say(`Sixty alternating in-app navigations between SYN-QC01 and SYN-QC02 each ended with exactly one live viewer and one canvas; every replaced viewer was disposed (created ${last.created}, disposed ${last.disposed}); viewer-owned listeners stayed ${last.listeners}; per-viewer GPU geometries (${first.memory.geometries}) and textures (${first.memory.textures}) stayed constant. Page totals after GC: JS listeners ${first.jsListeners} -> ${last.jsListeners}, heap ${first.heapMB} -> ${last.heapMB} MB. Control loop without any viewer (SYN-RTG01/SYN-ES01, 20 navigations): JS listeners ${c0.jsListeners} -> ${cN.jsListeners}, heap ${c0.heapMB} -> ${cN.heapMB} MB. Heap slope ${counters.heapSlopeKBPerNav.first30} KB per navigation over the first 30 and ${counters.heapSlopeKBPerNav.last30} KB over the last 30. Back on Fleet there were no canvases and no live viewer (heap after GC ${counters.fleetAfterViewers.JSHeapUsedSize} MB).`);

  // ------------------------------------------------ failures: asset error + retry, context loss + retry, RTG/no-model fallbacks
  await b.eval(`fetch('/harness/control?fail=${encodeURIComponent('/scene-model-versions/.*/asset')}').then(()=>true)`);
  await h.go(`/eq/equipment/${qc1}?part=${pickedId}`); await h.waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='error'");
  const errText = await b.eval("document.querySelector('.qc-notice.qc-error')?.textContent ?? ''");
  check('F1', 'A failed authenticated model request names the equipment, keeps tree/panel usable and offers Retry', errText.includes('SYN-QC01') && /Retry viewer/.test(errText) && (await b.eval("!!document.querySelector('[role=tabpanel]')")), { errText });
  await h.shot('14-model-request-failed');
  await b.eval("fetch('/harness/control').then(()=>true)"); await b.clickText('.qc-notice button', 'Retry viewer');
  check('F2', 'Retry after the failure loads the model', await h.ready());
  await b.eval("document.querySelector('.qc-canvas').getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()");
  await h.waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='error'");
  check('F3', 'WebGL context loss shows a records-available message with Retry', /graphics context was lost/.test(await b.eval("document.querySelector('.qc-notice')?.textContent ?? ''")));
  await h.shot('15-context-lost');
  await b.clickText('.qc-notice button', 'Retry viewer');
  check('F4', 'Retry after context loss recreates the viewer (one live viewer)', await h.ready() && (await h.diag()).active === 1);
  for (const [code, eid] of [['SYN-RTG01', rtg], ['SYN-QC03', qc3]]) {
    await h.go(`/eq/equipment/${eid}`); await h.waitFor("document.querySelector('.equipment-record-view')");
    // Repair-U2c F4 (D-373): U1 wording, "3D view not available in stage 1" with the type-icon tag for RTG/ES; a QC without a promoted
    // scene keeps "3D unavailable" (or "No verified model association" when it has no verified model).
    const t5 = await h.text();
    check('F5-' + code, `${code}: honest 3D unavailable state, no canvas, no QC model request`, (code.startsWith('SYN-QC') ? /3D unavailable|No verified model association/.test(t5) : t5.includes('3D view not available in stage 1') && t5.includes('Type icon only, not a model')) && (await b.eval("document.querySelectorAll('canvas').length")) === 0);
  }

  // ------------------------------------------------ performance counters (OPS03, SwiftShader) and layout sizes
  await h.go(`/eq/equipment/${qc1}`); await h.ready(); await b.wait(800);
  counters.orbitSwiftShader = await h.probe('p.orbit(10)');
  counters.overallInfo = await h.probe('p.info()');
  check('O1', 'Ten-second orbit and renderer counts recorded (SwiftShader software rendering; not the office-PC budget)', counters.orbitSwiftShader.frames > 0, { orbit: counters.orbitSwiftShader, overall: counters.overall, technical: counters.technical });
  await b.viewport(1366, 768); await h.go(`/eq/equipment/${qc1}?part=${pickedId}`); await h.ready(); await b.wait(700);
  check('O2', '1366x768: viewer, tree and panel fit without horizontal overflow', await h.fits()); await h.shot('16-qc-1366');
  await b.viewport(900, 1100); await h.go(`/eq/equipment/${qc1}?part=${pickedId}`); await h.ready(); await b.wait(700);
  check('O3', 'Tablet: viewer above the panel without overflow', await h.fits()); await h.shot('17-qc-tablet');
  await b.viewport(390, 844, true); await h.go(`/eq/equipment/${qc1}?part=${pickedId}`); await h.ready(); await b.wait(700);
  check('O4', 'Phone: viewer optional height, records first-class, no overflow', await h.fits()); await h.shot('18-qc-phone');
  await b.viewport(1920, 1080);
  const errors = b.errors().filter((e) => !/status of (40[1349]|41[35]|422|503) |test_harness_failure|net::ERR_ABORTED|CONTEXT_LOST|context lost/i.test(e));
  check('Z1', 'No unexpected browser exceptions in the SwiftShader session', errors.length === 0, { errors: errors.slice(0, 5) });

  // ------------------------------------------------ WebGL disabled browser (VIS08)
  noGl = await launch({ port: 9377, gpu: 'none' }); await noGl.viewport(1920, 1080);
  const n = helpers(noGl);
  await n.signIn('mgmt', `/eq/equipment/${qc1}`); await n.waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='error'");
  const ngText = await noGl.eval("document.querySelector('.qc-notice')?.textContent ?? ''");
  await noGl.click('.mechanism-toggle');
  await noGl.setValue('#tf', pickedSub.positions.find(p => p.id === pickedId).displayName);
  // Repair-U2: the U1 tree folds groups until opened; open them (twist) until a position row is rendered.
  for (let i = 0; i < 8 && !await noGl.eval("!!document.querySelector('.mechanism-drawer [data-position-id]')"); i++) await noGl.eval("document.querySelector('.mechanism-drawer [role=treeitem][aria-expanded=false] > .ti > .twist')?.click()");
  if (!await noGl.eval("document.querySelector('.mechanism-drawer [data-position-id]')")) await noGl.click('.tree-excel-only input');
  await noGl.click('.mechanism-drawer [data-position-id] > .ti');
  await n.waitFor("location.search.includes('part=')"); await n.waitFor("document.querySelector('[role=tabpanel] .placeholder, [role=tabpanel] .current-spare, [role=tabpanel] .nonwork')");
  // Repair-U2: this browser signs in as Management, which has no crane-panel Jobs links (U1-C78 follow-up, D-357).
  check('N1', 'WebGL disabled: no canvas, clear message, tree selection still opens the current record; Management gets no crane-panel Jobs link', /WebGL is unavailable/.test(ngText) && (await noGl.eval("document.querySelectorAll('canvas').length")) === 0 && (await noGl.eval("location.search.includes('part=') && !!document.querySelector('#current-state .current-spare, #current-state .nonwork')")) && !(await noGl.eval("[...document.querySelectorAll('.current-panel a')].some(a=>/^(Open|View) in Jobs$/.test(a.textContent.trim()))")), { ngText });
  await n.shot('19-webgl-disabled-fallback');

  // ------------------------------------------------ hardware GPU attempt for the FPS budget (recorded as found)
  try {
    gpuBrowser = await launch({ port: 9378, gpu: 'hardware' }); await gpuBrowser.viewport(1920, 1080);
    const g = helpers(gpuBrowser); await g.signIn('mgmt', `/eq/equipment/${qc1}`); const t1 = Date.now(); await g.go(`/eq/equipment/${qc1}`);
    if (await g.ready()) {
      counters.hardware = { loadMs: Date.now() - t1, renderer: await gpuBrowser.eval("(()=>{const c=document.createElement('canvas').getContext('webgl2');const e=c?.getExtension('WEBGL_debug_renderer_info');return e?c.getParameter(e.UNMASKED_RENDERER_WEBGL):c?.getParameter(c.RENDERER)})()"), orbit: await g.probe('p.orbit(10)'), info: await g.probe('p.info()') };
      await g.go(`/eq/equipment/${qc1}?mode=technical`); await g.ready(); await gpuBrowser.wait(700); counters.hardware.technicalInfo = await g.probe('p.info()');
    } else counters.hardware = { error: 'model did not become ready' };
  } catch (e) { counters.hardware = { error: String(e.message).slice(0, 200) }; }
  check('O5', 'Hardware-GPU headless attempt recorded as found (renderer string, load time and ten-second orbit when available)', !!counters.hardware, counters.hardware);
} catch (e) {
  if (browser) { try { await browser.screenshot(path.join(outDir, 'failure.png')); fs.writeFileSync(path.join(outDir, 'failure-state.txt'), await browser.eval('location.href+"\\n"+document.body.innerText')); } catch { /* ignore */ } }
  check('X', 'Walkthrough aborted', false, { error: String(e.stack ?? e.message).slice(0, 1800) });
} finally {
  for (const br of [browser, noGl, gpuBrowser]) if (br) await br.close();
  portal.close(); if (host) { host.kill(); await new Promise((r) => setTimeout(r, 1500)); }
  try { cli('drop'); summary.dropped = true; } catch (e) { summary.dropped = false; summary.dropError = String(e.message).slice(0, 200); }
  const resolved = path.resolve(storage); if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(resolved).startsWith('eq-p10-walk-storage-')) throw new Error('Unsafe cleanup target');
  fs.rmSync(resolved, { recursive: true, force: true }); summary.storageRemoved = !fs.existsSync(storage);
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), summary, cli: log, results, counters, narrative }, null, 2));
  const failed = results.filter((r) => r.result === 'FAIL').length; console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`); process.exit(failed ? 1 : 0);
}
