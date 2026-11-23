// Repair-U2 probe (task-owned env only): where FAC TV main-thread time goes (CDP Performance metrics deltas over 5 s windows).
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const [origin, out] = process.argv.slice(2);
const FRAME_WINDOW = `(async()=>{const t=[];await new Promise(r=>{const end=performance.now()+5000;const f=(ts)=>{t.push(ts);if(ts<end)requestAnimationFrame(f);else r();};requestAnimationFrame(f);});const d=t.slice(1).map((v,i)=>v-t[i]).sort((a,b)=>a-b);const secs=(t.at(-1)-t[0])/1000;return {fps:+((t.length-1)/secs).toFixed(1),max:+d.at(-1).toFixed(1),long50:d.filter(x=>x>50).length}})()`;
const b = await launch({ port: 9399, gpu: 'hardware' });
await b.send('Performance.enable');
await b.viewport(1920, 1080);
await b.goto(`${origin}/harness/sign-in?user=mgmt&to=${encodeURIComponent('/eq-maintenance/fac/dashboard?tv=1')}`);
for (let i = 0; i < 120 && !(await b.eval("!!document.querySelector('.dashboard-job')")); i++) await b.wait(250);
await b.wait(3000);
const metrics = async () => Object.fromEntries((await b.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
const keys = ['TaskDuration', 'ScriptDuration', 'LayoutDuration', 'RecalcStyleDuration', 'LayoutCount', 'RecalcStyleCount', 'Nodes', 'JSHeapUsedSize'];
const css = (text) => b.eval(`(()=>{let s=document.getElementById('probe-css');if(!s){s=document.createElement('style');s.id='probe-css';document.head.appendChild(s);}s.textContent=${JSON.stringify(text)};})()`);
const r = {};
async function window_(name) {
  await b.wait(1200);
  const a = await metrics(); const f = await b.eval(FRAME_WINDOW); const z = await metrics();
  r[name] = { ...f, ...Object.fromEntries(keys.map((k) => [k, k.endsWith('Duration') ? +((z[k] - a[k]) * 1000).toFixed(0) + 'ms' : z[k] - a[k]])) };
}
await window_('asIs');
await css('.fac-dash .lane-list{will-change:transform}'); await window_('listLayer');
await css('.fac-dash .lane-list{will-change:transform}.fac-dash .lane-view.lane-viewport{will-change:scroll-position}'); await window_('listLayerScroll');
await css('.fac-dash .lane-view.lane-viewport{contain:strict}.fac-dash .lane-list{will-change:transform;contain:layout paint}'); await window_('listLayerContain');
await css(''); await window_('asIsAgain');
fs.writeFileSync(out, JSON.stringify(r, null, 1));
await b.close();
