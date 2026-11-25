// P07B EQ work walkthrough against the REAL EQ host and a REAL disposable SQL Server database (LocalDB).
//
//   node tools/p07b/manual-status-walkthrough.mjs <outDir>
//
// Same task-owned harness as tools/p06/admin-walkthrough.mjs (D-283): AdminCli creates EqMaintenanceDisposable_P07BWalk_<run>,
// migrates, imports the reference data and seeds the U1 development register; a test-only issuer stand-in ("mini Portal",
// 127.0.0.1:5386) signs synthetic users in with the shared HttpOnly cookie and proxies /eq-maintenance to the unchanged EQ host
// (127.0.0.1:5387); headless Chrome (CDP 9346) drives the EQ Jobs screens. API checks run as fetches inside the signed-in page
// (real cookie, CSRF and Origin). At the end the host stops and the database is dropped. Secrets are never printed or written.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P07B', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5386, HOST_PORT = 5387, CDP_PORT = 9346;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P07BWalk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(root, 'tmp', 'p07b-walk-storage-' + run);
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
const KID = 'p07b-walk-' + run;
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
  const fixtures = cli('seed-fixtures');
  summary.fixtures = { outcome: fixtures.outcome, equipment: fixtures.equipment, positions: fixtures.positionsPerEquipment };
  check('D1', 'Disposable database with the reference imports and the synthetic fixture set (QC01/02 with 388 confirmed positions each)',
    mech.referenceMainCount === 16 && scene.status === 'validated' && fixtures.outcome === 'applied' && fixtures.positionsPerEquipment['QC01'] === 388, summary);

  // 2-3. mini Portal and host
  await new Promise((r) => portal.listen(PORTAL_PORT, '127.0.0.1', r));
  const startHost = () => spawn('dotnet', [hostDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], {
    cwd: hostDir, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`, ConnectionStrings__EqMaintenance: CONNECTION,
      EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN, SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json',
      SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL },
  });
  host = startHost();
  host.stdout.on('data', () => {}); host.stderr.on('data', () => {});
  fs.mkdirSync(storage, { recursive: true });
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) { try { ready = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch { /* starting */ } if (!ready) await new Promise((r) => setTimeout(r, 500)); }
  check('H1', 'Unchanged EQ host started against the disposable database (health ready)', ready);
  const statuses = [];
  for (const [name, roles] of [['p07b-admin', ['eq-maintenance:admin']], ['p07b-eqteam', ['eq-maintenance:eq-team']], ['p07b-eqteam2', ['eq-maintenance:eq-team']],
    ['p07b-management', ['eq-maintenance:management']], ['p07b-facteam', ['eq-maintenance:fac-team']]]) statuses.push(await provision(name, roles));
  check('H2', 'Five synthetic users created through the real provisioning endpoint', statuses.every((s) => s === 200), { statuses });

  // 4. browser
  browser = await launch({ port: CDP_PORT, gpu: 'none' });
  await browser.viewport(1440, 1000);
  await browser.send('Network.enable');
  await browser.send('Network.setBlockedURLs', { urls: ['*://zmms.lk/*', '*://*.zmms.lk/*'] });
  const b = browser;
  const shot = async (name) => b.screenshot(path.join(outDir, name + '.png'), { fullPage: true });
  const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(200); } return false; };
  const text = () => b.eval('document.body.innerText');
  const setLabelled = (labelText, value, scope = 'document') => b.eval(`(()=>{const root=${scope};const l=[...root.querySelectorAll('label.admin-field')].find(x=>x.querySelector('.admin-label')?.textContent.trim()===${JSON.stringify(labelText)});const e=l&&l.querySelector('input,select,textarea');if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`);
  const api = (method, p, body, key) => b.eval(`(async()=>{const c=await (await fetch('/auth/csrf')).json();const r=await fetch('/eq-maintenance/api/v1${p}',{method:${JSON.stringify(method)},credentials:'same-origin',headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':${JSON.stringify(key ?? '')}||crypto.randomUUID()},body:${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))}});return {status:r.status,replayed:r.headers.get('Idempotent-Replayed'),body:await r.json().catch(()=>null)}})()`);
  const signIn = async (user, to) => { await b.goto(`${ORIGIN}/harness/sign-in?user=${user}&to=${encodeURIComponent('/eq-maintenance' + to)}`); };
  const httpChecks = [];
  const w = (id, name, r, ok) => { httpChecks.push({ id, name, status: r.status, code: r.body?.code ?? null, replayed: r.replayed ?? null }); check(id, name, ok, { status: r.status, code: r.body?.code ?? null }); };

  await signIn('p07b-eqteam', '/eq/jobs/status');
  check('B1', 'Authenticated status board loads with exactly the retained Jobs tabs',
    await waitFor(`document.querySelector('[data-testid=status-board]')`) &&
    (await b.eval(`[...document.querySelectorAll('nav[aria-label="EQ Jobs parts"] a')].map(a=>a.textContent).join('|')`)) === 'Spare parts condition|Special/Projects|EQ status|Technical data');
  const equipment = (await api('GET', '/equipment')).body.items;
  const qc1 = equipment.find(e => e.code === 'QC01'), qc2 = equipment.find(e => e.code === 'QC02');
  const history = async id => (await api('GET', `/equipment/${id}/status-history`)).body;
  const initial1 = await history(qc1.id), initial2 = await history(qc2.id);
  await b.clickIn('tr', 'QC01', 'Update status');
  check('B2', 'Manual form has no preselected status', !(await b.eval(`!!document.querySelector('input[name="new-status"]:checked')`)));
  await b.click('input[name="new-status"][value=isolated]');
  await setLabelled('Reason for Isolated (required)', 'Do not carry this QC01 reason into QC02');
  await b.clickText('dialog[open] button', 'Cancel');
  await b.clickIn('tr', 'QC02', 'Update status');
  check('B3', 'Switching equipment clears the status choice and reason', await b.eval(`!document.querySelector('input[name="new-status"]:checked') && document.querySelector('dialog[open] textarea').value === ''`));
  await b.clickText('dialog[open] button', 'Cancel');
  await b.clickIn('tr', 'QC01', 'Update status');
  await b.click('input[name="new-status"][value=isolated]');
  check('B4', 'Isolated cannot be saved without a reason', await b.eval(`document.querySelector('dialog[open] .dlg-foot button.primary').disabled`));
  await setLabelled('Reason for Isolated (required)', 'P07B synthetic inspection isolation');
  await shot('01-manual-isolated-form');
  await b.clickText('dialog[open] .dlg-foot button.primary', 'Save status');
  await waitFor(`!document.querySelector('dialog[open]')`);
  const isolated = await history(qc1.id);
  check('B5', 'Explicit Isolated change persists with bound actor, UTC instant, reason and one new event',
    isolated.status.current === 'isolated' && isolated.status.changedBy.profileId === users['p07b-eqteam'].binding &&
    isolated.status.sinceUtc.endsWith('Z') && isolated.status.reason === 'P07B synthetic inspection isolation' && isolated.events.length === initial1.events.length + 1);
  await b.send('Page.reload', { ignoreCache: true });
  check('B6', 'Reload retains manual Isolated and Long term isolated EQ category', await waitFor(`document.querySelector('[data-testid=status-board]')`) &&
    (await history(qc1.id)).status.currentChangeId === isolated.status.currentChangeId && (await text()).includes('Long term isolated EQ'));
  await b.clickText('summary', 'Status history');
  await waitFor(`document.querySelector('[data-testid=status-history]')`);
  await shot('02-status-history');

  // Real process restart (SQL state survives), in addition to the controllable-clock integration tests.
  host.kill(); await new Promise(r => host.once('exit', r));
  host = startHost(); host.stdout.on('data', () => {}); host.stderr.on('data', () => {});
  let restartReady = false;
  for (let i = 0; i < 80 && !restartReady; i++) { try { restartReady = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch {} if (!restartReady) await b.wait(250); }
  const restarted1 = await history(qc1.id), restarted2 = await history(qc2.id);
  check('B7', 'Host process restart preserves both equipment states and histories independently', restartReady &&
    restarted1.status.currentChangeId === isolated.status.currentChangeId && restarted1.events.length === isolated.events.length &&
    restarted2.status.currentChangeId === initial2.status.currentChangeId && restarted2.events.length === initial2.events.length);

  for (const old of ['/eq/jobs/daily', '/eq/jobs/daily-work', '/jobs/daily', '/admin/eq/cmms/mappings']) {
    await b.goto(ORIGIN + '/eq-maintenance' + old + '?source=cmms');
    check('L' + old, 'Removed link resolves to a permitted retained view: ' + old,
      await waitFor(`!location.pathname.includes('daily') && !location.pathname.includes('cmms')`) && !(await text()).includes('Sync now'));
  }
  await signIn('p07b-admin', '/admin/eq/cmms/mappings');
  check('B8', 'Admin obsolete connector link resolves to equipment register', await waitFor(`location.pathname.endsWith('/admin/eq/equipment')`));
  await shot('03-admin-retained-register');
  for (const p of ['/cmms/daily-jobs', '/cmms/freshness', '/admin/cmms', '/exports/cmms/daily-jobs', `/equipment/${qc1.id}/status/back-to-automatic`]) {
    const r = await api('GET', p); w('X' + p, 'Removed API unavailable: ' + p, r, r.status === 404);
  }
  for (const role of ['p07b-management', 'p07b-facteam']) {
    await signIn(role, '/eq/jobs/status');
    await waitFor(`document.querySelector('[data-testid=status-board]')`);
    const denied = await api('POST', `/equipment/${qc1.id}/status`, { status: 'readyForOps', expectedCurrentStatusChangeId: isolated.status.currentChangeId });
    w(role, 'Read-only role has no status action and API refuses the write', denied,
      denied.status === 403 && !(await b.eval(`[...document.querySelectorAll('button')].some(e=>e.textContent.startsWith('Update status'))`)));
  }
  await shot('04-fac-role-read-only');
  await signIn('p07b-admin', '/eq/jobs/status');
  const readyResult = await api('POST', `/equipment/${qc1.id}/status`, { status: 'readyForOps', reason: 'Admin verified the equipment is ready', expectedCurrentStatusChangeId: isolated.status.currentChangeId });
  w('B9', 'Only an explicit authorized command restores Ready for OPS', readyResult, readyResult.status === 201 && readyResult.body.status.current === 'readyForOps');
  for (const p of ['/eq/fleet', `/eq/equipment/${qc1.id}`, '/fac/dashboard', '/fac/jobs', '/admin/eq/spare-parts']) {
    await b.goto(ORIGIN + '/eq-maintenance' + p);
    await waitFor(`document.querySelector('h1')`);
    check('V' + p, 'Retained route has no removed controls: ' + p, !/Sync now|Back to automatic|Daily work|CMMS account/.test(await text()));
  }
  const requests = b.events.filter(e => e.method === 'Network.requestWillBeSent').map(e => e.params.request.url);
  const external = requests.filter(u => /^https?:/.test(u) && new URL(u).origin !== ORIGIN);
  summary.network = { requests: requests.length, origins: [...new Set(requests.filter(u => /^https?:/.test(u)).map(u => new URL(u).origin))], externalRequests: external.length,
    cmmsRequests: requests.filter(u => /zmms\.lk/i.test(u)).length, preventiveBlock: 'CMMS domains blocked before navigation; attempted requests still counted' };
  check('N1', 'Browser network across EQ/Admin/FAC contains no CMMS or other external request', external.length === 0, summary.network);
  const errors = b.errors().filter(e => !/status of (40[1349]|422) /.test(e));
  check('N2', 'No unexpected browser errors', errors.length === 0, { errors: errors.slice(0, 5) });
  summary.http = httpChecks;
} catch (e) {
  check('X', 'Walkthrough aborted', false, { error: String(e?.message ?? e).slice(0, 400) });
} finally {
  if (browser) await browser.close();
  portal.close();
  if (host && host.exitCode === null) { host.kill(); await new Promise(r => setTimeout(r, 1500)); }
  try { cli('drop'); summary.dropped = true; } catch (e) { summary.dropped = false; summary.dropError = String(e.message).slice(0, 200); }
  const tempRoot = path.resolve(root, 'tmp') + path.sep;
  if (!path.resolve(storage).startsWith(tempRoot)) throw new Error('Storage cleanup outside task tmp refused');
  fs.rmSync(storage, { recursive: true, force: true });
  const failed = results.filter(r => r.result === 'FAIL').length;
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), summary, cli: log, results }, null, 2));
  console.log(`${results.length - failed}/${results.length} PASS (database dropped: ${summary.dropped})`);
  process.exit(failed || !summary.dropped ? 1 : 0);
}

