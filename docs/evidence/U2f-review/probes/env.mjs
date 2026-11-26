// Review-only isolated environment (task-owned LocalDB instance, isolated build, temp storage). Adapted from tools/p11/harness.mjs.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

const BS = String.fromCharCode(92);
export const root = 'F:/CODEX/EQ_MAINTENANCE';
const LOCALDB = process.env.EQ_LOCALDB_INSTANCE;
if (LOCALDB !== 'EqU2fReview') throw new Error('task-owned instance required');
const ART = path.join(root, 'tmp', 'u2f-review', 'out', 'backend');
export const WEBROOT = path.join(root, 'tmp', 'u2f-review', 'out', 'webroot');
const cliDll = path.join(ART, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll');
const hostDll = path.join(ART, 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll');
const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');
const b64 = (buf) => Buffer.from(buf).toString('base64url');
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function colomboToday(offsetDays = 0) { return new Date(Date.now() + 330 * 60000 + offsetDays * 86400000).toISOString().slice(0, 10); }

export function png(w = 64, h = 48, rgb = [200, 80, 40]) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w * 3 }, (_, i) => rgb[i % 3]))]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export async function startEnv({ tag, portalPort, hostPort, people }) {
  const run = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const ORIGIN = `http://127.0.0.1:${portalPort}`;
  const DB = `EqMaintenanceDisposable_Rev${tag}_${run}`;
  const SERVER = '(localdb)' + BS + LOCALDB;
  const CONNECTION = `Server=${SERVER};Database=${DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`;
  const storage = path.join(os.tmpdir(), `eq-rev-${tag.toLowerCase()}-storage-${run}`);
  let host = null, hostExit = null;
  function cli(...args) {
    const r = spawnSync('dotnet', [cliDll, ...args, '--root', root], { env: { ...process.env, ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (r.status !== 0) { const e = new Error(`AdminCli ${args[0]} failed (${r.status}): ${(r.stderr || '').slice(0, 400)}`); e.exit = r.status; throw e; }
    try { return JSON.parse(r.stdout); } catch { return r.stdout.trim(); }
  }
  const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 3072 });
  const jwk = publicKey.export({ format: 'jwk' });
  const KID = `rev-${tag}-${run}`;
  const JWKS = { keys: [{ kty: 'RSA', use: 'sig', alg: 'RS256', kid: KID, n: jwk.n, e: jwk.e }] };
  const sessions = new Map(); const users = {};
  function issue(user, csrfToken) {
    const now = Math.floor(Date.now() / 1000);
    const digest = crypto.createHash('sha256').update(Buffer.from(csrfToken, 'base64url')).digest();
    const header = { alg: 'RS256', kid: KID, typ: 'at+jwt' };
    const payload = { iss: ORIGIN + '/auth', sub: user.subject, sid: crypto.randomUUID(), jti: crypto.randomUUID().replace(/-/g, ''), iat: now, nbf: now, exp: now + 300,
      'cict:token_version': 1, 'cict:security_version': 1, preferred_username: user.userName, name: user.displayName, auth_time: now - 5,
      'cict:pwd_change_required': false, 'cict:csrf_digest': b64(digest), aud: ['urn:cict-eng:eq-maintenance', 'urn:cict-eng:portal'],
      'cict:roles': [...user.roles].sort(), 'cict:permissions': [], amr: ['pwd'], 'cict:binding:eq-maintenance:local_user_id': user.binding };
    const signing = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(payload))}`;
    return `${signing}.${b64(crypto.sign('sha256', Buffer.from(signing), privateKey))}`;
  }
  const cookiesOf = (req) => Object.fromEntries((req.headers.cookie ?? '').split(';').map((c) => c.trim().split('=')).filter((p) => p.length === 2));
  const json = (res, status, body) => { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const portal = http.createServer((req, res) => {
    const url = new URL(req.url, ORIGIN); const jar = cookiesOf(req); const session = sessions.get(jar['CictEng.Refresh.Dev']);
    if (url.pathname === '/auth/.well-known/jwks.json') return json(res, 200, JWKS);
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
    if (!url.pathname.startsWith('/eq-maintenance')) return json(res, 404, { code: 'not_found' });
    const upstream = http.request({ host: '127.0.0.1', port: hostPort, path: req.url, method: req.method, headers: { ...req.headers, host: `127.0.0.1:${portalPort}` } }, (up) => { res.writeHead(up.statusCode ?? 502, up.headers); up.pipe(res); });
    upstream.on('error', () => { if (!res.headersSent) json(res, 502, { code: 'host_unavailable' }); else res.destroy(); });
    req.pipe(upstream);
  });
  const CREDENTIAL = b64(crypto.randomBytes(36));
  async function provision(name, roles) {
    const subject = crypto.randomUUID();
    const body = { subjectId: subject, expectedLocalUserId: null, desiredRevision: 1, desiredStateHash: crypto.createHash('sha256').update(name + roles.join()).digest('hex'),
      userName: name, displayName: name, email: null, appRoleCodes: [...roles].sort(), active: true, attributes: {} };
    const r = await fetch(`http://127.0.0.1:${hostPort}/eq-maintenance/internal/provisioning/users/${subject}`, { method: 'PUT', headers: { 'content-type': 'application/json', 'X-CICT-Provisioning-Credential': CREDENTIAL }, body: JSON.stringify(body) });
    const j = await r.json(); if (r.status !== 200) throw new Error('Provisioning failed for ' + name + ' ' + JSON.stringify(j));
    users[name] = { subject, binding: j.localUserId, roles, userName: name, displayName: name };
  }
  async function startHost() {
    host = spawn('dotnet', [hostDll, '--webroot', WEBROOT], { cwd: hostDir, env: { ...process.env, ASPNETCORE_STATICWEBASSETS: path.join(WEBROOT, 'no-static-web-assets.json'), ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${hostPort}`,
      ConnectionStrings__EqMaintenance: CONNECTION, EqStorage__RootPath: storage, EqHost__CanonicalOrigin: ORIGIN, SharedAuth__Issuer: ORIGIN + '/auth', SharedAuth__JwksAddress: ORIGIN + '/auth/.well-known/jwks.json',
      SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true', EqProvisioning__Enabled: 'true', EqProvisioning__Credential: CREDENTIAL }, stdio: ['ignore', 'ignore', 'ignore'] });
    hostExit = null; host.on('exit', (c) => { hostExit = c; });
    for (let i = 0; i < 120; i++) { try { if ((await fetch(`http://127.0.0.1:${hostPort}/eq-maintenance/health/ready`)).status === 200) return true; } catch { } await sleep(500); }
    return false;
  }
  async function stopHost() { if (host) { host.kill(); for (let i = 0; i < 50 && hostExit === null; i++) await sleep(100); host = null; } }
  const nodeSessions = {};
  function nodeSession(name) {
    if (!nodeSessions[name]) { const id = crypto.randomUUID(); const csrf = b64(crypto.randomBytes(32)); sessions.set(id, { user: users[name], csrf }); nodeSessions[name] = { id, csrf, token: null, exp: 0 }; }
    const s = nodeSessions[name]; if (Date.now() > s.exp) { s.token = issue(users[name], s.csrf); s.exp = Date.now() + 240000; } return s;
  }
  async function api(name, method, p, body, { headers: extra = {}, form } = {}) {
    const s = nodeSession(name);
    const headers = { cookie: `CictEng.Access.Dev=${s.token}; CictEng.Refresh.Dev=${s.id}`, origin: ORIGIN, 'X-CICT-CSRF': s.csrf, 'Idempotency-Key': crypto.randomUUID(), ...extra };
    let payload;
    if (form) payload = form; else if (body !== undefined) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const send = () => fetch(ORIGIN + '/eq-maintenance/api/v1' + p, { method, headers, body: payload });
    let r; try { r = await send(); } catch (e) { if (method !== 'GET') throw e; r = await send(); }
    const buf = Buffer.from(await r.arrayBuffer()); let parsed = null; try { parsed = JSON.parse(buf.toString('utf8')); } catch { }
    return { status: r.status, body: parsed };
  }
  async function need(name, method, p, body, status = 200, opts) { const r = await api(name, method, p, body, opts); if (r.status !== status) throw new Error(`${name} ${method} ${p} expected ${status}, got ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`); return r.body; }
  function sql(query) {
    const r = spawnSync('sqlcmd', ['-S', SERVER, '-d', DB, '-E', '-h', '-1', '-W', '-s', '|', '-Q', 'SET NOCOUNT ON; ' + query], { encoding: 'utf8' });
    return (r.stdout || '').trim();
  }
  async function stop() {
    const summary = {}; portal.close(); await stopHost();
    try { cli('drop'); summary.dropped = true; } catch (e) { summary.dropped = false; summary.dropError = String(e.message).slice(0, 200); }
    const resolved = path.resolve(storage);
    if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) || !path.basename(resolved).startsWith(`eq-rev-${tag.toLowerCase()}-storage-`)) throw new Error('Unsafe cleanup target');
    fs.rmSync(resolved, { recursive: true, force: true }); summary.storageRemoved = !fs.existsSync(storage); return summary;
  }
  fs.mkdirSync(storage, { recursive: true });
  const env = { ORIGIN, DB, SERVER, storage, cli, users, api, need, sql, stop, startHost, stopHost };
  try {
    cli('create-disposable'); cli('migrate'); cli('import-equipment-types'); cli('import-mechanisms'); cli('import-parameters'); cli('register-scene-version');
    await new Promise((resolve) => portal.listen(portalPort, '127.0.0.1', resolve));
    if (!await startHost()) throw new Error('EQ host did not become ready');
    for (const [name, roles] of people) await provision(name, roles);
  } catch (e) { e.env = env; throw e; }
  return env;
}
