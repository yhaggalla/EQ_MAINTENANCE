// P10 authenticated QC viewer walkthrough against the real EQ host and a dedicated marked disposable LocalDB database.
// Run: node tools/p10/viewer-walkthrough.mjs docs/evidence/P10/browser
// Test-only issuer stand-in on 5428 (also a fault/delay proxy for real HTTP responses), unchanged EQ host on 5429, headless Chrome
// on 9388 (SwiftShader WebGL), 9377 (WebGL disabled) and 9378 (hardware GPU attempt for the FPS budget). Synthetic SYN-* fixtures;
// the J526A version is registered and promoted to protected storage by AdminCli; Admin binds SYN-QC01/02 through the real API.
// Keys, tokens and runtime credentials stay in memory. Finally stops its processes, drops its database and deletes its own store.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../../tools/p03/cdp.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P10', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5428, HOST_PORT = 5429;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_RepeatR04History_${run}`;
const CONNECTION = `Server=(localdb)\\MSSQLLocalDB;Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
const cliDll = path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(os.tmpdir(), 'eq-repeat-r04-history-storage-' + run); // outside the repository and the web root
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
  const findPoint = async (filterSrc) => b.eval(`(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;const c=document.querySelector('.qc-canvas');if(!p||!c)return null;const r=c.getBoundingClientRect();const ok=${filterSrc};for(let gy=0.12;gy<0.9;gy+=0.04)for(let gx=0.06;gx<0.95;gx+=0.03){const x=r.left+gx*r.width,y=r.top+gy*r.height;if(y>innerHeight-8||y<4)continue;const h=p.pick(x,y);if(h&&ok(h))return {x,y,key:h.key,kind:h.nodeKind};}return null})()`);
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
  host = spawn('dotnet', [hostDll], { cwd: hostDir, env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`, ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN,
    SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json', SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL }, stdio: ['ignore', 'ignore', 'ignore'] });
  let up = false; for (let i = 0; i < 80 && !up; i++) { try { up = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch { /* starting */ } if (!up) await new Promise((r) => setTimeout(r, 500)); }
  check('H1', 'Real EQ host ready', up);
  for (const [name, roles] of [['admin', ['eq-maintenance:admin']], ['mgmt', ['eq-maintenance:management']], ['eq', ['eq-maintenance:eq-team']], ['fac', ['eq-maintenance:fac-team']]]) if (await provision(name, roles) !== 200) throw new Error('Provisioning failed');

  browser = await launch({ port: 9388, gpu: 'swiftshader' }); const b = browser; await b.send('Network.enable'); await b.send('Performance.enable'); await b.viewport(1920, 1080);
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

  // R04 continuation scenarios after the unchanged P10 setup and same-model binding.
  const today = new Date(Date.now()+330*60000).toISOString().slice(0,10);
  const hierarchy = await h.need('GET', `/equipment/${qc1}/hierarchy`);
  const positions = hierarchy.mains.flatMap(m=>m.subs.flatMap(s=>s.positions));
  const key = shared.find(k=>k==='hoist.drive.motor.a'&&positions.some(p=>p.id===map1[k]&&p.kind==='serialized')) ?? shared.find(k=>positions.some(p=>p.id===map1[k]&&p.kind==='serialized'));
  if (!key) throw Error('No shared serialized position');
  const path1 = `/eq/equipment/${qc1}?mode=technical&part=${map1[key]}`;
  const path2 = `/eq/equipment/${qc2}?mode=technical&part=${map2[key]}`;
  await h.signIn('eq', '/eq/fleet');
  let s1 = await h.need('GET', `/equipment/${qc1}/status-history`);
  const s2 = await h.need('GET', `/equipment/${qc2}/status-history`);
  if (s1.status.current==='readyForOps') {
    await h.need('POST',`/equipment/${qc1}/status`,{status:'isolated',reason:'R04 synthetic motor work',expectedCurrentStatusChangeId:s1.status.currentChangeId},201);
    s1=await h.need('GET',`/equipment/${qc1}/status-history`);
  }
  async function replace(e, p, serial) {
    const j=await h.need('POST','/jobs',{equipmentId:e,target:{level:'part',partPositionId:p},kind:'replacement',title:`R04 isolated record ${serial}`,initialStatus:'pending'},201);
    const i=await h.need('GET',`/equipment/${e}/positions/${p}/installations`);
    await h.need('POST',`/jobs/${j.id}/complete`,{version:j.version,completedOn:today,completionNote:'R04 synthetic completion',lines:[{partPositionId:p,mode:'full',expectedCurrentInstallationId:i.newestOpenInstallationId,removedItemKnown:false,itemDescription:`R04 review item ${serial}`,serialNumber:serial,quantity:1,uom:'ea',replacedOn:today}]});
    return j;
  }
  const j1=await replace(qc1,map1[key],'R04-QC01-SERIAL');
  const j2=await replace(qc2,map2[key],'R04-QC02-SERIAL');
  const after1=await h.need('GET',`/equipment/${qc1}/status-history`);
  const after2=await h.need('GET',`/equipment/${qc2}/status-history`);
  check('R04-ISO','Both replacements leave each crane status event unchanged',after1.status.current==='isolated'&&after1.status.currentChangeId===s1.status.currentChangeId&&after2.status.currentChangeId===s2.status.currentChangeId,{first:after1.status.current,second:after2.status.current});
  await h.signIn('mgmt','/eq/fleet');
  await h.go(path1+'&panel=technical'); if(!await h.ready()) throw Error('QC1 failed to render');
  await h.waitFor("document.querySelector('#current-state')?.innerText.includes('R04-QC01-SERIAL')");
  const first=await h.text();
  const firstSelected=await h.probe('p.selected()');
  const histPath1=await b.eval("[...document.querySelectorAll('a')].find(a=>a.textContent==='Open in Jobs')?.getAttribute('href')");
  await h.go(path2+'&panel=technical'); if(!await h.ready()) throw Error('QC2 failed to render');
  await h.waitFor("document.querySelector('#current-state')?.innerText.includes('R04-QC02-SERIAL')");
  const second=await h.text();
  const secondSelected=await h.probe('p.selected()');
  const histPath2=await b.eval("[...document.querySelectorAll('a')].find(a=>a.textContent==='Open in Jobs')?.getAttribute('href')");
  check('R04-HIS01','Same geometry shows a different installed item on each QC with the same selected node key',first.includes('R04-QC01-SERIAL')&&!first.includes('R04-QC02-SERIAL')&&second.includes('R04-QC02-SERIAL')&&!second.includes('R04-QC01-SERIAL')&&firstSelected.includes(key)&&secondSelected.includes(key),{key,firstPosition:map1[key],secondPosition:map2[key],firstSelected,secondSelected,firstSerial:first.includes('R04-QC01-SERIAL'),secondSerial:second.includes('R04-QC02-SERIAL')});
  const history1=await h.need('GET',`/equipment/${qc1}/history?scope=part&targetId=${map1[key]}`);
  const history2=await h.need('GET',`/equipment/${qc2}/history?scope=part&targetId=${map2[key]}`);
  const owns=(d,j,other)=>d.completedJobs.items.some(x=>x.id===j.id)&&d.completedJobs.items.every(x=>x.id!==other.id);
  check('R04-HIS06','Both Open in Jobs links and exact histories retain their own target',owns(history1,j1,j2)&&owns(history2,j2,j1)&&histPath1.includes(map1[key])&&histPath2.includes(map2[key]),{histPath1,histPath2,history1:history1.counts,history2:history2.counts});
  await h.go('/eq/jobs/special/history');
  await fetch(ORIGIN+'/harness/control?delay='+encodeURIComponent(`/equipment/${qc1}/history$`)+'&ms=2500');
  b.clearEvents();
  await h.spa(histPath1.replace(/^\/eq-maintenance/,''));
  if(!await h.waitFor("document.body.innerText.includes('Loading history for the current selection')",2500)) {
    if(!b.events.some(e=>e.method==='Network.requestWillBeSent'&&e.params.request.url.includes(`/equipment/${qc1}/history`))) throw Error('Delayed history request did not begin');
  }
  await h.spa(histPath2.replace(/^\/eq-maintenance/,''));
  const latest=await h.waitFor("document.body.innerText.includes('R04 isolated record R04-QC02-SERIAL')");
  let stale=false;const until=Date.now()+2800;while(Date.now()<until){stale ||= (await h.text()).includes('R04 isolated record R04-QC01-SERIAL');await b.wait(100);}
  check('R04-HIS05','A delayed exact history request never supplies QC01 content to QC02',latest&&!stale,{latest,stale,aborted:b.events.filter(e=>e.method==='Network.loadingFailed'&&e.params.canceled).length});
  await h.shot('exact-history-qc02-after-delay');
  await fetch(ORIGIN+'/harness/control');
  const mgmtWrite=await h.api('POST',`/equipment/${qc1}/status`,{status:'readyForOps',expectedCurrentStatusChangeId:after1.status.currentChangeId});
  await h.signIn('eq','/eq/jobs/status');
  const ready=await h.need('POST',`/equipment/${qc1}/status`,{status:'readyForOps',expectedCurrentStatusChangeId:after1.status.currentChangeId},201);
  const final=await h.need('GET',`/equipment/${qc1}/status-history`);
  check('R04-READY','Management write denied, authorized explicit Ready recorded with original isolation audit retained',mgmtWrite.status===403&&final.status.current==='readyForOps'&&final.status.currentChangeId===ready.status.currentChangeId&&final.events.some(e=>e.id===after1.status.currentChangeId&&e.recordedBy?.profileId),{denied:mgmtWrite.status,finalStatus:final.status.current,events:final.events.map(e=>({status:e.status,kind:e.kind,id:e.id,reason:e.reason}))});

} catch (e) {
  if (browser) { try { await browser.screenshot(path.join(outDir, 'failure.png')); fs.writeFileSync(path.join(outDir, 'failure-state.txt'), await browser.eval('location.href+"\\n"+document.body.innerText')); } catch { /* ignore */ } }
  check('X', 'Walkthrough aborted', false, { error: String(e.stack ?? e.message).slice(0, 1800) });
} finally {
  for (const br of [browser, noGl, gpuBrowser]) if (br) await br.close();
  portal.close(); if (host) { host.kill(); await new Promise((r) => setTimeout(r, 1500)); }
  try { cli('drop'); summary.dropped = true; } catch (e) { summary.dropped = false; summary.dropError = String(e.message).slice(0, 200); }
  const resolved = path.resolve(storage); if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(resolved).startsWith('eq-repeat-r04-history-storage-')) throw new Error('Unsafe cleanup target');
  fs.rmSync(resolved, { recursive: true, force: true }); summary.storageRemoved = !fs.existsSync(storage);
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), summary, cli: log, results, counters, narrative }, null, 2));
  const failed = results.filter((r) => r.result === 'FAIL').length; console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`); process.exit(failed ? 1 : 0);
}
