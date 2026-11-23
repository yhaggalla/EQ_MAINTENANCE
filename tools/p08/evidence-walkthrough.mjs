// P08 protected evidence, drawings and scoped history walkthrough against the REAL EQ host and a REAL disposable SQL Server
// database (LocalDB).
//
//   node tools/p08/evidence-walkthrough.mjs <outDir>
//
// Same task-owned harness as tools/p07/work-walkthrough.mjs (D-283): AdminCli creates EqMaintenanceDisposable_P08Walk_<run>,
// migrates, imports the reference data, seeds the synthetic fixture set (SYN-*) and runs import-drawings over the supplied
// "Drawings and manuals" folder (read only) into a temporary protected-storage root outside the repository; a test-only issuer
// stand-in ("mini Portal", 127.0.0.1:5386) signs synthetic users in with the shared HttpOnly cookie and proxies /eq-maintenance to
// the unchanged EQ host (127.0.0.1:5387); headless Chrome (CDP 9346) drives the job record, evidence upload, file preview and the
// scoped history. API checks run as fetches inside the signed-in page (real cookie, CSRF and Origin). At the end the host stops,
// the database is dropped and the storage root is deleted. Secrets are never printed or written.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P08', 'browser'));
fs.mkdirSync(outDir, { recursive: true });
const PORTAL_PORT = 5386, HOST_PORT = 5387, CDP_PORT = 9346;
const ORIGIN = `http://127.0.0.1:${PORTAL_PORT}`;
const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
const DB = `EqMaintenanceDisposable_P08Walk_${run}`;
// P11 (D-346): optional task-owned LocalDB instance; default unchanged; still guarded by the disposable name/marker checks.
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
// Repair-U2: EQ_ARTIFACTS selects an isolated `dotnet build --artifacts-path` output (ASPNETCORE_WEBROOT passes through process.env).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const storage = path.join(os.tmpdir(), 'eq-p08-walk-storage-' + run); // outside the repository and the web root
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
const KID = 'p08-walk-' + run;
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
  check('D1', 'Disposable database with the reference imports and the synthetic fixture set (SYN-QC01/02 with 388 confirmed positions each)',
    mech.referenceMainCount === 16 && scene.status === 'validated' && fixtures.outcome === 'applied' && fixtures.positionsPerEquipment['SYN-QC01'] === 388, summary);
  // P08: controlled import of the supplied reference set into protected storage (the supplied folder is only read).
  fs.mkdirSync(storage, { recursive: true });
  const supplied = path.join(root, 'Drawings and manuals');
  const hashAll = () => Object.fromEntries(fs.readdirSync(supplied, { recursive: true }).map((f) => path.join(supplied, f)).filter((f) => fs.statSync(f).isFile())
    .map((f) => [f, crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')]));
  const before = hashAll();
  const imp = cli('import-drawings', '--source', 'Drawings and manuals');
  fs.writeFileSync(path.join(outDir, 'import-drawings-first.json'), JSON.stringify(imp, null, 2));
  summary.importDrawings = { outcome: imp.outcome, counts: imp.counts, links: imp.links, unresolved: imp.unresolvedReferences.length, notes: imp.notes };
  check('D2', 'import-drawings registers the 47 listed references (38 drawings, 4 rasters, 5 manuals) with links; Thumbs.db never imported; unlisted files reported',
    imp.outcome === 'applied' && imp.counts.created === 47 && imp.counts.skippedExcluded === 3 && (imp.counts.skippedUnlisted ?? 0) > 0 && !imp.counts.checksumMismatch && !imp.counts.missing
    && imp.links.equipmentModel === 47 && imp.links.sceneNode > 0 && imp.links.positionTemplate > 0 && imp.links.parameterObservation > 0
    && imp.items.filter((i) => i.action === 'skippedExcluded').every((i) => /Thumbs\.db$/i.test(i.code)), summary.importDrawings);
  const again = cli('import-drawings', '--source', 'Drawings and manuals');
  fs.writeFileSync(path.join(outDir, 'import-drawings-repeat.json'), JSON.stringify(again, null, 2));
  const after = hashAll();
  check('D3', 'A repeat import changes nothing (47 unchanged, no new links) and the supplied folder is byte-for-byte unchanged',
    again.outcome === 'noChange' && again.counts.unchanged === 47 && !again.counts.created && Object.values(again.links).every((n) => n === 0)
    && Object.keys(before).length === Object.keys(after).length && Object.entries(before).every(([f, h]) => after[f] === h), { counts: again.counts, files: Object.keys(before).length });
  const refused = spawnSync('dotnet', [cliDll, 'import-drawings', '--source', 'Drawings and manuals', '--storage-root', path.join(root, 'tmp', 'p08-refused'), '--root', root],
    { env: { ...process.env, ConnectionStrings__EqMaintenance: CONNECTION }, encoding: 'utf8' });
  check('D4', 'import-drawings refuses a storage root inside the repository (exit 2) without printing a path', refused.status === 2 && !refused.stderr.includes(root), { exit: refused.status });
  const storedFiles = fs.readdirSync(storage, { recursive: true }).filter((f) => fs.statSync(path.join(storage, f)).isFile());
  summary.storedSources = storedFiles.length;

  // 2-3. mini Portal and host
  await new Promise((r) => portal.listen(PORTAL_PORT, '127.0.0.1', r));
  host = spawn('dotnet', [hostDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], {
    cwd: hostDir, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`, ConnectionStrings__EqMaintenance: CONNECTION,
      EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN, SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json',
      SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL },
  });
  const hostLog = process.env.P08_HOST_LOG ? fs.createWriteStream(process.env.P08_HOST_LOG) : null; // debugging only, outside evidence
  host.stdout.on('data', (d) => hostLog?.write(d)); host.stderr.on('data', (d) => hostLog?.write(d));
  let ready = false;
  for (let i = 0; i < 80 && !ready; i++) { try { ready = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch { /* starting */ } if (!ready) await new Promise((r) => setTimeout(r, 500)); }
  check('H1', 'Unchanged EQ host started against the disposable database (health ready)', ready);
  const statuses = [];
  for (const [name, roles] of [['p08-admin', ['eq-maintenance:admin']], ['p08-eqteam', ['eq-maintenance:eq-team']], ['p08-eqteam2', ['eq-maintenance:eq-team']],
    ['p08-management', ['eq-maintenance:management']], ['p08-facteam', ['eq-maintenance:fac-team']]]) statuses.push(await provision(name, roles));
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

  const daysAgo = (n) => new Date(Date.now() + 330 * 60000 - n * 86400000).toISOString().slice(0, 10);
  const line = (positionId, date, expected, serial) => ({ partPositionId: positionId, mode: 'full', expectedCurrentInstallationId: expected, removedQuantity: null, removedItemKnown: false,
    removedItemDescription: null, removedItemSerial: null, itemDescription: `Brake unit ${serial} (synthetic walkthrough)`, manufacturer: null, modelOrPartNumber: null, serialNumber: serial,
    quantity: 1, uom: 'ea', replacedOn: date, note: null, conditionRemarks: null });
  // A multipart upload from inside the signed-in page (real cookie, CSRF, Origin). `content` is a JS expression for the bytes.
  const upload = (jobId, name, content, type) => b.eval(`(async()=>{const c=await (await fetch('/auth/csrf')).json();const fd=new FormData();fd.append('file',new File([${content}],${JSON.stringify(name)},{type:${JSON.stringify(type)}}));const r=await fetch('/eq-maintenance/api/v1/jobs/${jobId}/attachments',{method:'POST',credentials:'same-origin',headers:{'X-CICT-CSRF':c.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:fd});return {status:r.status,body:await r.json().catch(()=>null)}})()`);
  const raw = (url, init = '{}') => b.eval(`(async()=>{const r=await fetch(${JSON.stringify(url)},${init});const t=await r.text();return {status:r.status,type:r.headers.get('content-type'),range:r.headers.get('content-range'),cache:r.headers.get('cache-control'),nosniff:r.headers.get('x-content-type-options'),head:t.slice(0,5),length:t.length,code:(()=>{try{return JSON.parse(t).code}catch{return null}})()}})()`);
  const PDF = `'%PDF-1.4\\n% P08 synthetic walkthrough evidence\\n' + 'x'.repeat(4000) + '\\n%%EOF\\n'`;

  // ---------------------------------------------------------------- set-up: two replacements at one exact position of SYN-QC01 (API)
  await signIn('p08-eqteam', '/eq/jobs/special');
  await waitFor(`document.querySelector('h1')?.textContent==='Projects / Special'`);
  const equipment = (await api('GET', '/equipment')).body.items;
  const qc1 = equipment.find((e) => e.code === 'SYN-QC01'), qc2 = equipment.find((e) => e.code === 'SYN-QC02');
  const sel = (await api('GET', `/catalog/selectable?equipmentId=${qc1.id}`)).body;
  const positions = sel.mains.flatMap((m) => m.subs.flatMap((s) => s.positions.map((p) => ({ ...p, main: m.instanceId, sub: s.instanceId, subCode: s.code }))));
  const serialized = positions.filter((p) => p.kind === 'serialized');
  const brake = serialized[3];
  const untouched = serialized[40];
  const jobA = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'part', partPositionId: brake.id }, kind: 'replacement', title: 'First brake replacement (synthetic walkthrough)', initialStatus: 'current' })).body;
  const doneA = await api('POST', `/jobs/${jobA.id}/complete`, { version: jobA.version, completedOn: daysAgo(12), completionNote: 'Brake replaced (synthetic)', lines: [line(brake.id, daysAgo(12), null, 'SYN-P08-A')] });
  const instA = (await api('GET', `/equipment/${qc1.id}/positions/${brake.id}/installations`)).body.newestOpenInstallationId;
  const jobB = (await api('POST', '/jobs', { equipmentId: qc1.id, target: { level: 'part', partPositionId: brake.id }, kind: 'replacement', title: 'Second brake replacement (synthetic walkthrough)', initialStatus: 'current' })).body;
  const doneB = await api('POST', `/jobs/${jobB.id}/complete`, { version: jobB.version, completedOn: daysAgo(3), completionNote: 'Brake replaced again (synthetic)', lines: [line(brake.id, daysAgo(3), instA, 'SYN-P08-B')] });
  check('H3', 'Two completed replacements at one exact position of SYN-QC01 (API set-up)', doneA.status === 200 && doneB.status === 200);

  // ---------------------------------------------------------------- EQ Team attaches evidence in the job record (UI)
  await b.goto(`${ORIGIN}/eq-maintenance/eq/jobs/special/${jobB.id}`);
  await waitFor(`document.querySelector('form[aria-label="Attach work evidence"] input[type=file]')`);
  await b.eval(`(()=>{const i=document.querySelector('form[aria-label="Attach work evidence"] input[type=file]');const dt=new DataTransfer();dt.items.add(new File([${PDF}],'brake-inspection.pdf',{type:'application/pdf'}));i.files=dt.files;i.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  await setLabelled('Caption (optional)', 'Brake air-gap check after replacement (synthetic walkthrough)');
  await shot('01-evidence-form');
  await b.clickText('form[aria-label="Attach work evidence"] button[type=submit]', 'Attach');
  check('B1', 'EQ Team attaches a PDF to the completed job; it is listed with caption, uploader and protected View/Download links',
    await waitFor(`[...document.querySelectorAll('[data-testid=job-evidence] tr')].some(r=>r.textContent.includes('brake-inspection.pdf') && r.textContent.includes('Brake air-gap check'))`, 15000)
    && await b.eval(`[...document.querySelectorAll('[data-testid=job-evidence] a')].some(a=>a.textContent==='Download' && /\\/eq-maintenance\\/api\\/v1\\/documents\\/[0-9a-f-]{36}\\/content\\?disposition=attachment$/.test(a.getAttribute('href')))`));
  await shot('02-evidence-listed');
  const att = (await api('GET', `/jobs/${jobB.id}/attachments`)).body.items[0];
  await b.clickIn('[data-testid=job-evidence] tr', 'brake-inspection.pdf', 'View');
  check('B2', 'View opens the authenticated file page with an inline PDF preview from the content endpoint',
    await waitFor(`document.querySelector('iframe.file-preview')?.getAttribute('src')==='/eq-maintenance/api/v1/documents/${att.documentId}/content?disposition=inline'`) && (await text()).includes('Work evidence'));
  await b.wait(1200);
  await shot('03-evidence-preview');

  // ---------------------------------------------------------------- refusals and protected streaming (in-page API)
  const trav = await upload(jobB.id, '../../outside.pdf', PDF, 'application/pdf');
  w('W1', 'A traversal file name is refused (422 upload_invalid)', trav, trav.status === 422 && trav.body?.code === 'upload_invalid');
  const mis = await upload(jobB.id, 'photo.png', PDF, 'image/png');
  w('W2', 'PDF bytes labelled as a PNG are refused (415 unsupported_media_type)', mis, mis.status === 415 && mis.body?.code === 'unsupported_media_type');
  const big = await upload(jobB.id, 'big.pdf', `(()=>{const a=new Uint8Array(21*1024*1024);a.set([37,80,68,70,45]);return a})()`, 'application/pdf');
  w('W3', 'A 21 MiB file is refused (413 file_too_large)', big, big.status === 413 && big.body?.code === 'file_too_large');
  const stored = fs.readdirSync(storage, { recursive: true }).filter((f) => fs.statSync(path.join(storage, f)).isFile() && f.replaceAll('\\', '/').startsWith('evidence/'));
  check('W4', 'Only the accepted upload is in protected storage (refused uploads left nothing; no temporary files)', stored.length === 1 && !stored.some((f) => f.endsWith('.tmp')), { evidenceFiles: stored.length });
  const content = `/eq-maintenance/api/v1/documents/${att.documentId}/content`;
  const anon = await raw(content, `{credentials:'omit'}`);
  const ranged = await raw(content, `{headers:{Range:'bytes=0-4'}}`);
  const guessed = await raw(`/eq-maintenance/api/v1/documents/${crypto.randomUUID()}/content`);
  const keyPath = await raw('/eq-maintenance/' + stored[0].replaceAll('\\', '/'));
  check('W5', 'Content: no cookie 401; range 206 with private no-store and nosniff; guessed id 404; the storage key path is not served',
    anon.status === 401 && ranged.status === 206 && ranged.head === '%PDF-' && /private/.test(ranged.cache) && /no-store/.test(ranged.cache) && ranged.nosniff === 'nosniff'
    && guessed.status === 404 && keyPath.head !== '%PDF-' && !(keyPath.type ?? '').includes('pdf'), { anon: anon.status, ranged: ranged.status, guessed: guessed.status, keyPath: keyPath.status });

  // ---------------------------------------------------------------- Management: read and download, never upload; FAC Team cannot upload
  await signIn('p08-management', `/eq/jobs/special/${jobB.id}`);
  await waitFor(`document.querySelector('[data-testid=job-evidence]')`);
  const mUi = !(await b.eval(`!!document.querySelector('form[aria-label="Attach work evidence"]')`)) && (await text()).includes('Read-only: evidence can be viewed and downloaded.');
  const mDownload = await raw(content + '?disposition=attachment');
  const mUpload = await upload(jobB.id, 'management.pdf', PDF, 'application/pdf');
  w('W6', 'Management sees and downloads the evidence (200) but has no uploader and the API refuses uploads (403 forbidden_role)', mUpload,
    mUi && mDownload.status === 200 && mDownload.head === '%PDF-' && mUpload.status === 403 && mUpload.body?.code === 'forbidden_role');
  await shot('04-management-read-only');
  await signIn('p08-facteam', '/eq/fleet');
  await b.wait(600);
  const facUpload = await upload(jobB.id, 'fac.pdf', PDF, 'application/pdf');
  w('W7', 'FAC Team cannot attach EQ evidence (403)', facUpload, facUpload.status === 403);

  // ---------------------------------------------------------------- scoped history in EQ Jobs (UI)
  await signIn('p08-eqteam', `/eq/jobs/special/history?equipment=${qc1.id}&scope=part&target=${brake.id}`);
  await waitFor(`document.querySelector('[data-testid=history-body]') && document.querySelectorAll('[data-testid=installation-events] tbody tr').length===2`, 20000);
  const partText = await text();
  check('B3', 'Part history (exact position): both replacements, newest first, removed item kept, two installation events, current item SYN-P08-B',
    partText.includes(jobA.number) && partText.includes(jobB.number) && partText.indexOf(jobB.number) < partText.indexOf(jobA.number) && partText.includes('SYN-P08-A')
    && /Current installation[\s\S]*SYN-P08-B/.test(partText) && (await b.eval(`document.querySelectorAll('[data-testid=history-job]').length`)) === 2);
  await shot('05-part-history');
  await b.goto(`${ORIGIN}/eq-maintenance/eq/jobs/special/history?equipment=${qc1.id}&scope=sub&target=${brake.sub}`);
  await waitFor(`document.querySelector('[data-testid=history-body]') && document.body.innerText.includes('(including its parts)')`, 20000);
  check('B4', 'Sub history includes the descendant part work, each job once', (await b.eval(`[...document.querySelectorAll('[data-testid=history-job]')].filter(c=>c.textContent.includes(${JSON.stringify(jobB.number)})).length`)) === 1);
  await b.goto(`${ORIGIN}/eq-maintenance/eq/jobs/special/history?equipment=${qc2.id}`);
  await waitFor(`document.querySelector('[data-testid=status-history]')`, 20000);
  const qc2Text = await text();
  check('B5', 'SYN-QC02 equipment history shows its own manual status history and none of SYN-QC01\'s jobs', !qc2Text.includes(jobA.number) && !qc2Text.includes(jobB.number));
  await shot('06-equipment-history-qc2');
  const qc2Pos = (await api('GET', `/catalog/selectable?equipmentId=${qc2.id}`)).body.mains[0].subs[0].positions[0];
  const foreign = await api('GET', `/equipment/${qc1.id}/history?scope=part&targetId=${qc2Pos.id}`);
  w('W8', 'A part of another equipment item under SYN-QC01 is refused (422 target_not_in_equipment)', foreign, foreign.status === 422 && foreign.body?.code === 'target_not_in_equipment');
  await b.goto(`${ORIGIN}/eq-maintenance/eq/jobs/special/history?equipment=${qc1.id}&scope=part&target=${untouched.id}`);
  check('B6', 'A part with no work shows No work recorded, with the explicit not-original/not-healthy statement and Installed item unknown',
    await waitFor(`document.querySelector('[data-testid=history-empty]')`, 20000) && (await text()).includes('does not mean the component is original, healthy or never replaced') && (await text()).includes('Installed item unknown'));
  await shot('07-empty-part-history');

  // ---------------------------------------------------------------- technical drawing preview (UI)
  await waitFor(`[...document.querySelectorAll('[data-testid=drawing-list] tr')].some(r=>r.textContent.includes('J526A0300'))`, 20000);
  const drawingRows = await b.eval(`document.querySelectorAll('[data-testid=drawing-list] tbody tr').length`);
  await b.clickIn('[data-testid=drawing-list] tr', 'J526A0300', 'View');
  check('B7', 'The Jobs history page lists the verified model family drawings; View opens the protected J526A0300 preview (PDF frame)',
    drawingRows >= 47 && await waitFor(`document.querySelector('iframe.file-preview') && document.querySelector('h1')?.textContent.startsWith('J526A0300')`, 15000), { drawingRows });
  await b.wait(1500);
  await shot('08-drawing-preview');
  const drawingId = await b.eval(`location.pathname.split('/').pop()`);
  const dRange = await raw(`/eq-maintenance/api/v1/documents/${drawingId}/content`, `{headers:{Range:'bytes=0-4'}}`);
  check('W9', 'The drawing streams from protected storage with range support (206, %PDF-)', dRange.status === 206 && dRange.head === '%PDF-');

  // ---------------------------------------------------------------- missing file recovery (disposable store)
  fs.rmSync(path.join(storage, stored[0]));
  await b.goto(`${ORIGIN}/eq-maintenance/eq/files/${att.documentId}`);
  check('B8', 'After the stored file is removed, the file page shows an actionable File unavailable state; the job record still loads',
    await waitFor(`document.body.innerText.includes('File unavailable')`, 15000) && !(await b.eval(`!!document.querySelector('iframe.file-preview')`)));
  await shot('09-missing-file');
  const missing = await raw(content);
  const jobStill = await api('GET', `/jobs/${jobB.id}`);
  w('W10', 'Missing content answers 404 file_unavailable without a path; the job and its history still load', jobStill,
    missing.status === 404 && missing.code === 'file_unavailable' && jobStill.status === 200 && (await api('GET', `/equipment/${qc1.id}/history`)).status === 200);

  // ---------------------------------------------------------------- deep link after sign-out needs the normal session
  await b.goto(`${ORIGIN}/harness/sign-out?to=${encodeURIComponent('/eq-maintenance/eq/files/' + drawingId)}`);
  // The SPA sends a signed-out user to the Portal sign-in with the deep link as returnUrl (P05); the stand-in Portal has no /login page.
  const back = '/eq-maintenance/eq/files/' + drawingId;
  check('B9', 'A deep link to a drawing after sign-out goes to the Portal sign-in with the same link as returnUrl; no file is shown',
    await waitFor(`location.pathname==='/login' || document.body.innerText.includes('Sign in required')`, 15000) && !(await b.eval(`!!document.querySelector('iframe.file-preview')`))
    && (await b.eval(`location.pathname==='/login' ? new URLSearchParams(location.search).get('returnUrl') : 'state-card'`)) !== null
    && ['state-card', back].includes(await b.eval(`location.pathname==='/login' ? new URLSearchParams(location.search).get('returnUrl') : 'state-card'`)),
    { url: await b.eval('location.pathname + location.search') });
  await shot('10-signed-out-deep-link');
  const signedOut = await raw(`/eq-maintenance/api/v1/documents/${drawingId}/content`);
  check('W11', 'The drawing content URL itself answers 401 without a session', signedOut.status === 401);

  const errors = b.errors().filter((e) => !/status of (40[1349]|41[35]|422|503) /.test(e));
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
  summary.storageRemoved = !fs.existsSync(storage);
  const failed = results.filter((r) => r.result === 'FAIL').length;
  fs.writeFileSync(path.join(outDir, 'result.json'), JSON.stringify({ generatedUtc: new Date().toISOString(), summary, cli: log, results }, null, 2));
  console.log(`${results.length - failed}/${results.length} PASS (database dropped: ${summary.dropped})`);
  process.exit(failed ? 1 : 0);
}
