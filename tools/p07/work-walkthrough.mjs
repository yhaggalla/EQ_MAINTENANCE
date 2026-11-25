// P07 EQ work walkthrough against the REAL EQ host and a REAL disposable SQL Server database (LocalDB).
//
//   node tools/p07/work-walkthrough.mjs <outDir>
//
// Same task-owned harness as tools/p06/admin-walkthrough.mjs (D-283): AdminCli creates EqMaintenanceDisposable_P07Walk_<run>,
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
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P07', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5386, HOST_PORT = 5387, CDP_PORT = 9346;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P07Walk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(root, 'tmp', 'p07-walk-storage-' + run);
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
const KID = 'p07-walk-' + run;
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
  const statuses = [];
  for (const [name, roles] of [['p07-admin', ['eq-maintenance:admin']], ['p07-eqteam', ['eq-maintenance:eq-team']], ['p07-eqteam2', ['eq-maintenance:eq-team']],
    ['p07-management', ['eq-maintenance:management']], ['p07-facteam', ['eq-maintenance:fac-team']]]) statuses.push(await provision(name, roles));
  check('H2', 'Five synthetic users created through the real provisioning endpoint', statuses.every((s) => s === 200), { statuses });

  // 4. browser
  browser = await launch({ port: CDP_PORT, gpu: 'none' });
  await browser.viewport(1440, 1000);
  const b = browser;
  const shot = async (name) => b.screenshot(path.join(outDir, name + '.png'), { fullPage: true });
  const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(200); } return false; };
  const text = () => b.eval('document.body.innerText');
  const setLabelled = (labelText, value, scope = 'document') => b.eval(`(()=>{const root=${scope};const l=[...root.querySelectorAll('label.admin-field')].find(x=>x.querySelector('.admin-label')?.textContent.trim()===${JSON.stringify(labelText)});const e=l&&l.querySelector('input,select,textarea');if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));return true})()`);
  const api = (method, p, body, key) => b.eval(`(async()=>{const c=await (await fetch('/auth/csrf')).json();const r=await fetch('/eq-maintenance/api/v1${p}',{method:${JSON.stringify(method)},credentials:'same-origin',headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':${JSON.stringify(key ?? '')}||crypto.randomUUID()},body:${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))}});return {status:r.status,replayed:r.headers.get('Idempotent-Replayed'),body:await r.json().catch(()=>null)}})()`);
  const signIn = async (user, to) => { await b.goto(`${ORIGIN}/harness/sign-in?user=${user}&to=${encodeURIComponent('/eq-maintenance' + to)}`); };
  const httpChecks = [];
  const w = (id, name, r, ok) => { httpChecks.push({ id, name, status: r.status, code: r.body?.code ?? null, replayed: r.replayed ?? null }); check(id, name, ok, { status: r.status, code: r.body?.code ?? null }); };
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

  // ---------------------------------------------------------------- EQ Team: Jobs tab opens on Spare parts condition
  await signIn('p07-eqteam', '/eq/jobs');
  // Repair-U2: the U1-approved EQ Jobs frame has four tabs (Technical data added by U2-C02) with the prototype labels.
  check('B1', 'EQ Team signs in (shared cookie); EQ Jobs opens on Spare parts condition with the four U1 parts in order',
    await waitFor(`location.pathname.endsWith('/eq/jobs/spare-parts') && document.querySelector('h1')?.textContent==='Spare parts condition'`) &&
    (await b.eval(`[...document.querySelectorAll('nav[aria-label="EQ Jobs parts"] a')].map(a=>a.textContent.trim()).join('|')`)) === 'Spare parts condition|Special/Projects|EQ status|Technical data');
  const equipment = (await api('GET', '/equipment')).body.items;
  const qc1 = equipment.find((e) => e.code === 'QC01'), qc2 = equipment.find((e) => e.code === 'QC02');
  const sel = (await api('GET', `/catalog/selectable?equipmentId=${qc1.id}`)).body;
  const allPositions = sel.mains.flatMap((m) => m.subs.flatMap((s) => s.positions.map((p) => ({ ...p, main: m.instanceId, sub: s.instanceId }))));
  const motor = allPositions.find((p) => p.kind === 'serialized');
  const sparePos = allPositions.filter((p) => p.kind === 'serialized')[5];
  await shot('01-spare-parts-empty');

  // ---------------------------------------------------------------- create a part-level replacement job in the UI
  await b.goto(`${ORIGIN}/eq-maintenance/eq/jobs/special`);
  await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent==='Add special job')`);
  await b.clickText('button', 'Add special job');
  const form = `document.querySelector('dialog[aria-labelledby=job-form-title][open]')`;
  await setLabelled('EQ type *', 'QC', form);
  await setLabelled('Equipment *', qc1.id, form); await b.wait(400);
  await b.clickText('dialog[open] label.check', 'Replacement');
  await b.clickText('dialog[open] label.check', 'Part position'); await b.wait(400);
  await waitFor(`document.querySelector('option[value="${motor.main}"]')`);
  await setLabelled('Main mechanism', motor.main, form); await b.wait(200);
  await setLabelled('Submechanism', motor.sub, form); await b.wait(200);
  await setLabelled('Part position', motor.id, form);
  await setLabelled('Title *', 'Replace drive motor (synthetic walkthrough)', form);
  await shot('02-create-job-form');
  await b.clickText('dialog[open] .dlg-foot button', 'Create job');
  check('B2', 'EQ Team creates a part-level Replacement job in the form; it opens as Pending with the main > sub > part target',
    await waitFor(`location.pathname.includes('/eq/jobs/special/') && document.body.innerText.includes('Replace drive motor (synthetic walkthrough)') && document.body.innerText.includes('Pending')`, 15000)
    && (await text()).includes(motor.displayName));
  const jobId = await b.eval(`location.pathname.split('/').pop()`);

  // ---------------------------------------------------------------- start, progress, complete (UI)
  await b.clickText('button', 'Start');
  await waitFor(`document.body.innerText.includes('Current')`);
  await b.clickText('button', 'Update progress');
  await setLabelled('Overall progress (%) *', '40');
  await setLabelled('Progress note *', 'Old motor dismantled (synthetic walkthrough)');
  await b.clickText('button', 'Save progress');
  // Repair-U2: the U1 history shows the readable event label ("Progress updated · 40 %") instead of the raw kind.
  check('B3', 'Start moves the job to Current; a 40% progress update with its note is saved', await waitFor(`document.querySelector('.eq-job-progress')?.dataset.progress==='40' && document.body.innerText.includes('Progress updated · 40 %') && document.body.innerText.includes('Old motor dismantled (synthetic walkthrough)')`));
  await b.clickText('button', 'Update progress');
  await setLabelled('Overall progress (%) *', '100');
  const cform = `document.querySelector('dialog[aria-labelledby=progress-title][open]')`;
  await setLabelled('Completion note *', 'Motor replaced and run-tested (synthetic walkthrough)', cform);
  // Repair-U2: the U1 dialog pre-adds "Replacement line 1" for a Replacement job; add one only when none is shown.
  if (!await b.eval(`[...document.querySelectorAll('dialog[aria-labelledby=progress-title][open] legend')].some(l=>l.textContent.startsWith('Replacement line'))`)) await b.clickText('dialog[open] button', 'Add line');
  await waitFor(`document.querySelector('dialog[aria-labelledby=progress-title][open] option[value="${motor.id}"]')`);
  await setLabelled('Main-part position', motor.id, cform);
  await waitFor(`document.body.innerText.includes('Currently installed: nothing tracked')`);
  await setLabelled('Installed item description', 'Drive motor (synthetic walkthrough)', cform);
  await setLabelled('Serial (optional)', 'SYN-WALK-001', cform);
  await shot('03-complete-form');
  await b.clickText('dialog[aria-labelledby=progress-title][open] .dlg-foot button', 'Complete job');
  check('B4', 'Completion with one replacement line at the specific position: Completed, line committed, removed item Unknown (not tracked)',
    await waitFor(`document.querySelector('[data-testid=job-lines]') && document.body.innerText.includes('Completed') && document.body.innerText.includes('SYN-WALK-001')`, 15000)
    && (await b.eval("document.querySelector('[data-testid=job-lines]').innerText")).includes('Unknown'));
  await shot('04-job-completed');
  const done = (await api('GET', `/jobs/${jobId}`)).body;
  const installs = (await api('GET', `/equipment/${qc1.id}/positions/${motor.id}/installations`)).body;
  check('W1', 'The completed job and the installation persist (one event, current item = the new motor; no invented opening history)',
    done.workStatus === 'completed' && installs.events.length === 1 && installs.current[0]?.serialNumber === 'SYN-WALK-001' && installs.installations.length === 1, { events: installs.events.length });

  // ---------------------------------------------------------------- API: double submit replay, stale view, refusals
  const job2 = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'replacement', title: 'Second replacement (synthetic API)', initialStatus: 'pending' })).body;
  const key = crypto.randomUUID();
  const body2 = { version: job2.version, completedOn: today, completionNote: 'Replayed completion (synthetic)', lines: [{ partPositionId: motor.id, mode: 'full', expectedCurrentInstallationId: installs.newestOpenInstallationId, removedQuantity: null, removedItemKnown: false, removedItemDescription: null, removedItemSerial: null, itemDescription: 'Second motor', manufacturer: null, modelOrPartNumber: null, serialNumber: 'SYN-WALK-002', quantity: 1, uom: 'ea', replacedOn: today, note: null, conditionRemarks: null }] };
  const first = await api('POST', `/jobs/${job2.id}/complete`, body2, key);
  const again = await api('POST', `/jobs/${job2.id}/complete`, body2, key);
  const events2 = (await api('GET', `/equipment/${qc1.id}/positions/${motor.id}/installations`)).body.events.length;
  w('W2', 'Same Idempotency-Key twice: 200 then 200 replayed; exactly one more installation event', again, first.status === 200 && again.status === 200 && again.replayed === 'true' && events2 === 2);
  const job3 = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'replacement', title: 'Stale view (synthetic API)', initialStatus: 'pending' })).body;
  const stale = await api('POST', `/jobs/${job3.id}/complete`, { ...body2, version: job3.version, lines: [{ ...body2.lines[0], serialNumber: 'SYN-WALK-003' }] });
  w('W3', 'A completion prepared against the replaced item is refused (409 installation_changed); the later installation is not overwritten', stale, stale.status === 409 && stale.body?.code === 'installation_changed');
  const otherPos = (await api('GET', `/catalog/selectable?equipmentId=${qc2.id}`)).body.mains[0].subs[0].positions[0];
  const foreign = await api('POST', `/jobs/${job3.id}/complete`, { ...body2, version: job3.version, lines: [{ ...body2.lines[0], partPositionId: otherPos.id, expectedCurrentInstallationId: null }] });
  w('W4', 'A line naming a position of another equipment item is refused (422 target_not_in_equipment)', foreign, foreign.status === 422 && foreign.body?.code === 'target_not_in_equipment');
  const future = await api('POST', `/jobs/${job3.id}/complete`, { version: job3.version, completedOn: '2099-01-01', completionNote: 'x', lines: [] });
  w('W5', 'A future completion date is refused (422 date_in_future)', future, future.status === 422 && future.body?.code === 'date_in_future');

  // ---------------------------------------------------------------- EQ status (UI)
  await b.goto(`${ORIGIN}/eq-maintenance/eq/jobs/status`);
  await waitFor(`document.querySelector('[data-testid=status-board]')`);
  await b.clickIn('tr', 'QC01', 'Update status');
  const noPreselect = await b.eval(`[...document.querySelectorAll('input[name=new-status]')].every(x=>!x.checked)`);
  await b.eval(`document.querySelector('input[name=new-status][value=isolated]').click()`); await b.wait(150);
  const saveDisabled = await b.eval(`[...document.querySelectorAll('button')].find(x=>x.textContent==='Save status').disabled`);
  await setLabelled('Reason for Isolated (required)', 'Drive motor replaced; awaiting load test (synthetic walkthrough)');
  await waitFor(`document.querySelector('option[value="${jobId}"]')`);
  await setLabelled('Related special job (optional)', jobId);
  await shot('05-status-form');
  await b.clickText('button', 'Save status');
  check('B5', 'Status form has no preselected value and needs a reason for Isolated; QC01 is set Isolated with the related job',
    noPreselect && saveDisabled && await waitFor(`[...document.querySelectorAll('[data-testid=status-board] tr')].some(r=>r.textContent.includes('QC01') && r.textContent.includes('Isolated') && r.textContent.includes('awaiting load test'))`));
  await b.clickText('summary', 'Status history');
  check('B6', 'Status history shows the manual change with actor and reason above the initialization event', await waitFor(`[...document.querySelectorAll('[data-testid=status-history] tbody tr')].filter(r=>r.textContent.includes('QC01')).length === 2`) && (await text()).includes('First:'));
  await shot('06-status-history');
  const st = (await api('GET', `/equipment/${qc1.id}/status-history`)).body.status;
  const job4 = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'repair', title: 'Repair while isolated (synthetic API)', initialStatus: 'current' })).body;
  await api('POST', `/jobs/${job4.id}/complete`, { version: job4.version, completedOn: today, completionNote: 'Done (synthetic)', lines: [] });
  const job5 = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'repair', title: 'To cancel (synthetic API)', initialStatus: 'pending' })).body;
  const cancel5 = await api('POST', `/jobs/${job5.id}/cancel`, { version: job5.version, reason: 'Not needed (synthetic)' });
  await signIn('p07-admin', '/eq/jobs/status');
  const approvedCancellation = cancel5.status === 202 ? await api('POST', `/approvals/${cancel5.body.approvalId}/approve`, {}) : null;
  await signIn('p07-eqteam', '/eq/jobs/status');
  const cancelledJob = (await api('GET', `/jobs/${job5.id}`)).body;
  const st2 = (await api('GET', `/equipment/${qc1.id}/status-history`)).body.status;
  w('W6', 'Completing and independently approving a cancellation leaves QC01 Isolated with the same status event', cancel5,
    cancel5.status === 202 && approvedCancellation?.status === 200 && cancelledJob.isCancelled && st2.current === 'isolated' && st2.currentChangeId === st.currentChangeId);
  const qc2Status = (await api('GET', `/equipment/${qc2.id}/status-history`)).body.status;
  const wrongJob = await api('POST', `/equipment/${qc2.id}/status`, { status: qc2Status.current === 'isolated' ? 'readyForOps' : 'isolated', reason: 'Wrong related job probe', relatedJobId: job4.id, expectedCurrentStatusChangeId: qc2Status.currentChangeId });
  w('W7', 'A related job of another equipment item is refused (422 validation_failed relatedJobId)', wrongJob, wrongJob.status === 422 && !!wrongJob.body?.errors?.relatedJobId);
  const legacy = await api('POST', `/equipment/${qc1.id}/status`, { status: 'maintenance', reason: 'legacy', relatedJobId: null, expectedCurrentStatusChangeId: st2.currentChangeId });
  w('W8', 'A legacy status value is refused (422 invalid_status)', legacy, legacy.status === 422 && legacy.body?.code === 'invalid_status');

  // ---------------------------------------------------------------- spare-part register (UI)
  await signIn('p07-admin', '/eq/jobs/spare-parts');
  await waitFor(`document.querySelector('h1')?.textContent==='Spare parts condition'`);
  const type = await api('POST', '/admin/spare-part-types', { code: 'walk-drive-motor', name: 'Drive motor (walkthrough type)', defaultExpectedLifeMonths: 120, sortOrder: 1 });
  check('H3', 'Admin creates a spare-part type with a default life of 120 months', type.status === 201);
  await signIn('p07-eqteam', '/eq/jobs/spare-parts');
  await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent==='Add spare part')`);
  await b.clickText('button', 'Add spare part');
  const sform = `document.querySelector('dialog[aria-labelledby=add-spare-title][open]')`;
  await setLabelled('Equipment', qc1.id, sform);
  await waitFor(`document.querySelector('dialog[aria-labelledby=add-spare-title][open] option[value="${sparePos.id}"]')`);
  await setLabelled('Main-part position', sparePos.id, sform);
  await waitFor(`document.querySelector('dialog[aria-labelledby=add-spare-title][open] option[value="${type.body.id}"]')`);
  await setLabelled('Spare-part type', type.body.id, sform);
  await b.eval(`document.querySelector('input[name=spare-condition][value=original]').click()`); await b.wait(150);
  await setLabelled('Item description', 'Original drive motor (synthetic walkthrough)', sform);
  await setLabelled('Brand', 'SYN-OEM', sform);
  await shot('07-add-spare-part');
  await b.clickText('dialog[aria-labelledby=add-spare-title][open] .dlg-foot button', 'Add spare part');
  check('B7', 'EQ Team adds a major spare part as Original; with no commissioning date the row shows no prediction (never a fabricated date)',
    await waitFor(`[...document.querySelectorAll('[data-testid=spare-parts-table] tr')].some(r=>r.textContent.includes(${JSON.stringify(sparePos.displayName)}) && [...r.querySelectorAll('td')].some(cell=>/commissioning date/i.test(cell.title)))`));
  await b.clickIn('tr', sparePos.displayName, 'Update condition');
  await b.eval(`[...document.querySelectorAll('dialog[open] label.check')].find(l=>l.textContent.includes('Edit remarks')).querySelector('input').click()`); await b.wait(150);
  await setLabelled('Remarks', 'Bearing noise noted at inspection (synthetic walkthrough)');
  await b.clickText('dialog[open] button', 'Save condition');
  await waitFor(`[...document.querySelectorAll('[data-testid=spare-parts-table] tr')].some(r=>r.querySelector('[aria-label^=Remarks]')?.getAttribute('aria-label').includes('Bearing noise noted'))`);
  await b.clickIn('tr', sparePos.displayName, 'History');
  check('B8', 'Register history keeps both entries (registerAdd, registerRemarks) with before/after values', await waitFor(`document.querySelectorAll('[data-testid=spare-history] tbody tr').length === 2`) && (await text()).includes('registerRemarks'));
  await shot('08-spare-part-history');

  // ---------------------------------------------------------------- cancellation rights
  const pending = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'repair', title: 'Created by EQ Team user one (synthetic)', initialStatus: 'pending' })).body;
  await signIn('p07-eqteam2', `/eq/jobs/special/${pending.id}`);
  await waitFor(`document.body.innerText.includes('Created by EQ Team user one')`);
  const noCancel = !(await b.eval(`[...document.querySelectorAll('button')].some(x=>x.textContent==='Cancel job')`));
  const otherCancel = await api('POST', `/jobs/${pending.id}/cancel`, { version: pending.version, reason: 'Not my job' });
  w('W9', 'Another EQ Team user sees no Cancel action and the API refuses (403 not_job_creator)', otherCancel, noCancel && otherCancel.status === 403 && otherCancel.body?.code === 'not_job_creator');

  // ---------------------------------------------------------------- Admin: reopen in the UI, cancel any job, completed cannot be cancelled
  await signIn('p07-admin', `/eq/jobs/special/${jobId}`);
  await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent.startsWith('Reopen (Admin)'))`);
  await b.clickText('button', 'Reopen (Admin)');
  await setLabelled('Reason *', 'Completion note to be extended (synthetic walkthrough)');
  await b.clickText('dialog[open] .dlg-foot button', 'Reopen job');
  await waitFor(`document.body.innerText.includes('Previously completed')`);
  const after = (await api('GET', `/equipment/${qc1.id}/positions/${motor.id}/installations`)).body;
  check('B9', 'Admin reopens the completed job with a reason; the installations stay as recorded (2 events, later motor current)',
    (await text()).includes('reopened 1x') && after.events.length === 2 && after.current[0]?.serialNumber === 'SYN-WALK-002');
  await shot('09-reopened');
  const adminCancel = await api('POST', `/jobs/${pending.id}/cancel`, { version: pending.version, reason: 'Admin cancels any uncompleted job (synthetic)' });
  const completedJob = (await api('GET', `/jobs/${job4.id}`)).body;
  const cancelDone = await api('POST', `/jobs/${job4.id}/cancel`, { version: completedJob.version, reason: 'Try' });
  w('W10', 'Admin cancels the uncompleted job of another user (200); completed work cannot be cancelled (409 job_completed)', cancelDone, adminCancel.status === 200 && cancelDone.status === 409 && cancelDone.body?.code === 'job_completed');
  const voidOld = await api('POST', `/jobs/${jobId}/corrections`, { version: (await api('GET', `/jobs/${jobId}`)).body.version, reason: 'Try to void the older line', voidLines: [{ lineId: done.lines[0].id, lineVersion: done.lines[0].version }] });
  w('W11', 'Voiding the older line while a later installation exists is refused (409 later_installation_exists)', voidOld, voidOld.status === 409 && voidOld.body?.code === 'later_installation_exists');

  // ---------------------------------------------------------------- Management and FAC Team: read-only
  await signIn('p07-management', '/eq/jobs/special');
  await waitFor(`document.querySelector('[data-testid=job-board]')`);
  const mgmtUi = !(await b.eval(`[...document.querySelectorAll('button')].some(x=>x.textContent==='Add special job')`)) && (await text()).includes('Read-only');
  const mgmtPost = await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'repair', title: 'x', initialStatus: 'pending' });
  const mgmtStatus = await api('POST', `/equipment/${qc1.id}/status`, { status: 'readyForOps', reason: null, relatedJobId: null, expectedCurrentStatusChangeId: st2.currentChangeId });
  w('W12', 'Management sees the board read-only (no Add special job) and every write is refused (403 forbidden_role)', mgmtPost, mgmtUi && mgmtPost.status === 403 && mgmtStatus.status === 403 && mgmtPost.body?.code === 'forbidden_role');
  await shot('10-management-read-only');
  await signIn('p07-facteam', '/eq/fleet');
  await b.wait(800);
  const facPost = await api('POST', `/equipment/${qc1.id}/spare-parts`, { positionId: sparePos.id, sparePartTypeId: type.body.id, condition: 'keep' });
  w('W13', 'FAC Team cannot write EQ work (403 forbidden_role)', facPost, facPost.status === 403);

  const errors = b.errors().filter((e) => !/status of (40[1349]|422) /.test(e));
  if (errors.length) console.log('console errors:', JSON.stringify(errors.slice(0, 5)));
  check('B10', 'No unexpected browser console errors (network lines of the deliberately refused requests excluded)', errors.length === 0, { errors: errors.slice(0, 5) });
  summary.http = httpChecks;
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
