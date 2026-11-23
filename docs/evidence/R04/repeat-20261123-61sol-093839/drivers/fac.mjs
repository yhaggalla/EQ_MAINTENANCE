// P08B authenticated FAC walkthrough against the real EQ host and a dedicated marked disposable LocalDB database.
// Run: node tools/p08b/fac-walkthrough.mjs docs/evidence/P08B/browser
// Test-only issuer stand-in on 5426, unchanged EQ authentication pipeline on 5427, headless Chrome on 9386.
// Loads the real supplied FAC JSON via Admin preview/confirmation, plus clearly synthetic EQ fixtures and progress/photos.
// Checks phone and desktop workflows with the shared HttpOnly cookie, CSRF and Origin. No Portal repository changes.
// Keys, tokens and runtime credentials stay in memory. Finally stops its processes, drops its database and deletes its own store.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../../tools/p03/cdp.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P08B', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5426, HOST_PORT = 5427, CDP_PORT = 9386;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_RepeatR04Fac_${run}`;
const CONNECTION = `Server=(localdb)\\MSSQLLocalDB;Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
const cliDll = path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(os.tmpdir(), 'eq-repeat-r04-fac-storage-' + run); // outside the repository and the web root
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
  host = spawn('dotnet', [hostDll], { cwd: hostDir, env: { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`,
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
  // Independent R04 probes. Uses only the real application's authorized HTTP APIs.
  await signIn('admin','/admin/fac/import');
  const preview=need(await api('POST','/admin/fac/import/preview',{source:'bundled'}),200);
  need(await api('POST','/admin/fac/import/confirm',{source:'bundled',previewHash:preview.previewHash,resolutions:[]}),200);
  const lists=need(await api('GET','/fac/lists'),200);
  const daily=lists.frequencies.find(x=>x.cycleBasis==='period'&&x.intervalDays===1);
  const running=lists.frequencies.find(x=>x.kind==='runningHours');
  const create=async(name,freq,quantity)=>need(await api('POST','/fac/jobs',{disciplineCode:lists.disciplines[0].code,typeCode:lists.types[0].code,name,frequencyCode:freq.code,quantity,kind:'recurring'}),201);
  const dailyJob=await create('R04 SYN daily correction probe',daily,1);
  const dj=dailyJob.job??dailyJob;
  const done=need(await api('POST',`/fac/jobs/${dj.id}/done-today`,{periodStart:today,cycleVersion:null}),201);
  const cycles=need(await api('GET',`/fac/jobs/${dj.id}/cycles`),200);
  const cycle=cycles.items.find(x=>x.periodStart===today);
  const yesterday=new Date(Date.parse(today+'T12:00:00Z')-86400000).toISOString().slice(0,10);
  const correctionBody={version:cycle.version,reason:'R04 synthetic date correction',updates:[{updateId:done.update.id,workDate:yesterday}]};
  const correction=await api('POST',`/admin/fac/cycles/${cycle.id}/corrections`,correctionBody);
  const dailyAfter=need(await api('GET',`/fac/jobs/${dj.id}`),200);
  const cyclesAfter=need(await api('GET',`/fac/jobs/${dj.id}/cycles`),200);
  const dailyEvidence={today,yesterday,jobId:dj.id,cycleBefore:cycle,request:correctionBody,response:correction,after:dailyAfter,cycles:cyclesAfter};
  fs.writeFileSync(path.join(outDir,'daily-correction.json'),JSON.stringify(dailyEvidence,null,2));
  check('R04-DATE','A correction cannot leave yesterday work completing today daily cycle',correction.status===422&&correction.body?.code==='date_outside_cycle'&&cyclesAfter.items.find(x=>x.id===cycle.id)?.completedOn===today&&!dailyAfter.timeline.some(x=>x.entry==='correction'),{status:correction.status,jobStatus:dailyAfter.job.status,currentCycle:dailyAfter.job.currentCycle,correctedCycle:cyclesAfter.items.find(x=>x.id===cycle.id)});
  await go('/fac/jobs/'+dj.id);await shot('daily-date-after-correction');

  const runningJob=await create('R04 SYN running-hours correction probe',running,2);
  const rj=runningJob.job??runningJob;
  const rd=need(await api('GET',`/fac/jobs/${rj.id}`),200);
  const partial=need(await api('POST',`/fac/jobs/${rj.id}/progress`,{cycleId:rd.job.currentCycle.id,cycleVersion:rd.job.currentCycle.version,quantity:1,workDate:today,confirmCompletion:false}),201);
  const beforeComplete=need(await api('GET',`/fac/jobs/${rj.id}`),200);
  const cc=beforeComplete.job.currentCycle;
  const normalNoDue=await api('POST',`/fac/jobs/${rj.id}/progress`,{cycleId:cc.id,cycleVersion:cc.version,allDone:true,workDate:today,confirmCompletion:true});
  const runningBody={version:cc.version,reason:'R04 synthetic quantity correction and completion',updates:[{updateId:partial.update.id,quantity:2}],cycle:{complete:true}};
  const adminComplete=await api('POST',`/admin/fac/cycles/${cc.id}/corrections`,runningBody);
  const runningAfter=need(await api('GET',`/fac/jobs/${rj.id}`),200);
  fs.writeFileSync(path.join(outDir,'running-hours-correction.json'),JSON.stringify({jobId:rj.id,normalNoDue,request:runningBody,response:adminComplete,after:runningAfter},null,2));
  check('R04-DUE','Admin correction completion preserves running-hours next-due requirement',adminComplete.status===422&&adminComplete.body?.code==='next_due_required'&&normalNoDue.status===422&&runningAfter.job.currentCycle.progressQuantity===1&&!runningAfter.previousCycles.length&&!runningAfter.timeline.some(x=>x.entry==='correction'),{normalStatus:normalNoDue.status,normalCode:normalNoDue.body?.code,correctionStatus:adminComplete.status,nextCycle:runningAfter.job.currentCycle});
  await go('/fac/jobs/'+rj.id);
  await b.clickText('summary','Correct the current cycle');
  await set('Update',partial.update.id,'document.querySelector(".fac-correct")');
  await set('New quantity','2','document.querySelector(".fac-correct")');
  await b.clickText('.fac-correct label.admin-check','Complete');
  await waitFor("document.querySelector('.fac-correct input[required][type=date]')");
  await set('Reason (required)','Verified running-hours work','document.querySelector(".fac-correct")');
  const tomorrow=new Date(Date.parse(today+'T12:00:00Z')+86400000).toISOString().slice(0,10);
  await set('Next due date',today,'document.querySelector(".fac-correct")');
  await b.clickText('button','Save correction');
  const rejected=await waitFor("document.body.innerText.includes('after the effective completion date')");
  check('REPAIR-R04-DUE-UI-REJECT','The Admin form displays the server refusal for a due date on the effective completion date',rejected);
  await set('Next due date',tomorrow,'document.querySelector(".fac-correct")');
  await shot('running-hours-admin-next-due');
  await b.clickText('button','Save correction');
  await waitFor("document.body.innerText.includes('Admin correction of cycle')");
  const successful=need(await api('GET','/fac/jobs/'+rj.id),200);
  check('REPAIR-R04-DUE-UI-PASS','Admin form saves the audited correction and due date on its successor',
    successful.previousCycles[0]?.completedOn===today&&successful.job.currentCycle.dueOn===tomorrow&&successful.job.currentCycle.dueBasis==='enteredAtCompletion'
    &&successful.timeline.some(x=>x.entry==='correction'&&x.items.some(i=>i.field==='nextDueOn'&&i.after===tomorrow)),{completion:successful.previousCycles[0],successor:successful.job.currentCycle});
  fs.writeFileSync(path.join(outDir,'running-hours-valid-correction.json'),JSON.stringify(successful,null,2));
  await shot('running-hours-after-correction');

  // Exact current UI inventory for AM08, without substituting synthetic component history.
  const fleet=need(await api('GET','/fleet'),200);
  const qc=fleet.groups.flatMap(x=>x.items).find(x=>x.code==='SYN-QC01');
  await signIn('mgmt','/eq/equipment/'+qc.id);
  await waitFor("document.querySelector('.current-panel input[type=search]') && document.querySelector('.workbook-filter input')");
  const inventory=await b.eval(`(()=>({text:document.body.innerText,treeDefaultOpen:document.querySelector('.mechanism-drawer')?.open,checkboxes:[...document.querySelectorAll('input[type=checkbox]')].map(x=>({label:x.closest('label')?.textContent,checked:x.checked})),panelSearchInputs:document.querySelectorAll('.current-panel input[type=search]').length,tabs:[...document.querySelectorAll('.current-tabs button')].map(x=>x.textContent)}))()`);
  fs.writeFileSync(path.join(outDir,'equipment-ui-inventory.json'),JSON.stringify(inventory,null,2));
  check('R04-AM08','Approved workbook control and scoped current-panel search exist',inventory.checkboxes.some(x=>/Excel items only/i.test(x.label??'')&&x.checked)&&inventory.panelSearchInputs>0,inventory);

  // Save API reload evidence after a fresh host process using exactly the same marked database.
  host.kill();await new Promise(r=>setTimeout(r,1200));
  host=spawn('dotnet',[hostDll],{cwd:hostDir,env:{...process.env,ASPNETCORE_ENVIRONMENT:'Development',ASPNETCORE_URLS:`http://127.0.0.1:${HOST_PORT}`,ConnectionStrings__EqMaintenance:CONNECTION,EqStorage__RootPath:storage,EqHost__CanonicalOrigin:ORIGIN,SharedAuth__Issuer:ORIGIN+'/auth',SharedAuth__JwksAddress:ORIGIN+'/auth/.well-known/jwks.json',SharedAuth__AccessCookieName:'CictEng.Access.Dev',SharedAuth__AllowInsecureHttpForDevelopment:'true',EqProvisioning__Enabled:'true',EqProvisioning__Credential:CREDENTIAL},stdio:['ignore','ignore','ignore']});
  for(let i=0;i<80;i++){try{if((await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status===200)break;}catch{}await new Promise(r=>setTimeout(r,300));}
  await signIn('admin','/fac/jobs/'+rj.id);
  const persisted=need(await api('GET',`/fac/jobs/${rj.id}`),200);
  fs.writeFileSync(path.join(outDir,'after-host-restart.json'),JSON.stringify(persisted,null,2));
  check('R04-RESTART','Correction result is persisted across fresh host startup',persisted.job.id===rj.id&&persisted.previousCycles[0]?.completedOn===today&&persisted.job.currentCycle.dueOn===tomorrow,{job:persisted.job,previousCycles:persisted.previousCycles});

} catch(e){if(browser){await browser.screenshot(path.join(outDir,'failure.png'),{fullPage:true});fs.writeFileSync(path.join(outDir,'failure-state.txt'),await browser.eval('document.body.innerText'));}check('X','Walkthrough aborted',false,{error:String(e.message).slice(0,1800)});}
finally {
 if(browser)await browser.close();portal.close();if(host){host.kill();await new Promise(r=>setTimeout(r,1500));}
 try{cli('drop');summary.dropped=true;}catch(e){summary.dropped=false;summary.dropError=String(e.message).slice(0,200);}
 const resolved=path.resolve(storage);if(!resolved.startsWith(path.resolve(os.tmpdir())+path.sep)||!path.basename(resolved).startsWith('eq-repeat-r04-fac-storage-'))throw new Error('Unsafe cleanup target');
 fs.rmSync(resolved,{recursive:true,force:true});summary.storageRemoved=!fs.existsSync(storage);
 fs.writeFileSync(path.join(outDir,'result.json'),JSON.stringify({generatedUtc:new Date().toISOString(),summary,cli:log,results},null,2));
 const failed=results.filter(r=>r.result==='FAIL').length;console.log(`${results.length-failed}/${results.length} PASS; database dropped: ${summary.dropped}`);process.exit(failed?1:0);
}
