// U2 parity review (independent, read-only): screenshots and DOM probes of the U1-approved prototype (artifacts/prototypes/p02-ui,
// unchanged since ceed487), served read-only by its own serve.mjs on a task-owned port. Output: <outDir>/prototype/*.png + proto-probes.json
// Usage: node tmp/u2-parity/proto.mjs <outDir> [filter]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../../tools/p03/cdp.mjs';

const [outDir = 'docs/evidence/U2-parity-review/screens', filter = ''] = process.argv.slice(2);
const PORT = 5391;
const server = spawn(process.execPath, ['artifacts/prototypes/p02-ui/serve.mjs', String(PORT)], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
const base = `http://127.0.0.1:${PORT}/index.html`;
const probes = {};
const b = await launch({ port: 9391, gpu: 'swiftshader' });
const shot = (name) => b.screenshot(path.join(outDir, 'prototype', name + '.png'));
async function open(role, hash, w, h, mobile = false) { await b.viewport(w, h, mobile); await b.goto(`${base}?role=${role}#${hash}`); await sleep(1500); }
const idOf = (type) => b.eval(`EQ.state.D.equipment.find(e=>e.typeCode===${JSON.stringify(type)}&&e.lifecycle==='active').id`);

// FAC lanes keyboard model: tab stops inside the moving lanes / ticker, and where Tab goes from the first lane row.
const LANE_PROBE = `(()=>{const vis=(e)=>e.offsetParent!==null&&!e.closest('[inert],[aria-hidden=true]');
 const lanes=[...document.querySelectorAll('.lane, .discipline-lane')];
 const per=lanes.map(l=>[...l.querySelectorAll('a,button,[tabindex]')].filter(e=>e.tabIndex>=0&&vis(e)).length);
 const tick=document.querySelector('.ticker, .dashboard-ticker');
 const tickStops=tick?[...tick.querySelectorAll('a,button,[tabindex]')].filter(e=>e.tabIndex>=0&&vis(e)).length:null;
 const rows=lanes.map(l=>l.querySelectorAll('.row-link').length);
 return {lanes:lanes.length,tabStopsPerLane:per,rowLinksPerLane:rows,tickerTabStops:tickStops};})()`;

const steps = [
  ['fleet', async () => { await open('eqTeam', '/eq/fleet', 1440, 900); await shot('fleet'); }],
  ['fleet-table', async () => { await open('eqTeam', '/eq/fleet?layout=table', 1440, 900); await shot('fleet-table'); }],
  ['fleet-tv', async () => { await open('management', '/eq/fleet?tv=1', 1920, 1080); await shot('fleet-tv'); }],
  ['fleet-phone', async () => { await open('eqTeam', '/eq/fleet', 390, 844, true); await shot('fleet-phone'); }],
  ['equipment-qc', async () => { await open('eqTeam', '/eq/equipment/eq-qc-demo-01', 1440, 900); await sleep(6000); await shot('equipment-qc');
    probes.qcTabs = await b.eval("[...document.querySelectorAll('[role=tab]')].map(t=>t.textContent.trim())");
    probes.qcHeaderButtons = await b.eval("[...document.querySelectorAll('.page-head button, .equipment-head button, .eq-head button')].map(t=>t.textContent.trim())"); }],
  ['equipment-qc-mgmt', async () => { await open('management', '/eq/equipment/eq-qc-demo-01', 1440, 900); await sleep(6000); await shot('equipment-qc-management'); }],
  ['equipment-qc-phone', async () => { await open('eqTeam', '/eq/equipment/eq-qc-demo-01', 390, 844, true); await sleep(5000); await shot('equipment-qc-phone');
    try { await b.click('[data-fk=open-panel]'); await sleep(600); await shot('equipment-qc-phone-details'); } catch (e) { probes.phoneDetails = String(e.message); } }],
  ['equipment-rtg', async () => { await open('eqTeam', '/eq/fleet', 1440, 900); const id = await idOf('RTG'); await open('eqTeam', '/eq/equipment/' + id, 1440, 900); await shot('equipment-rtg'); }],
  ['equipment-es', async () => { await open('eqTeam', '/eq/fleet', 1440, 900); const id = await idOf('ES'); await open('eqTeam', '/eq/equipment/' + id, 1440, 900); await shot('equipment-es'); }],
  ['jobs-spare', async () => { await open('eqTeam', '/eq/jobs/spare-parts', 1440, 900); await shot('jobs-spare'); }],
  ['jobs-special', async () => { await open('eqTeam', '/eq/jobs/special', 1440, 900); await shot('jobs-special');
    try { await b.clickText('button', 'Add special job'); await sleep(400);
      probes.addDialog = await b.eval("(()=>{const d=document.querySelector('dialog[open], .dialog, [role=dialog]');return d?{labels:[...d.querySelectorAll('label, legend')].map(l=>l.textContent.trim()).slice(0,30),kinds:[...d.querySelectorAll('input[type=radio]')].map(r=>r.value)}:null})()");
      await b.setValue('#jf-type', 'QC'); await sleep(300);
      probes.addDialogEquipment = await b.eval("[...document.querySelectorAll('#jf-equipment option')].map(o=>o.textContent).slice(0,6)");
      await b.setValue('#jf-equipment', 'all'); await sleep(300); await shot('jobs-special-add-dialog-typewide'); } catch (e) { probes.addDialogError = String(e.message); } }],
  ['jobs-status', async () => { await open('eqTeam', '/eq/jobs/status', 1440, 900); await shot('jobs-status'); }],
  ['jobs-technical', async () => { await open('eqTeam', '/eq/jobs/technical', 1440, 900); await shot('jobs-technical');
    probes.techActionsEq = await b.eval("[...document.querySelectorAll('tbody tr[data-param] td:last-child')].map(t=>t.textContent.trim()).filter((v,i,a)=>a.indexOf(v)===i).slice(0,6)");
    try { await b.clickText('button', 'Adjust value'); await sleep(400); await shot('jobs-technical-adjust-dialog'); } catch (e) { probes.techDialog = String(e.message); } }],
  ['jobs-technical-admin', async () => { await open('admin', '/eq/jobs/technical', 1440, 900);
    probes.techActionsAdmin = await b.eval("[...document.querySelectorAll('tbody tr[data-param] td:last-child')].map(t=>t.textContent.trim()).filter((v,i,a)=>a.indexOf(v)===i).slice(0,6)"); }],
  ['jobs-technical-mgmt', async () => { await open('management', '/eq/jobs/technical', 1440, 900); probes.techMgmtCols = await b.eval("[...document.querySelectorAll('thead th')].map(t=>t.textContent.trim())"); }],
  ['fac-dashboard', async () => { await open('management', '/fac/dashboard', 1440, 900); await sleep(1500); await shot('fac-dashboard'); probes.lanes1440 = await b.eval(LANE_PROBE);
    // Tab walk from the first row of the first lane: three Tab presses
    probes.laneTabWalk = await (async () => { await b.eval("document.querySelector('.lane .row-link[tabindex=\"0\"], .discipline-lane .row-link')?.focus()"); const seq = [];
      for (let i = 0; i < 4; i++) { seq.push(await b.eval("(()=>{const a=document.activeElement;return (a.closest('.lane,.discipline-lane')?.querySelector('h2,h3')?.textContent.trim()||a.closest('.ticker')&&'ticker'||a.tagName)+' :: '+(a.getAttribute('aria-label')||a.textContent).trim().slice(0,50)})()")); await b.key('Tab'); }
      await b.eval("document.querySelector('.lane .row-link[tabindex=\"0\"], .discipline-lane .row-link')?.focus()"); await b.key('ArrowDown'); seq.push('after ArrowDown: ' + await b.eval("(document.activeElement.getAttribute('aria-label')||'').slice(0,50)")); return seq; })(); }],
  ['fac-dashboard-tv', async () => { await open('management', '/fac/dashboard?tv=1', 1920, 1080); await sleep(1500); await shot('fac-dashboard-tv'); }],
  ['fac-dashboard-static', async () => { await open('management', '/fac/dashboard?motion=off', 1440, 900); await shot('fac-dashboard-static'); }],
  ['fac-dashboard-reduced', async () => { await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] }); await open('management', '/fac/dashboard', 1440, 900); await shot('fac-dashboard-reduced'); await b.send('Emulation.setEmulatedMedia', { features: [] }); }],
  ['fac-dashboard-phone', async () => { await open('management', '/fac/dashboard', 390, 844, true); await shot('fac-dashboard-phone'); }],
  ['fac-jobs', async () => { await open('facTeam', '/fac/jobs', 1440, 900); await shot('fac-jobs'); }],
  ['fac-jobs-board', async () => { await open('facTeam', '/fac/jobs?view=board', 1440, 900); await shot('fac-jobs-board'); }],
  ['fac-jobs-list', async () => { await open('facTeam', '/fac/jobs?view=list', 1440, 900); await shot('fac-jobs-list'); }],
  ['fac-jobs-phone', async () => { await open('facTeam', '/fac/jobs', 390, 844, true); await shot('fac-jobs-phone'); }],
  ['fac-job', async () => { await open('facTeam', '/fac/jobs', 1440, 900); const href = await b.eval("document.querySelector('a[href*=\"#/fac/jobs/\"]')?.getAttribute('href')"); if (href) { await b.goto(base + '?role=facTeam' + href); await sleep(1500); await shot('fac-job'); } }],
  ['admin', async () => { for (const [name, hash] of [['admin-equipment', '/admin/eq/equipment'], ['admin-models', '/admin/eq/models'], ['admin-catalogue', '/admin/eq/catalog'], ['admin-positions', '/admin/eq/positions'], ['admin-parameters', '/admin/eq/parameters'], ['admin-bindings', '/admin/eq/scene-bindings'], ['admin-spare', '/admin/eq/spare-parts'], ['admin-fac-master', '/admin/fac/master-list'], ['admin-fac-import', '/admin/fac/import'], ['admin-fac-settings', '/admin/fac/settings'], ['admin-access', '/admin/access']]) { await open('admin', hash, 1440, 900); await shot(name); }
    probes.adminNav = await b.eval("[...document.querySelectorAll('nav[aria-label=\"Admin sections\"] a, nav[aria-label=\"Admin sections\"] h2')].map(a=>a.textContent.trim())"); }],
  ['management-fleet', async () => { await open('management', '/eq/fleet', 1440, 900); await shot('management-fleet'); probes.headerMgmt = await b.eval("[...document.querySelectorAll('header a, header button, header .chip, header .tag')].map(a=>a.textContent.trim()).filter(Boolean)"); }],
];
for (const [name, fn] of steps) {
  if (filter && !name.includes(filter)) continue;
  try { await fn(); console.log('ok', name); } catch (e) { console.log('FAIL', name, String(e.message).slice(0, 200)); probes['error:' + name] = String(e.message).slice(0, 300); }
}
probes.consoleErrors = b.errors().slice(0, 20);
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, filter ? `proto-probes-${filter}.json` : 'proto-probes.json'), JSON.stringify(probes, null, 2));
await b.close();
server.kill();
console.log('done');
