// P05 same-origin HTTP walkthrough against the local Portal (5174) -> Identity (5180) and EQ host (5310), started by
// tools/p05/eq-portal-local.ps1. Synthetic users only. Secrets are read from tmp/p05-runtime/secrets.json and are never printed;
// tokens are never printed (only claim names, audiences and role codes are recorded). Output: a JSON result file.
//   node tools/p05/walkthrough.mjs <out.json>
import fs from 'node:fs';
import path from 'node:path';

const BASE = 'http://127.0.0.1:5174';
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const runtime = path.join(root, 'tmp', 'p05-runtime');
const secrets = JSON.parse(fs.readFileSync(path.join(runtime, 'secrets.json'), 'utf8').replace(/^﻿/, ''));
const out = process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P05', 'walkthrough-http.json');
const results = [];
const EQ_ROLES = { admin: 'eq-maintenance:admin', mgmt: 'eq-maintenance:management', eq: 'eq-maintenance:eq-team', fac: 'eq-maintenance:fac-team' };
const DEEP = '/eq-maintenance/eq/equipment/0b6e3c1e-6a43-4f0e-9d1c-2c9f6fd0a111?mode=technical&panel=spareParts';

function check(id, title, ok, detail = {}) {
  results.push({ id, title, result: ok ? 'PASS' : 'FAIL', ...detail });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${title}${ok ? '' : ' ' + JSON.stringify(detail)}`);
}

class Browser {
  constructor(name) { this.name = name; this.jar = new Map(); }
  cookieHeader() { return [...this.jar].map(([k, v]) => `${k}=${v}`).join('; '); }
  absorb(res) {
    for (const c of res.headers.getSetCookie()) {
      const [pair, ...attrs] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      const expired = attrs.some((a) => /max-age=0|expires=thu, 01 jan 1970/i.test(a.trim())) || value === '';
      if (expired) this.jar.delete(name); else this.jar.set(name, value);
    }
  }
  async req(method, url, { json, csrf, origin = BASE, accept = 'application/json', headers = {} } = {}) {
    const h = { Accept: accept, ...headers };
    if (this.jar.size) h.Cookie = this.cookieHeader();
    if (json !== undefined) h['Content-Type'] = 'application/json';
    if (csrf) h['X-CICT-CSRF'] = csrf;
    if (origin && method !== 'GET') h.Origin = origin;
    const res = await fetch(BASE + url, { method, headers: h, body: json !== undefined ? JSON.stringify(json) : undefined, redirect: 'manual' });
    this.absorb(res);
    const text = await res.text();
    let body = null;
    try { body = text ? JSON.parse(text) : null; } catch { body = text.slice(0, 200); }
    return { status: res.status, body, headers: res.headers, text };
  }
  async csrf(pathName = '/auth/csrf') { const r = await this.req('GET', pathName); return r.body?.csrfToken; }
  // Identity rate-limits sign-in (10/min) and refresh (30/min) per address; the walkthrough waits instead of failing.
  async limited(fn) {
    for (let i = 0; i < 4; i++) {
      const r = await fn();
      if (r.status !== 429) return r;
      console.log(`  (rate limited; waiting 62 s)`);
      await new Promise((res) => setTimeout(res, 62_000));
    }
    return fn();
  }
  async login(userName, password, returnUrl = '/') { return this.limited(() => this.req('POST', '/auth/session/login', { json: { userName, password, returnUrl } })); }
  async refresh() { return this.limited(async () => { const t = await this.csrf('/auth/session/csrf'); return this.req('POST', '/auth/session/refresh', { csrf: t }); }); }
  claims() {
    const token = this.jar.get('CictEng.Access.Dev');
    if (!token) return null;
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return {
      aud: payload.aud, roles: payload['cict:roles'], pwdChange: payload['cict:pwd_change_required'],
      binding: payload['cict:binding:eq-maintenance:local_user_id'] ?? null, sub: payload.sub,
    };
  }
  eqSession() { return this.req('GET', '/eq-maintenance/api/v1/session'); }
  accessStatus() { return this.req('GET', '/auth/applications/eq-maintenance/access-status'); }
}

const admin = new Browser('admin');
let r = await admin.login(secrets.adminUserName, secrets.adminPassword);
check('W01', 'Synthetic PortalAdmin signs in through the Portal origin', r.status === 200, { status: r.status });
let adminCsrf = await admin.csrf();

r = await admin.req('GET', '/auth/admin/applications');
const eqRow = (r.body ?? []).find((a) => a.code === 'eq-maintenance');
check('W02', 'Registry lists eq-maintenance DISABLED with display name "EQ & FAC Asset Management", path /eq-maintenance, icon maintenance, order 50',
  !!eqRow && eqRow.isEnabled === false && eqRow.displayName === 'EQ & FAC Asset Management' && eqRow.pathBase === '/eq-maintenance' && eqRow.iconKey === 'maintenance' && eqRow.sortOrder === 50,
  { row: eqRow });

r = await admin.req('POST', '/auth/admin/users', { csrf: adminCsrf, json: { userName: 'eq-before-enable', displayName: 'EQ Before Enable', email: 'eq-before-enable@example.test', temporaryPassword: secrets.users['no-eq-demo'].temporary, roleCodes: [EQ_ROLES.eq] } });
check('W03', 'While disabled, no EQ role can be granted (registry gate)', r.status === 400, { status: r.status });

r = await admin.req('PUT', '/auth/admin/applications/eq-maintenance', { csrf: adminCsrf, json: { displayName: 'EQ & FAC Asset Management', iconKey: 'maintenance', sortOrder: 50, isEnabled: true } });
check('W04', 'PortalAdmin enables eq-maintenance through the audited registry endpoint (rollout step 5, local only)', r.status === 200 && r.body?.isEnabled === true, { status: r.status });

const users = {
  'eq-admin-demo': [EQ_ROLES.admin],
  'eq-team-demo': [EQ_ROLES.eq],
  'eq-mgmt-demo': [EQ_ROLES.mgmt],
  'fac-team-demo': [EQ_ROLES.fac],
  'eq-fac-team-demo': [EQ_ROLES.eq, EQ_ROLES.fac],
  'no-eq-demo': [],
};
const subjects = {};
// R03 F6: FIRST_LOGIN is created like the others but keeps its temporary password here; browser-walkthrough.mjs B0 performs its
// whole first sign-in through the real Portal pages (EQ deep link -> /change-password -> /login -> the same deep link).
const FIRST_LOGIN = 'eq-first-login-demo';
if (!secrets.users[FIRST_LOGIN]) throw new Error(`tmp/p05-runtime/secrets.json has no ${FIRST_LOGIN}; restart the run with tools/p05/eq-portal-local.ps1 (Stop, then Start).`);
for (const [name, roles] of [...Object.entries(users), [FIRST_LOGIN, [EQ_ROLES.eq]]]) {
  r = await admin.req('POST', '/auth/admin/users', { csrf: adminCsrf, json: { userName: name, displayName: `Synthetic ${name}`, email: `${name}@example.test`, temporaryPassword: secrets.users[name].temporary, roleCodes: roles } });
  subjects[name] = r.body?.subjectId;
  const projection = (r.body?.applications ?? []).find((a) => a.applicationCode === 'eq-maintenance');
  const expectReady = roles.length > 0;
  check(`W05-${name}`, `PortalAdmin creates ${name} (${roles.join(' + ') || 'no EQ role'}); EQ projection ${expectReady ? 'Ready via the real EQ provisioning endpoint' : 'absent'}`,
    r.status === 201 && (expectReady ? projection?.status === 'Ready' && !!projection.localUserId && (r.body.pendingProvisioning ?? []).length === 0 : !projection),
    { status: r.status, projection: projection ? { status: projection.status, desiredRevision: projection.desiredRevision, appliedRoles: projection.appliedRoles } : null });
}

// Temporary password: no application audience, EQ refuses, Portal reports password-change-required. The first sign-in starts
// from the EQ deep link (as a user following a link would); the second sign-in uses the return target Identity validated and
// returned at the first one, never a value resupplied by this script (R03 F6). portal-web must carry that same value across
// /change-password and /login; browser-walkthrough.mjs B0 proves those pages end to end.
const sessions = {};
for (const name of Object.keys(users)) {
  const b = new Browser(name);
  const first = await b.login(name, secrets.users[name].temporary, DEEP);
  const c = b.claims();
  const eq = await b.eqSession();
  const st = await b.accessStatus();
  check(`W06-${name}`, `${name}: temporary-password sign-in from the EQ deep link keeps the validated returnUrl and requires the password change; only the Portal audience; EQ answers 401; access-status password-change-required`,
    first.status === 200 && first.body?.mustChangePassword === true && first.body?.returnUrl === DEEP
      && c?.pwdChange === true && JSON.stringify(c.aud) === JSON.stringify(['urn:cict-eng:portal']) && eq.status === 401 && st.body?.status === 'password-change-required',
    { login: first.status, mustChangePassword: first.body?.mustChangePassword ?? null, returnUrl: first.body?.returnUrl ?? null, aud: c?.aud, eq: eq.status, access: st.body?.status });
  const t = await b.csrf();
  r = await b.req('POST', '/auth/password/complete-temporary', { csrf: t, json: { currentPassword: secrets.users[name].temporary, newPassword: secrets.users[name].final } });
  const afterChange = await b.eqSession();
  const nb = new Browser(name);
  const carried = first.body?.returnUrl ?? '/';
  const relog = await nb.login(name, secrets.users[name].final, carried);
  check(`W07-${name}`, `${name}: completes the temporary password, then signs in again with the return target carried from the first sign-in; Identity returns the same EQ deep link with its query`,
    (r.status === 204 || r.status === 200) && afterChange.status === 401 && relog.status === 200 && relog.body?.mustChangePassword === false && relog.body?.returnUrl === DEEP,
    { complete: r.status, eqAfterChange: afterChange.status, login: relog.status, mustChangePassword: relog.body?.mustChangePassword ?? null, returnUrl: relog.body?.returnUrl ?? null });
  sessions[name] = nb;
}

// FIRST_LOGIN: the first sign-in from the deep link only; its password change and second sign-in happen in the browser (B0).
{
  const b = new Browser(FIRST_LOGIN);
  const first = await b.login(FIRST_LOGIN, secrets.users[FIRST_LOGIN].temporary, DEEP);
  const c = b.claims();
  const eq = await b.eqSession();
  const st = await b.accessStatus();
  check(`W06-${FIRST_LOGIN}`, `${FIRST_LOGIN}: temporary-password sign-in from the EQ deep link keeps the validated returnUrl and requires the password change (password left temporary for browser B0)`,
    first.status === 200 && first.body?.mustChangePassword === true && first.body?.returnUrl === DEEP
      && c?.pwdChange === true && JSON.stringify(c.aud) === JSON.stringify(['urn:cict-eng:portal']) && eq.status === 401 && st.body?.status === 'password-change-required',
    { login: first.status, mustChangePassword: first.body?.mustChangePassword ?? null, returnUrl: first.body?.returnUrl ?? null, aud: c?.aud, eq: eq.status, access: st.body?.status });
}

for (const [name, roles] of Object.entries(users)) {
  const b = sessions[name];
  const c = b.claims();
  const eq = await b.eqSession();
  const st = await b.accessStatus();
  const apps = await b.req('GET', '/auth/applications');
  const tile = (apps.body ?? []).find((a) => a.code === 'eq-maintenance');
  if (roles.length > 0) {
    check(`W08-${name}`, `${name}: token carries the EQ audience, exactly the EQ roles and the binding claim from the ledger`,
      c.aud.includes('urn:cict-eng:eq-maintenance') && JSON.stringify([...c.roles].filter((x) => x.startsWith('eq-maintenance:')).sort()) === JSON.stringify([...roles].sort()) && !!c.binding,
      { aud: c.aud, roles: c.roles, bindingPresent: !!c.binding });
    check(`W09-${name}`, `${name}: launcher tile "EQ & FAC Asset Management" (/eq-maintenance, maintenance) and access-status ready`,
      tile?.displayName === 'EQ & FAC Asset Management' && tile?.pathBase === '/eq-maintenance' && tile?.iconKey === 'maintenance' && st.body?.status === 'ready',
      { tile, access: st.body?.status });
    check(`W10-${name}`, `${name}: EQ GET /session 200 with the same roles and profileId equal to the binding claim; landing ${eq.body?.access?.defaultLanding}`,
      eq.status === 200 && JSON.stringify([...eq.body.roles].sort()) === JSON.stringify([...roles].sort()) && eq.body.profile.profileId === c.binding,
      { status: eq.status, roles: eq.body?.roles, sections: eq.body?.access?.sections, admin: eq.body?.access?.admin, landing: eq.body?.access?.defaultLanding, capabilities: eq.body?.capabilities ? Object.entries(eq.body.capabilities).filter(([, v]) => v === true).map(([k]) => k) : null });
  } else {
    check(`W08-${name}`, `${name}: no EQ audience, role or binding; no EQ tile; access-status denied; EQ answers 401`,
      !c.aud.includes('urn:cict-eng:eq-maintenance') && !c.binding && !tile && st.body?.status === 'denied' && eq.status === 401,
      { aud: c.aud, tile: !!tile, access: st.body?.status, eq: eq.status });
  }
}

// Deep link and health through the Portal origin.
const team = sessions['eq-team-demo'];
r = await team.req('GET', DEEP, { accept: 'text/html' });
check('W11', 'Direct EQ deep link through the Portal origin returns the EQ shell (reload-safe)', r.status === 200 && r.text.includes('<div id="root">') && r.text.includes('/eq-maintenance/assets/'), { status: r.status });
r = await team.req('GET', '/eq-maintenance/health/live');
check('W12', 'Launcher health probe /eq-maintenance/health/live reaches the EQ host', r.status === 200 && r.body?.status === 'Healthy', { status: r.status });

// Browser CSRF / Origin on the live host (no business write endpoint exists before P06: an unknown API route is used, which
// the CSRF middleware checks before the endpoint answers 404).
r = await team.req('POST', '/eq-maintenance/api/v1/not-a-route', { json: {} });
check('W13', 'Unsafe EQ request without X-CICT-CSRF: 403 csrf_invalid with X-CICT-CSRF-Invalid', r.status === 403 && r.body?.code === 'csrf_invalid' && r.headers.get('x-cict-csrf-invalid') === 'true', { status: r.status, code: r.body?.code });
let teamCsrf = await team.csrf();
r = await team.req('POST', '/eq-maintenance/api/v1/not-a-route', { json: {}, csrf: teamCsrf, origin: 'http://evil.example' });
check('W14', 'Unsafe EQ request with the right CSRF value but a foreign Origin: 403 csrf_invalid', r.status === 403 && r.body?.code === 'csrf_invalid', { status: r.status, code: r.body?.code });
r = await team.req('POST', '/eq-maintenance/api/v1/not-a-route', { json: {}, csrf: 'A'.repeat(43) });
check('W15', 'Unsafe EQ request with a forged CSRF value: 403 csrf_invalid', r.status === 403 && r.body?.code === 'csrf_invalid', { status: r.status });
r = await team.req('POST', '/eq-maintenance/api/v1/not-a-route', { json: {}, csrf: teamCsrf });
check('W16', 'Unsafe EQ request with the Portal CSRF value (memory) and canonical Origin passes the browser check (route then 404)', r.status === 404 && r.body?.code === 'not_found', { status: r.status, code: r.body?.code });

// Malformed and doubled credentials.
const tampered = new Browser('tampered');
const goodToken = team.jar.get('CictEng.Access.Dev');
const [h, p, s] = goodToken.split('.');
const payload = JSON.parse(Buffer.from(p, 'base64url').toString('utf8'));
payload['cict:roles'] = ['eq-maintenance:admin'];
tampered.jar.set('CictEng.Access.Dev', `${h}.${Buffer.from(JSON.stringify(payload)).toString('base64url')}.${s}`);
r = await tampered.eqSession();
check('W17', 'Tampered token (role elevated, original signature) is 401', r.status === 401, { status: r.status });
r = await team.req('GET', '/eq-maintenance/api/v1/session', { headers: { Authorization: 'Bearer ' + goodToken } });
check('W18', 'Cookie plus Authorization header (two credentials) is 401', r.status === 401, { status: r.status });
const bearerOnly = new Browser('bearer');
r = await bearerOnly.req('GET', '/eq-maintenance/api/v1/session', { headers: { Authorization: 'Bearer ' + goodToken } });
check('W19', 'Bearer header without the cookie is not a scheme (401)', r.status === 401, { status: r.status });

// Return URL validation by the real Identity validator.
const ret = new Browser('ret');
for (const [requested, expected] of [
  ['/eq-maintenance/eq/fleet?view=a&b=c', '/eq-maintenance/eq/fleet?view=a&b=c'],
  ['/eq-maintenance/fac/jobs?view=mywork&discipline=civil', '/eq-maintenance/fac/jobs?view=mywork&discipline=civil'],
  ['/eq-maintenance/eq/fleet?q=a%2Fb', '/'],
  ['//evil.example/eq-maintenance', '/'],
  ['https://evil.example/eq-maintenance', '/'],
]) {
  r = await ret.login('eq-team-demo', secrets.users['eq-team-demo'].final, requested);
  check(`W20 ${requested}`, `Identity return-URL validation of ${requested}`, r.status === 200 && r.body?.returnUrl === expected, { returned: r.body?.returnUrl, expected });
}

// Role change: an old token no longer matches the converged profile (stale) until the Portal session refreshes.
const both = sessions['eq-team-demo'];
r = await admin.req('PUT', `/auth/admin/users/${subjects['eq-team-demo']}/applications/eq-maintenance/roles`, { csrf: adminCsrf, json: { roleCodes: [EQ_ROLES.eq, EQ_ROLES.fac] } });
check('W21', 'PortalAdmin adds FAC Team to eq-team-demo; convergence Ready (desired revision increases)', r.status === 200 && r.body?.projection?.status === 'Ready', { status: r.status, revision: r.body?.projection?.desiredRevision });
r = await both.eqSession();
check('W22', 'The still-valid old token (EQ Team only) is refused as stale: 403 access_not_ready', r.status === 403 && r.body?.code === 'access_not_ready', { status: r.status, code: r.body?.code });
// Current Portal behaviour: a central role replacement signs the user out everywhere ("central-role-replacement").
r = await both.refresh();
check('W23a', 'The role replacement ended the Portal session (existing Portal behaviour): refresh refused', r.status === 401, { refresh: r.status });
const both2 = new Browser('eq-team-demo-2');
r = await both2.login('eq-team-demo', secrets.users['eq-team-demo'].final, '/eq-maintenance');
const afterRelogin = await both2.eqSession();
check('W23b', 'After signing in again the new token carries EQ Team + FAC Team and EQ answers 200 with both roles', r.status === 200 && afterRelogin.status === 200 && afterRelogin.body.roles.length === 2,
  { login: r.status, eq: afterRelogin.status, roles: afterRelogin.body?.roles });

// Revoke: the last EQ role removed -> profile deactivated; old token stale, refreshed token has no EQ audience.
const fac = sessions['fac-team-demo'];
r = await admin.req('PUT', `/auth/admin/users/${subjects['fac-team-demo']}/applications/eq-maintenance/roles`, { csrf: adminCsrf, json: { roleCodes: [] } });
check('W24', 'PortalAdmin revokes the only EQ role of fac-team-demo (projection converges inactive)', r.status === 200, { status: r.status, projection: r.body?.projection ? { status: r.body.projection.status, desiredActive: r.body.projection.desiredActive } : null });
r = await fac.eqSession();
check('W25', 'Old token after revocation: 403 access_not_ready (inactive local profile)', r.status === 403 && r.body?.code === 'access_not_ready', { status: r.status, code: r.body?.code });
const facRefresh = await fac.refresh();
const fac2 = new Browser('fac-team-demo-2');
await fac2.login('fac-team-demo', secrets.users['fac-team-demo'].final, '/eq-maintenance');
r = await fac2.eqSession();
const facStatus = await fac2.accessStatus();
const facApps = await fac2.req('GET', '/auth/applications');
check('W26', 'Revocation ended the session; after signing in again the token has no EQ audience: EQ 401, access-status denied, no tile',
  facRefresh.status === 401 && r.status === 401 && facStatus.body?.status === 'denied' && !fac2.claims().aud.includes('urn:cict-eng:eq-maintenance') && !(facApps.body ?? []).some((a) => a.code === 'eq-maintenance'),
  { refresh: facRefresh.status, eq: r.status, access: facStatus.body?.status });

// Disabled identity: deactivating the central user converges EQ inactive and ends the Portal session.
const mgmt = sessions['eq-mgmt-demo'];
r = await admin.req('POST', `/auth/admin/users/${subjects['eq-mgmt-demo']}/deactivate`, { csrf: adminCsrf });
check('W27', 'PortalAdmin deactivates eq-mgmt-demo', r.status === 204 || r.status === 200, { status: r.status });
r = await mgmt.eqSession();
check('W28', 'Deactivated identity: the outstanding token is refused by EQ (inactive profile or no session)', r.status === 403 || r.status === 401, { status: r.status, code: r.body?.code });
const mgmtRefresh = await mgmt.refresh();
check('W29', 'Deactivated identity cannot refresh the Portal session', mgmtRefresh.status >= 400, { status: mgmtRefresh.status });

// Logout.
const eqAdmin = sessions['eq-admin-demo'];
const retainedAccess = eqAdmin.jar.get('CictEng.Access.Dev');
const logoutCsrf = await eqAdmin.csrf('/auth/session/csrf');
r = await eqAdmin.req('POST', '/auth/session/logout', { csrf: logoutCsrf });
const afterLogout = await eqAdmin.eqSession();
const refreshAfterLogout = await eqAdmin.refresh();
check('W30', 'Portal logout clears the session: EQ 401 and refresh refused', r.status === 204 && afterLogout.status === 401 && refreshAfterLogout.status >= 400,
  { logout: r.status, eq: afterLogout.status, refresh: refreshAfterLogout.status });

const absentCookies = await eqAdmin.req('GET', '/auth/session/csrf');
check('W30a', 'Identity explicitly confirms both shared browser cookies are absent after logout',
  eqAdmin.jar.size === 0 && absentCookies.status === 401 && absentCookies.body?.cookiesAbsent === true,
  { status: absentCookies.status, cookiesAbsent: absentCookies.body?.cookiesAbsent });
// A copy of the outstanding access cookie is still accepted by offline relying apps. Never print or persist it.
const retained = new Browser('retained-access-only');
retained.jar.set('CictEng.Access.Dev', retainedAccess);
const retainedMe = await retained.req('GET', '/auth/me');
const retainedCsrf = await retained.req('GET', '/auth/session/csrf');
const retainedEq = await retained.eqSession();
check('W30b', 'Identity 401 does not prove relying-app sign-out: outstanding access cookie reaches EQ, and absence evidence is false',
  retainedMe.status === 401 && retainedCsrf.status === 401 && retainedCsrf.body?.cookiesAbsent === false && retainedEq.status === 200,
  { portalMe: retainedMe.status, csrf: retainedCsrf.status, cookiesAbsent: retainedCsrf.body?.cookiesAbsent, eq: retainedEq.status });
retained.jar.clear();

// The provisioning route is server-to-server: a browser session through the Portal origin is not a credential.
r = await sessions['eq-fac-team-demo'].req('PUT', `/eq-maintenance/internal/provisioning/users/${subjects['eq-fac-team-demo']}`, { json: { subjectId: subjects['eq-fac-team-demo'] }, csrf: await sessions['eq-fac-team-demo'].csrf() });
check('W31', 'A signed-in browser cannot call the provisioning route (401 without the service credential)', r.status === 401, { status: r.status });

// Hand real issuer tokens to the 0.2.1 compatibility harness (validated within their 5-minute lifetime, never printed).
const eqBearing = sessions['eq-fac-team-demo'];
await eqBearing.refresh();
const noEq = sessions['no-eq-demo'];
await noEq.refresh();
const jwks = await (await fetch(BASE + '/auth/.well-known/jwks.json')).text();
fs.writeFileSync(path.join(runtime, 'live-tokens.json'), JSON.stringify({ issuer: BASE + '/auth', jwks, eqBearing: eqBearing.jar.get('CictEng.Access.Dev'), noEq: noEq.jar.get('CictEng.Access.Dev') }));
check('W32', 'Real issuer tokens (EQ-bearing and without EQ) handed to the old-consumer harness via the ignored runtime folder', true, {});

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ generatedUtc: new Date().toISOString(), base: BASE, subjects: Object.keys(subjects), results }, null, 2));
const failed = results.filter((x) => x.result === 'FAIL').length;
console.log(`${results.length - failed}/${results.length} PASS`);
process.exit(failed ? 1 : 0);
