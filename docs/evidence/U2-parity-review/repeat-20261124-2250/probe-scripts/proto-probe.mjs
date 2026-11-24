// U2 parity review REPEAT: screenshots of the U1-approved prototype (artifacts/prototypes/p02-ui, read-only) for the screens changed by
// Repair-U2c/U2d, served by its own serve.mjs on task port 5473 (CDP 9473). Written by the reviewer; not a repository tool.
// Usage: node tmp/u2-parity-repeat2/proto-probe.mjs <evidenceDir>
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../../tools/p03/cdp.mjs';

const [outDir] = process.argv.slice(2);
const dir = path.join(outDir, 'screens', 'prototype'); fs.mkdirSync(dir, { recursive: true });
const PORT = 5473;
const server = spawn(process.execPath, ['artifacts/prototypes/p02-ui/serve.mjs', String(PORT)], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(800);
const base = `http://127.0.0.1:${PORT}/index.html`;
const P = {};
const b = await launch({ port: 9473, gpu: 'swiftshader' });
const shot = (n) => b.screenshot(path.join(dir, n + '.png'));
async function open(role, hash, w, h, mobile = false) { await b.viewport(w, h, mobile); await b.goto(`${base}?role=${role}#${hash}`); await sleep(1500); }
const idOf = (type) => b.eval(`EQ.state.D.equipment.find(e=>e.typeCode===${JSON.stringify(type)}&&e.lifecycle==='active').id`);
const run = async (name, fn) => { try { await fn(); } catch (e) { P[name + 'Error'] = String(e.message).slice(0, 300); } };
await run('fac', async () => {
  await open('management', '/fac/dashboard', 1440, 900); await sleep(1500); await shot('fac-dashboard');
  P.facStops = await b.eval("(()=>{const ok=e=>e.tabIndex>=0&&e.offsetParent!==null&&!e.closest('[inert],[aria-hidden=true]');return {lanes:[...document.querySelectorAll('.lane')].map(l=>[...l.querySelectorAll('a,button,[tabindex]')].filter(ok).length),ticker:[...document.querySelectorAll('.ticker a,.ticker [tabindex]')].filter(ok).length,tickName:document.querySelector('.ticker a')?.getAttribute('aria-label')??document.querySelector('.ticker a')?.textContent??null}})()");
  await open('management', '/fac/dashboard?tv=1', 1920, 1080); await sleep(1500); await shot('fac-dashboard-tv');
  await open('management', '/fac/dashboard', 390, 844, true); await shot('fac-dashboard-phone');
});
await run('eq', async () => {
  await open('eqTeam', '/eq/equipment/eq-qc-demo-01', 1440, 900); await sleep(6000); await shot('equipment-qc');
  P.spareFlags = await b.eval("(()=>{const f=document.querySelector('.spare-flags');return {inHead:!!f?.closest('.sp-head'),chips:[...(f?.querySelectorAll('button')??[])].map(x=>x.textContent.trim())}})()");
  await open('eqTeam', '/eq/equipment/eq-qc-demo-01', 390, 844, true); await sleep(5000); await b.click('[data-fk=open-panel]'); await sleep(600); await shot('equipment-qc-phone-details');
  await open('eqTeam', '/eq/fleet', 1440, 900); const rtg = await idOf('RTG'), es = await idOf('ES');
  await open('eqTeam', '/eq/equipment/' + rtg, 1440, 900); await shot('equipment-rtg'); await open('eqTeam', '/eq/equipment/' + es, 1440, 900); await shot('equipment-es');
});
await run('jobs', async () => {
  await open('eqTeam', '/eq/jobs/special', 1440, 900);
  P.targets = await b.eval("[...new Set([...document.querySelectorAll('.work-card .target, .jcard .target, .target')].map(t=>t.textContent.trim()))].slice(0,8)");
  await b.clickText('button', 'Add special job'); await sleep(500);
  await b.eval("[...document.querySelectorAll('dialog[open] button, .dlg button')].find(x=>/Create job/.test(x.textContent))?.click()"); await sleep(500); await shot('jobs-special-add-errors');
  P.addErrors = await b.eval("document.querySelector('.err-summary')?.innerText.replace(/\\s+/g,' ').slice(0,200)??null");
  await b.eval("(()=>{const i=document.querySelector('#jf-title');if(i){i.value='Draft title';i.dispatchEvent(new Event('input',{bubbles:true}))}})()");
  await b.eval("[...document.querySelectorAll('dialog[open] button, .dlg button')].find(x=>x.textContent.trim()==='Cancel')?.click()"); await sleep(500); await shot('jobs-special-discard-guard');
  await open('admin', '/eq/jobs/technical', 1440, 900); await sleep(500);
  try { await b.eval("(()=>{const s=document.querySelector('select');})()"); await shot('jobs-technical-admin-conflicts'); await b.clickText('button', 'Resolve...'); await sleep(500); await shot('jobs-technical-resolve-dialog'); } catch (e) { P.resolveError = String(e.message); }
});
await run('admin', async () => {
  await open('admin', '/admin/eq/equipment', 1440, 900); await shot('admin-equipment');
  P.adminNav = await b.eval("[...document.querySelectorAll('.admin-nav a, .subnav a, nav a')].map(a=>a.textContent.trim()).filter(Boolean).slice(0,30)");
  await b.eval("[...document.querySelectorAll('button')].find(x=>/Associate model/.test(x.textContent))?.click()"); await sleep(500); await shot('admin-associate-dialog');
  await open('admin', '/admin/fac/settings', 1440, 900); await shot('admin-fac-lists-and-settings');
  await open('admin', '/admin/access', 1440, 900); await shot('admin-access');
});
await b.close?.(); server.kill();
fs.writeFileSync(path.join(outDir, 'proto-probe.json'), JSON.stringify(P, null, 2));
console.log(JSON.stringify(P, null, 2));
