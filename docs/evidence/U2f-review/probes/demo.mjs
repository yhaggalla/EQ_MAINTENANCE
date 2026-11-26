// Review-only probe for U2-C05 / U2-C08 / U2-C07 on an isolated host (seed-demo, visible text, scene bindings, protected assets).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startEnv } from './env.mjs';
const { launch } = await import('file:///F:/CODEX/EQ_MAINTENANCE/tools/p03/cdp.mjs');
const OUT = process.argv[2];
const SHOTS = process.argv[3];
const R = { started: new Date().toISOString(), checks: [], notes: {}, textHits: [], overflow: [], consoleErrors: [], cleanup: null };
const check = (id, pass, details) => { R.checks.push({ id, pass: !!pass, details }); console.log((pass ? 'PASS ' : 'FAIL ') + id + (pass ? '' : ' ' + JSON.stringify(details).slice(0, 500))); };
const A = 'eq-maintenance:admin', E = 'eq-maintenance:eq-team', F = 'eq-maintenance:fac-team', M = 'eq-maintenance:management';
const BAD = /SYN-|\bSYN\b|synthetic/i;
let env, b;
try {
  env = await startEnv({ tag: 'Demo', portalPort: 5495, hostPort: 5496, people: [['admin', [A]], ['eq', [E]], ['mgmt', [M]], ['fac', [F]]] });
  const { api, need } = env;
  let refused = null; try { env.cli('seed-demo'); } catch (e) { refused = e.exit; }
  check('G1 seed-demo refuses a database without the 67 fixtures (exit 5)', refused === 5, { exit: refused });
  const cliDll = 'F:/CODEX/EQ_MAINTENANCE/tmp/u2f-review/out/backend/bin/Cict.EqMaintenance.AdminCli/debug/Cict.EqMaintenance.AdminCli.dll';
  const master = spawnSync('dotnet', [cliDll, 'seed-demo', '--root', 'F:/CODEX/EQ_MAINTENANCE'], { env: { ...process.env, ConnectionStrings__EqMaintenance: `Server=${env.SERVER};Database=master;Integrated Security=true;TrustServerCertificate=true`, EqStorage__RootPath: env.storage }, encoding: 'utf8' });
  check('G2 seed-demo refuses master (DisposableGuard exit 3)', master.status === 3, { exit: master.status });
  env.cli('seed-fixtures');
  const t0 = Date.now(); const r1 = env.cli('seed-demo'); const t1 = Date.now(); const r2 = env.cli('seed-demo');
  R.notes.seedFirst = r1; R.notes.seedSecondOutcome = r2.outcome; R.notes.seedSeconds = Math.round((t1 - t0) / 1000);
  check('I1 seed-demo applied then repeat returns noChange with identical counts', r1.outcome === 'applied' && r2.outcome === 'noChange' && JSON.stringify({ ...r1, outcome: 0 }) === JSON.stringify({ ...r2, outcome: 0 }), { r1: r1.outcome, r2: r2.outcome });
  const fleet = await need('admin', 'GET', '/fleet');
  const items = fleet.groups.flatMap((g) => g.items);
  const pad = (n) => String(n).padStart(2, '0');
  const expected = [...Array.from({ length: 14 }, (_, i) => 'QC' + pad(i + 1)), ...Array.from({ length: 46 }, (_, i) => 'RTG' + pad(i + 1)), ...Array.from({ length: 7 }, (_, i) => 'ES' + pad(i + 1))];
  check('C05-1 67 assets with the exact U1 codes, name = code, developmentFixture origin', items.length === 67 && expected.every((c) => items.some((e) => e.code === c && e.name === c && e.dataOrigin === 'developmentFixture')), { count: items.length });
  const byCode = Object.fromEntries(items.map((e) => [e.code, e]));
  R.notes.fleetCounts = { ready: items.filter((e) => e.status.current === 'readyForOps').length, isolated: items.filter((e) => e.status.current === 'isolated').length, overdueParts: items.reduce((s, e) => s + (e.overdueParts ?? 0), 0), has3d: items.filter((e) => e.has3dView).length };
  const owners = new Map(); let shared = 0; const perUnit = {};
  for (const e of items) {
    const s = await need('eq', 'GET', `/equipment/${e.id}/scene`);
    if (e.code.startsWith('ES')) { perUnit[e.code] = s.available ? 'available!' : s.reason; continue; }
    if (!s.available) { perUnit[e.code] = 'unavailable:' + s.reason; continue; }
    const pos = [...new Set([...(s.entries ?? []).map((x) => x.partPositionId).filter(Boolean), ...(s.noVisualPositionIds ?? [])])];
    const subs = [...new Set((s.entries ?? []).map((x) => x.subInstanceId).filter(Boolean))];
    for (const p of [...pos, ...subs]) { if (owners.has(p) && owners.get(p) !== e.code) shared++; owners.set(p, e.code); }
    perUnit[e.code] = { model: s.modelCode, version: s.version, positions: pos.length, subInstances: subs.length, versionId: s.sceneModelVersionId };
  }
  R.notes.scenePerUnitSample = { QC01: perUnit.QC01, QC14: perUnit.QC14, RTG01: perUnit.RTG01, RTG46: perUnit.RTG46, ES01: perUnit.ES01 };
  const qcOk = expected.filter((c) => c.startsWith('QC')).every((c) => perUnit[c]?.model === 'cict-j526a-sts-scene');
  const rtgOk = expected.filter((c) => c.startsWith('RTG')).every((c) => perUnit[c]?.model === 'cict-zp12-1874-rtg-provisional');
  const esOk = expected.filter((c) => c.startsWith('ES')).every((c) => perUnit[c] === 'notAvailableStage1');
  check('C07-1 J526A bound to QC01-QC14, draft RTG to RTG01-RTG46, ES unavailable', qcOk && rtgOk && esOk, { qcOk, rtgOk, esOk, bad: Object.entries(perUnit).filter(([c, v]) => typeof v === 'string' && !c.startsWith('ES')).slice(0, 5) });
  check('C07-2 every unit has its own position and sub-instance IDs (no ID shared between units)', shared === 0, { shared, distinctIds: owners.size });
  R.notes.distinctIds = owners.size;
  const rtgVersion = perUnit.RTG01.versionId;
  const man = await need('eq', 'GET', `/scene-model-versions/${rtgVersion}/manifest`);
  check('C07-3 RTG manifest served is the draft workbench export', man.status === 'draft' && man.equipmentModelCode === 'CICT-ZP12-1874-RTG-PROVISIONAL', { status: man.status });
  const anon = await fetch(`${env.ORIGIN}/eq-maintenance/api/v1/scene-model-versions/${rtgVersion}/asset`);
  const authed = await api('eq', 'GET', `/scene-model-versions/${rtgVersion}/asset`);
  const access = await need('admin', 'GET', '/admin/access');
  await need('admin', 'PUT', '/admin/access', { version: access.version, changes: [{ roleCode: F, featureKey: 'eq.fleet.view', isOn: false }], reason: 'Review 403 probe' });
  const denied = await api('fac', 'GET', `/scene-model-versions/${rtgVersion}/asset`);
  const deniedScene = await api('fac', 'GET', `/equipment/${byCode.RTG01.id}/scene`);
  const access2 = await need('admin', 'GET', '/admin/access');
  await need('admin', 'PUT', '/admin/access', { version: access2.version, changes: [{ roleCode: F, featureKey: 'eq.fleet.view', isOn: true }], reason: 'Review restore' });
  check('C07-4 RTG asset protected: 200 authorised, 401 anonymous, 403 without Fleet view', authed.status === 200 && anon.status === 401 && denied.status === 403 && deniedScene.status === 403, { authed: authed.status, anon: anon.status, denied: denied.status, deniedScene: deniedScene.status });
  const esBind = await api('admin', 'POST', `/admin/equipment/${byCode.ES01.id}/scene-binding/validate`, { sceneModelVersionId: rtgVersion });
  const crossBind = await api('admin', 'POST', `/admin/equipment/${byCode.QC03.id}/scene-binding/validate`, { sceneModelVersionId: rtgVersion });
  check('C07-5 ES binding refused (422 scene_type_unavailable); RTG scene cannot be bound to a QC', esBind.status === 422 && esBind.body?.code === 'scene_type_unavailable' && crossBind.status === 422, { es: [esBind.status, esBind.body?.code], cross: [crossBind.status, crossBind.body?.code] });
  const jobs = await need('admin', 'GET', '/jobs?includeCancelled=true&limit=200');
  const st = (jobs.items ?? []).reduce((m, j) => { const k = j.isCancelled ? 'cancelled' : j.workStatus; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const spares = await need('admin', 'GET', '/spare-parts');
  const sp = [].concat(spares.items ?? spares.rows ?? []);
  const flags = sp.reduce((m, r) => { const k = r.flag ?? 'none'; m[k] = (m[k] ?? 0) + 1; return m; }, {});
  const fac = await need('admin', 'GET', '/fac/jobs?limit=200');
  const inbox = await need('admin', 'GET', '/approvals');
  R.notes.c08 = { jobsByState: st, spareRows: sp.length, spareFlags: flags, facJobs: (fac.items ?? []).length, facHasMore: !!fac.nextCursor, approvalsPendingForAdmin: inbox.count, spareKeys: Object.keys(spares) };
  check('C08-1 demo volumes comparable to U1 (jobs 23 incl. 6/7/8/2; spares 22 with overdue and due soon; FAC 114)', (jobs.items ?? []).length === 23 && sp.length === 22 && (flags.overdue ?? 0) >= 1 && (flags.dueSoon ?? flags['due-soon'] ?? 0) >= 1 && r1.facJobs === 114, R.notes.c08);
  const apiTexts = { fleet, jobs, spares, fac, inbox, statusBoard: await need('admin', 'GET', '/status-board'), adminEq: await need('admin', 'GET', '/admin/equipment'), profiles: await need('admin', 'GET', '/admin/user-profiles'), audit: await need('admin', 'GET', '/admin/audit?limit=200') };
  for (const [k, v] of Object.entries(apiTexts)) { const t = JSON.stringify(v); const m = t.match(new RegExp(BAD.source, 'gi')); if (m) R.textHits.push({ where: 'api:' + k, hits: [...new Set(m)].slice(0, 5), sample: t.slice(Math.max(0, t.search(BAD) - 80), t.search(BAD) + 80) }); }
  b = await launch({ port: 9495, gpu: 'swiftshader' });
  await b.send('Network.enable');
  const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(150); } return false; };
  const signIn = async (user, to) => { await b.goto(env.ORIGIN + '/harness/sign-in?user=' + user + '&to=' + encodeURIComponent('/eq-maintenance' + to)); await waitFor("document.querySelector('h1')"); };
  const go = async (p) => { await b.goto(env.ORIGIN + '/eq-maintenance' + p); await waitFor("document.querySelector('h1')"); await b.wait(1200); await waitFor("!document.body.innerText.includes('Loading')", 8000); };
  const pages = { fleet: '/eq/fleet', qc01: `/eq/equipment/${byCode.QC01.id}`, qc14: `/eq/equipment/${byCode.QC14.id}`, rtg01: `/eq/equipment/${byCode.RTG01.id}`, es01: `/eq/equipment/${byCode.ES01.id}`, spares: '/eq/jobs/spare-parts', special: '/eq/jobs/special', history: '/eq/jobs/special/history', status: '/eq/jobs/status', technical: '/eq/jobs/technical', facDash: '/fac/dashboard', facJobs: '/fac/jobs', approvals: '/approvals', adminEq: '/admin/eq/equipment', adminAccess: '/admin/access', adminAudit: '/admin/eq/audit', adminFac: '/admin/fac/master-list', adminSpares: '/admin/eq/spare-parts' };
  const plan = [['admin', Object.keys(pages)], ['eq', ['fleet', 'qc01', 'rtg01', 'es01', 'spares', 'special', 'status', 'technical', 'approvals']], ['mgmt', ['fleet', 'rtg01', 'spares', 'special', 'status', 'facDash']], ['fac', ['facDash', 'facJobs', 'approvals', 'fleet']]];
  let scanned = 0;
  for (const [vw, vh, mobile] of [[1440, 900, false], [390, 844, true]]) {
    await b.viewport(vw, vh, mobile);
    for (const [user, list] of plan) {
      await signIn(user, '/eq/fleet');
      for (const key of list) {
        const before = b.errors().length;
        await go(pages[key]);
        const txt = await b.eval('document.body.innerText');
        scanned++;
        const m = txt.match(new RegExp(BAD.source, 'gi'));
        if (m) R.textHits.push({ where: `${user}:${key}:${vw}`, hits: [...new Set(m)], sample: txt.slice(Math.max(0, txt.search(BAD) - 80), txt.search(BAD) + 80) });
        if (mobile) { const w = await b.eval('({ l: document.documentElement.clientWidth, c: document.documentElement.scrollWidth })'); if (w.c > w.l + 1) R.overflow.push({ where: `${user}:${key}`, ...w }); }
        const errs = b.errors().slice(before); if (errs.length) R.consoleErrors.push({ where: `${user}:${key}:${vw}`, errs: errs.slice(0, 3) });
        if (user === 'admin' && ['fleet', 'rtg01', 'qc01', 'es01', 'facDash', 'approvals'].includes(key)) await b.screenshot(path.join(SHOTS, `${key}-${vw}.png`));
      }
    }
  }
  R.notes.pagesScanned = scanned;
  check('C05-2 no SYN / synthetic text on any scanned page or API payload (desktop and phone)', R.textHits.length === 0, R.textHits.slice(0, 6));
  check('C07-6 no horizontal overflow at 390 px on scanned pages', R.overflow.length === 0, R.overflow.slice(0, 6));
  await b.viewport(1440, 900, false); await signIn('eq', pages.rtg01); await waitFor("document.querySelector('[data-qc-phase=ready]')", 40000);
  const rtgInfo = await b.eval(`(()=>{const bar=document.querySelector('.vp-bar');return {phase:document.querySelector('[data-qc-phase]')?.dataset.qcPhase, draft:!!bar && bar.innerText.includes('Draft model'), flat:[...document.querySelectorAll('.rtg-representation button')].map(x=>x.textContent), label:document.querySelector('section.unified-qc')?.getAttribute('aria-label')}})()`);
  await b.clickText('[role=tab]', 'Technical'); await b.wait(1500);
  const techTxt = await b.eval("document.getElementById('current-state')?.innerText ?? document.body.innerText");
  R.notes.rtgTechnicalSample = techTxt.slice(0, 600);
  check('C07-7 RTG01 shows the 3D viewer with Draft model tag and Flat/3D controls', rtgInfo.phase === 'ready' && rtgInfo.draft && rtgInfo.flat.join('|') === 'Flat|3D', rtgInfo);
  check('C07-8 RTG technical sheet has no QC rail gauge/outreach/backreach fields', !/rail gauge|outreach|backreach/i.test(techTxt) && techTxt.length > 40, { sample: techTxt.slice(0, 200) });
  await b.screenshot(path.join(SHOTS, 'rtg01-technical-1440.png'));
  await b.goto(env.ORIGIN + '/eq-maintenance' + pages.rtg01 + '?view=flat'); await waitFor("document.querySelector('[data-qc-phase=ready]')", 40000); await b.wait(800);
  const flatOn = await b.eval("document.querySelector('section.unified-qc')?.dataset.view");
  await b.screenshot(path.join(SHOTS, 'rtg01-flat-1440.png'));
  await b.goto(env.ORIGIN + '/eq-maintenance' + pages.qc14 + '?view=flat'); await waitFor("document.querySelector('[data-qc-phase=ready]')", 40000); await b.wait(800);
  const qcInfo = await b.eval(`({view:document.querySelector('section.unified-qc')?.dataset.view, flatButtons:document.querySelectorAll('.rtg-representation').length, draft:(document.querySelector('.vp-bar')?.innerText ?? '').includes('Draft model')})`);
  check('C07-9 RTG Flat view via URL; QC14 keeps 3D-only (saved Flat link opens 3D, no Draft tag)', flatOn === 'flat' && qcInfo.view === '3d' && qcInfo.flatButtons === 0 && !qcInfo.draft, { flatOn, qcInfo });
  await b.screenshot(path.join(SHOTS, 'qc14-3d-1440.png'));
  await b.viewport(390, 844, true); await go(pages.rtg01); await b.wait(1500);
  await b.screenshot(path.join(SHOTS, 'rtg01-390.png'));
  check('C07-10 consoles clean on scanned pages', R.consoleErrors.length === 0, R.consoleErrors.slice(0, 4));
} catch (e) {
  R.failure = String(e.stack ?? e).slice(0, 2000); console.log('FATAL', R.failure);
  if (!env && e.env) env = e.env;
} finally {
  if (b) { try { await b.close(); } catch { } }
  if (env) { try { R.cleanup = await env.stop(); } catch (e) { R.cleanup = { error: String(e) }; } }
  R.finished = new Date().toISOString();
  R.summary = { checks: R.checks.length, passed: R.checks.filter((c) => c.pass).length, failed: R.checks.filter((c) => !c.pass).map((c) => c.id) };
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(R, null, 2));
  console.log('SUMMARY', JSON.stringify(R.summary));
}
