// U2 parity review REPEAT (independent, read-only): verifies F1-F7, Q1 (incl. the D-380 edge rule) and Q2 on HEAD f02fc6f in a real
// headless Chrome on a task-owned disposable environment (own isolated build, LocalDB instance EqU2ParRep2247, ports 5471/5472, CDP 9471),
// and captures app screenshots of the changed screens. Written by the reviewer; not a repository tool.
// Usage: EQ_ARTIFACTS=... EQ_WEBROOT=... EQ_LOCALDB_INSTANCE=EqU2ParRep2247 EQ_CHROME_LOCAL_ONLY=1 node tmp/u2-parity-repeat2/app-probe.mjs <evidenceDir>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startEnv, seedStandard, sleep, writeJson } from '../../tools/p11/harness.mjs';
import { seedShowcase } from '../../tools/repair-u2/showcase.mjs';

const [outDir] = process.argv.slice(2);
if (!outDir) throw new Error('Usage: node app-probe.mjs <evidenceDir>');
const shots = path.join(outDir, 'screens', 'app'); fs.mkdirSync(shots, { recursive: true });
const R = { started: new Date().toISOString(), checks: [] };
const check = (id, title, pass, detail) => { R.checks.push({ id, title, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${title}`); };
const env = await startEnv({ tag: 'U2Rep', portalPort: 5471, hostPort: 5472 });
let cleanup;
try {
  const { byCode } = await seedStandard(env);
  await seedShowcase(env, byCode);
  const qc1 = byCode['SYN-QC01'].id, qc3 = byCode['SYN-QC03'].id, rtg = byCode['SYN-RTG01'].id, es = byCode['SYN-ES01'].id;
  const b = await env.browser({ port: 9471, gpu: 'swiftshader' });
  const { waitFor, signIn } = env.helpers(b);
  const shot = (n) => b.screenshot(path.join(shots, n + '.png'));
  const go = async (p) => { await b.goto(env.ORIGIN + '/eq-maintenance' + p); await waitFor("document.querySelector('main h1')"); };
  const click = (sel, text) => b.eval(`(()=>{const x=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(x)x.click();return !!x})()`);
  const away = async () => { await b.eval('document.activeElement?.blur()'); await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 }); };
  const LANES = "[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;return Math.round((e.scrollTop-(m?m.m42:0))*10)/10})";
  const TICK = "(()=>{const t=document.querySelector('.tick-track');const st=t?getComputedStyle(t):null;const m=st&&st.transform!=='none'?new DOMMatrixReadOnly(st.transform):null;const v=document.querySelector('.tick-view'),l=document.querySelector('.tick-list:not(.dup)');return {x:m?Math.round(-m.m41*10)/10:0,items:l?l.children.length:0,overflow:!!v&&!!l&&l.getBoundingClientRect().width>v.clientWidth+1,fits:v?.dataset.fits==='1',dupShown:[...document.querySelectorAll('.tick-list.dup')].some(d=>getComputedStyle(d).display!=='none'&&d.getBoundingClientRect().width>0),period:l?.getBoundingClientRect().width??0}})()";
  const STOPS = "(()=>{const ok=e=>e.tabIndex>=0&&!e.closest('[inert],[aria-hidden=true]');return {lanes:[...document.querySelectorAll('.discipline-lane')].map(l=>[...l.querySelectorAll('a,button,[tabindex]')].filter(ok).length),rows:[...document.querySelectorAll('.discipline-lane')].map(l=>l.querySelectorAll('.lane-list:not(.lane-duplicate) .row-link').length),ticker:[...document.querySelectorAll('.ticker a,.ticker [tabindex]')].filter(ok).length}})()";
  const WHO = "(()=>{const a=document.activeElement;return a?.closest('.proof-carousel')?'proof':a?.closest('.ticker')?'ticker':a?.closest('[data-lane]')?a.closest('[data-lane]').dataset.lane+':'+(a.closest('[data-job]')?.dataset.job??'view'):(a?.tagName?.toLowerCase()??'none')})()";

  // ---------------------------------------------------------------- F2c with the seeded (few) updates: no duplicate shown
  await b.viewport(1440, 900); await signIn('mgmt', '/fac/dashboard'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1500);
  const short = await b.eval(TICK);
  const shortVisible = await b.eval("(()=>{const v=document.querySelector('.tick-view');if(!v)return null;const w=v.getBoundingClientRect();return [...document.querySelectorAll('.tick-link')].filter(a=>{const r=a.getBoundingClientRect();return r.width>0&&r.right>w.left&&r.left<w.right&&getComputedStyle(a.closest('ol')).display!=='none'}).length})()");
  check('F2c-short', 'Ticker that fits shows each update once (copy hidden, not moving)', short.items >= 1 && !short.overflow && short.fits && !short.dupShown && shortVisible === short.items, { short, shortVisible });

  // Extra synthetic FAC updates so the ticker overflows (same method as the P09 seed; disposable DB only).
  const facJobs = (await env.need('admin', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.filter((j) => j.currentCycle?.basis === 'rolling' && j.quantity > 1 && j.status !== 'onHold');
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  for (const j of facJobs.slice(0, 6)) { const c = j.currentCycle; await env.need('admin', 'POST', `/fac/jobs/${j.id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: 1, allDone: false, workDate: today, note: 'Synthetic U2 repeat review update', photoUploadIds: [], confirmCompletion: false }, 201); }

  // ---------------------------------------------------------------- F1 keyboard model, normal 1440
  await go('/fac/dashboard'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1200); await away();
  const st = await b.eval(STOPS);
  await b.eval("document.querySelector('[data-lane=electrical] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]').focus()");
  const ids = await b.eval("[...document.querySelectorAll('[data-lane=electrical] .lane-list:not(.lane-duplicate) [data-job]')].map(l=>l.dataset.job)");
  const k0 = await b.eval(WHO); await b.key('ArrowDown'); const k1 = await b.eval(WHO); await b.key('ArrowDown'); const k2 = await b.eval(WHO); await b.key('ArrowUp'); const k3 = await b.eval(WHO);
  await b.key('End'); const k4 = await b.eval(WHO); await b.key('ArrowDown'); const k5 = await b.eval(WHO); await b.key('Home'); const k6 = await b.eval(WHO);
  const focusVisible = await b.eval("(()=>{const a=document.activeElement,s=getComputedStyle(a);return (s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>=1)||s.boxShadow!=='none'})()");
  await b.key('ArrowDown');
  const walk = []; let presses = 0; for (; presses < 40; presses++) { const w = await b.eval(WHO); walk.push(w.replace(/:.*/, '')); if (w === 'proof') break; await b.key('Tab'); }
  await b.key('Tab', { shift: true }); const back = await b.eval(WHO);
  const e = (k) => k.replace(/^electrical:/, '');
  check('F1-stops', 'One Tab stop per lane and one for the ticker (1440)', st.lanes.length === 3 && st.lanes.every((n) => n === 1) && st.ticker === 1 && st.rows.every((n) => n > 1), st);
  check('F1-arrows', 'Up/Down/Home/End move inside the lane; ends clamp', e(k0) === ids[0] && e(k1) === ids[1] && e(k2) === ids[2] && e(k3) === ids[1] && e(k4) === ids.at(-1) && e(k5) === ids.at(-1) && e(k6) === ids[0], { k: [k0, k1, k2, k3, k4, k5, k6].map(e), n: ids.length });
  check('F1-tab', 'Tab passes lane by lane, ticker, then proof; Shift+Tab returns to the ticker', walk.join(',') === 'electrical,mechanical,civil,ticker,proof' && back === 'ticker', { walk, presses, back });
  check('F1-visible', 'Focused row has a visible indicator', focusVisible);
  // Ticker keyboard
  await b.eval("document.querySelector('.tick-list:not(.dup) .tick-link[tabindex=\"0\"]').focus()");
  const tkeys = await b.eval("[...document.querySelectorAll('.tick-list:not(.dup) .tick')].map(l=>l.dataset.key)");
  const tk = async () => b.eval("document.activeElement?.closest('[data-key]')?.dataset.key??null");
  const t0 = await tk(); await b.key('ArrowRight'); const t1 = await tk(); await b.key('End'); const t2 = await tk(); await b.key('ArrowLeft'); const t3 = await tk(); await b.key('Home'); const t4 = await tk();
  check('F1-ticker', 'Ticker: one stop, Left/Right/Home/End inside', t0 === tkeys[0] && t1 === tkeys[1] && t2 === tkeys.at(-1) && t3 === tkeys.at(-2) && t4 === tkeys[0], { t: [t0, t1, t2, t3, t4], n: tkeys.length });
  // Roving survives a refresh
  await b.eval("document.querySelector('[data-lane=electrical] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]').focus()"); await b.key('ArrowDown'); await b.key('ArrowDown'); const rovingBefore = await b.eval(WHO); await away();
  await click('button', 'Refresh'); await sleep(1500);
  const rovingAfter = await b.eval("document.querySelector('[data-lane=electrical] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]')?.closest('[data-job]')?.dataset.job");
  check('F1-refresh', 'The roving row survives a refresh', e(rovingBefore) === rovingAfter, { rovingBefore, rovingAfter });
  await shot('fac-dashboard');

  // ---------------------------------------------------------------- F2 hover / Pause / speed / names
  await away(); await sleep(800);
  const laneAt = (lane) => b.eval(`(()=>{const r=document.querySelector('[data-lane=${lane}] .lane-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(r.height/2,160))}})()`);
  const order = await b.eval("[...document.querySelectorAll('.lane-viewport')].map(e=>e.closest('[data-lane]').dataset.lane)");
  const mi = order.indexOf('mechanical');
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...(await laneAt('mechanical')) }); await sleep(300);
  let a0 = await b.eval(LANES), t0x = await b.eval(TICK); await sleep(1500); let a1 = await b.eval(LANES), t1x = await b.eval(TICK);
  check('F2a-lane', 'Pointer on Mechanical stops only Mechanical; other lanes and the ticker keep moving', Math.abs(a1[mi] - a0[mi]) < 0.5 && a1.every((v, i) => i === mi || Math.abs(v - a0[i]) > 5) && Math.abs(t1x.x - t0x.x) > 5, { order, a0, a1, tick: [t0x.x, t1x.x] });
  const tickAt = await b.eval("(()=>{const r=document.querySelector('.tick-view').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...tickAt }); await sleep(300);
  a0 = await b.eval(LANES); t0x = await b.eval(TICK); await sleep(1500); a1 = await b.eval(LANES); t1x = await b.eval(TICK);
  check('F2a-ticker', 'Pointer on the ticker stops only the ticker; lanes keep moving', Math.abs(t1x.x - t0x.x) < 0.5 && a1.every((v, i) => Math.abs(v - a0[i]) > 5), { a0, a1, tick: [t0x.x, t1x.x] });
  await away(); await sleep(500);
  const s0 = { l: await b.eval(LANES), t: await b.eval(TICK), at: Date.now() }; await sleep(2500); const s1 = { l: await b.eval(LANES), t: await b.eval(TICK), at: Date.now() };
  const ld = s1.l.map((v, i) => v - s0.l[i]).filter((d) => d > 0 && d < 500).sort((x, y) => x - y); const laneSpeed = ld.length ? ld[Math.floor(ld.length / 2)] / (s1.at - s0.at) * 1000 : 0;
  const td = ((s1.t.x - s0.t.x) % s0.t.period + s0.t.period) % s0.t.period; const tickSpeed = td / (s1.at - s0.at) * 1000;
  const settings = (await env.need('mgmt', 'GET', '/fac/dashboard')).settings;
  check('F2d-speed', 'Ticker moves at about 2.5 x the lane speed (Admin setting)', s0.t.overflow && laneSpeed > 0 && tickSpeed / laneSpeed > 2.2 && tickSpeed / laneSpeed < 2.8, { laneSpeed, tickSpeed, ratio: tickSpeed / laneSpeed, adminLanePxPerS: settings?.scrollPixelsPerSecond });
  check('F2c-overflow', 'Overflowing ticker shows its loop copy', s0.t.overflow && !s0.t.fits && s0.t.dupShown, s0.t);
  await click('button', 'Pause'); await sleep(250); const p0 = await b.eval(TICK); const pl0 = await b.eval(LANES); await sleep(1500); const p1 = await b.eval(TICK); const pl1 = await b.eval(LANES);
  await click('button', 'Resume'); await away(); await sleep(800); const p2 = await b.eval(TICK);
  const resumed = ((p2.x - p1.x) % p1.period + p1.period) % p1.period;
  check('F2b-pause', 'Pause freezes ticker and lanes in place (no jump to 0); Resume continues from there', p0.x > 1 && Math.abs(p1.x - p0.x) < 0.5 && pl1.every((v, i) => Math.abs(v - pl0[i]) < 0.5) && resumed > 5 && resumed < 200, { p0: p0.x, p1: p1.x, p2: p2.x, resumed });
  await b.send('Accessibility.enable');
  const doc = await b.send('DOM.getDocument', { depth: 0 }); const nodes = await b.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: '.tick-list:not(.dup) .tick-link' });
  const names = []; for (const n of nodes.nodeIds.slice(0, 3)) names.push((await b.send('Accessibility.getPartialAXTree', { nodeId: n, fetchRelatives: false })).nodes?.[0]?.name?.value ?? null);
  check('F2e-name', 'Each ticker link has one accessible name (no repeated text)', names.length > 0 && names.every((n) => n && n.length > 8 && !/·.*·.*·/.test(n)) && (await b.eval("document.querySelectorAll('.ticker .sr-only').length")) === 0, { names });
  // Proof carousel stops on its own hover only (lanes keep moving)
  const proofAt = await b.eval("(()=>{const r=document.querySelector('.proof-carousel').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}})()");
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...proofAt }); await sleep(300); a0 = await b.eval(LANES); await sleep(1200); a1 = await b.eval(LANES);
  check('F2a-proof', 'Pointer on the proof carousel does not stop the lanes', a1.every((v, i) => Math.abs(v - a0[i]) > 3), { a0, a1 });
  await away();

  // ---------------------------------------------------------------- F1/F2 in TV mode (1920x1080)
  await b.viewport(1920, 1080); await go('/fac/dashboard?tv=1'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1500); await away(); await sleep(500);
  const tvSt = await b.eval(STOPS); const tvT = await b.eval(TICK);
  check('F1-tv', 'TV mode: one Tab stop per lane and one for the ticker', tvSt.lanes.every((n) => n === 1) && tvSt.ticker === 1, { tvSt, tvT });
  await shot('fac-dashboard-tv');
  // Static view: every row tabbable (user-accepted difference) and nothing moves
  await b.viewport(1440, 900); await go('/fac/dashboard?display=static'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1200);
  const ss = await b.eval(STOPS); const sl0 = await b.eval(LANES); const stT0 = await b.eval(TICK); await sleep(1200); const sl1 = await b.eval(LANES); const stT1 = await b.eval(TICK);
  check('F1-static', 'Static view: every row tabbable (accepted), no movement, no copies', ss.lanes.every((n, i) => n === ss.rows[i]) && sl1.every((v, i) => v === sl0[i]) && stT0.x === stT1.x && (await b.eval("document.querySelectorAll('.lane-duplicate').length")) === 0, { ss, stT0, stT1 });
  await shot('fac-dashboard-static');
  // Reduced motion: ticker still, no copy shown
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await go('/fac/dashboard'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(1000); const r0 = await b.eval(TICK); await sleep(1500); const r1 = await b.eval(TICK);
  check('F2-reduced', 'Reduced motion: ticker does not move and shows no copy', r0.x === r1.x && !r1.dupShown, { r0, r1 });
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  // Phone combined list
  await b.viewport(390, 844, true); await go('/fac/dashboard'); await waitFor("document.querySelector('.combined-list')"); await sleep(800);
  check('FDB-phone', 'Phone: combined list, rows tabbable, no lane tracks', (await b.eval("document.querySelectorAll('.discipline-lane').length===0&&[...document.querySelectorAll('.combined-list .row-link')].every(a=>a.tabIndex===0)")), null);
  await shot('fac-dashboard-phone');

  // ---------------------------------------------------------------- F3 phone Details drawer
  await signIn('eq', `/eq/equipment/${qc1}`); await waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'", 60000); await sleep(600);
  const where = "({open:!!document.querySelector('#equipment-details.open'),focus:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim().slice(0,30),inDrawer:!!document.activeElement.closest('#equipment-details')})";
  await b.eval("document.querySelector('button.drawer-btns[aria-controls=equipment-details]').focus()"); await b.key('Enter'); await sleep(400);
  const d1 = await b.eval(where); await shot('equipment-qc-phone-details'); await b.key('Escape'); await sleep(300); const d2 = await b.eval(where);
  check('F3-escape', 'Opening by keyboard moves focus into the drawer; Escape closes and returns focus to Details', d1.open && d1.inDrawer && !d2.open && d2.focus === 'Details', { d1, d2 });
  // Escape with a search term clears the search first
  await b.eval("document.querySelector('button.drawer-btns[aria-controls=equipment-details]').focus()"); await b.key('Enter'); await sleep(400);
  await b.eval("document.getElementById('panel-search').focus()"); await b.eval("(()=>{const i=document.getElementById('panel-search');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'zz');i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await sleep(200);
  await b.key('Escape'); await sleep(250); const d3 = { ...(await b.eval(where)), term: await b.eval("document.getElementById('panel-search').value") };
  await b.key('Escape'); await sleep(250); const d4 = await b.eval(where);
  check('F3-search', 'With a search term, Escape clears the search first, the next Escape closes the drawer', d3.open && d3.term === '' && !d4.open && d4.focus === 'Details', { d3, d4 });
  // Click scrim closes
  await click('button', 'Details'); await sleep(300); await b.eval("document.querySelector('.scrim.on')?.click()"); await sleep(300);
  check('F3-scrim', 'Scrim closes the drawer', !(await b.eval("!!document.querySelector('#equipment-details.open')")), null);

  // ---------------------------------------------------------------- Q2 / F7 crane panel (desktop)
  await b.viewport(1440, 900); await go(`/eq/equipment/${qc1}`); await waitFor("document.querySelector('.sp-line')", 60000); await sleep(600);
  const q2 = await b.eval("(()=>{const f=document.querySelector('.spare-flags'),s=document.querySelector('#equipment-details .panel-search');return {inHead:!!f?.closest('.sp-head'),beforeSearch:!!(f&&s&&(f.compareDocumentPosition(s)&Node.DOCUMENT_POSITION_FOLLOWING)),chips:[...(f?.querySelectorAll('button')??[])].map(b=>b.textContent.trim()),bodyChips:document.querySelectorAll('.sp-body .spare-flags').length}})()");
  check('Q2', 'Spare counts in the panel head, before the search (U1)', q2.inHead && q2.beforeSearch && q2.bodyChips === 0 && q2.chips.length >= 1, q2);
  const lines = await b.eval("[...document.querySelectorAll('.sp-line')].slice(0,8).map(l=>({name:l.querySelector('.sp-line-name')?.textContent??'',path:l.querySelector('.sp-line-path')?.textContent.trim()??null}))");
  check('F7-spare', 'Spare lines show names; no "01 / 011" code paths', lines.length > 0 && lines.every((l) => !/^\d{2} \/ \d{3}/.test(l.path ?? '') && !/\(.*>.*\)/.test(l.name)), { lines });
  // Chip filter works
  const chipTry = await b.eval("(()=>{const c=[...document.querySelectorAll('.spare-flags button')].find(b=>/overdue|due soon/i.test(b.textContent)&&!/^0 /.test(b.textContent.trim()));if(!c)return null;const before=document.querySelectorAll('.sp-line').length;c.click();return {chip:c.textContent.trim(),before}})()");
  await sleep(300); const chipAfter = await b.eval("({lines:document.querySelectorAll('.sp-line').length,pressed:[...document.querySelectorAll('.spare-flags button')].filter(b=>b.getAttribute('aria-pressed')==='true').map(b=>b.textContent.trim())})");
  check('Q2-filter', 'A count chip filters the lines (one choice)', !chipTry || (chipAfter.lines <= chipTry.before && chipAfter.pressed.length === 1), { chipTry, chipAfter });
  await shot('equipment-qc');
  await go(`/eq/equipment/${qc1}?panel=special`); await sleep(1500);
  const craneJobMeta = await b.eval("[...document.querySelectorAll('#current-state .eq-current-card, #current-state li')].slice(0,4).map(x=>x.innerText.replace(/\\s+/g,' ').slice(0,120))");
  R.craneSpecialCards = craneJobMeta;

  // ---------------------------------------------------------------- F4 RTG / ES / QC03
  const ph = "({h:document.querySelector('.vp-msg h2')?.textContent??null,tag:document.querySelector('.vp-msg .tag')?.textContent??null,records:[...document.querySelectorAll('main h2')].map(h=>h.textContent).filter(t=>/^Records for/.test(t)),recNote:document.querySelector('.records-summary p')?.textContent??null,cards:document.querySelectorAll('.records-summary li').length,canvas:document.querySelectorAll('canvas').length,tabs:document.querySelectorAll('[role=tab]').length})";
  await go(`/eq/equipment/${rtg}`); await waitFor("document.querySelector('.records-summary')"); await sleep(1500); const f4r = await b.eval(ph); await shot('equipment-rtg');
  await go(`/eq/equipment/${es}`); await waitFor("document.querySelector('.records-summary')"); await sleep(1500); const f4e = await b.eval(ph); await shot('equipment-es');
  await go(`/eq/equipment/${qc3}`); await sleep(2000); const f4q = await b.eval(ph);
  const ok4 = (x, code) => x.h === '3D view not available in stage 1' && x.tag === 'Type icon only, not a model' && x.records[0] === `Records for ${code}` && /History is in Jobs; 3D is not available/.test(x.recNote ?? '') && x.cards <= 4 && x.canvas === 0;
  check('F4-rtg', 'RTG: U1 placeholder, tag and "Records for <code>" card', ok4(f4r, 'SYN-RTG01'), f4r);
  check('F4-es', 'ES: U1 placeholder, tag and "Records for <code>" card', ok4(f4e, 'SYN-ES01'), f4e);
  check('F4-qc3', 'QC without verified model: "No verified model association", no records card, no canvas', f4q.h === 'No verified model association' && f4q.records.length === 0 && f4q.canvas === 0, f4q);

  // ---------------------------------------------------------------- F7 EQ Jobs: targets, dialog validation and guard
  await go('/eq/jobs/special'); await waitFor("document.querySelector('.work-card')"); await sleep(600);
  const targets = await b.eval("[...new Set([...document.querySelectorAll('.work-card .target')].map(t=>t.textContent.trim()))].slice(0,8)");
  check('F7-target', 'Job cards use U1 target wording (Whole equipment (<code>), Whole fleet · <type>, Name (code) / ...)', targets.length > 0 && targets.every((t) => /^Whole equipment \(SYN-[A-Z]+\d+\)$|^Whole fleet · (QC|RTG|ES)$|\(\d{2,3}\)/.test(t)), { targets });
  await click('button', 'Add special job'); await waitFor("document.querySelector('dialog[open]')"); await sleep(300);
  const create = "[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>/Create job/.test(x.textContent))";
  const createEnabled = await b.eval(`!${create}.disabled`);
  await b.eval(`${create}.click()`); await sleep(400);
  const errs = await b.eval("({summary:document.querySelector('dialog[open] .err-summary')?.innerText.replace(/\\s+/g,' ').slice(0,200)??null,fieldErrors:document.querySelectorAll('dialog[open] .err').length,invalid:document.querySelectorAll('dialog[open] [aria-invalid=true]').length,focus:document.activeElement?.className??''})");
  await shot('jobs-special-add-errors');
  check('F7-validate', 'Create job enabled; empty submit shows a focused error summary and field errors, sends nothing', createEnabled && /Nothing was saved/.test(errs.summary ?? '') && errs.fieldErrors >= 3 && /err-summary/.test(errs.focus), errs);
  await b.eval("(()=>{const s=document.querySelector('dialog[open] select');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'QC');s.dispatchEvent(new Event('change',{bubbles:true}))})()"); await sleep(300);
  const opts = await b.eval("[...[...document.querySelectorAll('dialog[open] select')][1].options].map(o=>o.textContent)");
  check('F7-nomodel', 'Equipment without a verified model is marked "(no verified model)"', opts.includes('SYN-QC03 (no verified model)') && opts.includes('SYN-QC01'), { opts });
  await b.eval("(()=>{const i=document.querySelector('#jf-title input, input#jf-title, dialog[open] input[maxlength=\"200\"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'Draft title');i.dispatchEvent(new Event('input',{bubbles:true}))})()"); await sleep(200);
  await click('dialog[open] .dlg-foot button', 'Cancel'); await sleep(400);
  const g1 = await b.eval("({dialogs:[...document.querySelectorAll('dialog[open]')].map(d=>d.querySelector('h2')?.textContent),focus:document.activeElement?.textContent.trim()??null})");
  await shot('jobs-special-discard-guard');
  await b.key('Escape'); await sleep(300); const g2 = await b.eval("[...document.querySelectorAll('dialog[open]')].map(d=>d.querySelector('h2')?.textContent)");
  await b.key('Escape'); await sleep(300); const g3 = await b.eval("[...document.querySelectorAll('dialog[open]')].map(d=>d.querySelector('h2')?.textContent)");
  await click('dialog[open] button', 'Discard changes'); await sleep(300); const g4 = await b.eval("document.querySelectorAll('dialog[open]').length");
  check('F7-guard', 'Cancel with input asks "Discard unsaved changes?" (Keep editing focused); Escape keeps editing; Escape on the form asks again; Discard closes', g1.dialogs.includes('Discard unsaved changes?') && g1.focus === 'Keep editing' && g2.length === 1 && g2[0] === 'Add special job' && g3.includes('Discard unsaved changes?') && g4 === 0, { g1, g2, g3, g4 });
  await click('button', 'Add special job'); await waitFor("document.querySelector('dialog[open]')"); await sleep(200); await click('dialog[open] .dlg-foot button', 'Cancel'); await sleep(300);
  check('F7-noguard', 'Cancel with nothing entered closes at once', (await b.eval("document.querySelectorAll('dialog[open]').length")) === 0, null);

  // ---------------------------------------------------------------- Q1 rule (API) and the D-380 edge case on this disposable DB
  const tdRead = async (who) => env.need(who, 'GET', '/eq/technical-data');
  const td0 = await tdRead('eq');
  const conflicts0 = td0.items.filter((i) => i.conflict).map((i) => i.code).sort();
  const known = ['hoist-speed-65t', 'hoist-speed-empty', 'boom-hoisting-time'].map((c) => ({ c, conflict: td0.items.find((i) => i.code === c)?.conflict }));
  check('Q1-reference', 'Reference data: exactly 3 conflicts; the 3 one-blank-condition cases agree', JSON.stringify(conflicts0) === JSON.stringify(['gantry-speed', 'mh-service-crane-capacity', 'trolley-motor-power']) && known.every((k) => k.conflict === false), { conflicts0, known, model: td0.model?.id ?? td0.modelId ?? null });
  R.tdKeys = Object.keys(td0);
  const sql = (q) => spawnSync('sqlcmd', ['-S', `(localdb)\\${env.LOCALDB}`, '-d', env.DB, '-E', '-b', '-h', '-1', '-W', '-Q', 'SET NOCOUNT ON; ' + q], { encoding: 'utf8' });
  const obsQ = sql("SELECT o.ParameterCode + '|' + ISNULL(CONVERT(varchar(30),o.NumericValue),'') + '|' + ISNULL(o.Unit,'') + '|' + ISNULL(o.Condition,'<blank>') FROM ParameterObservations o WHERE o.ParameterCode IN ('hoist-speed-65t','boom-hoisting-time') ORDER BY o.ParameterCode, o.Condition");
  R.q1ObservationsBefore = { out: obsQ.stdout.trim().split(/\r?\n/), err: obsQ.stderr.trim(), status: obsQ.status };
  // Edge case 1: give the blank observation of hoist-speed-65t a different non-blank condition -> must become a conflict everywhere.
  const up = sql("UPDATE ParameterObservations SET Condition = N'Reviewer test: different stated condition' WHERE ParameterCode = 'hoist-speed-65t' AND (Condition IS NULL OR LTRIM(RTRIM(Condition)) = ''); SELECT @@ROWCOUNT");
  // Edge case 2: give the blank observation of boom-hoisting-time the SAME condition as the other one (trailing space) -> must still agree.
  const up2 = sql("UPDATE o SET Condition = x.Condition + N' ' FROM ParameterObservations o CROSS APPLY (SELECT TOP 1 Condition FROM ParameterObservations y WHERE y.ParameterCode = o.ParameterCode AND y.Condition IS NOT NULL AND LTRIM(RTRIM(y.Condition)) <> '') x WHERE o.ParameterCode = 'boom-hoisting-time' AND (o.Condition IS NULL OR LTRIM(RTRIM(o.Condition)) = ''); SELECT @@ROWCOUNT");
  R.q1Updates = { up: up.stdout.trim() || up.stderr.trim(), up2: up2.stdout.trim() || up2.stderr.trim() };
  const td1 = await tdRead('eq'); const it1 = td1.items.find((i) => i.code === 'hoist-speed-65t'), it2 = td1.items.find((i) => i.code === 'boom-hoisting-time');
  const modelId = it1?.modelId ?? td1.model?.id ?? td1.modelId ?? (td1.models?.[0]?.id) ?? null;
  const adm = modelId ? await env.need('admin', 'GET', `/equipment-models/${modelId}/parameters`) : null;
  const admItems = adm ? (adm.items ?? adm.parameters ?? adm) : [];
  const admRow = (c) => Array.isArray(admItems) ? admItems.find((p) => p.code === c) : null;
  const crane = await env.need('eq', 'GET', `/equipment/${qc1}/current-state/technical?scope=equipment`);
  const craneRows = crane.parameters ?? crane.rows ?? crane.items ?? [];
  const craneRow = (c) => Array.isArray(craneRows) ? craneRows.find((p) => p.code === c) : null;
  const rec = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId, parameterCode: 'hoist-speed-65t', value: '75', reason: 'Reviewer edge-case probe', sourceNote: null, expectedCurrentValueId: null });
  const recOk = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId, parameterCode: 'boom-hoisting-time', value: '5', reason: 'Reviewer edge-case probe (agreeing)', sourceNote: null, expectedCurrentValueId: null });
  R.q1Edge = { modelId, jobs: { diffCond: it1?.conflict, sameCond: it2?.conflict }, admin: { diffCond: admRow('hoist-speed-65t')?.effective?.basis ?? admRow('hoist-speed-65t')?.basis ?? null, sameCond: admRow('boom-hoisting-time')?.effective?.basis ?? null },
    crane: { diffCond: craneRow('hoist-speed-65t')?.verification ?? null, sameCond: craneRow('boom-hoisting-time')?.verification ?? null, keys: Object.keys(crane) }, recordConflict: { status: rec.status, body: rec.body?.code ?? rec.body?.type ?? rec.body }, recordAgreeing: { status: recOk.status } };
  check('Q1-edge', 'D-380: equal value/unit with two different non-blank conditions is a conflict in Jobs, Admin and the crane panel, refused (409) in Jobs; same condition still agrees and can be recorded',
    it1?.conflict === true && it2?.conflict === false && R.q1Edge.admin.diffCond === 'unresolvedConflict' && R.q1Edge.admin.sameCond !== 'unresolvedConflict' && R.q1Edge.crane.diffCond === 'conflictingSources' && R.q1Edge.crane.sameCond !== 'conflictingSources' && rec.status === 409 && recOk.status >= 200 && recOk.status < 300, R.q1Edge);

  // ---------------------------------------------------------------- F5 Technical data actions
  await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn('admin', '/eq/jobs/technical'); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')");
  await b.eval("(()=>{const s=document.getElementById('tech-show');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'conflicts');s.dispatchEvent(new Event('change',{bubbles:true}))})()"); await sleep(500);
  const adminActions = await b.eval("[...document.querySelectorAll('[data-testid=technical-data] tr[data-param]')].filter(r=>r.innerText.includes('Unresolved conflict')).map(r=>({p:r.dataset.param,a:r.querySelector('td:last-child').innerText.trim()}))");
  await shot('jobs-technical-admin-conflicts');
  await b.eval("[...document.querySelectorAll('[data-testid=technical-data] tr[data-param=\"gantry-speed\"] button')].find(x=>/Resolve/.test(x.textContent))?.click()"); await sleep(500);
  const resolveDlg = await b.eval("({title:document.querySelector('dialog[open] h2')?.textContent??null,text:document.querySelector('dialog[open]')?.innerText.replace(/\\s+/g,' ').slice(0,400)??null})");
  await shot('jobs-technical-resolve-dialog');
  await b.key('Escape'); await sleep(300);
  check('F5-admin', 'Admin: "Resolve..." on every unresolved conflict opens the Admin decision dialog listing the observations', adminActions.length >= 3 && adminActions.every((a) => /^Resolve\.\.\.|^Revise decision/.test(a.a)) && /Resolve source conflict/.test(resolveDlg.title ?? '') && /46/.test(resolveDlg.text ?? '') && /45\.5/.test(resolveDlg.text ?? ''), { adminActions, resolveDlg });
  await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn('eq', '/eq/jobs/technical'); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')");
  await b.eval("(()=>{const s=document.getElementById('tech-show');Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(s,'conflicts');s.dispatchEvent(new Event('change',{bubbles:true}))})()"); await sleep(500);
  const eqActions = await b.eval("[...document.querySelectorAll('[data-testid=technical-data] tr[data-param]')].filter(r=>r.innerText.includes('Unresolved conflict')).map(r=>r.querySelector('td:last-child').innerText.trim())");
  check('F5-eqteam', 'EQ Team: conflicts show "Admin decision" (no Resolve)', eqActions.length >= 3 && eqActions.every((a) => a === 'Admin decision'), { eqActions });
  const eqAdminPath = await env.api('eq', 'POST', '/admin/parameters/values', { parameterCode: 'gantry-speed', scopeType: 'equipmentModel', scopeId: modelId, value: '46', reason: 'x' });
  check('F5-authz', 'EQ Team cannot use the Admin decision endpoint (403)', eqAdminPath.status === 403, { status: eqAdminPath.status });

  // ---------------------------------------------------------------- F6 Admin
  await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn('admin', '/admin/eq/equipment'); await waitFor("document.querySelector('[data-testid=equipment-table] tbody tr')"); await sleep(500);
  const f6 = await b.eval("({nav:[...document.querySelectorAll('.admin-subnav a')].map(a=>a.textContent.trim()),columns:[...document.querySelectorAll('[data-testid=equipment-table] thead th')].map(t=>t.textContent.trim()),rows:[...document.querySelectorAll('[data-testid=equipment-table] tbody tr')].map(r=>[...r.cells].map(c=>c.innerText.replace(/\\s+/g,' ').trim()))})");
  await shot('admin-equipment');
  check('F6-nav', 'Admin navigation as in U1 (11 entries, Lists and settings, Access matrix only)', f6.nav.length === 11 && f6.nav.includes('Lists and settings') && !f6.nav.includes('Lists') && !f6.nav.includes('Audit') && f6.nav.at(-1) === 'Access matrix', { nav: f6.nav });
  check('F6-register', 'Register columns Code/Type/Model association/Status/Lifecycle/Open jobs/Actions; inline Associate model... / Retire', f6.columns.join('|') === 'Code|Type|Model association|Status|Lifecycle|Open jobs|Actions' && f6.rows.some((r) => /Associate model/.test(r.at(-1))) && f6.rows.some((r) => /Retire/.test(r.at(-1))), { columns: f6.columns, rows: f6.rows.slice(0, 8) });
  const assoc = await b.eval("(()=>{const x=[...document.querySelectorAll('[data-testid=equipment-table] tbody button')].find(b=>/Associate model/.test(b.textContent));x?.click();return !!x})()"); await sleep(500);
  const assocDlg = await b.eval("document.querySelector('dialog[open]')?.innerText.replace(/\\s+/g,' ').slice(0,300)??null"); await shot('admin-associate-dialog'); await b.key('Escape'); await sleep(300);
  check('F6-associate', 'Associate model... opens a dialog', assoc && !!assocDlg, { assocDlg });
  await go('/admin/fac/lists'); await sleep(800);
  const lists = await b.eval("({path:location.pathname,h1:document.querySelector('main h1')?.textContent})"); await shot('admin-fac-lists-and-settings');
  check('F6-lists', '/admin/fac/lists redirects to the one "Lists and settings" page', lists.path.endsWith('/admin/fac/settings'), lists);
  await go('/admin/access'); await sleep(800);
  const audit = await b.eval("!![...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Full Admin audit log')"); await shot('admin-access');
  check('F6-audit', 'Admin audit log reachable from Access (accepted extra)', audit, null);

  const errors = b.errors().filter((x) => !/status of 40[134] |net::ERR_ABORTED/.test(x));
  check('Z1', 'No browser exceptions', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (err) { R.error = String(err.stack ?? err.message).slice(0, 1500); console.log(R.error); }
finally { cleanup = await env.stop(); }
R.cleanup = cleanup; R.finished = new Date().toISOString();
R.summary = { pass: R.checks.filter((c) => c.pass).length, fail: R.checks.filter((c) => !c.pass).map((c) => c.id) };
writeJson(path.join(outDir, 'app-probe.json'), R);
console.log(JSON.stringify(R.summary));
if (R.error || R.summary.fail.length) process.exitCode = 1;
