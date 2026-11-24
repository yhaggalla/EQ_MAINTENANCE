// Repair-U2c: screenshots of every screen and state changed by the repair, for the working app (task-owned disposable environment,
// P11 harness, synthetic showcase data) and for the U1-approved prototype (served read-only by its own serve.mjs on a task port).
// Usage: app:   EQ_ARTIFACTS=<backend> EQ_WEBROOT=<webroot> EQ_LOCALDB_INSTANCE=<task instance> EQ_CHROME_LOCAL_ONLY=1 node tools/repair-u2c/capture-changed.mjs app <outDir>
//        proto: node tools/repair-u2c/capture-changed.mjs proto <outDir> <port>
import path from 'node:path';
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
import { startEnv, seedStandard, sleep } from '../p11/harness.mjs';
import { seedShowcase } from '../repair-u2/showcase.mjs';

const [mode, outArg, port = '5398'] = process.argv.slice(2);
if (!['app', 'proto'].includes(mode) || !outArg) throw new Error('Usage: capture-changed.mjs app|proto <outDir> [port]');
const outDir = path.resolve(outArg); fs.mkdirSync(outDir, { recursive: true });
const clickText = (sel, text) => `(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.trim().startsWith(${JSON.stringify(text)}));if(e){e.scrollIntoView({block:'center'});e.click();}return !!e})()`;
const setValue = (sel, value, ev = 'change') => `(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return false;const proto=e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(${JSON.stringify(ev)},{bubbles:true}));return true})()`;

// [name, width, height, app: [role, route, actions[]], proto: [hash, actions[]]]
const shots = (ids) => [
  ['fac-dashboard', 1440, 900, ['mgmt', '/fac/dashboard', []], ['?role=management#/fac/dashboard', []]],
  ['fac-dashboard-tv', 1920, 1080, ['mgmt', '/fac/dashboard?tv=1', []], ['?role=management#/fac/dashboard?tv=1', []]],
  ['equipment-qc', 1440, 900, ['eq', `/eq/equipment/${ids.qc}`, []], ['?role=eqTeam#/eq/equipment/eq-qc-demo-01', []]],
  ['equipment-qc-phone-details', 390, 844, ['eq', `/eq/equipment/${ids.qc}`, ["document.querySelector('button.drawer-btns[aria-controls=equipment-details]').click()"]], ['?role=eqTeam#/eq/equipment/eq-qc-demo-01', ["document.querySelector('[data-fk=open-panel]').click()"]]],
  ['equipment-rtg', 1440, 900, ['eq', `/eq/equipment/${ids.rtg}`, []], ['?role=eqTeam#/eq/equipment/eq-rtg-demo-01', []]],
  ['equipment-es', 1440, 900, ['eq', `/eq/equipment/${ids.es}`, []], ['?role=eqTeam#/eq/equipment/eq-es-demo-01', []]],
  ['jobs-special', 1440, 900, ['eq', '/eq/jobs/special', []], ['?role=eqTeam#/eq/jobs/special', []]],
  ['jobs-special-add-dialog-errors', 1440, 900, ['eq', '/eq/jobs/special', [clickText('button', 'Add special job'), clickText('dialog[open] .dlg-foot button', 'Create job')]],
    ['?role=eqTeam#/eq/jobs/special', [clickText('button', 'Add special job'), "document.querySelector('dialog[open] [data-fk=submit]').click()"]]],
  ['jobs-special-add-dialog-guard', 1440, 900, ['eq', '/eq/jobs/special', [clickText('button', 'Add special job'), setValue('dialog[open] #jf-title', 'Half-typed title', 'input'), clickText('dialog[open] .dlg-foot button', 'Cancel')]],
    ['?role=eqTeam#/eq/jobs/special', [clickText('button', 'Add special job'), setValue('dialog[open] [data-fk=jf-title]', 'Half-typed title', 'input'), clickText('dialog[open] .dlg-foot button', 'Cancel')]]],
  ['jobs-technical-admin', 1440, 900, ['admin', '/eq/jobs/technical', [setValue('#tech-show', 'conflicts')]], ['?role=admin#/eq/jobs/technical', [setValue('[data-fk=param-filter]', 'conflicts')]]],
  ['jobs-technical-resolve-dialog', 1440, 900, ['admin', '/eq/jobs/technical', [setValue('#tech-show', 'conflicts'), clickText('[data-testid=technical-data] button', 'Resolve')]],
    ['?role=admin#/eq/jobs/technical', [setValue('[data-fk=param-filter]', 'conflicts'), clickText('table button', 'Resolve')]]],
  ['admin-equipment', 1440, 900, ['admin', '/admin/eq/equipment', []], ['?role=admin#/admin/eq/equipment', []]],
  ['admin-equipment-associate-dialog', 1440, 900, ['admin', '/admin/eq/equipment', [clickText('[data-testid=equipment-table] button', 'Associate model')]], ['?role=admin#/admin/eq/equipment', [clickText('table button', 'Associate model')]]],
  ['admin-fac-settings', 1440, 900, ['admin', '/admin/fac/settings', []], ['?role=admin#/admin/fac/settings', []]],
  ['admin-access', 1440, 900, ['admin', '/admin/access', []], ['?role=admin#/admin/access', []]],
];

if (mode === 'proto') {
  const base = `http://127.0.0.1:${port}/`;
  const b = await launch({ port: 9398, gpu: 'swiftshader' });
  try {
    for (const [name, w, h, , [hash, actions]] of shots({})) {
      await b.viewport(w, h, w === 390); await b.goto(base + hash); await b.wait(name.startsWith('equipment-qc') ? 6000 : 1500);
      for (const a of actions) { await b.eval(a); await b.wait(500); }
      await b.screenshot(path.join(outDir, name + '.png')); console.log('shot', name);
    }
  } finally { await b.close(); }
} else {
  const env = await startEnv({ tag: 'U2cCap', portalPort: 5454, hostPort: 5455 });
  try {
    const { byCode } = await seedStandard(env); await seedShowcase(env, byCode);
    const facJobs = (await env.need('admin', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.filter((j) => j.currentCycle?.basis === 'rolling' && j.quantity > 1 && j.status !== 'onHold');
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    for (const j of facJobs.slice(0, 5)) { const c = j.currentCycle; await env.need('admin', 'POST', `/fac/jobs/${j.id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: 1, allDone: false, workDate: today, note: 'Synthetic Repair-U2c capture update', photoUploadIds: [], confirmCompletion: false }, 201); }
    const ids = { qc: byCode['SYN-QC01'].id, rtg: byCode['SYN-RTG01'].id, es: byCode['SYN-ES01'].id };
    const b = await env.browser({ port: 9454, gpu: 'swiftshader' });
    const { signIn, waitFor } = env.helpers(b);
    let user = null;
    for (const [name, w, h, [who, route, actions]] of shots(ids)) {
      await b.viewport(w, h, w === 390);
      if (user !== who) { await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn(who, route); user = who; } else await b.goto(env.ORIGIN + '/eq-maintenance' + route);
      if (!await waitFor("document.querySelector('main h1') && !document.querySelector('main .state-loading')")) throw new Error('Screen did not load: ' + name);
      if (name.startsWith('equipment-qc') && !await waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'", 30000)) throw new Error('QC viewer did not load: ' + name);
      await sleep(name.startsWith('fac-dashboard') ? 1500 : 500);
      for (const a of actions) { if (!await b.eval(a)) console.log('action had no target', name, a.slice(0, 80)); await sleep(500); }
      await b.screenshot(path.join(outDir, name + '.png')); console.log('shot', name);
    }
  } finally { console.log('cleanup', JSON.stringify(await env.stop())); }
}
