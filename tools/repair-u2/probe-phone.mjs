// Repair-U2 probe (task-owned env only): crane panel state on a phone viewport after switching tabs for a workbook group.
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const [origin, out] = process.argv.slice(2);
const env = JSON.parse(fs.readFileSync('tmp/repair-u2/state/u2-env.json', 'utf8'));
const qc = env.byCode['SYN-QC01'];
const b = await launch({ port: 9398, gpu: 'swiftshader' });
await b.viewport(390, 844, true);
await b.goto(`${origin}/harness/sign-in?user=mgmt&to=${encodeURIComponent('/eq-maintenance/eq/equipment/' + qc + '?grp=s-trolley-trolley-trolley-wheel')}`);
for (let i = 0; i < 120 && !(await b.eval("!!document.querySelector('#current-state')")); i++) await b.wait(250);
await b.wait(2500);
const state = (label) => b.eval(`(()=>{const p=document.querySelector('#current-state');const side=document.querySelector('.side-panel');const sd=side&&getComputedStyle(side);return {label:${JSON.stringify(label)},tab:document.querySelector('.current-tabs button[aria-selected=true]')?.textContent.trim(),innerLen:p?.innerText.length,textLen:p?.textContent.length,html:p?.outerHTML.slice(0,700),side:{display:sd?.display,visibility:sd?.visibility,position:sd?.position,hidden:side?.hidden,rect:side?JSON.stringify(side.getBoundingClientRect()):null}}})()`);
const r = [await state('initial')];
await b.eval("[...document.querySelectorAll('button[role=tab]')].find(x=>x.textContent.includes('Projects/Special')).click()");
await b.wait(3000); r.push(await state('after Projects/Special'));
await b.eval("[...document.querySelectorAll('button[role=tab]')].find(x=>x.textContent.includes('Technical')).click()");
await b.wait(3000); r.push(await state('after Technical'));
fs.writeFileSync(out, JSON.stringify(r, null, 1));
await b.close();
