// P09 authenticated FAC walkthrough against the real EQ host and a dedicated marked disposable LocalDB database.
// Run: node tools/p09/dashboard-walkthrough.mjs docs/evidence/P09/browser   (optional P09_SOAK_SECONDS=1800 for the TV soak)
// Test-only issuer stand-in on 5406, unchanged EQ authentication pipeline on 5407, headless Chrome on 9366.
// Loads the real supplied FAC JSON via Admin preview/confirmation, plus clearly synthetic EQ fixtures and progress/photos.
// Checks phone and desktop workflows with the shared HttpOnly cookie, CSRF and Origin. No Portal repository changes.
// Keys, tokens and runtime credentials stay in memory. Finally stops its processes, drops its database and deletes its own store.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P09', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5406, HOST_PORT = 5407, CDP_PORT = 9366;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P09Walk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(os.tmpdir(), 'eq-p09-walk-storage-' + run); // outside the repository and the web root
const results = [];
const log = [];
// Repair-U2b (D-366): lanes move a compositor-only .lane-track translateY (U1 prototype track) instead of scrolling the viewport, so the
// visible lane position is the viewport scroll offset plus the track's translate (the same quantity scrollTop alone measured before).
const LANE_OFFSETS = "[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;return e.scrollTop-(m?m.m42:0)})";
function check(id, name, ok, detail = {}) { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); }

function cli(...args) {
  const r = spawnSync('dotnet', [cliDll, ...args, '--root', root], { env: { ...process.env, ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  log.push({ command: args[0], exit: r.status });
  if (r.status !== 0) throw new Error(`AdminCli ${args[0]} failed (${r.status}): ${(r.stderr || '').slice(0, 300)}`);
  try { return JSON.parse(r.stdout); } catch { return r.stdout.trim(); }
}

// ---------------------------------------------------------------- mini Portal (test-only issuer stand-in)
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
const jwk = publicKey.export({ format: 'jwk' });
const KID = 'p09-walk-' + run;
const JWKS = JSON.stringify({ keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid: KID, n: jwk.n, e: jwk.e }] });
const b64 = (buf) => Buffer.from(buf).toString('base64url');
const sessions = new Map(); // refresh id -> { user, csrf }
const users = {};            // name -> { subject, binding, roles }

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

let failReads = false; let delayFleet = false;
const portal = http.createServer((req, res) => {
  const url = new URL(req.url, ORIGIN);
  if (url.pathname === '/harness/control') { failReads = url.searchParams.get('fail') === '1'; delayFleet = url.searchParams.get('delay') === '1'; return json(res, 200, { ok: true }); }
  if (failReads && req.method === 'GET' && /api\/v1\/(fleet|fac\/dashboard)$/.test(url.pathname)) return json(res,503,{code:'test_refresh_failure',title:'Synthetic refresh failure'});
  const jar = cookies(req);
  const session = sessions.get(jar['CictEng.Refresh.Dev']);
  if (url.pathname === '/auth/.well-known/jwks.json') return json(res, 200, JSON.parse(JWKS));
  if (url.pathname === '/auth/csrf' || url.pathname === '/auth/session/csrf') {
    if (!session) return json(res, 401, { code: 'unauthenticated', cookiesAbsent: !jar['CictEng.Access.Dev'] && !jar['CictEng.Refresh.Dev'] });
    return json(res, 200, { csrfToken: session.csrf });
  }
  if (url.pathname === '/auth/session/refresh' && req.method === 'POST') {
    if (!session || req.headers['x-cict-csrf'] !== session.csrf) return json(res, 401, { code: 'unauthenticated' });
    res.writeHead(204, { 'set-cookie': `CictEng.Access.Dev=${issue(session.user, session.csrf)}; Path=/; HttpOnly; SameSite=Lax` });
    return res.end();
  }
  if (url.pathname === '/auth/applications/eq-maintenance/access-status') return json(res, 200, { status: session ? 'ready' : 'signed-out' });
  if (url.pathname === '/harness/sign-out') {
    sessions.delete(jar['CictEng.Refresh.Dev']);
    res.writeHead(302, { location: url.searchParams.get('to') ?? '/eq-maintenance/', 'set-cookie': ['CictEng.Access.Dev=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0', 'CictEng.Refresh.Dev=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0'] });
    return res.end();
  }
  if (url.pathname === '/harness/sign-in') {
    const user = users[url.searchParams.get('user') ?? ''];
    if (!user) return json(res, 404, { code: 'not_found' });
    const id = crypto.randomUUID();
    const csrf = b64(crypto.randomBytes(32));
    sessions.set(id, { user, csrf });
    res.writeHead(302, {
      location: url.searchParams.get('to') ?? '/eq-maintenance/',
      'set-cookie': [`CictEng.Access.Dev=${issue(user, csrf)}; Path=/; HttpOnly; SameSite=Lax`, `CictEng.Refresh.Dev=${id}; Path=/; HttpOnly; SameSite=Lax`],
    });
    return res.end();
  }
  if (delayFleet && url.pathname.endsWith('/fleet') && url.searchParams.get('type') === 'QC') { setTimeout(() => proxy(), 1500); } else proxy();
  function proxy() {
  if (url.pathname.startsWith('/eq-maintenance')) {
    const upstream = http.request({ host: '127.0.0.1', port: HOST_PORT, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${PORTAL_PORT}` } }, (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers); up.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) json(res, 502, { code: 'host_unavailable' }); else res.destroy(); });
    return req.pipe(upstream);
  }
  return json(res, 404, { code: 'not_found' });
  }
});

async function provision(name, roles) {
  const subject = crypto.randomUUID();
  const body = { subjectId: subject, expectedLocalUserId: null, desiredRevision: 1, desiredStateHash: crypto.createHash('sha256').update(name + roles.join()).digest('hex'),
    userName: name, displayName: `${name} (synthetic)`, email: null, appRoleCodes: [...roles].sort(), active: true, attributes: {} };
  const r = await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/internal/provisioning/users/${subject}`, {
    method: 'PUT', headers: { 'content-type': 'application/json', 'X-CICT-Provisioning-Credential': CREDENTIAL }, body: JSON.stringify(body) });
  const j = await r.json();
  users[name] = { subject, binding: j.localUserId, roles, userName: name, displayName: `${name} (synthetic)` };
  return r.status;
}

const CREDENTIAL = b64(crypto.randomBytes(36));
let host;
let browser;
const summary = { database: DB, ports: { portal: PORTAL_PORT, host: HOST_PORT, cdp: CDP_PORT } };
try {
  fs.mkdirSync(storage,{recursive:true});
  cli('create-disposable'); cli('migrate');
  cli('import-equipment-types'); cli('import-mechanisms'); cli('import-parameters'); cli('register-scene-version');
  check('D1', 'Dedicated disposable SQL Server migrated with reference records only', true, { database: DB });
  await new Promise((resolve) => portal.listen(PORTAL_PORT, '127.0.0.1', resolve));
  host = spawn('dotnet', [hostDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], { cwd: hostDir, env: { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`,
    ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN,
    SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json', SharedAuth__AccessCookieName: 'CictEng.Access.Dev',
    SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL }, stdio: ['ignore','ignore','ignore'] });
  let ready = false;
  for (let i=0;i<80&&!ready;i++) { try { ready=(await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status===200; } catch {} if(!ready) await new Promise(r=>setTimeout(r,500)); }
  check('H1','Real EQ host ready',ready);
  for (const [name,roles] of [['admin',['eq-maintenance:admin']],['fac',['eq-maintenance:fac-team']],['mgmt',['eq-maintenance:management']],['eq',['eq-maintenance:eq-team']]]) {
    if(await provision(name,roles)!==200) throw new Error('Provisioning failed');
  }
  browser = await launch({port:CDP_PORT,gpu:'none'}); const b=browser; await b.send('Network.enable'); await b.viewport(1440,1000);
  const waitFor=async(expr,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`))return true;await b.wait(150);}return false;};
  const txt=()=>b.eval('document.body.innerText');
  const shot=async(name)=>b.screenshot(path.join(outDir,name+'.png'),{fullPage:true});
  const go=async(p)=>{await b.goto(ORIGIN+'/eq-maintenance'+p);await waitFor("!document.body.innerText.includes('Loading FAC')");};
  const signIn=async(user,to)=>{await b.goto(ORIGIN+'/harness/sign-in?user='+user+'&to='+encodeURIComponent('/eq-maintenance'+to));await waitFor("document.querySelector('h1')");};
  const set=async(label,value,scope='document')=>{const ok=await b.eval(`(()=>{const root=${scope};const l=[...root.querySelectorAll('label.admin-field')].find(x=>x.querySelector('.admin-label')?.textContent.trim()===${JSON.stringify(label)});const e=l?.querySelector('input,select,textarea');if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`);if(!ok)throw new Error('No field '+label);await b.wait(100);};
  const api=(method,p,body,key)=>b.eval(`(async()=>{const c=await(await fetch('/auth/csrf')).json();const r=await fetch('/eq-maintenance/api/v1'+${JSON.stringify(p)},{method:${JSON.stringify(method)},headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':${JSON.stringify(key??crypto.randomUUID())}},body:${body===undefined?'undefined':JSON.stringify(JSON.stringify(body))}});return {status:r.status,body:await r.json().catch(()=>null)}})()`);
  const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
  const need=(r,status)=>{if(r.status!==status)throw new Error(`Expected ${status}, got ${r.status} ${JSON.stringify(r.body).slice(0,300)}`);return r.body;};

  const apiBody = async (method,p,body,status=200) => need(await api(method,p,body),status);
  const loaded = async selector => { if(!await waitFor(`document.querySelector(${JSON.stringify(selector)})`))throw new Error('UI did not render '+selector); };
  const fits = () => b.eval('document.documentElement.scrollWidth<=innerWidth+1');
  await signIn('mgmt','/eq/fleet'); await loaded('.fleet-page');
  check('E1','Empty real equipment register renders dash ratio and no invented ready records',(await txt()).includes('No equipment matches')&&await b.eval("document.querySelectorAll('.equipment-card').length===0&&document.querySelectorAll('.fleet-kpis .kpi').length===5"));await shot('01-empty-fleet');
  await go('/fac/dashboard');await loaded('.fac-dashboard');check('E2','Empty FAC Dashboard has no Completed KPI and retains all disciplines from real lists',await b.eval("document.querySelectorAll('.fac-kpis .kpi').length===7&&![...document.querySelectorAll('.fac-kpis .kpi')].some(e=>e.textContent.startsWith('Completed'))"));await shot('02-empty-dashboard');
  cli('seed-fixtures');
  await signIn('admin','/admin/fac/import');
  const preview=await apiBody('POST','/admin/fac/import/preview',{source:'bundled'});
  await apiBody('POST','/admin/fac/import/confirm',{source:'bundled',previewHash:preview.previewHash,resolutions:[]});
  let fleet=await apiBody('GET','/fleet');const equipment=fleet.groups.flatMap(g=>g.items);const qc=equipment.find(e=>e.code==='QC01'), isolated=equipment.find(e=>e.code==='QC02');
  const hierarchy=await apiBody('GET',`/equipment/${qc.id}/hierarchy`);const positions=hierarchy.mains.flatMap(m=>m.subs.flatMap(s=>s.positions));const position=positions.find(p=>p.kind==='serialized');
  const spareType=await apiBody('POST','/admin/spare-part-types',{code:'p09-motor',name:'Synthetic P09 motor',defaultExpectedLifeMonths:12},201);
  await apiBody('POST',`/equipment/${qc.id}/spare-parts`,{positionId:position.id,sparePartTypeId:spareType.id,condition:'replaced',replacedOn:'2020-01-01',itemDescription:'Synthetic P09 motor',brand:'Synthetic brand',modelOrPartNumber:'TEST-09',serialNumber:'TEST-SERIAL-09'},201);
  for(let i=0;i<3;i++) await apiBody('POST','/jobs',{equipmentId:qc.id,target:{level:'part',partPositionId:position.id},kind:'repair',title:'Synthetic P09 open job '+i,initialStatus:'pending'},201);
  let jobs=(await apiBody('GET','/fac/jobs?view=all&limit=200')).items;
  const photoJob=jobs.find(j=>j.currentCycle.basis==='rolling'&&j.quantity>1&&j.state==='active'&&j.status!=='onHold');
  const png=await b.send('Page.captureScreenshot',{format:'png'});
  const upload=await b.eval(`(async()=>{const bytes=Uint8Array.from(atob(${JSON.stringify(png.data)}),c=>c.charCodeAt(0));const form=new FormData();form.append('file',new Blob([bytes],{type:'image/png'}),'synthetic-browser-proof.png');const csrf=await(await fetch('/auth/csrf')).json();const r=await fetch('/eq-maintenance/api/v1/fac/photo-uploads',{method:'POST',headers:{'X-CICT-CSRF':csrf.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:form});return {status:r.status,body:await r.json()}})()`);
  const photoUpload=need(upload,201);const c=photoJob.currentCycle;
  await apiBody('POST',`/fac/jobs/${photoJob.id}/progress`,{cycleId:c.id,cycleVersion:c.version,periodStart:c.periodStart,quantity:1,allDone:false,workDate:today,note:'Synthetic P09 proof',photoUploadIds:[photoUpload.uploadId],confirmCompletion:false},201);
  // Repair-U2c: five more synthetic progress updates (no photos) so the live ticker overflows the 1920 px board and its motion,
  // Pause and keyboard model can be checked (D8e-D8g). D2 reconciles the KPIs with the API, so the counts follow.
  for(const j of jobs.filter(j=>j.id!==photoJob.id&&j.currentCycle.basis==='rolling'&&j.quantity>1&&j.state==='active'&&j.status!=='onHold').slice(0,5)){const cy=j.currentCycle;await apiBody('POST',`/fac/jobs/${j.id}/progress`,{cycleId:cy.id,cycleVersion:cy.version,periodStart:cy.periodStart,quantity:1,allDone:false,workDate:today,note:'Synthetic P09 ticker update',photoUploadIds:[],confirmCompletion:false},201);}
  await b.viewport(1920,1080);await signIn('mgmt','/eq/fleet');await loaded('.equipment-card');
  check('F1','Five Fleet KPIs reconcile with actual SQL fixture without open-job multiplication',await b.eval("document.querySelectorAll('.fleet-kpis .kpi').length===5")&&(await apiBody('GET','/fleet')).totals.all===67);await shot('03-management-fleet-1920');
  check('F2','Only active isolated cards use 2.5 second background pulse',await b.eval("[...document.querySelectorAll('.equipment-card')].filter(e=>e.classList.contains('active-isolated')).length===2&&[...document.querySelectorAll('.active-isolated')].every(e=>getComputedStyle(e).animationDuration==='2.5s')&&[...document.querySelectorAll('.equipment-card:not(.active-isolated)')].every(e=>getComputedStyle(e).animationName==='none')"));
  check('F3','Management writer actions absent',!(await txt()).includes('Update status'));
  await b.clickText('button.kpi','Spare parts overdue');await waitFor("document.querySelectorAll('.equipment-card').length===1");check('F4','Overdue KPI filters equipment and matching tag',await b.eval("document.querySelectorAll('.equipment-card').length===1&&document.querySelector('.equipment-card').textContent.includes('Overdue 1')&&location.search.includes('flag=overdue')"));await shot('04-fleet-overdue-filter');
  await b.send('Page.reload',{ignoreCache:true});await loaded('.equipment-card');check('F5','Fleet filter survives page reload',await b.eval("location.search.includes('flag=overdue')&&document.querySelectorAll('.equipment-card').length===1"));
  await b.viewport(1366,768);await go('/eq/fleet');await loaded('.equipment-card');check('F6','1366x768 Fleet has no horizontal overflow',await fits());await shot('05-fleet-1366');
  await b.clickText('button','Pause');/* Repair-U2: the U1 stylesheet pauses the pulse (animation-play-state) instead of removing it */check('F7','Pause stops isolated pulse',await b.eval("(()=>{const c=[...document.querySelectorAll('.active-isolated')];return c.length>0&&c.every(e=>{const s=getComputedStyle(e);return s.animationName==='none'||s.animationPlayState==='paused'})})()"));
  await go(`/eq/equipment/${qc.id}?part=${position.id}&panel=technical`);await loaded('.specifications, [role=tabpanel] h3');await loaded('.current-panel');
  // Repair-U2: in the U1 panel the scoped "Open in Jobs" link sits on the Spare part status tab (prototype panel-tabs.js), so Q1 reads it there.
  const q1Identity=await b.eval(`document.querySelector('.equipment-record-view').dataset.targetId===${JSON.stringify(position.id)}&&document.querySelector('[role=tab][aria-selected=true]').textContent.trim()==='Technical'`);await shot('06-equipment-technical-1366');
  check('Q2','Mechanisms starts collapsed and no history endpoint is loaded by current tabs',await b.eval("!!document.querySelector('.mechanism-drawer').hidden")&&!b.events.some(e=>e.method==='Network.requestWillBeSent'&&/\/history/.test(e.params.request.url)));
  await b.clickText('button[role=tab]','Spare part status');await loaded('.current-spare');
  // Repair-U2: this step runs as Management, which has no crane-panel Jobs links (U1-C78 follow-up, D-357); the scoped link itself is
  // checked for EQ Team in P10 G2/G3 and R04-HIS06. An exact part selection opens its spare row (D-243), so expand only when closed.
  check('Q1','Deep link resolves real part identity and Technical panel; Management gets no crane-panel Jobs link (D-357)',q1Identity&&await b.eval(`!document.querySelector('.current-spare')||![...document.querySelectorAll('.side-panel a, #current-state a')].some(a=>/^(Open|View) in Jobs$/.test(a.textContent.trim()))`));
  if(await b.eval("document.querySelector('.current-spare .sp-line')?.getAttribute('aria-expanded')!=='true'"))await b.click('.current-spare .sp-line');check('Q3','Spare line expands into current full record',(await txt()).includes('TEST-SERIAL-09'));await b.clickText('button','History');await loaded('[data-testid=spare-history]');await shot('07-spare-floating-history');await b.click('.spare-history-float button[aria-label="Close history"]');
  await b.eval('history.back()');await waitFor("location.search.includes('panel=technical')");check('Q4','Browser back restores selected technical tab',await b.eval("document.querySelector('[role=tab][aria-selected=true]').textContent==='Technical'"));
  for (const code of ['RTG01','ES01','QC03']) {const e=equipment.find(e=>e.code===code);await go('/eq/equipment/'+e.id);await loaded('.equipment-record-view');const t5=await txt();/* Repair-U2c F4: U1 wording; RTG/ES add the "Records for <code>" card. U2-C07 (D-388): an RTG without a verified association has the QC association fallback; ES keeps the stage-1 type icon. */check('Q5-'+code,'Honest record-first fallback '+code,(code==='QC03'?/No verified model association|3D unavailable/.test(t5):(code==='RTG01'?t5.includes('No verified model association'):t5.includes('3D view not available in stage 1')&&t5.includes('Type icon only, not a model'))&&await waitFor(`[...document.querySelectorAll('h2')].some(h=>h.textContent==='Records for ${code}')`))&&await b.eval("document.querySelectorAll('canvas').length===0&&document.querySelectorAll('[role=tab]').length===3"));await shot('08-fallback-'+code);}
  // Repair-U2: U1 Fleet cards carry no write actions; the writer affordance is the equipment header (Update status / Add special job).
  await signIn('eq','/eq/equipment/'+qc.id);await loaded('.equipment-record-view');check('W1','EQ Team sees authorized writer link',await b.eval("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Update status')"));
  await go('/eq/fleet');await loaded('.equipment-card');
  const detail=await apiBody('GET','/equipment/'+qc.id);const expected=detail.status.currentChangeId;
  const changed=await apiBody('POST',`/equipment/${qc.id}/status`,{status:'isolated',reason:'Synthetic P09 concurrent refresh test',expectedCurrentStatusChangeId:expected},201);
  check('W2','Concurrent stale status command is rejected',(await api('POST',`/equipment/${qc.id}/status`,{status:'readyForOps',expectedCurrentStatusChangeId:expected})).status===409);
  check('W3','Omitted and legacy statuses rejected',(await api('POST',`/equipment/${qc.id}/status`,{expectedCurrentStatusChangeId:changed.status.currentChangeId})).status===422&&(await api('POST',`/equipment/${qc.id}/status`,{status:'maintenance',expectedCurrentStatusChangeId:changed.status.currentChangeId})).status===422);
  await b.clickText('button','Refresh');await waitFor("[...document.querySelectorAll('.equipment-card')].find(e=>e.textContent.includes('QC01'))?.classList.contains('active-isolated')");check('W4','Refresh displays successful manual write',(await apiBody('GET','/fleet')).totals.isolated===3);
  const pendingReady=await apiBody('POST',`/equipment/${qc.id}/status`,{status:'readyForOps',reason:'Operational inspection complete',expectedCurrentStatusChangeId:changed.status.currentChangeId},202);
  const beforeApproval=(await apiBody('GET','/equipment/'+qc.id)).status.current;
  await signIn('admin','/eq/fleet');await apiBody('POST',`/approvals/${pendingReady.approvalId}/approve`,{},200);
  await signIn('eq','/eq/fleet');await b.send('Page.reload',{ignoreCache:true});await loaded('.equipment-card');check('W5','Status stays Isolated pending approval and persists Ready after approval and reload',beforeApproval==='isolated'&&(await apiBody('GET','/equipment/'+qc.id)).status.current==='readyForOps');
  // Real HTTP failure from the local test proxy; the application has no test fault/bypass code.
  await b.eval("fetch('/harness/control?fail=1')");await b.clickText('button','Refresh');await waitFor("document.body.innerText.includes('Stale')");check('S1','Failed Fleet refresh retains last-good values with visible stale warning',await b.eval("document.querySelectorAll('.equipment-card').length===67&&document.body.innerText.includes('Stale')"));await shot('09-fleet-stale');await b.eval("fetch('/harness/control')");
  await b.eval("fetch('/harness/control?delay=1')");/* Repair-U2: U1 type filter is a segmented control */await b.clickText('[aria-labelledby=fleet-type-label] button','QC');await b.clickText('[aria-labelledby=fleet-type-label] button','ES');await b.wait(1900);check('S2','Obsolete delayed filter request cannot overwrite newer equipment population',await b.eval("document.querySelectorAll('.equipment-card').length===7&&[...document.querySelectorAll('.equipment-card')].every((e,i)=>e.textContent.includes('ES0'+(i+1)))"));await b.eval("fetch('/harness/control')");
  await b.viewport(1920,1080);await signIn('mgmt','/fac/dashboard');await loaded('.dashboard-job');
  const board=await apiBody('GET','/fac/dashboard');jobs=(await apiBody('GET','/fac/jobs?view=all&state=active&display=shown&limit=200')).items;
  check('D2','FAC Dashboard reconciles with actual FAC Jobs population',board.kpis.totalActive===jobs.length&&board.kpis.inProgress===jobs.filter(j=>j.status==='inProgress').length&&board.kpis.overdue===jobs.filter(j=>j.flags.includes('overdue')).length,{dashboard:board.kpis.totalActive,jobs:jobs.length});
  check('D3','Three discipline lanes follow contracted row group priority',board.lanes.length===3&&board.lanes.every(l=>{const order=['overdue','onHold','inProgress','dueSoon','pending','completedRecently','upToDate'];return l.rows.every((r,i)=>!i||order.indexOf(l.rows[i-1].group)<=order.indexOf(r.group));}));
  check('D4','Protected proof thumbnail appears and is authenticated',board.latestProof.length===1&&board.latestProof[0].thumbUrl.startsWith('/eq-maintenance/api/v1/fac/photos/'));await shot('10-dashboard-management-1920');
  await b.eval("window.scrollTo(0,0)");await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1900,y:2});await b.eval("document.activeElement?.blur()");await b.wait(1100);let offsets=await b.eval(LANE_OFFSETS);await b.wait(1200);let moving=await b.eval(LANE_OFFSETS);check('D5','Lanes move continuously',moving.some((v,i)=>v>offsets[i]+5),{offsets,moving});
  await b.clickText('button','Pause');offsets=await b.eval(LANE_OFFSETS);await b.wait(1200);moving=await b.eval(LANE_OFFSETS);check('D6','Pause freezes lane positions',moving.every((v,i)=>Math.abs(v-offsets[i])<1));
  const geometry=await b.eval("[...document.querySelectorAll('.discipline-lane')].map(e=>{const r=e.getBoundingClientRect();return {top:r.top,height:r.height}})");await b.clickText('button','Refresh');await b.wait(500);const geometryAfter=await b.eval("[...document.querySelectorAll('.discipline-lane')].map(e=>{const r=e.getBoundingClientRect();return {top:r.top,height:r.height}})");check('D7','Conditional refresh retains lane positions and layout',JSON.stringify(geometry)===JSON.stringify(geometryAfter)&&await b.eval(`${LANE_OFFSETS}.every((v,i)=>Math.abs(v-${JSON.stringify(offsets)}[i])<1)`));
  const revalidation=await b.eval("(async()=>{let r=await fetch('/eq-maintenance/api/v1/fac/dashboard');let tag=r.headers.get('ETag');let n=await fetch('/eq-maintenance/api/v1/fac/dashboard',{headers:{'If-None-Match':tag}});return {first:r.status,second:n.status,body:await n.text()}})()");check('D8','Real HTTP ETag returns 304 without response body',revalidation.first===200&&revalidation.second===304&&!revalidation.body);
  // Repair-U2b: D-188 wheel and keyboard focus on the transform-based lanes (board still paused from D6).
  const mech=await b.eval("[...document.querySelectorAll('.lane-viewport')].findIndex(e=>e.closest('[data-lane]')?.dataset.lane==='mechanical')");const at=await b.eval("(()=>{const r=document.querySelector('[data-lane=mechanical] .lane-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(r.height/2,160))}})()");
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...at});let before=await b.eval(LANE_OFFSETS);const pageY=await b.eval('scrollY');await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:0,deltaY:240});await b.wait(300);let after=await b.eval(LANE_OFFSETS);
  check('D8b','Wheel moves only the hovered lane while paused and the page does not scroll with it (D-188)',mech>=0&&after[mech]>before[mech]+100&&after.every((v,i)=>i===mech||Math.abs(v-before[i])<1)&&await b.eval('scrollY')===pageY,{before,after,mech});
  await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:0,deltaY:-100000});await b.wait(300);after=await b.eval(LANE_OFFSETS);check('D8c','Wheel up stops at the top of the lane',Math.abs(after[mech])<1,{after});
  await b.send('Input.dispatchMouseEvent',{type:'mouseWheel',...at,deltaX:0,deltaY:900});await b.wait(300);before=await b.eval(LANE_OFFSETS);
  const focused=await b.eval("(()=>{const v=document.querySelector('[data-lane=mechanical] .lane-viewport');const a=v.querySelector('.lane-list:not(.lane-duplicate) .row-link');a.focus();const r=a.getBoundingClientRect(),w=v.getBoundingClientRect();return {active:document.activeElement===a,top:r.top-w.top,bottom:w.bottom-r.bottom}})()");await b.wait(300);after=await b.eval(LANE_OFFSETS);
  check('D8d','Keyboard focus on a lane row brings that row fully into the lane view',before[mech]>100&&focused.active&&focused.top>=-1&&focused.bottom>=-1&&Math.abs(after[mech])<1,{before:before[mech],after:after[mech],focused});
  // Repair-U2c F1 (UX_SPEC s18, prototype laneKey/setRoving/tickKey): real keys on the paused board.
  const WHO="(()=>{const a=document.activeElement;return {lane:a?.closest('[data-lane]')?.dataset.lane??null,job:a?.closest('[data-job]')?.dataset.job??null,tick:!!a?.closest('.ticker'),proof:!!a?.closest('.proof-carousel')}})()";
  const kbStops=await b.eval("({lanes:[...document.querySelectorAll('[data-lane]')].map(l=>[...l.querySelectorAll('.lane-list:not(.lane-duplicate) .row-link')].filter(a=>a.tabIndex===0).length),viewports:[...document.querySelectorAll('.lane-viewport')].filter(v=>v.tabIndex>=0).length,ticker:[...document.querySelectorAll('.tick-list:not(.dup) .tick-link')].filter(a=>a.tabIndex===0).length,copies:[...document.querySelectorAll('.lane-duplicate .row-link,.ticker-duplicate .tick-link')].filter(a=>a.tabIndex>=0).length,elecIds:[...document.querySelectorAll('[data-lane=electrical] .lane-list:not(.lane-duplicate) [data-job]')].map(e=>e.dataset.job)})");
  await b.eval("document.querySelector('[data-lane=electrical] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]').focus()");const k0=await b.eval(WHO);
  await b.key('ArrowDown');const k1=await b.eval(WHO);await b.key('End');const k2=await b.eval(WHO);await b.key('Home');const k3=await b.eval(WHO);await b.key('ArrowDown');
  const kbWalk=[];for(let i=0;i<8;i++){await b.key('Tab');const w=await b.eval(WHO);kbWalk.push(w.proof?'proof':w.tick?'ticker':w.lane??'other');if(w.proof)break;}
  await b.key('Tab',{shift:true});const kbBack=await b.eval(WHO);
  await b.clickText('button','Refresh');await b.wait(800);const kbKept=await b.eval("document.querySelector('[data-lane=electrical] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]')?.closest('[data-job]')?.dataset.job??null");
  check('D8e','Keyboard model (UX_SPEC s18): one Tab stop per lane (a row, not the viewport) and one for the ticker; Up/Down/Home/End move inside a lane; Tab passes lane by lane to the ticker and the proof controls; the roving row survives a refresh',
    kbStops.lanes.length===3&&kbStops.lanes.every(n=>n===1)&&kbStops.viewports===0&&kbStops.ticker===1&&kbStops.copies===0&&k0.lane==='electrical'&&k0.job===kbStops.elecIds[0]&&k1.job===kbStops.elecIds[1]&&k2.job===kbStops.elecIds.at(-1)&&k3.job===kbStops.elecIds[0]
    &&kbWalk.join(',')==='mechanical,civil,ticker,proof'&&kbBack.tick&&kbKept===kbStops.elecIds[1],{stops:{...kbStops,elecIds:kbStops.elecIds.length},k0,k1,k2,k3,tabs:kbWalk,back:kbBack,kept:kbKept});
  // Repair-U2c F2: the pointer over one lane stops only that lane; the other lanes and the overflowing ticker keep moving.
  const TICK="(()=>{const t=document.querySelector('.tick-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;const v=document.querySelector('.tick-view');return {x:m?-m.m41:null,fits:v?.dataset.fits==='1',items:document.querySelectorAll('.tick-list:not(.dup) .tick').length,dupShown:[...document.querySelectorAll('.ticker-duplicate')].some(d=>getComputedStyle(d).display!=='none'),period:document.querySelector('.tick-list:not(.dup)')?.getBoundingClientRect().width??0,view:v?.clientWidth??0}})()";
  await b.eval('document.activeElement?.blur()');await b.clickText('button','Resume');await b.eval('document.activeElement?.blur()');
  const civ=await b.eval("[...document.querySelectorAll('.lane-viewport')].findIndex(e=>e.closest('[data-lane]')?.dataset.lane==='civil')");const civAt=await b.eval("(()=>{const r=document.querySelector('[data-lane=civil] .lane-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(r.height/2,160))}})()");
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',...civAt});await b.wait(300);const h0=await b.eval(LANE_OFFSETS),ht0=await b.eval(TICK);await b.wait(1500);const h1=await b.eval(LANE_OFFSETS),ht1=await b.eval(TICK);
  check('D8f','Pointer over one lane stops only that lane; the other lanes and the overflowing ticker keep moving (UX_SPEC s18)',civ>=0&&Math.abs(h1[civ]-h0[civ])<1&&h1.every((v,i)=>i===civ||Math.abs(v-h0[i])>5)&&!ht0.fits&&Math.abs(ht1.x-ht0.x)>5,{civ,h0,h1,ticker:[ht0,ht1]});
  // Repair-U2c F2: ticker at 2.5 x the lane speed; Pause freezes it in place and Resume continues from there; loop copy only when overflowing; one name per update.
  await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1900,y:2});await b.wait(300);
  const sp0={l:await b.eval(LANE_OFFSETS),t:await b.eval(TICK),at:Date.now()};await b.wait(2000);const sp1={l:await b.eval(LANE_OFFSETS),t:await b.eval(TICK),at:Date.now()};
  const laneD=sp1.l.map((v,i)=>v-sp0.l[i]).filter(d=>d>0&&d<400).sort((x,y)=>x-y),laneSpeed=laneD.length?laneD[Math.floor(laneD.length/2)]/(sp1.at-sp0.at)*1000:0;
  const tickD=((sp1.t.x-sp0.t.x)%sp0.t.period+sp0.t.period)%sp0.t.period,tickSpeed=tickD/(sp1.at-sp0.at)*1000,ratio=laneSpeed?tickSpeed/laneSpeed:0;
  await b.clickText('button','Pause');await b.wait(200);const pz0=await b.eval(TICK);await b.wait(1200);const pz1=await b.eval(TICK);
  await b.clickText('button','Resume');await b.eval('document.activeElement?.blur()');await b.wait(800);const rz=await b.eval(TICK);const resumed=((rz.x-pz0.x)%pz0.period+pz0.period)%pz0.period;
  const tickNames=await b.eval("[...document.querySelectorAll('.tick-list:not(.dup) .tick-link')].map(a=>({label:a.getAttribute('aria-label')??'',sr:a.querySelectorAll('.sr-only').length}))");
  await b.clickText('button','Pause');await b.eval('document.activeElement?.blur()'); // the next checks start from the paused board, as before
  check('D8g','Ticker: about 2.5 x the lane speed; Pause freezes it in place (no jump back) and Resume continues from there; the loop copy shows only while it overflows; one accessible name per update',
    sp0.t.items>=6&&!sp0.t.fits&&sp0.t.dupShown&&ratio>=2&&ratio<=3&&pz0.x>1&&Math.abs(pz1.x-pz0.x)<1&&resumed>5&&resumed<200&&tickNames.length===sp0.t.items&&tickNames.every(n=>n.label.length>10&&n.sr===0),
    {laneSpeed:Math.round(laneSpeed*10)/10,tickSpeed:Math.round(tickSpeed*10)/10,ratio:Math.round(ratio*100)/100,ticker:sp0.t,paused:[pz0.x,pz1.x],resumedBy:Math.round(resumed),names:tickNames.slice(0,2)});
  await b.eval('document.activeElement?.blur()');await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1900,y:2});
  await b.eval("fetch('/harness/control?fail=1')");await b.clickText('button','Refresh');await waitFor("document.body.innerText.includes('Stale')");check('D9','Failed FAC refresh retains lanes, proof and last update warning',await b.eval("document.querySelectorAll('.discipline-lane').length===3&&document.querySelectorAll('.dashboard-job').length>0&&document.body.innerText.includes('Stale')"));await shot('11-dashboard-stale');await b.eval("fetch('/harness/control')");
  await b.clickText('button','Static view');check('D10','Static alternative removes duplicate moving rows',await b.eval("document.querySelectorAll('.lane-duplicate').length===0&&document.querySelectorAll('.lane-static').length===3"));await shot('12-dashboard-static');await b.clickText('button','Moving board');
  await b.click('.dash-filter-toggle');await b.setValue('#df-d','mechanical');await waitFor("document.querySelectorAll('.discipline-lane').length===1");await b.key('Escape');
  check('D11a','Escape closes the FAC filters and returns focus to the toggle',await b.eval("document.getElementById('fac-dash-filters').hidden&&document.activeElement===document.querySelector('.dash-filter-toggle')"));
  await b.clickText('button.kpi','Overdue');await waitFor("location.search.includes('focus=overdue')");await b.send('Page.reload',{ignoreCache:true});await loaded('.fac-dashboard');check('D11','FAC deep-link population and KPI focus survive reload',await b.eval("location.search.includes('discipline=mechanical')&&location.search.includes('focus=overdue')&&document.querySelectorAll('.discipline-lane').length===1"));
  await go('/fac/dashboard');await loaded('.fac-dashboard');await b.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await go('/fac/dashboard');await loaded('.dashboard-job');await b.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:1900,y:2});await b.eval('document.activeElement?.blur()');offsets=await b.eval(LANE_OFFSETS);await b.wait(1500);check('D12','Reduced motion stops continuous movement',await b.eval(`${LANE_OFFSETS}.every((v,i)=>Math.abs(v-${JSON.stringify(offsets)}[i])<1)&&document.body.innerText.includes('pages change every 8 seconds')`));await b.wait(7000);check('D13','Reduced-motion list flips a page at 8 seconds',await b.eval(`${LANE_OFFSETS}.some((v,i)=>v>${JSON.stringify(offsets)}[i]+100)`));await shot('13-dashboard-reduced-motion');await b.send('Emulation.setEmulatedMedia',{features:[]});
  await b.viewport(900,1100);await go('/eq/equipment/'+qc.id);await loaded('.current-panel');check('R1','Tablet current panel and collapsed tree fit',await fits());await shot('14-tablet-equipment');
  await b.viewport(390,844,true);await go('/fac/dashboard');await loaded('.dashboard-combined');check('R2','Phone combines lanes without auto-scroll and thumbnails stay protected',await fits()&&await b.eval("document.querySelectorAll('.lane-viewport').length===0&&document.querySelectorAll('.dashboard-combined .dashboard-job').length>0&&[...document.querySelectorAll('.proof-carousel img')].every(i=>i.src.includes('/api/v1/fac/photos/'))"));await shot('15-phone-dashboard');
  await go('/eq/fleet');await loaded('.equipment-card');check('R3','Phone fleet fits',await fits());await shot('16-phone-fleet');
  await signIn('fac','/fac/jobs/'+photoJob.id);await loaded('.fac-detail-grid');await b.clickText('button','Update progress');check('R4','Existing real FAC phone work form fits',await fits());await shot('17-phone-work-form');
  await b.viewport(1366,768);await signIn('eq','/eq/fleet');await loaded('.equipment-card');check('R5','EQ Team 1366 layout fits',await fits());await shot('18-eq-team-fleet');
  await signIn('mgmt','/fac/dashboard');await loaded('.dashboard-job');check('R6','1366 FAC layout fits',await fits());await shot('19-dashboard-1366');
  await b.viewport(1920,1080);await go('/eq/fleet?tv=1');await loaded('.tv-fleet .equipment-card');check('T3','Fleet TV mode (U1-C28) hides navigation, is read-only, keeps five KPIs and fits 1920x1080 without page scroll',await b.eval("document.body.classList.contains('dashboard-tv')&&getComputedStyle(document.querySelector('.topbar')).display==='none'&&document.querySelectorAll('.tv-fleet .kpi').length===5&&document.querySelectorAll('button.kpi').length===0&&document.querySelectorAll('.tv-fleet .equipment-card a').length===0&&document.documentElement.scrollHeight<=innerHeight+1&&[...document.querySelectorAll('.tv-fleet .active-isolated')].every(e=>getComputedStyle(e).animationDuration==='2.5s')"));await shot('21-fleet-tv-1920');
  await b.eval("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))");check('T4','Escape leaves Fleet TV mode to the normal signed-in page',await waitFor("!location.search.includes('tv=1')&&!document.body.classList.contains('dashboard-tv')&&document.querySelector('.fleet-kpis button.kpi')"));
  // FAC TV (T1) stays last before the optional soak so T2 measures the FAC Dashboard in TV mode (FDB05).
  await b.viewport(1920,1080);await go('/fac/dashboard?tv=1');await loaded('.dashboard-job');check('T1','Authenticated TV mode hides navigation and enlarges job text',await b.eval("document.body.classList.contains('dashboard-tv')&&getComputedStyle(document.querySelector('.topbar')).display==='none'&&parseFloat(getComputedStyle(document.querySelector('.dashboard-job')).fontSize)>16"));await shot('20-dashboard-tv-1920');
  const soakSeconds=Number(process.env.P09_SOAK_SECONDS??'0');
  if(soakSeconds>0){await b.send('Performance.enable');await b.send('HeapProfiler.enable');const samples=[];const started=Date.now();while(Date.now()-started<soakSeconds*1000){await b.send('HeapProfiler.collectGarbage');const metrics=await b.send('Performance.getMetrics');samples.push({elapsed:Math.round((Date.now()-started)/1000),...Object.fromEntries(metrics.metrics.filter(m=>['JSHeapUsedSize','Nodes','Documents','JSEventListeners'].includes(m.name)).map(m=>[m.name,m.value]))});fs.writeFileSync(path.join(outDir,'tv-soak-samples.json'),JSON.stringify(samples,null,2));console.log('TV soak '+samples.at(-1).elapsed+' / '+soakSeconds+' s');await b.wait(Math.min(30000,Math.max(1,soakSeconds*1000-(Date.now()-started))));}const first=samples[Math.min(2,samples.length-1)],last=samples.at(-1);const soakPage=await b.eval("location.pathname+location.search+(document.body.classList.contains('dashboard-tv')?' [tv]':'')");check('T2','30 minute authenticated FAC Dashboard TV run has bounded heap/listeners/DOM',/\/fac\/dashboard\?tv=1 \[tv\]$/.test(soakPage)&&soakSeconds>=1800&&last.JSHeapUsedSize<first.JSHeapUsedSize*1.25+2_000_000&&last.Nodes<first.Nodes*1.1+100&&last.JSEventListeners<=first.JSEventListeners+20,{seconds:soakSeconds,page:soakPage,first,last});}
  const errors=b.errors().filter(e=>!/status of (40[1349]|41[35]|422|503) |test_refresh_failure|net::ERR_ABORTED/.test(e));check('Z1','No unexpected browser exceptions',errors.length===0,{errors:errors.slice(0,5)});
} catch(e){if(browser){await browser.screenshot(path.join(outDir,'failure.png'),{fullPage:true});fs.writeFileSync(path.join(outDir,'failure-state.txt'),await browser.eval('document.body.innerText'));}check('X','Walkthrough aborted',false,{error:String(e.message).slice(0,1800)});}
finally {
 if(browser)await browser.close();portal.close();if(host){host.kill();await new Promise(r=>setTimeout(r,1500));}
 try{cli('drop');summary.dropped=true;}catch(e){summary.dropped=false;summary.dropError=String(e.message).slice(0,200);}
 const resolved=path.resolve(storage);if(!resolved.startsWith(path.resolve(os.tmpdir())+path.sep)||!path.basename(resolved).startsWith('eq-p09-walk-storage-'))throw new Error('Unsafe cleanup target');
 fs.rmSync(resolved,{recursive:true,force:true});summary.storageRemoved=!fs.existsSync(storage);
 fs.writeFileSync(path.join(outDir,'result.json'),JSON.stringify({generatedUtc:new Date().toISOString(),summary,cli:log,results},null,2));
 const failed=results.filter(r=>r.result==='FAIL').length;console.log(`${results.length-failed}/${results.length} PASS; database dropped: ${summary.dropped}`);process.exit(failed?1:0);
}
