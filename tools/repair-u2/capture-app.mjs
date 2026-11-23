// Repair-U2: screenshots of the working app per U1 screen, on a task-owned disposable environment (P11 harness: marked
// EqMaintenanceDisposable_* database, temp storage, test-only issuer stand-in, synthetic roles and fixtures).
// Usage: EQ_ARTIFACTS=<isolated build> EQ_WEBROOT=<isolated SPA> EQ_LOCALDB_INSTANCE=<task instance>
//        node tools/repair-u2/capture-app.mjs <outDir> [filter] [--keep <stopFile>]
// --keep leaves the environment running after the screenshots until <stopFile> exists, then cleans up (database, storage).
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, sleep } from '../p11/harness.mjs';
import { seedShowcase } from './showcase.mjs';

const args = process.argv.slice(2);
const keepAt = args.indexOf('--keep');
const stopFile = keepAt >= 0 ? args[keepAt + 1] : null;
const [outDir = 'docs/evidence/Repair-U2/screens/app', filter = ''] = keepAt >= 0 ? args.slice(0, keepAt) : args;
const portalPort = Number(process.env.U2_PORTAL_PORT ?? 5371), hostPort = Number(process.env.U2_HOST_PORT ?? 5372);

const env = await startEnv({ tag: 'U2CAP', portalPort, hostPort });
let summary = null;
try {
  const { byCode } = await seedStandard(env);
  try { const sc = await seedShowcase(env, byCode); console.log('showcase', sc.spareParts, 'spare parts,', sc.jobs.length, 'jobs', sc.firstError ?? ''); } catch (e) { console.log('showcase failed', String(e.message).slice(0, 300)); }
  fs.writeFileSync(path.join(process.env.U2_STATE_DIR ?? '.', 'u2-env.json'), JSON.stringify({ origin: env.ORIGIN, byCode: Object.fromEntries(Object.entries(byCode).map(([k, v]) => [k, v.id])) }));
  const facJobs = await env.need('fac', 'GET', '/fac/jobs?limit=5');
  const facJob = (facJobs.items ?? facJobs.jobs ?? [])[0]?.id ?? '';
  const qc = byCode['SYN-QC01']?.id, rtg = Object.values(byCode).find((e) => e.code.startsWith('SYN-RTG'))?.id;
  const shots = [
    ['fleet', 'eq', '/eq/fleet', 1440, 900],
    ['fleet-table', 'eq', '/eq/fleet?layout=table', 1440, 900],
    ['fleet-tv', 'eq', '/eq/fleet?tv=1', 1920, 1080],
    ['fleet-phone', 'eq', '/eq/fleet', 390, 844],
    ['equipment-qc', 'eq', `/eq/equipment/${qc}`, 1440, 900],
    ['equipment-qc-phone', 'eq', `/eq/equipment/${qc}`, 390, 844, '.mechanism-toggle'],
    ['equipment-qc-phone-details', 'eq', `/eq/equipment/${qc}`, 390, 844, 'button.drawer-btns[aria-controls=equipment-details]'],
    ['equipment-rtg', 'eq', `/eq/equipment/${rtg}`, 1440, 900],
    ['jobs-spare', 'eq', '/eq/jobs/spare-parts', 1440, 900],
    ['jobs-special', 'eq', '/eq/jobs/special', 1440, 900],
    ['jobs-status', 'eq', '/eq/jobs/status', 1440, 900],
    ['jobs-technical', 'eq', '/eq/jobs/technical', 1440, 900],
    ['fac-dashboard', 'mgmt', '/fac/dashboard', 1440, 900],
    ['fac-dashboard-tv', 'mgmt', '/fac/dashboard?tv=1', 1920, 1080],
    ['fac-jobs', 'fac', '/fac/jobs', 1440, 900],
    ['fac-jobs-list', 'fac', '/fac/jobs?view=list', 1440, 900],
    ['fac-jobs-phone', 'fac', '/fac/jobs', 390, 844],
    ['fac-job', 'fac', `/fac/jobs/${facJob}`, 1440, 900],
    ['admin-equipment', 'admin', '/admin/eq/equipment', 1440, 900],
    ['admin-access', 'admin', '/admin/access', 1440, 900],
    ['admin-catalog', 'admin', '/admin/eq/catalogue', 1440, 900],
    ['admin-models', 'admin', '/admin/eq/models', 1440, 900],
    ['admin-positions', 'admin', '/admin/eq/positions', 1440, 900],
    ['admin-parameters', 'admin', '/admin/eq/parameters', 1440, 900],
    ['admin-bindings', 'admin', '/admin/eq/scene-bindings', 1440, 900],
    ['admin-spare', 'admin', '/admin/eq/spare-parts', 1440, 900],
    ['admin-fac-master', 'admin', '/admin/fac/master-list', 1440, 900],
    ['admin-fac-import', 'admin', '/admin/fac/import', 1440, 900],
    ['admin-fac-lists', 'admin', '/admin/fac/lists', 1440, 900],
    ['admin-fac-settings', 'admin', '/admin/fac/settings', 1440, 900],
    ['admin-audit', 'admin', '/admin/eq/audit', 1440, 900],
    ['management-fleet', 'mgmt', '/eq/fleet', 1440, 900],
    ['management-admin-denied', 'mgmt', '/admin/eq/equipment', 1440, 900],
    ['not-found', 'eq', '/eq/unknown', 1440, 900],
  ];
  const b = await env.browser({ port: 9372, gpu: 'swiftshader' });
  const { signIn, waitFor } = env.helpers(b);
  let user = null;
  for (const [name, who, route, w, h, action] of shots) {
    if (filter && !name.includes(filter)) continue;
    await b.viewport(w, h, w === 390);
    if (user !== who) { await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn(who, route); user = who; }
    else await b.goto(env.ORIGIN + '/eq-maintenance' + route);
    if (!await waitFor("document.querySelector('main h1') && !document.querySelector('main .state-loading')")) throw new Error('Screen did not load: ' + name);
    if (name.startsWith('equipment-qc') && !await waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'")) throw new Error('QC viewer did not load: ' + name);
    if (action) await b.click(action);
    await sleep(400);
    await b.screenshot(path.join(outDir, name + '.png'));
    console.log('shot', name);
  }
  if (stopFile) {
    console.log(`READY ${env.ORIGIN}/harness/sign-in?user=<admin|eq|mgmt|fac|eqfac>&to=/eq-maintenance/ ; stop with ${stopFile}`);
    while (!fs.existsSync(stopFile)) await sleep(1000);
    fs.rmSync(stopFile, { force: true });
  }
} finally {
  summary = await env.stop();
  console.log('cleanup', JSON.stringify(summary));
}
