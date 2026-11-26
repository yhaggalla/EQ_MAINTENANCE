// P11 shared harness: one dedicated marked disposable LocalDB database, the real EQ host (Debug build, unchanged authentication
// pipeline), a test-only issuer stand-in that signs the shared access cookie (same shape as tools/p09/dashboard-walkthrough.mjs),
// four synthetic provisioned roles and an optional synthetic data set. Keys, tokens and the provisioning credential stay in memory.
// stop() closes browsers/host/issuer, drops only its own database and deletes only its own temp store.
// EQ_LOCALDB_INSTANCE may name a task-owned LocalDB instance (D-346); the disposable name/marker guard still applies.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

export const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const LOCALDB = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'MSSQLLocalDB';
// Repair-U2: EQ_ARTIFACTS names an isolated `dotnet build --artifacts-path` folder and EQ_WEBROOT an isolated SPA build, so a run
// never overwrites the binaries or web root of a host the user is running from this repository (D-352).
const ARTIFACTS = process.env.EQ_ARTIFACTS ? path.resolve(process.env.EQ_ARTIFACTS) : null;
const cliDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll') : path.join(root, 'src', 'Cict.EqMaintenance.AdminCli', 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.AdminCli.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const hostDll = ARTIFACTS ? path.join(ARTIFACTS, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll') : path.join(hostDir, 'bin', 'Debug', 'net10.0', 'Cict.EqMaintenance.Api.dll');
const webRootEnv = {}; // EQ_WEBROOT: --webroot plus ASPNETCORE_STATICWEBASSETS pointing at no manifest, so Development does not also serve the repository wwwroot
const b64 = (buf) => Buffer.from(buf).toString('base64url');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function colomboToday(offsetDays = 0) { return new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10); }

export async function startEnv({ tag, portalPort, hostPort, hostEnv = {}, displaySuffix = ' (synthetic)', beforeMigrate }) {
  const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const ORIGIN = `http://127.0.0.1:${portalPort}`;
  const DB = `EqMaintenanceDisposable_P11${tag}_${run}`;
  const CONNECTION = `Server=(localdb)\\${LOCALDB};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
  const storage = path.join(os.tmpdir(), `eq-p11-${tag.toLowerCase()}-storage-${run}`);
  const cliLog = [];
  const browsers = [];
  let host = null;
  let hostExit = null;

  function cli(...args) {
    const r = spawnSync('dotnet', [cliDll, ...args, '--root', root], { env: { ...process.env, ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    cliLog.push({ command: args[0], exit: r.status });
    if (r.status !== 0) throw new Error(`AdminCli ${args[0]} failed (${r.status}): ${(r.stderr || '').slice(0, 300)}`);
    try { return JSON.parse(r.stdout); } catch { return r.stdout.trim(); }
  }

  // ------------------------------------------------------------ test-only issuer stand-in (never part of the app)
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
  const jwk = publicKey.export({ format: 'jwk' });
  const KID = `p11-${tag}-${run}`;
  const JWKS = { keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid: KID, n: jwk.n, e: jwk.e }] };
  const sessions = new Map();
  const users = {};
  const control = { failReads: false, modelMode: null, delayPath: null, delayMs: 0 };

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
  const cookiesOf = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2));
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };

  const portal = http.createServer((req, res) => {
    const url = new URL(req.url, ORIGIN);
    const jar = cookiesOf(req);
    const session = sessions.get(jar['CictEng.Refresh.Dev']);
    if (url.pathname === '/auth/.well-known/jwks.json') return json(res, 200, JWKS);
    if (url.pathname === '/auth/csrf' || url.pathname === '/auth/session/csrf') return session ? json(res, 200, { csrfToken: session.csrf }) : json(res, 401, { code: 'unauthenticated' });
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
      const id = crypto.randomUUID(); const csrf = b64(crypto.randomBytes(32));
      sessions.set(id, { user, csrf });
      res.writeHead(302, { location: url.searchParams.get('to') ?? '/eq-maintenance/', 'set-cookie': [`CictEng.Access.Dev=${issue(user, csrf)}; Path=/; HttpOnly; SameSite=Lax`, `CictEng.Refresh.Dev=${id}; Path=/; HttpOnly; SameSite=Lax`] });
      return res.end();
    }
    // Real HTTP faults from this local proxy only; the application has no fault/bypass code.
    if (control.failReads && req.method === 'GET' && /api\/v1\/(fleet|fac\/dashboard)$/.test(url.pathname)) return json(res, 503, { code: 'test_refresh_failure' });
    if (control.modelMode === 'schema' && req.method === 'GET' && /\/api\/v1\/scene-model-versions\/[0-9a-f-]+\/manifest$/.test(url.pathname)) {
      return json(res, 200, { schemaVersion: -1, units: 'm' });
    }
    if (control.modelMode && control.modelMode !== 'schema' && req.method === 'GET' && /\/api\/v1\/scene-model-versions\/[0-9a-f-]+\/asset$/.test(url.pathname)) {
      if (control.modelMode === 'missing') return json(res, 404, { code: 'not_found' });
      if (control.modelMode === 'unauthenticated') return json(res, 401, { code: 'unauthenticated' });
      if (control.modelMode === 'forbidden') return json(res, 403, { code: 'forbidden' });
      res.writeHead(200, { 'content-type': 'model/gltf-binary', 'cache-control': 'no-store' }); return res.end(crypto.randomBytes(4096)); // corrupt bytes
    }
    const forward = () => {
      if (!url.pathname.startsWith('/eq-maintenance')) return json(res, 404, { code: 'not_found' });
      const upstream = http.request({ host: '127.0.0.1', port: hostPort, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${portalPort}` } }, (up) => { res.writeHead(up.statusCode ?? 502, up.headers); up.pipe(res); });
      upstream.on('error', () => { if (!res.headersSent) json(res, 502, { code: 'host_unavailable' }); else res.destroy(); });
      req.pipe(upstream);
    };
    if (control.delayPath && control.delayPath.test(url.pathname)) setTimeout(forward, control.delayMs); else forward();
  });

  const CREDENTIAL = b64(crypto.randomBytes(36));
  async function provision(name, roles) {
    const subject = crypto.randomUUID();
    const displayName = name + displaySuffix;
    const body = { subjectId: subject, expectedLocalUserId: null, desiredRevision: 1, desiredStateHash: crypto.createHash('sha256').update(name + roles.join()).digest('hex'),
      userName: name, displayName, email: null, appRoleCodes: [...roles].sort(), active: true, attributes: {} };
    const r = await fetch(`http://127.0.0.1:${hostPort}/eq-maintenance/internal/provisioning/users/${subject}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'X-CICT-Provisioning-Credential': CREDENTIAL }, body: JSON.stringify(body) });
    const j = await r.json();
    if (r.status !== 200) throw new Error('Provisioning failed for ' + name);
    users[name] = { subject, binding: j.localUserId, roles, userName: name, displayName };
  }

  async function startHost() {
    host = spawn('dotnet', [hostDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], { cwd: hostDir, env: { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${hostPort}`,
      ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN,
      SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json', SharedAuth__AccessCookieName: 'CictEng.Access.Dev',
      SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL, ...webRootEnv, ...hostEnv }, stdio: ['ignore', 'ignore', 'ignore'] });
    hostExit = null; host.on('exit', (c) => { hostExit = c; });
    for (let i = 0; i < 100; i++) { try { if ((await fetch(`http://127.0.0.1:${hostPort}/eq-maintenance/health/ready`)).status === 200) return true; } catch { /* starting */ } await sleep(500); }
    return false;
  }
  async function stopHost() { if (host) { host.kill(); for (let i = 0; i < 30 && hostExit === null; i++) await sleep(100); host = null; } }

  // Node-side authenticated API client through the same proxy, cookie, CSRF and Origin rules as the browser.
  const nodeSessions = {};
  function nodeSession(name) {
    if (!nodeSessions[name]) { const id = crypto.randomUUID(); const csrf = b64(crypto.randomBytes(32)); sessions.set(id, { user: users[name], csrf }); nodeSessions[name] = { id, csrf, token: null, exp: 0 }; }
    const s = nodeSessions[name];
    if (Date.now() > s.exp) { s.token = issue(users[name], s.csrf); s.exp = Date.now() + 240000; }
    return s;
  }
  async function api(name, method, p, body, { key, raw = false, headers: extra = {} } = {}) {
    const s = nodeSession(name);
    const headers = { cookie: `CictEng.Access.Dev=${s.token}; CictEng.Refresh.Dev=${s.id}`, origin: ORIGIN, 'X-CICT-CSRF': s.csrf, 'Idempotency-Key': key ?? crypto.randomUUID(), ...extra };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const t0 = performance.now();
    const send = () => fetch(ORIGIN + '/eq-maintenance/api/v1' + p, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    // A synchronous AdminCli run blocks this process, so a pooled keep-alive socket can be closed by the proxy just as it is reused.
    // Only an idempotent read is resent once after that transport reset; statuses and bodies are never retried or relaxed.
    let r;
    try { r = await send(); } catch (e) { if (method !== 'GET' || e?.cause?.code !== 'ECONNRESET') throw e; r = await send(); }
    const buf = Buffer.from(await r.arrayBuffer());
    const ms = performance.now() - t0;
    if (raw) return { status: r.status, bytes: buf.length, ms, headers: Object.fromEntries(r.headers) };
    let parsed = null; try { parsed = JSON.parse(buf.toString('utf8')); } catch { /* non-JSON */ }
    return { status: r.status, body: parsed, bytes: buf.length, ms };
  }
  async function need(name, method, p, body, status = 200) {
    const r = await api(name, method, p, body);
    if (r.status !== status) throw new Error(`${method} ${p} expected ${status}, got ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`);
    return r.body;
  }

  async function browser({ port, gpu = 'none', width = 1440, height = 1000 }) {
    const b = await launch({ port, gpu }); browsers.push(b);
    await b.send('Network.enable'); await b.viewport(width, height);
    return b;
  }
  function helpers(b) {
    const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(150); } return false; };
    const signIn = async (user, to) => { await b.goto(ORIGIN + '/harness/sign-in?user=' + user + '&to=' + encodeURIComponent('/eq-maintenance' + to)); await waitFor("document.querySelector('h1')"); };
    const go = async (p) => { await b.goto(ORIGIN + '/eq-maintenance' + p); await waitFor("document.querySelector('h1')"); };
    return { waitFor, signIn, go };
  }

  async function stop() {
    const summary = {};
    for (const b of browsers) { try { await b.close(); } catch { /* closed */ } }
    portal.close();
    await stopHost();
    try { cli('drop'); summary.dropped = true; } catch (e) { summary.dropped = false; summary.dropError = String(e.message).slice(0, 200); }
    const resolved = path.resolve(storage);
    if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(resolved).startsWith(`eq-p11-${tag.toLowerCase()}-storage-`)) throw new Error('Unsafe cleanup target');
    fs.rmSync(resolved, { recursive: true, force: true }); summary.storageRemoved = !fs.existsSync(storage);
    return summary;
  }

  fs.mkdirSync(storage, { recursive: true });
  cli('create-disposable');
  if (beforeMigrate) {
    try { await beforeMigrate({ connection: CONNECTION, storage }); }
    catch (error) { await stop(); throw error; }
  }
  cli('migrate');
  cli('import-equipment-types'); cli('import-mechanisms'); cli('import-parameters'); cli('register-scene-version');
  await new Promise((resolve) => portal.listen(portalPort, '127.0.0.1', resolve));
  if (!await startHost()) throw new Error('EQ host did not become ready');
  for (const [name, roles] of [['admin', ['eq-maintenance:admin']], ['fac', ['eq-maintenance:fac-team']], ['mgmt', ['eq-maintenance:management']], ['eq', ['eq-maintenance:eq-team']], ['eqfac', ['eq-maintenance:eq-team', 'eq-maintenance:fac-team']]]) await provision(name, roles);

  return { ORIGIN, DB, LOCALDB, storage, cli, cliLog, users, control, api, need, browser, helpers, startHost, stopHost, stop, hostPid: () => host?.pid ?? null };
}

/** Seeds the AdminCli synthetic fixture set and confirms the bundled FAC list import (114 jobs) as Admin. */
export async function seedStandard(env) {
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  const preview = await env.need('admin', 'POST', '/admin/fac/import/preview', { source: 'bundled' });
  await env.need('admin', 'POST', '/admin/fac/import/confirm', { source: 'bundled', previewHash: preview.previewHash, resolutions: [] });
  const fleet = await env.need('mgmt', 'GET', '/fleet');
  const equipment = fleet.groups.flatMap((g) => g.items);
  const byCode = Object.fromEntries(equipment.map((e) => [e.code, e]));
  await bindFixtureScenes(env, byCode);
  return { equipment, byCode };
}

export async function bindFixtureScenes(env, byCode) {
  // Admin binds QC01/02 to the registered J526A v1 scene through the real API (same steps as tools/p10/viewer-walkthrough.mjs).
  const versions = await env.need('admin', 'GET', '/admin/scene-models'); const v1 = versions.find((v) => v.sceneModelCode === 'cict-j526a-sts-scene' && v.version === 1).id;
  for (const code of ['QC01', 'QC02']) {
    const e = byCode[code].id;
    let v = await env.need('admin', 'POST', `/admin/equipment/${e}/scene-binding/validate`, { sceneModelVersionId: v1 });
    if (v.report.unaccountedCount) {
      const structure = await env.need('admin', 'GET', `/admin/equipment/${e}/structure`);
      const all = structure.mains.flatMap((m) => m.subs.flatMap((s) => s.positions));
      v = await env.need('admin', 'POST', `/admin/equipment/${e}/scene-binding/validate`, { sceneModelVersionId: v1, noVisual: all.filter((p) => v.report.unaccountedPositions.includes(p.semanticKey)).map((p) => ({ partPositionId: p.id, note: 'Records-only position' })) });
    }
    if (!v.report.ok) throw new Error('binding not ok ' + JSON.stringify(v.report).slice(0, 300));
    await env.need('admin', 'POST', `/admin/equipment/${e}/scene-binding/activate`, { bindingId: v.bindingId, version: v.version });
  }
}

export function writeJson(file, data) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(data, null, 2)); }
