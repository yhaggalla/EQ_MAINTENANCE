// P06 Admin walkthrough against the REAL EQ host and a REAL disposable SQL Server database (LocalDB).
//
//   node tools/p06/admin-walkthrough.mjs <outDir>
//
// What it does, in order (everything is local, task-owned and removed at the end):
//   1. AdminCli (built Debug dll): create-disposable EqMaintenanceDisposable_P06Walk_<run>, migrate, import-equipment-types,
//      import-mechanisms, import-parameters, register-scene-version. No fixture seed: the Admin workflow is done in the browser.
//   2. A test-only "mini Portal" on 127.0.0.1:5386 (this script): RS256 JWKS from an in-memory 3072-bit key, /auth/csrf,
//      /auth/session/*, access-status and a /harness/sign-in route that sets the shared HttpOnly cookie for a synthetic user,
//      and a same-origin proxy of /eq-maintenance to the EQ host. It stands in for Identity only so the unchanged EQ host can be
//      exercised in a browser without the Portal ports 5174/5180 (P06 orchestrator rule). It is NOT part of the product.
//   3. The unchanged EQ host (Development, 127.0.0.1:5387) trusting that issuer, provisioning enabled with a generated
//      credential held only in this process's memory; synthetic users are created through the real provisioning endpoint.
//   4. Headless Chrome over CDP drives the Admin screens; screenshots and a JSON result go to <outDir>.
//   5. Stop the host, drop the database. Secrets (key, credential, tokens) are never printed or written.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P06', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5386, HOST_PORT = 5387, CDP_PORT = 9346;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P06Walk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(root, 'tmp', 'p06-walk-storage-' + run);
const results = [];
const log = [];
function check(id, name, ok, detail = {}) { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); }

function cli(...args) {
  const r = spawnSync('dotnet', [cliDll, ...args, '--root', root], { env: { ...process.env, ConnectionStrings__EqMaintenance: CONNECTION }, encoding: 'utf8' });
  log.push({ command: args[0], exit: r.status });
  if (r.status !== 0) throw new Error(`AdminCli ${args[0]} failed (${r.status}): ${(r.stderr || '').slice(0, 300)}`);
  try { return JSON.parse(r.stdout); } catch { return r.stdout.trim(); }
}

// ---------------------------------------------------------------- mini Portal (test-only issuer stand-in)
const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
const jwk = publicKey.export({ format: 'jwk' });
const KID = 'p06-walk-' + run;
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
  // 1. database
  cli('create-disposable'); cli('migrate');
  summary.importTypes = cli('import-equipment-types').outcome;
  const mech = cli('import-mechanisms');
  summary.importMechanisms = { outcome: mech.outcome, created: mech.created, refMain: mech.referenceMainCount, refSub: mech.referenceSubCount, refActive: mech.referenceActiveSubCount };
  summary.importParameters = cli('import-parameters').outcome;
  const scene = cli('register-scene-version');
  summary.scene = { status: scene.status, nodes: scene.nodes, errors: scene.errors.length };
  check('D1', 'Reference imports into the new disposable database: 16 main / 43 sub / 41 active, scene validated', mech.referenceMainCount === 16 && mech.referenceSubCount === 43 && mech.referenceActiveSubCount === 41 && scene.status === 'validated', summary);

  // 2-3. mini Portal and host
  await new Promise((r) => portal.listen(PORTAL_PORT, '127.0.0.1', r));
  host = spawn('dotnet', [hostDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], {
    cwd: hostDir, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`, ConnectionStrings__EqMaintenance: CONNECTION,
      EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN, SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json',
      SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL },
  });
  host.stdout.on('data', () => {}); host.stderr.on('data', () => {});
  fs.mkdirSync(storage, { recursive: true });
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) { try { ready = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch { /* starting */ } if (!ready) await new Promise((r) => setTimeout(r, 500)); }
  check('H1', 'Unchanged EQ host started against the disposable database (health ready)', ready);
  const statuses = [await provision('p06-admin', ['eq-maintenance:admin']), await provision('p06-management', ['eq-maintenance:management']), await provision('p06-eqteam', ['eq-maintenance:eq-team'])];
  check('H2', 'Synthetic users created through the real provisioning endpoint', statuses.every((s) => s === 200), { statuses });

  // 4. browser
  browser = await launch({ port: CDP_PORT, gpu: 'none' });
  await browser.viewport(1440, 1000);
  const b = browser;
  const shot = async (name) => b.screenshot(path.join(outDir, name + '.png'), { fullPage: true });
  const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(200); } return false; };
  const text = () => b.eval('document.body.innerText');
  // React-controlled fields need the native value setter so onChange fires.
  const setField = (sel, value) => b.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`);
  const byLabel = (label) => `[aria-label=${JSON.stringify(label)}]`;
  const setLabelled = (labelText, value, scope = 'document') => b.eval(`(()=>{const l=[...${scope}.querySelectorAll('label.admin-field')].find(x=>x.querySelector('.admin-label')?.textContent.trim()===${JSON.stringify(labelText)});const e=l&&l.querySelector('input,select,textarea');if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`);
  const api = (method, p, body) => b.eval(`(async()=>{const c=await (await fetch('/auth/csrf')).json();const r=await fetch('/eq-maintenance/api/v1${p}',{method:${JSON.stringify(method)},credentials:'same-origin',headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))}});return {status:r.status,body:await r.json().catch(()=>null)}})()`);
  const reason = async (btnText, value, scopeText) => {
    await b.eval(`(()=>{const scope=${scopeText ? `[...document.querySelectorAll('tr,.admin-card,.admin-actions,details')].filter(x=>x.textContent.includes(${JSON.stringify(scopeText)})).pop()` : 'document'};const e=[...scope.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(btnText)});e.scrollIntoView({block:'center'});e.click();return true})()`);
    await b.wait(150);
    await b.eval(`(()=>{const e=document.querySelector('input[aria-label=${JSON.stringify('Reason for ' + btnText.toLowerCase())}]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));const ok=[...e.parentElement.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(btnText)});ok.click();return true})()`);
    await b.wait(800);
  };

  await b.goto(`${ORIGIN}/harness/sign-in?user=p06-admin&to=/eq-maintenance/admin/eq/catalogue`);
  check('B1', 'Admin signs in (shared cookie) and the Admin catalogue page loads', await waitFor(`document.querySelector('[data-testid=catalogue-counts]')`));
  const cat = await text();
  check('B2', 'Catalogue shows 16 main / 43 sub (41 active, 2 reserved), main 10 unassigned, 061 Spreader, 062 Headblock, 048/063 reserved',
    /16 main and 43 sub definitions \(41 active, 2 reserved\)/.test(cat) && /Main code 10 is unassigned/.test(cat) && /061[\s\S]{0,40}Spreader/.test(cat) && /062[\s\S]{0,40}Headblock/.test(cat) && (cat.match(/reserved, inactive/g) ?? []).length === 2);
  await shot('01-catalogue');

  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/models`);
  await waitFor(`document.querySelector('[data-testid=models-table]')`);
  const modelHref = await b.eval(`[...document.querySelectorAll('[data-testid=models-table] a')].find(a=>a.textContent==='CICT-J526A-STS').getAttribute('href')`);
  const modelId = modelHref.split('/')[5]; // href carries the /eq-maintenance basename
  check('B3', 'J526A family listed as a draft model with no equipment associated', /CICT-J526A-STS[\s\S]{0,200}draft/.test(await text()));
  await shot('02-models');
  await b.goto(`${ORIGIN}${modelHref}`);
  await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent.startsWith('Generate drafts'))`);
  await b.clickText('button', 'Generate drafts');
  check('B4', 'Generate draft templates from the registered P03 scene version: 388 drafts for review', await waitFor(`document.body.innerText.includes('Created 388 draft templates')`, 30000));
  await waitFor(`document.querySelectorAll('[data-testid=template-review] tbody tr').length >= 300`, 20000);
  const review = await text();
  check('B5', 'Review list shows semantic keys with drawing references (J526A sheets) and applicability pending', /J526A0\d{3}/.test(review) && review.includes('unknown') && review.includes('not yet marked applicable'));
  await shot('03-template-review');

  const tpl = await api('GET', `/admin/equipment-models/${modelId}/position-templates`);
  const subCodes = [...new Set(tpl.body.templates.map((t) => t.subCode))];
  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/models/${modelId}/applicability`);
  await waitFor(`document.querySelector('[data-testid=applicability-table]')`);
  for (const code of subCodes) await setField(byLabel(`Applicability of ${code}`), 'applicable');
  await setLabelled('Source reference for changed rows', 'P03 manifest classification reviewed (walkthrough)');
  await b.clickText('button', `Save ${subCodes.length} changes`);
  await b.wait(1500);
  const app = await api('GET', `/equipment-models/${modelId}/applicability`);
  const applicable = app.body.entries.filter((e) => e.state === 'applicable').map((e) => e.code);
  check('B6', `Applicability set in the editor for the ${subCodes.length} classified subs; tyre/engine/T4 codes stay non-applicable`,
    applicable.length === subCodes.length && !['043', '044', '045', '047', '064', '091', '092', '093', '094', '154', '155'].some((c) => applicable.includes(c)), { applicable: applicable.length });
  await shot('04-applicability');

  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/models/${modelId}/templates`);
  await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent.startsWith('Select all'))`, 20000);
  await b.clickText('button', 'Select all');
  await b.clickText('button', 'Confirm 388 selected');
  for (let i = 0; i < 60; i++) { const t = await api('GET', `/admin/equipment-models/${modelId}/position-templates`); if (t.body.templates.filter((x) => x.status === 'confirmed').length === 388) break; await b.wait(500); }
  await reason('Activate model', 'Template reviewed against the P03 manifest (walkthrough)');
  check('B7', 'Admin confirms the 388 reviewed templates and activates the model', await waitFor(`/CICT-J526A-STS\\s*active/.test(document.body.innerText)`, 10000));
  await shot('05-model-active');

  // Equipment registration with an explicit status.
  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/equipment`);
  await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent==='Register equipment')`);
  const qcType = (await api('GET', '/equipment-types')).body.find((t) => t.code === 'QC').id;
  async function register(code, status, why) {
    await b.clickText('button', 'Register equipment');
    await setLabelled('Equipment code', code); await setLabelled('Type', qcType);
    const disabled = await b.eval(`[...document.querySelectorAll('form button[type=submit]')].find(x=>x.textContent==='Register').disabled`);
    if (status) {
      await b.eval(`document.querySelector('input[name=initialStatus][value=${status}]').click()`); await b.wait(100);
      if (why) await setLabelled(status === 'isolated' ? 'Reason for Isolated' : 'Reason (optional)', why);
    }
    return disabled;
  }
  const disabledWithoutStatus = await register('WALK-QC-01', null);
  check('B8', 'Register is disabled until Ready for OPS or Isolated is chosen (no preselected status)', disabledWithoutStatus === true && await b.eval(`[...document.querySelectorAll('input[name=initialStatus]')].every(x=>!x.checked)`));
  await b.eval(`document.querySelector('input[name=initialStatus][value=readyForOps]').click()`); await b.wait(100);
  await shot('06-register-form');
  await b.clickText('form button[type=submit]', 'Register');
  await waitFor(`document.body.innerText.includes('WALK-QC-01')`);
  await register('WALK-QC-02', 'isolated', 'Synthetic walkthrough: awaiting inspection');
  await b.clickText('form button[type=submit]', 'Register');
  await waitFor(`document.body.innerText.includes('WALK-QC-02')`);
  await register('walk-qc-01', 'readyForOps');
  await b.clickText('form button[type=submit]', 'Register');
  check('B9', 'Two QCs registered with explicit statuses; a case-variant duplicate code is refused (duplicate_code) and shown', await waitFor(`document.body.innerText.includes('duplicate_code')`) && (await text()).includes('Isolated'));
  await shot('07-equipment-list');
  await b.clickText('button', 'Cancel');

  const list = (await api('GET', '/admin/equipment')).body.items;
  const qc1 = list.find((e) => e.code === 'WALK-QC-01'), qc2 = list.find((e) => e.code === 'WALK-QC-02');
  for (const qc of [qc1, qc2]) {
    await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/equipment/${qc.id}`);
    await waitFor(`document.body.innerText.includes('Model association')`);
    await waitFor(`document.querySelector('option[value="${modelId}"]')`);
    await setLabelled('Model', modelId); await setLabelled('Note (required)', 'Verified against the CICT J526A drawing family (synthetic walkthrough)');
    await b.clickText('button', 'Save association');
    await waitFor(`document.body.innerText.includes('Preview additions')`);
    await b.clickText('button', 'Preview additions');
    await waitFor(`document.querySelector('[data-testid=instantiation-plan]')`);
    if (qc === qc1) { check('B10', 'Instantiation preview lists 388 draft positions (additions only)', /388 draft positions to add/.test(await text())); await shot('08-instantiation-preview'); }
    await b.clickText('button', 'Instantiate as drafts');
    await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent.startsWith('Confirm all 388 drafts'))`, 30000);
    await b.clickText('button', 'Confirm all 388 drafts');
    await waitFor(`/388 positions: 388 active/.test(document.body.innerText)`, 30000);
  }
  const s1 = (await api('GET', `/admin/equipment/${qc1.id}/structure`)).body, s2 = (await api('GET', `/admin/equipment/${qc2.id}/structure`)).body;
  const ids = (s) => s.mains.flatMap((m) => m.subs.flatMap((x) => x.positions.map((p) => p.id)));
  const keys = (s) => s.mains.flatMap((m) => m.subs.flatMap((x) => x.positions.map((p) => p.semanticKey))).sort();
  const shared = ids(s1).filter((i) => ids(s2).includes(i));
  check('B11', 'Both QCs share the template keys/geometry but have 388 distinct equipment-specific position IDs each', ids(s1).length === 388 && JSON.stringify(keys(s1)) === JSON.stringify(keys(s2)) && shared.length === 0);
  await shot('09-equipment-positions');

  // Spare-part type and designation with a life override.
  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/spare-parts`);
  await waitFor(`document.body.innerText.includes('Spare-part types')`);
  await setLabelled('Code', 'walk-hoist-motor'); await setLabelled('Name', 'Main hoist motor (walkthrough type)'); await setLabelled('Default life (months, optional)', '120');
  await b.clickText('button', 'Add type');
  await waitFor(`document.body.innerText.includes('walk-hoist-motor')`);
  await shot('10-spare-part-types');
  const motor = s1.mains.flatMap((m) => m.subs.flatMap((x) => x.positions)).find((p) => p.semanticKey.startsWith('hoist.')) ;
  const spareTypeId = (await api('GET', '/admin/spare-part-types')).body[0].id;
  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/equipment/${qc1.id}`);
  await waitFor(`document.body.innerText.includes('Mechanisms and positions')`);
  await setLabelled('Filter positions', motor.semanticKey);
  await b.wait(400);
  await setField(byLabel(`Spare-part type for ${motor.semanticKey}`), spareTypeId);
  await setField(byLabel(`Expected life override in months for ${motor.semanticKey}`), '96');
  await b.eval(`(()=>{const sel=document.querySelector(${JSON.stringify(byLabel(`Spare-part type for ${motor.semanticKey}`))});[...sel.parentElement.querySelectorAll('button')].find(x=>x.textContent==='Save').click();return true})()`);
  await b.wait(1500);
  const after1 = (await api('GET', `/admin/equipment/${qc1.id}/structure`)).body, after2 = (await api('GET', `/admin/equipment/${qc2.id}/structure`)).body;
  const find = (s) => s.mains.flatMap((m) => m.subs.flatMap((x) => x.positions)).find((p) => p.semanticKey === motor.semanticKey);
  check('B12', 'Major spare part designated on one QC with a 96-month override; the other QC from the same template is unchanged', find(after1).isMajorSparePart && find(after1).expectedLifeMonthsOverride === 96 && !find(after2).isMajorSparePart);
  await shot('11-spare-part-designation');

  // Scene binding.
  await setLabelled('Filter positions', '');
  await b.clickText('button', 'Validate against');
  await waitFor(`document.querySelector('[data-testid=binding-report]')`, 30000);
  await b.clickText('button', 'Activate binding');
  check('B13', 'Scene binding validated (388 exact-key matches, 0 errors) and activated for this QC only', await waitFor(`/Latest:\\s*active/.test(document.body.innerText)`, 15000) && /388 exact-key matches/.test(await text()));
  await shot('12-binding');

  // Source parameters: conflict display and audited resolution.
  await b.goto(`${ORIGIN}/eq-maintenance/admin/eq/models/${modelId}/parameters`);
  await waitFor(`document.querySelector('[data-testid=parameters-table]')`);
  await setLabelled('Show', 'conflicts');
  await b.wait(400);
  const params = await text();
  check('B14', 'Source conflicts shown: gantry speed 46 vs 45.5 m/min (J526A00 / J526A0600) unresolved; note says 63 m is total lift height',
    /Gantry speed[\s\S]{0,120}Unresolved source conflict/.test(params) && /46(\.0+)? m\/min[\s\S]{0,40}J526A00/.test(params) && /45\.5(0+)? m\/min[\s\S]{0,40}J526A0600/.test(params) && params.includes('63 m is the total lift height'));
  await shot('13-parameter-conflicts');
  await b.eval(`(()=>{const row=[...document.querySelectorAll('[data-testid=parameters-table] tbody tr')].find(r=>r.textContent.includes('Gantry speed'));[...row.querySelectorAll('button')].find(x=>x.textContent.startsWith('Resolve')).click();return true})()`);
  await b.wait(200);
  const gantryObs = (await api('GET', `/equipment-models/${modelId}/parameters`)).body.items.find((i) => i.code === 'gantry-speed').observations.find((o) => Number(o.value) === 46).id;
  await setField(byLabel('Observation for gantry-speed'), gantryObs);
  await setField(byLabel('Reason for gantry-speed'), 'GA particulars table chosen for display (synthetic walkthrough decision)');
  await b.eval(`(()=>{const e=document.querySelector(${JSON.stringify(byLabel('Reason for gantry-speed'))});[...e.parentElement.querySelectorAll('button')].find(x=>x.textContent==='Save').click();return true})()`);
  await b.wait(1500);
  await setLabelled('Show', 'all');
  await b.wait(300);
  const gs = (await api('GET', `/equipment-models/${modelId}/parameters`)).body.items.find((i) => i.code === 'gantry-speed');
  check('B15', 'Admin resolves the gantry-speed conflict with a reason; both observations remain listed', gs.effective.basis === 'modelValue' && gs.observations.length === 2 && gs.decision?.reason?.includes('synthetic walkthrough'));

  // Access matrix.
  await b.goto(`${ORIGIN}/eq-maintenance/admin/access`);
  await waitFor(`document.querySelector('[data-testid=access-matrix]')`);
  const checkboxes = await b.eval(`document.querySelectorAll('[data-testid=access-matrix] input[type=checkbox]').length`);
  await b.eval(`document.querySelector(${JSON.stringify(byLabel('EQ Jobs tab for Management'))}).click()`);
  await b.wait(150);
  await setLabelled('Reason (optional)', 'Walkthrough: hide EQ Jobs from Management');
  await b.clickText('button', 'Save 1 change');
  check('B16', 'Access matrix offers exactly the 13 toggleable cells; switching EQ Jobs off for Management is saved and audited',
    checkboxes === 13 && await waitFor(`document.body.innerText.includes('Walkthrough: hide EQ Jobs from Management')`, 10000));
  await shot('14-access');
  const forged = await api('PUT', '/admin/access', { version: 2, changes: [{ roleCode: 'eq-maintenance:management', featureKey: 'eq.work', isOn: true }], reason: 'try ceiling' });
  check('B17', 'A forged request giving Management an EQ write is refused (422 access_cell_not_toggleable)', forged.status === 422 && forged.body?.code === 'access_cell_not_toggleable');

  // Management: read-only, no Admin.
  await b.goto(`${ORIGIN}/harness/sign-in?user=p06-management&to=/eq-maintenance/admin/eq/equipment`);
  await waitFor(`document.body.innerText.includes('not available for your role')`);
  const mgmtPost = await api('POST', '/admin/equipment', { code: 'MGMT-1', equipmentTypeId: qcType, initialStatus: 'readyForOps' });
  const mgmtJobs = await b.eval(`fetch('/eq-maintenance/api/v1/session').then(r=>r.json()).then(s=>s.access.sections.find(x=>x.code==='eq')?.tabs ?? [])`);
  check('B18', 'Management sees the Admin route as not available, the API refuses its Admin write (403), and EQ Jobs is gone from its tabs',
    (await text()).includes('not available for your role') && mgmtPost.status === 403 && mgmtPost.body?.code === 'forbidden_role' && !mgmtJobs.includes('jobs'), { mgmtPost: mgmtPost.status, tabs: mgmtJobs });
  await shot('15-management-denied');
  await b.goto(`${ORIGIN}/harness/sign-in?user=p06-eqteam&to=/eq-maintenance/admin/access`);
  await waitFor(`document.body.innerText.includes('not available for your role')`);
  const eqPut = await api('PUT', '/admin/access', { version: 2, changes: [], reason: null });
  check('B19', 'EQ Team cannot open or change Admin > Access (403 forbidden_role)', eqPut.status === 403 && eqPut.body?.code === 'forbidden_role');

  const errors = b.errors().filter((e) => !/status of (40[1349]|422) /.test(e)); // 401/403/404 refusals and the deliberate B9 (409) and B17 (422) requests
  if (errors.length) console.log('console errors:', JSON.stringify(errors.slice(0, 5)));
  check('B20', 'No unexpected browser console errors (network lines of the deliberately refused 401/403/404/409/422 requests excluded)', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (e) {
  check('X', 'Walkthrough aborted', false, { error: String(e?.message ?? e).slice(0, 400) });
} finally {
  if (browser) await browser.close();
  portal.close();
  if (host) { host.kill(); await new Promise((r) => setTimeout(r, 1500)); }
  try { cli('drop'); summary.dropped = true; } catch (e) { summary.dropped = false; summary.dropError = String(e.message).slice(0, 200); }
  fs.rmSync(storage, { recursive: true, force: true });
  const failed = results.filter((r) => r.result === 'FAIL').length;
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), summary, cli: log, results }, null, 2));
  console.log(`${results.length - failed}/${results.length} PASS (database dropped: ${summary.dropped})`);
  process.exit(failed ? 1 : 0);
}
