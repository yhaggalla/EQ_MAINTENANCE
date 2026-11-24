// U2 parity review REPEAT, follow-up probe 3: consequences of repeated Escape on the dirty Add special job form (real keys), in the app
// and in the U1 prototype (same key sequence). Reviewer-owned; app ports 5477/5478 CDP 9477; prototype port 5479 CDP 9479.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { startEnv, seedStandard, sleep, writeJson } from '../../tools/p11/harness.mjs';
import { launch } from '../../tools/p03/cdp.mjs';

const [outDir] = process.argv.slice(2);
const R = { started: new Date().toISOString() };
const tools = (b) => ({
  realClick: async (expr) => { const p = await b.eval(`(()=>{const e=${expr};if(!e)return null;const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); if (!p) return false;
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 }); await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 }); await sleep(400); return true; },
  type: async (text) => { for (const ch of text) { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await sleep(150); },
  state: () => b.eval("(()=>{const ds=[...document.querySelectorAll('dialog')].map(x=>({t:x.querySelector('h2')?.textContent,open:x.open,shown:x.open&&x.getBoundingClientRect().width>0}));const main=document.querySelector('main');return {dialogs:ds,focus:(document.activeElement?.textContent?.trim()||document.activeElement?.tagName||'').slice(0,30),mainInert:!!main&&(main.closest('[inert]')!==null||(()=>{try{return document.elementFromPoint(20,300)?.closest('dialog')!==null}catch{return null}})())}})()"),
});
const btn = (t) => `[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(t)})`;
const titleInput = "[...document.querySelectorAll('dialog[open] input')].find(i=>i.maxLength===200||i.id==='jf-title')??document.querySelector('#jf-title')";

// ------------------------------------------------ app
const env = await startEnv({ tag: 'U2Rep3', portalPort: 5477, hostPort: 5478 });
try {
  await seedStandard(env);
  const b = await env.browser({ port: 9477, gpu: 'swiftshader' }); const { waitFor, signIn } = env.helpers(b); const t = tools(b);
  await b.viewport(1440, 900); await signIn('eq', '/eq/jobs/special'); await waitFor("document.querySelector('h1')"); await sleep(800);
  const s = [];
  await t.realClick(btn('Add special job')); await waitFor("document.querySelector('dialog[open]')"); await t.realClick(titleInput); await t.type('Draft');
  for (const label of ['Esc 1 (form)', 'Esc 2 (guard)', 'Esc 3 (form, no click between)']) { await b.key('Escape'); await sleep(350); s.push([label, await t.state()]); }
  // While the hidden guard is open: does a real click on the page work?
  const clicked = await t.realClick(btn('Add special job')); s.push(['real click Add special job while hidden guard open', await t.state(), clicked]);
  await b.key('Escape'); await sleep(350); s.push(['Esc 4', await t.state()]);
  await t.realClick(btn('Add special job')); await sleep(400); s.push(['real click Add special job after', await t.state()]);
  await t.realClick("[...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='EQ status'||/status/i.test(a.textContent))"); await sleep(600); s.push(['navigate to another tab', { path: await b.eval('location.pathname') }]);
  await t.realClick("[...document.querySelectorAll('a')].find(a=>/Special|Projects/.test(a.textContent))"); await sleep(600); await t.realClick(btn('Add special job')); await sleep(400); s.push(['back and Add special job', await t.state()]);
  R.app = s;
} catch (e) { R.appError = String(e.stack ?? e.message).slice(0, 800); }
finally { R.appCleanup = await env.stop(); }

// ------------------------------------------------ prototype (same keys)
const server = spawn(process.execPath, ['artifacts/prototypes/p02-ui/serve.mjs', '5479'], { stdio: 'ignore' }); await sleep(800);
const pb = await launch({ port: 9479, gpu: 'swiftshader' });
try {
  const t = tools(pb); await pb.viewport(1440, 900); await pb.goto('http://127.0.0.1:5479/index.html?role=eqTeam#/eq/jobs/special'); await sleep(2000);
  const s = [];
  await t.realClick(btn('Add special job')); await sleep(600); await t.realClick(titleInput); await t.type('Draft');
  for (const label of ['Esc 1 (form)', 'Esc 2 (guard)', 'Esc 3 (form, no click between)', 'Esc 4']) { await pb.key('Escape'); await sleep(350); s.push([label, await t.state()]); }
  R.prototype = s;
} catch (e) { R.protoError = String(e.stack ?? e.message).slice(0, 800); }
finally { await pb.close?.(); server.kill(); }
writeJson(path.join(outDir, 'app-probe3.json'), R);
console.log(JSON.stringify(R, null, 1).slice(0, 6000));
