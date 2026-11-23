// Repair-U2 probe (task-owned env only): FAC Dashboard TV frame rate with the current lane CSS and candidate scroller fixes.
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const [origin, out] = process.argv.slice(2);
const FRAME_WINDOW = `(async()=>{const t=[];await new Promise(r=>{const end=performance.now()+5000;const f=(ts)=>{t.push(ts);if(ts<end)requestAnimationFrame(f);else r();};requestAnimationFrame(f);});const d=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);const secs=(t.at(-1)-t[0])/1000;return {fps:+((t.length-1)/secs).toFixed(1),p95:+d[Math.floor(d.length*0.95)].toFixed(1),max:+d.at(-1).toFixed(1),long50:d.filter(x=>x>50).length,frames:d.length}})()`;
const b = await launch({ port: 9399, gpu: 'hardware' });
await b.viewport(1920, 1080);
await b.goto(`${origin}/harness/sign-in?user=mgmt&to=${encodeURIComponent('/eq-maintenance/fac/dashboard?tv=1')}`);
for (let i = 0; i < 120 && !(await b.eval("!!document.querySelector('.dashboard-job')")); i++) await b.wait(250);
await b.wait(3000);
const variants = {
  current: '',
  overflowAuto: '.fac-dash .lane-view.lane-viewport{overflow-y:auto}',
  willChangeScroll: '.fac-dash .lane-view.lane-viewport{will-change:scroll-position}',
};
const r = { computed: await b.eval("(()=>{const e=document.querySelector('.lane-viewport');const s=getComputedStyle(e);return {overflowY:s.overflowY,willChange:s.willChange}})()") };
for (const round of [1, 2]) for (const [name, css] of Object.entries(variants)) {
  await b.eval(`(()=>{let s=document.getElementById('probe-css');if(!s){s=document.createElement('style');s.id='probe-css';document.head.appendChild(s);}s.textContent=${JSON.stringify(css)};})()`);
  await b.wait(1500);
  r[`${name}-${round}`] = await b.eval(FRAME_WINDOW);
  r[`${name}-${round}`].scroll = await b.eval("[...document.querySelectorAll('.lane-viewport')].map(e=>Math.round(e.scrollTop))");
}
fs.writeFileSync(out, JSON.stringify(r, null, 1));
await b.close();
