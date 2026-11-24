// Repair-U2b behaviour probe (task-owned environment only): lane behaviours of the transform track not covered by the P09/P11 drivers.
// B1 a TV-mode switch keeps the row at each lane's top edge; B2 a refresh that changes data (real FAC progress through the API) keeps it;
// B3 a short filtered lane shows each job once (no visible loop copy) and does not move; B4 reduced motion: the wheel moves one whole page
// down and back; B5 hover pauses only the hovered lane (Repair-U2c) and leaving resumes it; Z1 no browser exceptions.
// Usage: EQ_ARTIFACTS=... EQ_WEBROOT=... EQ_LOCALDB_INSTANCE=<task instance> EQ_CHROME_LOCAL_ONLY=1 node tools/repair-u2b/probe-behaviour.mjs <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, writeJson, colomboToday } from '../p11/harness.mjs';

const outDir = path.resolve(process.argv[2] ?? 'tmp/repair-u2b/behaviour'); fs.mkdirSync(outDir, { recursive: true });
const results = []; const check = (id, name, ok, detail = {}) => { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };
const OFFSETS = "[...document.querySelectorAll('.lane-viewport')].map(e=>{const t=e.querySelector('.lane-track');const m=t?new DOMMatrixReadOnly(getComputedStyle(t).transform):null;return +(e.scrollTop-(m?m.m42:0)).toFixed(2)})";
// For each lane: the main-list row whose box crosses the viewport's top edge, and how far above the edge it starts (in that lane's rows).
const TOP_ROWS = "[...document.querySelectorAll('.lane-viewport')].map(v=>{const top=v.getBoundingClientRect().top;const r=[...v.querySelectorAll('.lane-list:not(.lane-duplicate) > [data-job]'),...v.querySelectorAll('.lane-duplicate > [data-job]')].find(n=>{const b=n.getBoundingClientRect();return b.bottom>top+0.5});if(!r)return null;const b=r.getBoundingClientRect();return {id:r.dataset.job,fraction:+((top-b.top)/b.height).toFixed(3)}})";
let env; const summary = {};
try {
  env = await startEnv({ tag: 'U2BBEH', portalPort: 5385, hostPort: 5386 });
  await seedStandard(env);
  const b = await env.browser({ port: 9413, gpu: 'hardware', width: 1920, height: 1080 });
  const h = env.helpers(b);
  const away = async () => { await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1910, y: 5 }); await b.eval('document.activeElement?.blur()'); };
  await h.signIn('mgmt', '/fac/dashboard'); await h.waitFor("document.querySelector('.dashboard-job')", 30000); await away(); await b.wait(4000);

  // B1: pause, then switch to TV mode and back; the top-edge row of every lane stays the same (row height changes in TV).
  await b.clickText('button', 'Pause'); await b.wait(400);
  const t0 = await b.eval(TOP_ROWS); const rowH0 = await b.eval("document.querySelector('.dashboard-job').getBoundingClientRect().height");
  await b.clickText('button', 'TV mode'); await h.waitFor("document.body.classList.contains('dashboard-tv')"); await b.wait(1200); await away();
  const t1 = await b.eval(TOP_ROWS); const rowH1 = await b.eval("document.querySelector('.dashboard-job').getBoundingClientRect().height");
  check('B1', 'A TV-mode switch keeps the row at each lane\'s top edge (row height changes)', Math.abs(rowH1 - rowH0) > 5 && t0.every((r, i) => r && t1[i] && r.id === t1[i].id && Math.abs(r.fraction - t1[i].fraction) < 0.05), { rowH0, rowH1, t0, t1 });
  await b.screenshot(path.join(outDir, 'b1-tv-after-switch.png'));

  // B2: real FAC progress (API) then Refresh while paused; the data changes and each lane's top-edge row stays in place.
  const jobs = (await env.need('mgmt', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items.filter((j) => j.status !== 'onHold' && j.currentCycle && (j.quantity ?? 1) > 2 && j.currentCycle.basis !== 'runningHours');
  const before = await b.eval(TOP_ROWS); const etagRows = await b.eval("document.querySelectorAll('.lane-list:not(.lane-duplicate) .dashboard-job').length");
  const changed = [];
  for (const j of jobs.slice(0, 3)) { const c = j.currentCycle; const r = await env.api('fac', 'POST', `/fac/jobs/${j.id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: 1, allDone: false, workDate: colomboToday(), note: 'Synthetic Repair-U2b anchoring update', photoUploadIds: [], confirmCompletion: false, nextDueOn: null }); changed.push({ id: j.id, status: r.status }); }
  const textBefore = await b.eval(`[${changed.map((c) => JSON.stringify(c.id)).join(',')}].map(id=>document.querySelector('.lane-list:not(.lane-duplicate) [data-job="'+id+'"]')?.innerText??null)`);
  await b.clickText('button', 'Refresh'); await h.waitFor(`[${changed.map((c) => JSON.stringify(c.id)).join(',')}].some((id,i)=>document.querySelector('.lane-list:not(.lane-duplicate) [data-job="'+id+'"]')?.innerText!==${JSON.stringify(textBefore)}[i])`, 15000); await b.wait(500);
  const after = await b.eval(TOP_ROWS);
  check('B2', 'A refresh with changed data keeps the row at each lane\'s top edge', changed.every((c) => c.status === 201) && before.every((r, i) => r && after[i] && r.id === after[i].id && Math.abs(r.fraction - after[i].fraction) < 0.02), { changed, before, after, rows: etagRows });
  await b.clickText('button', 'Exit TV mode'); await h.waitFor("!document.body.classList.contains('dashboard-tv')"); await b.clickText('button', 'Resume'); await away();

  // B3: a narrow search leaves short lanes; each job appears once and the lane does not move.
  const name = jobs[0].name;
  await h.go(`/fac/dashboard?q=${encodeURIComponent(name)}`); await h.waitFor("document.querySelector('.dashboard-job')"); await away(); await b.wait(1200);
  const s0 = await b.eval(OFFSETS); await b.wait(2000); const s1 = await b.eval(OFFSETS);
  const short = await b.eval("[...document.querySelectorAll('.lane-viewport')].map(v=>{const l=v.querySelector('.lane-list:not(.lane-duplicate)');const d=v.querySelector('.lane-duplicate');return {rows:l.querySelectorAll('[data-job]').length,fits:l.getBoundingClientRect().height<=v.clientHeight,flag:v.dataset.fits==='1',copyShown:!!d&&getComputedStyle(d).display!=='none',visibleIds:[...v.querySelectorAll('[data-job]')].filter(n=>{const r=n.getBoundingClientRect(),w=v.getBoundingClientRect();return r.height>0&&r.bottom>w.top&&r.top<w.bottom&&getComputedStyle(n.parentElement).display!=='none'}).map(n=>n.dataset.job)}})");
  check('B3', 'A short filtered lane shows each job once (no visible loop copy) and does not move', short.some((x) => x.rows > 0) && short.filter((x) => x.fits).every((x) => x.flag && !x.copyShown && new Set(x.visibleIds).size === x.visibleIds.length) && short.every((x, i) => !x.fits || Math.abs(s0[i] - s1[i]) < 0.5), { search: name, short, s0, s1 });
  await b.screenshot(path.join(outDir, 'b3-short-lanes.png'));

  // B4: reduced motion; the wheel moves one whole page down, then back to the first page.
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await h.go('/fac/dashboard'); await h.waitFor("document.querySelector('.dashboard-job')"); await away(); await b.wait(800);
  const mech = await b.eval("[...document.querySelectorAll('.lane-viewport')].findIndex(e=>e.closest('[data-lane]')?.dataset.lane==='mechanical')");
  const at = await b.eval("(()=>{const r=document.querySelector('[data-lane=mechanical] .lane-viewport').getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+Math.min(r.height/2,160))}})()");
  const viewH = await b.eval("document.querySelector('[data-lane=mechanical] .lane-viewport').clientHeight");
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at }); const r0 = await b.eval(OFFSETS);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: 120 }); await b.wait(300); const r1 = await b.eval(OFFSETS);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseWheel', ...at, deltaX: 0, deltaY: -120 }); await b.wait(300); const r2 = await b.eval(OFFSETS);
  check('B4', 'Reduced motion: the wheel moves the hovered lane by one whole page and back', Math.abs(r1[mech] - r0[mech] - viewH) < 1 && Math.abs(r2[mech] - r0[mech]) < 1 && r1.every((v, i) => i === mech || Math.abs(v - r0[i]) < 0.5), { viewH, r0, r1, r2 });
  await b.send('Emulation.setEmulatedMedia', { features: [] });

  // B5 (Repair-U2c F2, UX_SPEC s18): hover pauses only the hovered lane, the other lanes keep moving, and leaving resumes it. The
  // Repair-U2b version asserted that every lane stopped, which was the whole-board pause the U2 parity review found (F2a).
  await h.go('/fac/dashboard'); await h.waitFor("document.querySelector('.dashboard-job')"); await away(); await b.wait(1500);
  await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...at }); await b.wait(300); const p0 = await b.eval(OFFSETS); await b.wait(1500); const p1 = await b.eval(OFFSETS);
  await away(); await b.wait(1500); const p2 = await b.eval(OFFSETS);
  check('B5', 'Hover pauses only the hovered lane (the others keep moving) and leaving resumes it', Math.abs(p1[mech] - p0[mech]) < 0.5 && p1.every((v, i) => i === mech || Math.abs(v - p0[i]) > 5) && Math.abs(p2[mech] - p1[mech]) > 5, { mech, p0, p1, p2 });
  const errors = b.errors().filter((e) => !/status of 401 |net::ERR_ABORTED/.test(e)); check('Z1', 'No browser exceptions', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (e) {
  check('X', 'Probe aborted', false, { error: String(e.stack ?? e.message).slice(0, 1500) });
} finally {
  if (env) Object.assign(summary, await env.stop());
  writeJson(path.join(outDir, 'result.json'), { generatedUtc: new Date().toISOString(), webroot: process.env.EQ_WEBROOT ?? null, summary, results });
  const failed = results.filter((r) => r.result === 'FAIL').length; console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`);
  process.exit(failed ? 1 : 0);
}
