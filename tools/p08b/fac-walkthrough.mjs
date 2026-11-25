// P08B authenticated FAC walkthrough against the real EQ host and a dedicated marked disposable LocalDB database.
// Run: node tools/p08b/fac-walkthrough.mjs docs/evidence/P08B/browser
// Test-only issuer stand-in on 5396, unchanged EQ authentication pipeline on 5397, headless Chrome on 9356.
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
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P08B', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5396, HOST_PORT = 5397, CDP_PORT = 9356;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P08BWalk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(os.tmpdir(), 'eq-p08b-walk-storage-' + run); // outside the repository and the web root
const results = [];
const log = [];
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
const KID = 'p08b-walk-' + run;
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

const portal = http.createServer((req, res) => {
  const url = new URL(req.url, ORIGIN);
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
  if (url.pathname.startsWith('/eq-maintenance')) {
    const upstream = http.request({ host: '127.0.0.1', port: HOST_PORT, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${PORTAL_PORT}` } }, (up) => {
      res.writeHead(up.statusCode ?? 502, up.headers); up.pipe(res);
    });
    upstream.on('error', () => { if (!res.headersSent) json(res, 502, { code: 'host_unavailable' }); else res.destroy(); });
    return req.pipe(upstream);
  }
  return json(res, 404, { code: 'not_found' });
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
  cli('import-equipment-types'); cli('import-mechanisms'); cli('import-parameters'); cli('register-scene-version'); cli('seed-fixtures');
  check('D1', 'Dedicated disposable SQL Server migrated with synthetic EQ fixtures', true, { database: DB });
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
  browser = await launch({port:CDP_PORT,gpu:'none'}); const b=browser; await b.viewport(1440,1000);
  const waitFor=async(expr,ms=15000)=>{const end=Date.now()+ms;while(Date.now()<end){if(await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`))return true;await b.wait(150);}return false;};
  const txt=()=>b.eval('document.body.innerText');
  const shot=async(name)=>b.screenshot(path.join(outDir,name+'.png'),{fullPage:true});
  const go=async(p)=>{await b.goto(ORIGIN+'/eq-maintenance'+p);await waitFor("!document.body.innerText.includes('Loading FAC')");};
  const signIn=async(user,to)=>{await b.goto(ORIGIN+'/harness/sign-in?user='+user+'&to='+encodeURIComponent('/eq-maintenance'+to));await waitFor("document.querySelector('h1')");};
  const set=async(label,value,scope='document')=>{const ok=await b.eval(`(()=>{const root=${scope};const l=[...root.querySelectorAll('label.admin-field')].find(x=>x.querySelector('.admin-label')?.textContent.trim()===${JSON.stringify(label)});const e=l?.querySelector('input,select,textarea');if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`);if(!ok)throw new Error('No field '+label);await b.wait(100);};
  const api=(method,p,body,key)=>b.eval(`(async()=>{const c=await(await fetch('/auth/csrf')).json();const r=await fetch('/eq-maintenance/api/v1'+${JSON.stringify(p)},{method:${JSON.stringify(method)},headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':${JSON.stringify(key??crypto.randomUUID())}},body:${body===undefined?'undefined':JSON.stringify(JSON.stringify(body))}});return {status:r.status,body:await r.json().catch(()=>null)}})()`);
  const today=new Date(Date.now()+330*60000).toISOString().slice(0,10);
  const need=(r,status)=>{if(r.status!==status)throw new Error(`Expected ${status}, got ${r.status} ${JSON.stringify(r.body).slice(0,300)}`);return r.body;};
  await signIn('admin','/admin/fac/import'); await b.clickText('button','Preview import');
  if(!await waitFor("document.querySelectorAll('[data-testid=fac-import-preview] tbody tr').length===114",30000))throw new Error('Preview did not render');
  const preview=need(await api('POST','/admin/fac/import/preview',{source:'bundled'}),200);
  check('I1','Admin UI previews every supplied row, all seven source issues and source checksum',preview.rows.length===114&&preview.knownSourceIssues.length===7&&preview.sheetSha256==='a7ee8c710cd4ed379d594b659b096f0aefe07c8e6fafcafed63c3b06bea5e6d0');
  fs.writeFileSync(path.join(outDir,'supplied-preview.json'),JSON.stringify(preview,null,2)); await shot('01-import-preview');
  check('I2','Preview writes no jobs',(await api('GET','/fac/jobs?limit=200')).body.total===0);
  await b.clickText('button','Confirm import'); if(!await waitFor("document.body.innerText.includes('Import confirmed:')",30000))throw new Error('Import confirm failed');
  let jobs=need(await api('GET','/fac/jobs?limit=200&state=all'),200).items;
  check('I3','Admin confirmation persists 114 jobs with blank/split/hold opening rules',jobs.length===114&&jobs.find(j=>j.sourceRow===14).status==='onHold'&&jobs.find(j=>j.sourceRow===37).quantity===1);await shot('02-import-confirmed');
  const again=need(await api('POST','/admin/fac/import/preview',{source:'bundled'}),200);
  const repeat=need(await api('POST','/admin/fac/import/confirm',{source:'bundled',previewHash:again.previewHash,resolutions:[]}),200);
  check('I4','Safe repeat creates no duplicate or opening-history reset',repeat.counts.created===0&&repeat.counts.openingReset===0);
  // Admin master editor after import (same source rerun must preserve date, quantity and identity).
  const master=jobs.find(j=>j.sourceRow===3);
  await go('/fac/jobs/'+master.id); await b.clickText('button','Edit job details');await set('Job name','Admin revised weighbridge');await b.clickText('button','Save');
  if(!await waitFor("document.querySelector('h1')?.textContent.startsWith('Admin revised weighbridge')"))throw new Error('Master edit failed');
  check('I5','Master edit is persisted with stable source identity',(await api('GET','/fac/jobs/'+master.id)).body.job.sourceRow===3);await shot('03-master-edit');
  // Browser upload of a revised schema (source copy stays untouched), with an explicit conflict resolution.
  const revised=JSON.parse(fs.readFileSync(path.join(root,'documents/prompt-pack/reference/fac-job-list.json'),'utf8'));
  revised.jobs.find(j=>j.sourceRow===3).name='Source revised weighbridge';
  const upload=await b.eval(`(async()=>{const c=await(await fetch('/auth/csrf')).json();const f=new FormData();f.append('file',new File([${JSON.stringify(JSON.stringify(revised))}],'revision.json',{type:'application/json'}));const r=await fetch('/eq-maintenance/api/v1/admin/fac/import/uploads',{method:'POST',headers:{'X-CICT-CSRF':c.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:f});return {status:r.status,body:await r.json()}})()`);
  const source={uploadId:need(upload,201).uploadId}; const conflict=need(await api('POST','/admin/fac/import/preview',{source}),200);
  const conflictRow=conflict.rows.find(j=>j.sourceRow===3);
  const keep=need(await api('POST','/admin/fac/import/confirm',{source,previewHash:conflict.previewHash,resolutions:[{sourceRow:3,splitIndex:null,resolution:'keepAdmin'}]}),200);
  check('I6','Revised source conflict keepAdmin preserves Admin values',conflictRow.action==='conflict'&&(await api('GET','/fac/jobs/'+master.id)).body.job.name==='Admin revised weighbridge'&&keep.counts.conflicts===1);
  const take=need(await api('POST','/admin/fac/import/confirm',{source,previewHash:conflict.previewHash,resolutions:[{sourceRow:3,splitIndex:null,resolution:'takeSource'}]}),200);
  check('I7','Explicit takeSource updates existing identity and records source metadata',take.counts.updated===1&&(await api('GET','/fac/jobs/'+master.id)).body.job.name==='Source revised weighbridge');
  // Phone-first partial progress with a real photo chosen in the form.
  const recurring=jobs.find(j=>j.sourceRow===2); await signIn('fac','/fac/jobs/'+recurring.id);await b.viewport(390,844,true);await b.clickText('button','Update progress');await set('Quantity done now','1');await set('Note (optional)','Phone inspection (synthetic)');
  await b.eval(`(()=>{const canvas=document.createElement('canvas');canvas.width=2400;canvas.height=1600;canvas.getContext('2d').fillRect(0,0,2400,1600);canvas.toBlob(blob=>{const d=new DataTransfer();for(let i=1;i<=5;i++)d.items.add(new File([blob],i===1?'inspection.png':'inspection-'+i+'.png',{type:'image/png'}));const e=document.querySelector('.fac-update input[type=file]');e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));},'image/png');})()`);
  if(!await waitFor("document.body.innerText.includes('inspection-5.png')",30000))throw new Error('Photo staging failed');
  check('B1','Phone update offers camera capture and staged resized image',await b.eval("document.querySelector('.fac-update input[type=file]').getAttribute('capture')==='environment'")&&(await txt()).includes('1920×1280'));
  check('B2','Phone page fits viewport without horizontal overflow',await b.eval('document.documentElement.scrollWidth<=innerWidth+1'));await shot('04-phone-progress-photo');
  await b.clickText('button','Save update');if(!await waitFor("!document.querySelector('.fac-update')",20000))throw new Error('Progress save failed');
  let detail=need(await api('GET','/fac/jobs/'+recurring.id),200);const partial=detail.timeline.find(t=>t.entry==='update'&&t.kind==='progress');const photo=partial.photos[0];
  check('B3','Partial progress and protected thumbnail persist after reopening',detail.job.currentCycle.completedQuantity===346&&partial.photos.length===5&&photo.width===1920);await go('/fac/jobs/'+recurring.id);await waitFor("document.querySelector('.fac-photo img')");await shot('05-phone-timeline');

  await b.eval(`(()=>{const c=document.createElement('canvas');c.width=800;c.height=600;c.getContext('2d').fillRect(0,0,800,600);c.toBlob(blob=>{const d=new DataTransfer();d.items.add(new File([blob],'job-picture.png',{type:'image/png'}));const e=document.querySelector('.fac-picture input[type=file]');e.files=d.files;e.dispatchEvent(new Event('change',{bubbles:true}));},'image/png');})()`);
  if(!await waitFor("document.body.innerText.includes('job-picture.png')",20000))throw new Error('Job picture staging failed');await b.clickText('button','Save picture');await waitFor("document.querySelector('.fac-picture-img')");
  check('B3-picture','Phone job picture persists beside five completion photos',need(await api('GET','/fac/jobs/'+recurring.id),200).job.jobPicture!==null);await shot('05a-phone-job-picture');
  await b.clickText('button','Update progress');await b.clickText('label','All done');await b.clickText('button','Save update');
  check('B4','Completion requires a visible confirmation',await waitFor("document.querySelector('button[type=submit]')?.textContent==='Confirm completion'"));await shot('06-completion-confirmation');await b.clickText('button','Confirm completion');await waitFor("!document.querySelector('.fac-update')");
  detail=need(await api('GET','/fac/jobs/'+recurring.id),200);
  check('B5','Recurring completion records last done, next due, previous cycle',detail.job.lastDoneOn===today&&detail.previousCycles.length===1&&detail.job.currentCycle.progressQuantity===0);
  await b.clickText('button','Update progress');check('B6','Next-cycle form starts with the new cycle remainder',(await txt()).includes('414 remaining'));await b.clickText('button','Cancel');
  // Same-day own undo in the timeline, then hold/release with reason.
  await b.clickText('button','Undo my update');await waitFor("document.querySelector('#approval-reason-form textarea')");
  await set('Reason','Synthetic completion entered prematurely',"document.querySelector('#approval-reason-form')");
  await b.clickText('dialog[open] button','Continue');
  const pendingUndo = await waitFor("document.body.innerText.includes('Awaiting approval')");
  const completionBeforeApproval = need(await api('GET','/fac/jobs/'+recurring.id),200).job.lastDoneOn===today;
  await signIn('admin','/approvals');
  await waitFor("[...document.querySelectorAll('.approval-card h3')].some(node=>node.textContent.startsWith('Undo FAC progress'))");
  await b.clickText('.approval-card button','Approve');await b.clickText('dialog[open] button','Approve');
  await waitFor("!document.querySelector('dialog[open]') && document.body.innerText.includes('No requests for your decision.')");
  await signIn('fac','/fac/jobs/'+recurring.id);
  check('B7','Same-day own completion undo waits for approval, then restores partial progress and original due',pendingUndo&&completionBeforeApproval&&need(await api('GET','/fac/jobs/'+recurring.id),200).job.currentCycle.completedQuantity===346);
  /* Repair-U2: Hold opens the U1 dialog with a Reason textarea */await b.clickText('button','Hold');await waitFor("document.querySelector('dialog[open] textarea')");await b.eval(`(()=>{const e=document.querySelector('dialog[open] textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'Awaiting safe access (synthetic)');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);await b.wait(150);await b.clickText('button','Put on hold');await waitFor("document.body.innerText.includes('On hold: Awaiting safe access')");
  check('B8','Hold requires and persists reason',need(await api('GET','/fac/jobs/'+recurring.id),200).job.status==='onHold');await shot('07-phone-hold');await b.clickText('button','Release hold');await waitFor("!document.body.innerText.includes('On hold: Awaiting safe access')");
  // Daily and weekly one-tap actions.
  for(const [freq,label] of [['daily','Done today'],['weekly','Done this week']]){const j=jobs.find(j=>j.frequency?.code===freq);await go('/fac/jobs/'+j.id);await b.clickText('button',label);/* Repair-U2: U1 header actions (.actions) */await waitFor("!!document.querySelector('.actions')&&![...document.querySelectorAll('.actions button')].some(x=>x.textContent.includes("+JSON.stringify(label)+"))");check('B9-'+freq,label+' persists exactly once',need(await api('GET','/fac/jobs/'+j.id),200).job.status==='completed');}
  // One-time job creation by FAC Team through the short form.
  await go('/fac/jobs');await b.clickText('button','Add one-time job');const addScope="document.querySelector('dialog[aria-labelledby=add-fac-title][open]')";/* Repair-U2: U1 Add one-time job dialog; required labels carry " *" */await set('Discipline *','civil',addScope);await set('Type *','inspection',addScope);await set('Job name *','Synthetic one-time inspection',addScope);await set('Frequency *','as-required',addScope);await b.clickText('button','Save job');if(!await waitFor("document.querySelector('h1')?.textContent.startsWith('Synthetic one-time inspection')",30000))throw new Error('One-time creation did not navigate: '+(await txt()).slice(-1600));const oneId=await b.eval('location.pathname.split("/").pop()');summary.oneTimeCreated=need(await api('GET','/fac/jobs/'+oneId),200).job;await shot('debug-one-time-created');if(!await waitFor("[...document.querySelectorAll('button')].some(e=>e.textContent==='Update progress')"))throw new Error('One-time update action missing: '+(await txt()).slice(-1500));await b.clickText('button','Update progress');await b.clickText('button','Save update');await b.clickText('button','Confirm completion');await waitFor("!document.querySelector('.fac-update')");check('B10','FAC Team creates and completes one-time job; it closes',need(await api('GET','/fac/jobs/'+oneId),200).job.state==='closed');
  // Filters survive reload; filtered export uses precisely the same list population.
  await b.viewport(1440,1000);await go('/fac/jobs?view=all&layout=list&discipline=electrical&q=weighbridge');await waitFor("document.querySelector('[data-testid=fac-list]')||document.body.innerText.includes('No FAC jobs')");const before=await b.eval('location.search');await go('/fac/jobs'+before);check('B11','Filters/search remain in the URL after reload',await b.eval("location.search.includes('discipline=electrical')&&document.querySelector('input[placeholder=\"Job, number or PIC\"]')?.value==='weighbridge'"));await shot('08-filtered-jobs');
  const exported=await b.eval(`(async()=>{const u=document.querySelector('a[download]').getAttribute('href');const r=await fetch(u);return {status:r.status,rows:Number(r.headers.get('x-export-rows')),length:(await r.arrayBuffer()).byteLength}})()`);const filtered=need(await api('GET','/fac/jobs?discipline=electrical&q=weighbridge'),200);check('B12','UI Excel link exports exactly the filtered rows',exported.status===200&&exported.rows===filtered.total&&exported.length>1000);
  // Read-only and denied operations use real authentication and Access evaluation.
  for(const role of ['mgmt','eq']){await signIn(role,'/fac/jobs/'+recurring.id);check('A1-'+role,'FAC writes denied for '+role,(await api('POST','/fac/jobs/'+recurring.id+'/hold',{version:detail.job.version,reason:'probe'})).status===403&&!(await txt()).includes('Update progress'));}
  await signIn('mgmt','/fac/jobs/'+recurring.id);await shot('09-management-read-only');
  await signIn('fac','/admin/fac/import');check('A2','FAC Team Admin page and import API denied',(await api('POST','/admin/fac/import/preview',{source:'bundled'})).status===403&&!(await txt()).includes('Confirm import'));await shot('10-fac-admin-denied');
  await signIn('admin','/fac/jobs/'+recurring.id);const eqExport=await b.eval(`(async()=>{const r=await fetch('/eq-maintenance/api/v1/exports/eq-status.xlsx?type=QC');return {status:r.status,rows:Number(r.headers.get('x-export-rows')),bytes:(await r.arrayBuffer()).byteLength}})()`);check('E1','Manual status export includes all 14 QC fixture records',eqExport.status===200&&eqExport.rows===14&&eqExport.bytes>1000);await b.clickText('summary','Correct the current cycle');await set('Update',partial.id);await set('New quantity','2');await set('Reason (required)','Corrected inspection count (synthetic)');await b.clickText('button','Save correction');await waitFor("document.body.innerText.includes('Admin correction of cycle')");
  check('B13-editor','One master editor remains after an Admin version refresh',await b.eval("[...document.querySelectorAll('button')].filter(e=>e.textContent==='Edit job details').length===1"));const corrected=need(await api('GET','/fac/jobs/'+recurring.id),200);check('B13','Admin correction preserves old/new quantity in timeline',corrected.timeline.some(t=>t.entry==='correction'&&t.items.some(i=>i.field==='quantity'&&i.before===1&&i.after===2)));await shot('11-admin-correction');
  const locked=need(await api('POST','/admin/fac/import/preview',{source:'bundled'}),200);const refused=await api('POST','/admin/fac/import/confirm',{source:'bundled',previewHash:locked.previewHash,resolutions:[]});check('I8','Import refusal persists after first progress even when completion undone',locked.locked&&refused.status===409&&refused.body.code==='import_locked_by_progress');
  const photoRead=await b.eval(`(async()=>{const r=await fetch(${JSON.stringify(photo.fullUrl)});return {status:r.status,type:r.headers.get('content-type'),cache:r.headers.get('cache-control')}})()`);check('A3','Protected photo streams only through authorized endpoint',photoRead.status===200&&photoRead.type==='image/jpeg'&&photoRead.cache.includes('private'));
  await b.goto(ORIGIN+'/harness/sign-out?to='+encodeURIComponent('/eq-maintenance/fac/jobs/'+recurring.id));const noAuth=await b.eval(`(async()=>{const r=await fetch(${JSON.stringify(photo.fullUrl)});return r.status})()`);check('A4','Photo content denied after sign-out',noAuth===401);
  const errors=b.errors().filter(e=>!/status of (40[1349]|41[35]|422|503) /.test(e));check('B14','No unexpected browser console exceptions',errors.length===0,{errors:errors.slice(0,5)});
} catch(e){if(browser){await browser.screenshot(path.join(outDir,'failure.png'),{fullPage:true});fs.writeFileSync(path.join(outDir,'failure-state.txt'),await browser.eval('document.body.innerText'));}check('X','Walkthrough aborted',false,{error:String(e.message).slice(0,1800)});}
finally {
 if(browser)await browser.close();portal.close();if(host){host.kill();await new Promise(r=>setTimeout(r,1500));}
 try{cli('drop');summary.dropped=true;}catch(e){summary.dropped=false;summary.dropError=String(e.message).slice(0,200);}
 const resolved=path.resolve(storage);if(!resolved.startsWith(path.resolve(os.tmpdir())+path.sep)||!path.basename(resolved).startsWith('eq-p08b-walk-storage-'))throw new Error('Unsafe cleanup target');
 fs.rmSync(resolved,{recursive:true,force:true});summary.storageRemoved=!fs.existsSync(storage);
 fs.writeFileSync(path.join(outDir,'result.json'),JSON.stringify({generatedUtc:new Date().toISOString(),summary,cli:log,results},null,2));
 const failed=results.filter(r=>r.result==='FAIL').length;console.log(`${results.length-failed}/${results.length} PASS; database dropped: ${summary.dropped}`);process.exit(failed?1:0);
}
