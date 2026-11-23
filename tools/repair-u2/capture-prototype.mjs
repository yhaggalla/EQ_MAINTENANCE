// Repair-U2: screenshots of the U1-approved prototype (read-only) served by a task-owned serve.mjs on a free port.
// Usage: node tools/repair-u2/capture-prototype.mjs <port> <outDir> [filter]
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const [port = '5362', outDir = 'docs/evidence/Repair-U2/screens/prototype', filter = ''] = process.argv.slice(2);
const base = `http://127.0.0.1:${port}/index.html`;
const shots = [
  ['fleet', '?role=eqTeam#/eq/fleet', 1440, 900],
  ['fleet-table', '?role=eqTeam#/eq/fleet?layout=table', 1440, 900],
  ['fleet-tv', '?role=eqTeam#/eq/fleet?tv=1', 1920, 1080],
  ['fleet-phone', '?role=eqTeam#/eq/fleet', 390, 844],
  ['equipment-qc', '?role=eqTeam#/eq/equipment/eq-qc-demo-01', 1440, 900],
  ['equipment-rtg', '?role=eqTeam#/eq/equipment/eq-rtg-demo-01', 1440, 900],
  ['jobs-spare', '?role=eqTeam#/eq/jobs/spare-parts', 1440, 900],
  ['jobs-special', '?role=eqTeam#/eq/jobs/special', 1440, 900],
  ['jobs-status', '?role=eqTeam#/eq/jobs/status', 1440, 900],
  ['jobs-technical', '?role=eqTeam#/eq/jobs/technical', 1440, 900],
  ['fac-dashboard', '?role=management#/fac/dashboard', 1440, 900],
  ['fac-dashboard-tv', '?role=management#/fac/dashboard?tv=1', 1920, 1080],
  ['fac-jobs', '?role=facTeam#/fac/jobs', 1440, 900],
  ['fac-jobs-list', '?role=facTeam#/fac/jobs?view=list', 1440, 900],
  ['fac-jobs-phone', '?role=facTeam#/fac/jobs', 390, 844],
  ['fac-job', '?role=facTeam#/fac/jobs/fj-2', 1440, 900],
  ['admin-equipment', '?role=admin#/admin/eq/equipment', 1440, 900],
  ['admin-access', '?role=admin#/admin/access', 1440, 900],
  ['admin-catalog', '?role=admin#/admin/eq/catalog', 1440, 900],
  ['admin-parameters', '?role=admin#/admin/eq/parameters', 1440, 900],
  ['admin-spare', '?role=admin#/admin/eq/spare-parts', 1440, 900],
  ['admin-fac-master', '?role=admin#/admin/fac/master-list', 1440, 900],
  ['management-fleet', '?role=management#/eq/fleet', 1440, 900],
];
const b = await launch({ port: 9362, gpu: 'swiftshader' });
for (const [name, hash, w, h] of shots) {
  if (filter && !name.includes(filter)) continue;
  await b.viewport(w, h);
  await b.goto(base + hash);
  await b.wait(name.startsWith('equipment-qc') ? 6000 : 1500);
  await b.screenshot(path.join(outDir, name + '.png'));
  console.log('shot', name);
}
await b.close();
