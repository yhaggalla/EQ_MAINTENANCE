// Repair-U2c: re-measures the U2 parity review findings (F1-F7, Q1, Q2) in a real headless Chrome on a task-owned disposable
// environment, so the same probe can run against the baseline SPA (before) and the repaired SPA (after). It reuses the review's
// measurements (docs/evidence/U2-parity-review/probe-scripts/app*.mjs): lane/ticker Tab stops, Tab presses to the proof controls,
// ArrowDown, per-lane hover, ticker Pause, ticker copy and accessible name, phone Details drawer Escape, RTG records card, Admin
// conflict action, Admin navigation/register, job dialog validation/guard, spare-line paths, spare count placement and job target text.
// Usage: EQ_ARTIFACTS=<backend> EQ_WEBROOT=<webroot> EQ_LOCALDB_INSTANCE=<task instance> EQ_CHROME_LOCAL_ONLY=1 \
//        node tools/repair-u2c/probe-parity.mjs <out.json> <label>
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, sleep, writeJson } from '../p11/harness.mjs';
import { seedShowcase } from '../repair-u2/showcase.mjs';

const [outFile, label = 'run'] = process.argv.slice(2);
if (!outFile) throw new Error('Usage: node tools/repair-u2c/probe-parity.mjs <out.json> <label>');
const P = { label, webroot: process.env.EQ_WEBROOT ?? null, started: new Date().toISOString() };
const env = await startEnv({ tag: 'U2cPar', portalPort: 5452, hostPort: 5453 });
let cleanup;
try {
  const { byCode } = await seedStandard(env);
  await seedShowcase(env, byCode);
  const qc1 = byCode['SYN-QC01'].id, rtg = byCode['SYN-RTG01'].id;
  const b = await env.browser({ port: 9452, gpu: 'swiftshader' });
  const { waitFor, signIn } = env.helpers(b);
  // F2(c) first, on the review's data (few updates): the loop copy must not show the updates twice when they fit the ticker.
  await b.viewport(1440, 900); await signIn('mgmt', '/fac/dashboard'); await waitFor("document.querySelector('.tick-link')"); await sleep(1200);
  P.f2short = await b.eval("(()=>{const v=document.querySelector('.tick-view'),l=document.querySelector('.tick-list:not(.dup)');return {items:l.querySelectorAll('.tick').length,overflows:l.getBoundingClientRect().width>v.clientWidth+1,dupVisible:[...document.querySelectorAll('.tick-list.dup')].some(d=>getComputedStyle(d).display!=='none'&&d.getBoundingClientRect().width>0),visibleCopies:[...document.querySelectorAll('.tick-link')].filter(a=>{const r=a.getBoundingClientRect(),w=v.getBoundingClientRect();return getComputedStyle(a.closest('ol')).display!=='none'&&r.right>w.left&&r.left<w.right}).length}})()");
  // Five extra synthetic FAC updates so the ticker overflows at 1440 px (the review's data had one).
  const facJobs = (await env.need('admin', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.filter((j) => j.currentCycle?.basis === 'rolling' && j.quantity > 1 && j.status !== 'onHold');
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  for (const j of facJobs.slice(0, 5)) { const c = j.currentCycle; await env.need('admin', 'POST', `/fac/jobs/${j.id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: 1, allDone: false, workDate: today, note: 'Synthetic Repair-U2c probe update', photoUploadIds: [], confirmCompletion: false }, 201); }
  const OFFS = "[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;return Math.round((e.scrollTop-(m?m.m42:0))*10)/10})";
  const TICK = "(()=>{const t=document.querySelector('.tick-track');const st=t?getComputedStyle(t):null;const m=st&&st.transform!=='none'?new DOMMatrixReadOnly(st.transform):null;return {x:m?Math.round(-m.m41*10)/10:0,transform:st?.transform??null,anim:st?.animationName??null}})()";

  // ---------------------------------------------------------------- F1 keyboard model (1440 x 900, as the review)
  await b.viewport(1440, 900); await b.goto(env.ORIGIN + '/eq-maintenance/fac/dashboard'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(800);
  P.f1 = {};
  P.f1.laneTabStops = await b.eval("[...document.querySelectorAll('.discipline-lane')].map(l=>[...l.querySelectorAll('a,[tabindex]')].filter(e=>e.tabIndex>=0&&!e.closest('[inert],[aria-hidden=true]')).length)");
  P.f1.tickerTabStops = await b.eval("[...document.querySelectorAll('.ticker a,.ticker [tabindex]')].filter(e=>e.tabIndex>=0&&!e.closest('[inert],[aria-hidden=true]')).length");
  await b.eval("[...document.querySelectorAll('[data-lane=electrical] .row-link')].find(a=>a.tabIndex>=0&&!a.closest('[inert]')).focus()");
  const who = "(()=>{const a=document.activeElement;return a?.closest('.proof-carousel')?'proof':a?.closest('.ticker')?'ticker':a?.closest('[data-lane]')?(a.closest('[data-lane]').dataset.lane+':'+(a.closest('[data-job]')?.dataset.job??'view')):(a?.tagName?.toLowerCase()??'none')})()";
  const first = await b.eval(who); await b.key('ArrowDown'); P.f1.arrowDown = { from: first, to: await b.eval(who) };
  await b.eval("[...document.querySelectorAll('[data-lane=electrical] .row-link')].find(a=>a.tabIndex>=0&&!a.closest('[inert]')).focus()");
  const walk = []; let presses = 0;
  for (; presses < 200; presses++) { const w = await b.eval(who); if (presses < 6) walk.push(w.replace(/:.*/, '')); if (w === 'proof') break; await b.key('Tab'); }
  P.f1.tabWalkStart = walk; P.f1.tabsToProof = presses;
  // ---------------------------------------------------------------- F2 hover, ticker pause, copy and name
  await b.eval('document.activeElement?.blur()'); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1430, y: 4 }); await sleep(400);
  let a0 = await b.eval(OFFS); await sleep(1500); let a1 = await b.eval(OFFS); P.f2 = { pointerAway: { before: a0, after: a1 } };
  const mech = await b.eval("(()=>{const r=document.querySelector('[data-lane=mechanical] .lane-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(r.height/2,160))}})()");
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...mech }); await sleep(400);
  a0 = await b.eval(OFFS); await sleep(1500); a1 = await b.eval(OFFS); P.f2.pointerOnMechanical = { before: a0, after: a1 };
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1430, y: 4 }); await sleep(1500);
  P.f2.tickerBeforePause = await b.eval(TICK);
  await b.eval("[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Pause').click()"); await sleep(300);
  P.f2.tickerOnPause = await b.eval(TICK); await sleep(1200); P.f2.tickerPaused1200ms = await b.eval(TICK);
  await b.eval("[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Resume').click()"); await b.eval('document.activeElement?.blur()'); await sleep(800);
  P.f2.tickerAfterResume800ms = await b.eval(TICK);
  P.f2.tickerItems = await b.eval("document.querySelectorAll('.ticker-copy:not(.dup) .tick, .tick-list:not(.dup) .tick').length");
  P.f2.tickDupVisible = await b.eval("[...document.querySelectorAll('.tick-list.dup')].some(d=>getComputedStyle(d).display!=='none'&&d.getBoundingClientRect().width>0)");
  P.f2.tickerOverflows = await b.eval("(()=>{const v=document.querySelector('.tick-view'),l=document.querySelector('.tick-list:not(.dup)');return !!v&&!!l&&l.getBoundingClientRect().width>v.clientWidth+1})()");
  await b.send('Accessibility.enable');
  const doc = await b.send('DOM.getDocument', { depth: 0 }); const n = await b.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '.tick-list:not(.dup) .tick-link' });
  P.f2.tickerLinkName = n.nodeId ? (await b.send('Accessibility.getPartialAXTree', { nodeId: n.nodeId, fetchRelatives: false })).nodes?.[0]?.name?.value ?? null : null;

  // ---------------------------------------------------------------- F3 phone Details drawer
  await b.viewport(390, 844, true); await signIn('eq', `/eq/equipment/${qc1}`); await waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'", 40000); await sleep(500);
  const where = "({open:!!document.querySelector('#equipment-details.open'),focus:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim().slice(0,40)||document.activeElement.tagName,focusInDrawer:!!document.activeElement.closest('#equipment-details')})";
  await b.eval("document.querySelector('button.drawer-btns[aria-controls=equipment-details]').focus()"); await b.key('Enter'); await sleep(400);
  P.f3 = { afterOpen: await b.eval(where) }; await b.key('Escape'); await sleep(300); P.f3.afterEscape = await b.eval(where);
  // ---------------------------------------------------------------- F7 / Q2 crane panel (desktop)
  await b.viewport(1440, 900); await signIn('eq', `/eq/equipment/${qc1}`); await waitFor("document.querySelector('.sp-line')", 30000); await sleep(400);
  P.q2 = await b.eval("(()=>{const f=document.querySelector('.spare-flags'),s=document.querySelector('#equipment-details .panel-search');return {inHead:!!f?.closest('.sp-head'),beforeSearch:!!(f&&s&&(f.compareDocumentPosition(s)&Node.DOCUMENT_POSITION_FOLLOWING)),chips:[...(f?.querySelectorAll('button')??[])].map(b=>b.textContent.trim())}})()");
  P.f7 = { spareLines: await b.eval("[...document.querySelectorAll('.sp-line')].slice(0,6).map(l=>({name:l.querySelector('.sp-line-name')?.textContent??'',path:l.querySelector('.sp-line-path')?.textContent.trim()??null}))") };
  // ---------------------------------------------------------------- F4 RTG page
  await b.goto(env.ORIGIN + `/eq-maintenance/eq/equipment/${rtg}`); await waitFor("document.querySelector('main h1')"); await sleep(800);
  P.f4 = await b.eval("({recordsCard:[...document.querySelectorAll('main h2')].map(h=>h.textContent).filter(t=>/^Records for/.test(t)),placeholder:document.querySelector('.vp-msg h2')?.textContent??null,tag:document.querySelector('.vp-msg .tag')?.textContent??null,openJobs:document.querySelectorAll('.records-summary .eq-current-card').length})");
  // ---------------------------------------------------------------- F7 EQ Jobs: target wording and the Add special job dialog
  await b.goto(env.ORIGIN + '/eq-maintenance/eq/jobs/special'); await waitFor("document.querySelector('.work-card')"); await sleep(400);
  P.f7.cardTargets = await b.eval("[...new Set([...document.querySelectorAll('.work-card .target')].map(t=>t.textContent))].slice(0,6)");
  await b.eval("[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Add special job').click()"); await waitFor("document.querySelector('dialog[open]')"); await sleep(300);
  const create = "[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>/Create job/.test(x.textContent))";
  P.f7.createDisabledWhenEmpty = await b.eval(`${create}?.disabled ?? null`);
  await b.eval(`${create}?.click()`); await sleep(400);
  P.f7.afterEmptySubmit = await b.eval("({summary:document.querySelector('dialog[open] .err-summary')?.innerText.replace(/\\s+/g,' ').slice(0,200)??null,fieldErrors:document.querySelectorAll('dialog[open] .err').length,focusOnSummary:document.activeElement?.classList.contains('err-summary')??false})");
  await b.eval("(()=>{const s=document.querySelector('dialog[open] select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'QC');s.dispatchEvent(new Event('change',{bubbles:true}))})()"); await sleep(300);
  P.f7.equipmentOptions = await b.eval("[...[...document.querySelectorAll('dialog[open] select')][1].options].map(o=>o.textContent).slice(0,6)");
  await b.eval("[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>x.textContent.trim()==='Cancel').click()"); await sleep(400);
  P.f7.guard = await b.eval("({dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.querySelector('h2')?.textContent),focus:document.activeElement?.textContent.trim()??null})");
  await b.eval("[...document.querySelectorAll('dialog[open] button')].find(x=>x.textContent.trim()==='Discard changes')?.click()"); await sleep(300);
  // ---------------------------------------------------------------- F5 / Q1 Technical data
  const td = await env.need('eq', 'GET', '/eq/technical-data');
  P.q1 = { conflicts: td.items.filter((i) => i.conflict).map((i) => i.code), agreeing: ['hoist-speed-65t', 'hoist-speed-empty', 'boom-hoisting-time'].map((c) => ({ code: c, conflict: td.items.find((i) => i.code === c)?.conflict ?? null })) };
  await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn('admin', '/eq/jobs/technical'); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')");
  await b.eval("(()=>{const s=document.getElementById('tech-show');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'conflicts');s.dispatchEvent(new Event('change',{bubbles:true}))})()"); await sleep(400);
  P.f5 = { adminConflictAction: await b.eval("[...document.querySelectorAll('[data-testid=technical-data] tr[data-param]')].filter(r=>r.innerText.includes('Unresolved conflict')).map(r=>r.querySelector('td:last-child').innerText.trim()).slice(0,3)") };
  // ---------------------------------------------------------------- F6 Admin
  await b.goto(env.ORIGIN + '/eq-maintenance/admin/eq/equipment'); await waitFor("document.querySelector('[data-testid=equipment-table] tbody tr')"); await sleep(400);
  P.f6 = await b.eval("({nav:[...document.querySelectorAll('.admin-subnav a')].map(a=>a.textContent.trim()),columns:[...document.querySelectorAll('[data-testid=equipment-table] thead th')].map(t=>t.textContent.trim()),actions:[...new Set([...document.querySelectorAll('[data-testid=equipment-table] tbody button')].map(b=>b.textContent.replace(/\\s+for .*| SYN.*$/,'').trim()))]})");
  await b.goto(env.ORIGIN + '/eq-maintenance/admin/fac/lists'); await waitFor("document.querySelector('main h1')"); await sleep(400);
  P.f6.facListsLink = await b.eval("({path:location.pathname,title:document.querySelector('main h1')?.textContent})");
} catch (e) { P.error = String(e.stack ?? e.message).slice(0, 800); }
finally { cleanup = await env.stop(); }
P.cleanup = cleanup;
writeJson(path.resolve(outFile), P);
console.log(JSON.stringify(P, null, 2));
if (P.error) process.exitCode = 1;
