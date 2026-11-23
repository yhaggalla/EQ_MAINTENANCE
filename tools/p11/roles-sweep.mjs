// Repair-U2: shell selectors follow the U1 top bar (div.section-switch, nav.topnav tabs without Admin, .readonly-chip).
// P11 consolidated role sweep (ACC01, AUTH02, AUTH03, AM01, FAC11): the four roles and a dual EQ Team + FAC Team user sign in through
// the shared cookie, land, and the shell is recorded (title, section switch, tabs, read-only chip, Admin entry). Then the same write
// requests are sent as each role with real CSRF/Origin; the server's status codes form the write matrix. Synthetic data only.
// Run: node tools/p11/roles-sweep.mjs docs/evidence/P11/roles
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, writeJson, colomboToday } from './harness.mjs';

const outDir = path.resolve(process.argv[2] ?? 'docs/evidence/P11/roles');
fs.mkdirSync(outDir, { recursive: true });
const results = []; const shells = {}; const writes = {};
const check = (id, name, ok, detail = {}) => { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };
let env; const summary = {};
try {
  env = await startEnv({ tag: 'Roles', portalPort: 5422, hostPort: 5423 });
  summary.database = env.DB; summary.localdbInstance = env.LOCALDB;
  const seed = await seedStandard(env); const qc = seed.byCode['SYN-QC01'];
  const b = await env.browser({ port: 9406, gpu: 'none', width: 1366, height: 768 }); const h = env.helpers(b);
  for (const role of ['admin', 'mgmt', 'eq', 'fac', 'eqfac']) {
    await h.signIn(role, '/'); await h.waitFor("document.querySelector('main h1')", 20000); await b.wait(500);
    shells[role] = await b.eval(`({landing:location.pathname.replace('/eq-maintenance',''),title:document.title,brand:document.querySelector('.brand')?.innerText.trim(),
      sections:[...document.querySelectorAll('.section-switch a')].map(a=>a.textContent.trim()),tabs:[...document.querySelectorAll('nav.topnav a.nav-link:not([href*=admin])')].map(a=>a.textContent.trim()),
      readOnly:!!document.querySelector('.readonly-chip'),adminLink:[...document.querySelectorAll('a')].some(a=>/\\/admin(\\/|$)/.test(new URL(a.href).pathname.replace('/eq-maintenance','')))})`);
    if (shells[role].sections.includes('FAC')) { await b.clickText('.section-switch a', 'FAC'); await b.wait(700); shells[role].facTabs = await b.eval("[...document.querySelectorAll('nav.topnav a.nav-link:not([href*=admin])')].map(a=>a.textContent.trim())"); }
    await b.screenshot(path.join(outDir, `shell-${role}.png`));
  }
  check('R1', 'Every role sees the app title EQ & FAC Asset Management', Object.values(shells).every((s) => /EQ & FAC Asset Management/.test(s.title + ' ' + s.brand)), shells);
  check('R2', 'Management: EQ and FAC sections, read-only chip, no Admin entry', shells.mgmt.sections.length === 2 && shells.mgmt.readOnly && !shells.mgmt.adminLink, shells.mgmt);
  check('R3', 'EQ Team (default Access): EQ Fleet landing, EQ and FAC sections (FAC view cells default on), writer, no Admin', shells.eq.landing === '/eq/fleet' && shells.eq.sections.length === 2 && !shells.eq.adminLink && !shells.eq.readOnly, shells.eq);
  check('R4', 'FAC Team (default Access): FAC Dashboard landing, both sections (EQ Fleet view default on), no Admin', shells.fac.landing === '/fac/dashboard' && shells.fac.sections.length === 2 && !shells.fac.adminLink, shells.fac);
  check('R5', 'EQ Team + FAC Team: both sections shown, no Admin, not read-only', shells.eqfac.sections.length === 2 && !shells.eqfac.adminLink && !shells.eqfac.readOnly, shells.eqfac);
  check('R6', 'Admin: Admin entry present', shells.admin.adminLink, shells.admin);

  // ---------------------------------------- one permitted section hides the switch (Admin switches EQ Team's FAC view cells off, then back on)
  const access = await env.need('admin', 'GET', '/admin/access');
  const off = await env.api('admin', 'PUT', '/admin/access', { version: access.version, changes: [{ roleCode: 'eq-maintenance:eq-team', featureKey: 'fac.dashboard.view', isOn: false }, { roleCode: 'eq-maintenance:eq-team', featureKey: 'fac.jobs.view', isOn: false }], reason: 'Synthetic P11 single-section check' });
  await h.signIn('eq', '/'); await h.waitFor("document.querySelector('main h1')", 20000); await b.wait(500);
  const single = await b.eval("({sections:[...document.querySelectorAll('.section-switch a')].length,tabs:[...document.querySelectorAll('nav.topnav a.nav-link:not([href*=admin])')].map(a=>a.textContent.trim())})");
  const facDenied = (await env.api('eq', 'GET', '/fac/dashboard')).status;
  await b.screenshot(path.join(outDir, 'shell-eq-single-section.png'));
  const a2 = await env.need('admin', 'GET', '/admin/access');
  const on = await env.api('admin', 'PUT', '/admin/access', { version: a2.version, changes: [{ roleCode: 'eq-maintenance:eq-team', featureKey: 'fac.dashboard.view', isOn: true }, { roleCode: 'eq-maintenance:eq-team', featureKey: 'fac.jobs.view', isOn: true }], reason: 'Synthetic P11 restore' });
  const facRestored = (await env.api('eq', 'GET', '/fac/dashboard')).status;
  check('R7', 'With only EQ permitted the section switch is hidden and FAC API is 403; restoring the cells restores access', off.status === 200 && single.sections === 0 && facDenied === 403 && on.status === 200 && facRestored === 200, { off: off.status, single, facDenied, on: on.status, facRestored });

  // ---------------------------------------- server write matrix (same requests per role; expected codes from the role ceilings)
  const facJob = (await env.need('mgmt', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.find((j) => j.status !== 'onHold' && j.currentCycle && (j.quantity ?? 1) >= 5 && j.currentCycle.basis !== 'runningHours');
  const types = await env.need('admin', 'GET', '/equipment-types'); const typeList = Array.isArray(types) ? types : types.items;
  const ops = {
    'EQ status': async (r) => { const d = await env.need('mgmt', 'GET', `/equipment/${qc.id}`); return env.api(r, 'POST', `/equipment/${qc.id}/status`, { status: d.status.current === 'isolated' ? 'readyForOps' : 'isolated', reason: 'Synthetic P11 role sweep', expectedCurrentStatusChangeId: d.status.currentChangeId }); },
    'EQ job create': (r) => env.api(r, 'POST', '/jobs', { equipmentId: qc.id, target: { level: 'equipment' }, kind: 'repair', title: `Synthetic P11 sweep ${r}`, initialStatus: 'pending' }),
    'FAC progress': async (r) => { const j = (await env.need('mgmt', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.find((x) => x.id === facJob.id); const c = j.currentCycle; return env.api(r, 'POST', `/fac/jobs/${facJob.id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: 1, allDone: false, workDate: colomboToday(), note: 'Synthetic P11 sweep', photoUploadIds: [], confirmCompletion: false, nextDueOn: null }); },
    'Admin equipment create': (r) => env.api(r, 'POST', '/admin/equipment', { code: `SYN-P11-SW-${r.toUpperCase()}`, equipmentTypeId: typeList.find((t) => t.code === 'RTG').id, initialStatus: 'readyForOps' }),
  };
  const expected = {
    admin: { 'EQ status': 201, 'EQ job create': 201, 'FAC progress': 201, 'Admin equipment create': 201 },
    mgmt: { 'EQ status': 403, 'EQ job create': 403, 'FAC progress': 403, 'Admin equipment create': 403 },
    eq: { 'EQ status': 201, 'EQ job create': 201, 'FAC progress': 403, 'Admin equipment create': 403 },
    fac: { 'EQ status': 403, 'EQ job create': 403, 'FAC progress': 201, 'Admin equipment create': 403 },
    eqfac: { 'EQ status': 201, 'EQ job create': 201, 'FAC progress': 201, 'Admin equipment create': 403 },
  };
  for (const role of ['mgmt', 'fac', 'eq', 'eqfac', 'admin']) { writes[role] = {}; for (const [op, fn] of Object.entries(ops)) writes[role][op] = (await fn(role)).status; }
  const mismatches = Object.entries(expected).flatMap(([r, m]) => Object.entries(m).filter(([op, code]) => writes[r][op] !== code).map(([op, code]) => ({ role: r, op, expected: code, actual: writes[r][op] })));
  check('W1', 'Server write matrix matches the role ceilings for all five users (EQ status, EQ job, FAC progress, Admin equipment)', mismatches.length === 0, { writes, mismatches });
  const anon = await fetch(env.ORIGIN + '/eq-maintenance/api/v1/fleet'); check('W2', 'Unauthenticated API read is 401', anon.status === 401, { status: anon.status });
  const errors = b.errors().filter((e) => !/status of (40[1349]|41[35]|422|503) |net::ERR_ABORTED/.test(e)); check('Z1', 'No unexpected browser exceptions', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (e) {
  check('X', 'Sweep aborted', false, { error: String(e.stack ?? e.message).slice(0, 1500) });
} finally {
  if (env) Object.assign(summary, await env.stop(), { cli: env.cliLog });
  writeJson(path.join(outDir, 'result.json'), { generatedUtc: new Date().toISOString(), summary, shells, writes, results });
  const failed = results.filter((r) => r.result === 'FAIL').length;
  console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`);
  process.exit(failed ? 1 : 0);
}
