// U2 parity review (independent, read-only): screenshots and behaviour probes of the working app built from HEAD 02fff54 on a task-owned
// disposable environment (P11 harness: marked EqMaintenanceDisposable_* database on the task LocalDB instance, temp storage, test-only
// issuer stand-in, synthetic roles, D-280 fixtures + Repair-U2 showcase seeded through the real API). Output: <outDir>/app/*.png + app-probes.json
// Usage: EQ_ARTIFACTS=<isolated build> EQ_WEBROOT=<isolated SPA> EQ_LOCALDB_INSTANCE=<task instance> node tmp/u2-parity/app.mjs <outDir> [filter]
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, sleep } from '../../tools/p11/harness.mjs';
import { seedShowcase } from '../../tools/repair-u2/showcase.mjs';

const [outDir = 'docs/evidence/U2-parity-review/screens', filter = ''] = process.argv.slice(2);
const P = {}; const checks = [];
const check = (id, name, ok, detail) => { checks.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };
const env = await startEnv({ tag: 'U2PAR', portalPort: 5393, hostPort: 5394 });
let summary;
try {
  const { byCode } = await seedStandard(env);
  const sc = await seedShowcase(env, byCode); P.showcase = { spareParts: sc.spareParts, jobs: sc.jobs.length, firstError: sc.firstError ?? null };
  const qc1 = byCode['SYN-QC01'].id, qc2 = byCode['SYN-QC02'].id, rtg = byCode['SYN-RTG01'].id, es = byCode['SYN-ES01'].id;
  const b = await env.browser({ port: 9393, gpu: 'swiftshader' });
  const { waitFor, signIn } = env.helpers(b);
  let user = null;
  const shot = (name) => b.screenshot(path.join(outDir, 'app', name + '.png'));
  async function open(who, route, w, h, mobile = false) {
    await b.viewport(w, h, mobile);
    if (user !== who) { await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn(who, route); user = who; } else await b.goto(env.ORIGIN + '/eq-maintenance' + route);
    if (!await waitFor("document.querySelector('main h1') && !document.querySelector('main .state-loading')", 20000)) throw new Error('not loaded ' + route);
    await sleep(500);
  }
  const qcReady = () => waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'", 40000);
  const setField = (label, value) => b.eval(`(()=>{const d=document.querySelector('dialog[open]');const l=[...d.querySelectorAll('label.field')].find(x=>x.querySelector('.label')?.textContent.trim().startsWith(${JSON.stringify(label)}));if(!l)return false;const e=l.querySelector('select,input,textarea');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
  const radio = (text) => b.eval(`(()=>{const l=[...document.querySelectorAll('dialog[open] label.check')].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(!l)return false;l.querySelector('input').click();return true})()`);
  const LANE_PROBE = `(()=>{const vis=(e)=>e.offsetParent!==null&&!e.closest('[inert],[aria-hidden=true]');
   const lanes=[...document.querySelectorAll('.discipline-lane')];
   const per=lanes.map(l=>[...l.querySelectorAll('a,button,[tabindex]')].filter(e=>e.tabIndex>=0&&vis(e)).length);
   const tick=document.querySelector('.dashboard-ticker');
   const tickStops=tick?[...tick.querySelectorAll('a,button,[tabindex]')].filter(e=>e.tabIndex>=0&&vis(e)).length:null;
   const rows=lanes.map(l=>l.querySelectorAll('.lane-list:not(.lane-duplicate) .row-link').length);
   return {lanes:lanes.length,tabStopsPerLane:per,rowLinksPerLane:rows,tickerTabStops:tickStops};})()`;

  const steps = [
    ['fleet', async () => { await open('eq', '/eq/fleet', 1440, 900); await shot('fleet'); P.fleetKpis = await b.eval("[...document.querySelectorAll('.kpi')].map(k=>k.innerText.replace(/\\s+/g,' ').trim())"); }],
    ['fleet-table', async () => { await open('eq', '/eq/fleet?layout=table', 1440, 900); await shot('fleet-table'); }],
    ['fleet-tv', async () => { await open('mgmt', '/eq/fleet?tv=1', 1920, 1080); await shot('fleet-tv'); }],
    ['fleet-phone', async () => { await open('eq', '/eq/fleet', 390, 844, true); await shot('fleet-phone'); }],
    ['equipment-qc', async () => { await open('eq', `/eq/equipment/${qc1}`, 1440, 900); await qcReady(); await sleep(800); await shot('equipment-qc');
      P.qcTabs = await b.eval("[...document.querySelectorAll('[role=tab]')].map(t=>t.textContent.trim())");
      P.qcHeaderButtons = await b.eval("[...document.querySelectorAll('main button')].map(t=>t.textContent.trim()).filter(t=>/Update status|Add special job|Fleet/.test(t))"); }],
    ['equipment-qc-mgmt', async () => { await open('mgmt', `/eq/equipment/${qc1}`, 1440, 900); await qcReady(); await sleep(800); await shot('equipment-qc-management');
      P.qcMgmtJobsLinks = await b.eval("[...document.querySelectorAll('main a')].filter(a=>/in Jobs/.test(a.textContent)).length"); }],
    ['equipment-qc-flatlink', async () => { await open('eq', `/eq/equipment/${qc1}?view=flat`, 1440, 900); await qcReady(); check('QC3D', 'Saved Flat link opens interactive 3D (U1-C89)', await b.eval("document.querySelectorAll('canvas').length===1")); }],
    ['equipment-qc-phone', async () => { await open('eq', `/eq/equipment/${qc1}`, 390, 844, true); await qcReady(); await sleep(600); await shot('equipment-qc-phone');
      await b.click('button.drawer-btns[aria-controls=equipment-details]'); await sleep(500); await shot('equipment-qc-phone-details');
      const opened = await b.eval("!!document.querySelector('.side-panel.open, #equipment-details.open')");
      await b.key('Escape'); await sleep(300);
      check('DRW1', 'Phone Details drawer opens and Escape returns focus to Details', opened && await b.eval("document.activeElement?.matches('button.drawer-btns[aria-controls=equipment-details]')"), { opened }); }],
    ['equipment-rtg', async () => { await open('eq', `/eq/equipment/${rtg}`, 1440, 900); await shot('equipment-rtg'); }],
    ['equipment-es', async () => { await open('eq', `/eq/equipment/${es}`, 1440, 900); await shot('equipment-es'); }],
    ['jobs-spare', async () => { await open('eq', '/eq/jobs/spare-parts', 1440, 900); await shot('jobs-spare'); }],
    ['jobs-status', async () => { await open('eq', '/eq/jobs/status', 1440, 900); await shot('jobs-status'); }],
    ['jobs-special', async () => { await open('eq', '/eq/jobs/special', 1440, 900); await shot('jobs-special');
      await b.clickText('button', 'Add special job'); await sleep(400);
      P.addDialog = await b.eval("(()=>{const d=document.querySelector('dialog[open]');return d?{labels:[...d.querySelectorAll('label .label, legend, label.check')].map(l=>l.textContent.trim()).slice(0,30)}:null})()");
      await setField('EQ type', 'QC'); await sleep(300);
      P.addDialogEquipment = await b.eval("(()=>{const l=[...document.querySelectorAll('dialog[open] label.field')].find(x=>x.textContent.startsWith('Equipment'));return [...l.querySelectorAll('option')].map(o=>o.textContent).slice(0,6)})()");
      await setField('Equipment', 'all'); await sleep(300); await shot('jobs-special-add-dialog-typewide');
      P.createDisabledBeforeKind = await b.eval("[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>x.textContent==='Create job').disabled");
      await b.key('Escape'); await sleep(300); }],
    // ------------------------------------------------------------------ U2-C03 project creation through the U1-C51 dialog
    ['u2c03', async () => {
      for (const [who, scope] of [['eq', 'type'], ['eq', 'one'], ['eqfac', 'type'], ['eqfac', 'one'], ['admin', 'type'], ['admin', 'one']]) {
        await open(who, '/eq/jobs/special', 1440, 900);
        const title = `U2 parity ${who} ${scope} project (synthetic)`;
        await b.clickText('button', 'Add special job'); await sleep(300);
        await setField('EQ type', 'QC'); await sleep(200);
        await setField('Equipment', scope === 'type' ? 'all' : qc2); await sleep(300);
        await radio('Project'); await setField('Title', title); await sleep(150);
        await b.clickText('dialog[open] .dlg-foot button', 'Create job');
        const nav = await waitFor("/\\/eq\\/jobs\\/special\\/[0-9a-f-]{36}$/.test(location.pathname) && document.querySelector('main h1')", 15000);
        const list = await env.need(who, 'GET', '/jobs?kind=project&limit=100');
        const j = (list.items ?? []).find((x) => x.title === title);
        const ok = nav && !!j && j.kind === 'project' && (scope === 'type' ? j.equipment === null && j.equipmentTypeCode === 'QC' : j.equipment?.id === qc2);
        check(`C03-${who}-${scope}`, `${who} creates a ${scope === 'type' ? 'type-wide (All QC)' : 'single-equipment (SYN-QC02)'} Project in the dialog and it opens on its record`, ok, { nav, job: j ? { number: j.number, equipment: j.equipment?.code ?? null, type: j.equipmentTypeCode } : null });
        if (who === 'eq' && scope === 'type') await shot('jobs-special-created-record');
      }
      for (const who of ['mgmt', 'fac']) {
        let ui = null;
        try { await open(who, '/eq/jobs/special', 1440, 900); ui = await b.eval("({add:[...document.querySelectorAll('button')].some(x=>x.textContent.includes('Add special job')),readOnly:document.body.innerText.includes('Read-only')})"); } catch (e) { ui = { error: String(e.message).slice(0, 120), page: await b.eval("document.querySelector('main')?.innerText.slice(0,120)") }; }
        const r = await env.api(who, 'POST', '/jobs', { equipmentId: null, equipmentTypeCode: 'QC', target: { level: 'equipment' }, kind: 'project', title: 'Refused (synthetic)', initialStatus: 'pending' });
        check(`C03-${who}-refused`, `${who} has no add action and the server refuses POST /jobs`, r.status === 403 && (!ui || !ui.add), { ui, status: r.status, code: r.body?.code });
      }
    }],
    // ------------------------------------------------------------------ U2-C02 Technical data through the UI and API
    ['u2c02', async () => {
      await open('eq', '/eq/jobs/technical', 1440, 900); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')"); await shot('jobs-technical');
      const code = await b.eval("(()=>{const r=[...document.querySelectorAll('[data-testid=technical-data] tr[data-param]')].find(r=>[...r.querySelectorAll('button')].some(x=>x.textContent.startsWith('Adjust value'))&&r.dataset.param==='outreach')||[...document.querySelectorAll('[data-testid=technical-data] tr[data-param]')].find(r=>[...r.querySelectorAll('button')].some(x=>x.textContent.startsWith('Adjust value')));[...r.querySelectorAll('button')].find(x=>x.textContent.startsWith('Adjust value')).click();return r.dataset.param})()");
      await sleep(400); await shot('jobs-technical-adjust-dialog');
      const before = (await env.need('eq', 'GET', '/eq/technical-data')).items.find((i) => i.code === code);
      await setField('Value', '71.5'); await setField('Source', 'U2 parity review sheet 1 (synthetic)'); await setField('Reason', 'Parity review first value (synthetic)');
      await b.clickText('dialog[open] .dlg-foot button', 'Record value');
      const shown1 = await waitFor(`!document.querySelector('dialog[open]') && document.querySelector('tr[data-param="${code}"]')?.innerText.includes('Recorded value: 71.5')`, 10000);
      await b.eval(`[...document.querySelector('tr[data-param="${code}"]').querySelectorAll('button')].find(x=>x.textContent.startsWith('Adjust value')).click()`); await sleep(300);
      await setField('Value', '72'); await setField('Reason', 'Parity review second value (synthetic)');
      await b.clickText('dialog[open] .dlg-foot button', 'Record value');
      const shown2 = await waitFor(`document.querySelector('tr[data-param-hist="${code}"]')?.innerText.includes('Earlier values and edits (1)')`, 10000);
      await b.eval(`document.querySelector('tr[data-param-hist="${code}"] summary').click()`); await sleep(200); await shot('jobs-technical-after-two-values');
      const after = (await env.need('eq', 'GET', '/eq/technical-data')).items.find((i) => i.code === code);
      check('C02-EQ1', 'EQ Team records a value with reason and optional source; actor shown; earlier value kept with its reason and source; observations unchanged',
        shown1 && shown2 && after.current?.value === 72 && after.current?.basis === 'recordedValue' && after.current?.by?.displayName?.startsWith('eq') && after.history.length === 1 && after.history[0].value === 71.5
        && after.history[0].sourceNote === 'U2 parity review sheet 1 (synthetic)' && after.history[0].reason === 'Parity review first value (synthetic)' && JSON.stringify(after.observations) === JSON.stringify(before.observations), { code, current: after.current, history: after.history });
      const crane = await env.need('eq', 'GET', `/equipment/${qc1}/current-state/technical`);
      const cp = (crane.parameters ?? []).find((p) => p.code === code);
      check('C02-CRANE', 'Crane Technical panel (bound QC) shows the recorded model value', !!cp && cp.value === 72 && cp.verification === 'recordedValue', { crane: cp ?? null });
      const model = (await env.need('eq', 'GET', '/eq/technical-data')).model.id;
      const adm = await env.need('admin', 'GET', `/equipment-models/${model}/parameters`);
      const ap = adm.items.find((i) => i.code === code);
      check('C02-ADMIN', 'Admin > Specifications register shows the recorded value as the model value', ap?.effective?.value === 72 && ap?.decision?.basis === 'recordedValue', { effective: ap?.effective, decision: ap?.decision });
      const conflict = (await env.need('eq', 'GET', '/eq/technical-data')).items.find((i) => i.conflict && !i.current);
      const c409 = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId: model, parameterCode: conflict.code, value: '1', sourceNote: null, reason: 'x (synthetic)', expectedCurrentValueId: null });
      const a409 = await env.api('admin', 'POST', '/eq/technical-data/values', { modelId: model, parameterCode: conflict.code, value: '1', sourceNote: null, reason: 'x (synthetic)', expectedCurrentValueId: null });
      check('C02-CONFLICT', 'Source conflicts are refused in Jobs for EQ Team and Admin (D-217 Admin decision)', c409.status === 409 && c409.body?.code === 'source_conflict' && a409.status === 409, { code: conflict.code, eq: c409.status, admin: a409.status });
      const stale = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId: model, parameterCode: code, value: '73', sourceNote: null, reason: 'stale (synthetic)', expectedCurrentValueId: after.history[0].id });
      check('C02-STALE', 'Stale expected value is refused 409 version_conflict', stale.status === 409 && stale.body?.code === 'version_conflict', { status: stale.status });
      const mg = await env.api('mgmt', 'POST', '/eq/technical-data/values', { modelId: model, parameterCode: code, value: '74', sourceNote: null, reason: 'mgmt (synthetic)', expectedCurrentValueId: after.current.id });
      const fc = await env.api('fac', 'POST', '/eq/technical-data/values', { modelId: model, parameterCode: code, value: '74', sourceNote: null, reason: 'fac (synthetic)', expectedCurrentValueId: after.current.id });
      const fcRead = await env.api('fac', 'GET', '/eq/technical-data');
      check('C02-REFUSE', 'Management and FAC Team are refused server-side (403)', mg.status === 403 && fc.status === 403, { mgmt: mg.status, fac: fc.status, facRead: fcRead.status });
      const def = await env.api('eq', 'POST', '/admin/parameters/values', { scopeType: 'equipmentModel', scopeId: model, parameterCode: code, numericValue: 5, reason: 'definition attempt (synthetic)' });
      check('C02-ADMINONLY', 'EQ Team cannot use the Admin Specifications/conflict path (403)', def.status === 403 || def.status === 404, { status: def.status });
      await open('admin', '/eq/jobs/technical', 1440, 900); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')");
      P.techActionsAdmin = await b.eval("[...document.querySelectorAll('[data-testid=technical-data] tr[data-param] td:last-child')].map(t=>t.textContent.trim()).filter((v,i,a)=>a.indexOf(v)===i).slice(0,6)");
      await open('mgmt', '/eq/jobs/technical', 1440, 900); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')");
      P.techMgmtCols = await b.eval("[...document.querySelectorAll('[data-testid=technical-data] thead th')].map(t=>t.textContent.trim())");
      const ops = await env.need('admin', 'GET', '/admin/audit?limit=50&action=parameter.record');
      P.auditParameterRecord = (ops.items ?? []).length;
    }],
    // ------------------------------------------------------------------ Isolated pulse (D-212) and no other card motion
    ['pulse', async () => {
      const d = await env.need('eq', 'GET', `/equipment/${qc2}`);
      if (d.status.current !== 'isolated') await env.need('eq', 'POST', `/equipment/${qc2}/status`, { status: 'isolated', reason: 'Parity review pulse check (synthetic)', expectedCurrentStatusChangeId: d.status.currentChangeId }, 201);
      await open('mgmt', '/eq/fleet', 1440, 900);
      const anim = await b.eval("[...document.querySelectorAll('.equipment-card')].map(c=>({iso:c.classList.contains('active-isolated'),name:getComputedStyle(c).animationName,dur:getComputedStyle(c).animationDuration}))");
      await b.clickText('button', 'Pause'); await sleep(200);
      const paused = await b.eval("[...document.querySelectorAll('.active-isolated')].map(c=>getComputedStyle(c).animationPlayState)");
      await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await b.goto(env.ORIGIN + '/eq-maintenance/eq/fleet'); await waitFor("document.querySelector('.equipment-card')");
      const reduced = await b.eval("[...document.querySelectorAll('.active-isolated')].map(c=>getComputedStyle(c).animationName)");
      await b.send('Emulation.setEmulatedMedia', { features: [] }); await b.goto(env.ORIGIN + '/eq-maintenance/eq/fleet?motion=off'); await waitFor("document.querySelector('.equipment-card')");
      const off = await b.eval("[...document.querySelectorAll('.active-isolated')].map(c=>{const s=getComputedStyle(c);return s.animationName+'/'+s.animationPlayState})");
      const iso = anim.filter((a) => a.iso), other = anim.filter((a) => !a.iso);
      check('PULSE', 'Only active Isolated cards pulse (2.5 s); Pause, reduced motion and motion=off stop it; Ready cards static', iso.length >= 1 && iso.every((a) => a.name !== 'none' && a.dur === '2.5s') && other.every((a) => a.name === 'none') && paused.every((p) => p === 'paused') && reduced.every((n) => n === 'none') && off.every((s) => s.startsWith('none') || s.endsWith('paused')), { anim, paused, reduced, off });
    }],
    ['removed', async () => {
      const out = {};
      for (const r of ['/eq/jobs/daily', '/eq/jobs/cmms', '/admin/eq/cmms', '/admin/eq/sync', '/cmms']) { await open('admin', r, 1440, 900); out[r] = await b.eval('location.pathname'); }
      await b.goto(env.ORIGIN + '/eq-maintenance/'); await waitFor("document.querySelector('main h1')"); out.root = await b.eval('location.pathname');
      const texts = [];
      for (const r of ['/eq/fleet', `/eq/equipment/${qc1}`, '/eq/jobs/spare-parts', '/eq/jobs/special', '/eq/jobs/status', '/fac/dashboard', '/admin/eq/equipment']) { await open('admin', r, 1440, 900); texts.push(await b.eval("document.body.innerText")); }
      const hits = texts.join('\n').match(/CMMS|zmms|Daily work|Daily EQ|Sync now|Last sync|automatic status|Login|launcher/gi) ?? [];
      check('REMOVED', 'Removed CMMS/daily/sync routes redirect to retained views; no CMMS/daily/sync/launcher text on the main screens; root opens a tab directly', out['/eq/jobs/daily'].endsWith('/eq/jobs/spare-parts') && out['/admin/eq/cmms'].endsWith('/admin/eq/equipment') && !/login|launcher/i.test(out.root) && hits.length === 0, { routes: out, hits });
    }],
    ['fac-dashboard', async () => { await open('mgmt', '/fac/dashboard', 1440, 900); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1200); await shot('fac-dashboard');
      P.lanes1440 = await b.eval(LANE_PROBE);
      P.laneTabWalk = await (async () => { await b.eval("document.querySelector('.discipline-lane .lane-list:not(.lane-duplicate) .row-link')?.focus()"); const seq = [];
        for (let i = 0; i < 4; i++) { seq.push(await b.eval("(()=>{const a=document.activeElement;return (a.closest('.discipline-lane')?.querySelector('h2,h3')?.textContent.trim()||a.closest('.dashboard-ticker')&&'ticker'||a.tagName)+' :: '+(a.getAttribute('aria-label')||a.textContent).trim().slice(0,50)})()")); await b.key('Tab'); }
        await b.eval("document.querySelector('.discipline-lane .lane-list:not(.lane-duplicate) .row-link')?.focus()"); await b.key('ArrowDown'); seq.push('after ArrowDown: ' + await b.eval("(document.activeElement.getAttribute('aria-label')||document.activeElement.textContent||'').slice(0,50)")); return seq; })();
      // Tab presses needed to leave the moving board (from the skip link onward) for the proof carousel controls.
      P.tabsToProof = await (async () => { await b.eval("document.querySelector('.discipline-lane .lane-viewport').focus()"); for (let i = 1; i <= 400; i++) { await b.key('Tab'); if (await b.eval("!!document.activeElement.closest('.proof-carousel')")) return i; } return '>400'; })();
      const tick = await b.eval("getComputedStyle(document.querySelector('.tick-track')).transform"); await b.clickText('button', 'Pause'); await sleep(300);
      P.tickerOnPause = { before: tick, after: await b.eval("getComputedStyle(document.querySelector('.tick-track')).transform"), animation: await b.eval("document.querySelector('.tick-track').style.animation") };
      await b.clickText('button', 'Pause'); }],
    ['fac-dashboard-tv', async () => { await open('mgmt', '/fac/dashboard?tv=1', 1920, 1080); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1200); await shot('fac-dashboard-tv'); }],
    ['fac-dashboard-static', async () => { await open('mgmt', '/fac/dashboard?motion=off', 1440, 900); await sleep(800); await shot('fac-dashboard-static'); }],
    ['fac-dashboard-reduced', async () => { await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await open('mgmt', '/fac/dashboard', 1440, 900); await sleep(800); await shot('fac-dashboard-reduced'); await b.send('Emulation.setEmulatedMedia', { features: [] }); }],
    ['fac-dashboard-phone', async () => { await open('mgmt', '/fac/dashboard', 390, 844, true); await sleep(800); await shot('fac-dashboard-phone'); }],
    ['fac-jobs', async () => { await open('fac', '/fac/jobs', 1440, 900); await shot('fac-jobs'); }],
    ['fac-jobs-board', async () => { await open('fac', '/fac/jobs?view=board', 1440, 900); await shot('fac-jobs-board'); }],
    ['fac-jobs-list', async () => { await open('fac', '/fac/jobs?view=list', 1440, 900); await shot('fac-jobs-list'); }],
    ['fac-jobs-phone', async () => { await open('fac', '/fac/jobs', 390, 844, true); await shot('fac-jobs-phone'); }],
    ['fac-job', async () => { const fj = await env.need('fac', 'GET', '/fac/jobs?limit=5'); const id = (fj.items ?? [])[0]?.id; await open('fac', `/fac/jobs/${id}`, 1440, 900); await shot('fac-job'); }],
    ['admin', async () => { for (const [name, route] of [['admin-equipment', '/admin/eq/equipment'], ['admin-models', '/admin/eq/models'], ['admin-catalogue', '/admin/eq/catalogue'], ['admin-positions', '/admin/eq/positions'], ['admin-parameters', '/admin/eq/parameters'], ['admin-bindings', '/admin/eq/scene-bindings'], ['admin-spare', '/admin/eq/spare-parts'], ['admin-fac-master', '/admin/fac/master-list'], ['admin-fac-import', '/admin/fac/import'], ['admin-fac-lists', '/admin/fac/lists'], ['admin-fac-settings', '/admin/fac/settings'], ['admin-access', '/admin/access'], ['admin-audit', '/admin/eq/audit']]) { await open('admin', route, 1440, 900); await shot(name); }
      P.adminNav = await b.eval("[...document.querySelectorAll('nav[aria-label=\"Admin sections\"] a, nav[aria-label=\"Admin sections\"] h2')].map(a=>a.textContent.trim())"); }],
    ['management-fleet', async () => { await open('mgmt', '/eq/fleet', 1440, 900); await shot('management-fleet'); P.headerMgmt = await b.eval("[...document.querySelectorAll('header a, header button, header .chip, header .tag, header .role-chip')].map(a=>a.textContent.trim()).filter(Boolean)"); }],
  ];
  for (const [name, fn] of steps) {
    if (filter && !filter.split(',').includes(name)) continue;
    try { await fn(); console.log('ok', name); } catch (e) { console.log('ERROR', name, String(e.message).slice(0, 300)); P['error:' + name] = String(e.message).slice(0, 400); try { await shot('error-' + name); } catch { /* ignore */ } }
  }
  P.consoleErrors = b.errors().slice(0, 30);
} finally {
  summary = await env.stop();
  console.log('cleanup', JSON.stringify(summary));
}
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, filter ? `app-probes-${filter.replace(/,/g, '_')}.json` : 'app-probes.json'), JSON.stringify({ probes: P, checks, cleanup: summary }, null, 2));
console.log('checks', checks.filter((c) => c.result === 'PASS').length, '/', checks.length);
