// U1-C84: full-screen toggle for the 3D crane model, and the Mechanisms tree keeps its scroll position when a lower row is selected.
// Usage: node tools/p02b/check_u1_c84.mjs [base] [output folder]
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const base = process.argv[2] || 'http://127.0.0.1:5312/index.html';
const out = process.argv[3] || 'docs/evidence/U1/fullscreen-c84';
fs.mkdirSync(out, { recursive: true });
const b = await launch({ port: 9399 }), results = [];
const ev = (x) => b.eval(x);
const assert = (ok, message) => { if (!ok) throw Error(message); };
const step = async (name, fn) => { try { await fn(); results.push({ name, pass: true }); console.log('PASS ' + name); } catch (e) { results.push({ name, pass: false, error: e.message }); console.log('FAIL ' + name + ': ' + e.message); } };
const shot = async (name) => { await b.screenshot(out + '/' + name + '.png'); };
const Q1 = 'eq-qc-demo-01';
const open = async (hash, role = 'eqTeam') => {
  await b.goto(base + '?role=' + role + '#' + hash);
  for (let n = 0; n < 60; n++) { if (await ev('!!window.EQ?.state?.D')) break; await b.wait(150); }
  await ev(`window.__errs=window.__errs||[];addEventListener('error',e=>__errs.push(String(e.message)))`);
};
const ready = async () => { for (let n = 0; n < 120; n++) { if (await ev('!!window.EQ?.qc?.session?.ready')) break; await b.wait(150); } await b.wait(600); };
const stage = `(()=>{const r=document.querySelector('.unified-qc-stage').getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height)}})()`;

try {
  await b.viewport(1500, 950);
  await open('/eq/equipment/' + Q1); await ready();

  await step('F1 Full screen: the button fills the window with the model, Exit restores it', async () => {
    const before = await ev(stage);
    await b.click('[data-fk="fullscreen"]'); await b.wait(500);
    const on = await ev(`({full:!!document.querySelector('.unified-qc.is-full'),body:document.body.classList.contains('qc-full'),label:document.querySelector('[data-fk="fullscreen"]').textContent,stage:${stage},canvas:(()=>{const c=document.querySelector('.qc-canvas').getBoundingClientRect();return Math.round(c.width)})()})`);
    assert(on.full && on.body && on.label === 'Exit full screen' && on.stage.w >= 1490 && on.stage.h > before.h + 100 && on.canvas >= 1490, JSON.stringify({ before, on }));
    await shot('01-full-screen');
    await b.click('[data-fk="fullscreen"]'); await b.wait(500);
    const off = await ev(`({full:!!document.querySelector('.unified-qc.is-full'),body:document.body.classList.contains('qc-full'),label:document.querySelector('[data-fk="fullscreen"]').textContent,stage:${stage}})`);
    assert(!off.full && !off.body && off.label === 'Full screen' && Math.abs(off.stage.h - before.h) < 2, JSON.stringify({ before, off }));
  });

  await step('F2 Full screen survives a selection re-render; Esc returns to normal', async () => {
    await b.click('[data-fk="fullscreen"]'); await b.wait(300);
    await ev(`EQ.nav('/eq/equipment/${Q1}', { ...EQ.route.query, mode: 'technical' })`); await b.wait(500);
    assert(await ev(`!!document.querySelector('.unified-qc.is-full')`), 'lost full screen after re-render');
    await b.key('Escape'); await b.wait(400);
    assert(await ev(`!document.querySelector('.unified-qc.is-full') && !document.body.classList.contains('qc-full')`), 'Esc did not exit');
  });

  await step('F3 Leaving the page in full screen restores normal scrolling', async () => {
    await b.click('[data-fk="fullscreen"]'); await b.wait(300);
    await ev(`EQ.nav('/eq/fleet', {})`); await b.wait(500);
    assert(await ev(`!document.body.classList.contains('qc-full') && !EQ.eqUI.viewerFull`), 'full-screen state left behind');
  });

  await step('T1 Mechanisms tree keeps its scroll position when a lower row is selected', async () => {
    await open('/eq/equipment/' + Q1 + '?grp=s-mhouse-hoist-drive-motor'); await ready();
    if (!(await ev(`!!document.querySelector('#equipment-mechanisms:not([hidden])')`))) { await b.click('[data-fk="open-tree"]'); await b.wait(300); }
    const r = await ev(`(async()=>{const p=document.querySelector('.tree-panel');if(p.scrollHeight<=p.clientHeight+50)return {skip:'tree does not scroll',sh:p.scrollHeight,ch:p.clientHeight};
      p.scrollTop=p.scrollHeight;await new Promise(r=>setTimeout(r,100));const top=p.scrollTop;
      const pr=p.getBoundingClientRect();const rows=[...p.querySelectorAll('[role=treeitem] > .ti')].filter(e=>{const b=e.getBoundingClientRect();return b.top>pr.top+pr.height/2&&b.bottom<pr.bottom&&!e.querySelector('.twist svg')});
      const row=rows[0];if(!row)return {skip:'no row'};const name=row.closest('[role=treeitem]').getAttribute('aria-label');row.click();
      await new Promise(r=>setTimeout(r,700));const p2=document.querySelector('.tree-panel');
      return {top,after:p2.scrollTop,name,selected:p2.querySelector('[aria-selected=true]')?.getAttribute('aria-label')}})()`);
    assert(!r.skip, JSON.stringify(r));
    assert(r.top > 100 && Math.abs(r.after - r.top) < 40 && r.selected === r.name, JSON.stringify(r));
    await shot('02-tree-scroll-kept');
  });

  await step('X No script errors', async () => { const e = await ev('window.__errs||[]'); assert(!e.length, JSON.stringify(e)); });
} finally {
  fs.writeFileSync(out + '/checks.json', JSON.stringify({ date: new Date().toISOString(), base, passed: results.filter((r) => r.pass).length, total: results.length, results }, null, 2));
  console.log(results.filter((r) => r.pass).length + '/' + results.length + ' passed');
  await b.close();
}
