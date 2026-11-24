// U2 parity review: hover on one FAC lane — do the other lanes and the ticker keep moving (prototype: only the hovered lane stops)?
// Same task-owned disposable environment as app.mjs. Output: <outDir>/app-probes3.json
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, sleep } from '../../tools/p11/harness.mjs';

const [outDir = 'docs/evidence/U2-parity-review/screens'] = process.argv.slice(2);
const P = {};
const env = await startEnv({ tag: 'U2PAR3', portalPort: 5393, hostPort: 5394 });
let summary;
try {
  await seedStandard(env);
  const b = await env.browser({ port: 9393, gpu: 'swiftshader', width: 1440, height: 900 });
  const { waitFor, signIn } = env.helpers(b);
  await signIn('mgmt', '/fac/dashboard'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1500);
  const OFF = "({lanes:[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=new DOMMatrixReadOnly(getComputedStyle(t).transform);return Math.round(e.scrollTop-m.m42)}),ticker:getComputedStyle(document.querySelector('.tick-track')).transform,tickItems:document.querySelectorAll('.ticker-copy:not(.dup) .tick-link').length,tickDupVisible:getComputedStyle(document.querySelector('.tick-list.dup')).display!=='none'})";
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1430, y: 5 }); await sleep(1200);
  const a0 = await b.eval(OFF); await sleep(1500); const a1 = await b.eval(OFF);
  P.noHover = { before: a0, after: a1 };
  const at = await b.eval("(()=>{const r=document.querySelector('[data-lane=mechanical] .lane-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(r.height/2,120))}})()");
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at }); await sleep(400);
  const h0 = await b.eval(OFF); await sleep(1500); const h1 = await b.eval(OFF);
  P.hoverMechanical = { before: h0, after: h1, order: await b.eval("[...document.querySelectorAll('[data-lane]')].map(l=>l.dataset.lane)") };
} catch (e) { P.error = String(e.message).slice(0, 400); }
finally { summary = await env.stop(); }
fs.writeFileSync(path.join(outDir, 'app-probes3.json'), JSON.stringify({ probes: P, cleanup: summary }, null, 2));
console.log(JSON.stringify({ probes: P, cleanup: summary }, null, 2));
