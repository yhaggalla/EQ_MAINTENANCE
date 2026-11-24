// U2 parity review REPEAT, follow-up probe: (1) the D-380 Q1 edge rule on this disposable DB (first probe used a wrong table name);
// (2) the Add special job unsaved-changes guard with REAL mouse clicks and key presses (the first probe used synthetic JS clicks, which give
// Chrome no user activation, so Chrome's close-watcher anti-abuse rules applied). Reviewer-owned; ports 5475/5476, CDP 9475.
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { startEnv, seedStandard, sleep, writeJson } from '../../tools/p11/harness.mjs';
import { seedShowcase } from '../../tools/repair-u2/showcase.mjs';

const [outDir] = process.argv.slice(2);
const R = { started: new Date().toISOString(), checks: [] };
const check = (id, title, pass, detail) => { R.checks.push({ id, title, pass: !!pass, detail }); console.log(`${pass ? 'PASS' : 'FAIL'} ${id} ${title} ${JSON.stringify(detail).slice(0, 600)}`); };
const env = await startEnv({ tag: 'U2Rep2', portalPort: 5475, hostPort: 5476 });
let cleanup;
try {
  const { byCode } = await seedStandard(env);
  await seedShowcase(env, byCode);
  const qc1 = byCode['SYN-QC01'].id;
  // ------------------------------------------------ (1) Q1 edge rule
  const sql = (q) => { const r = spawnSync('sqlcmd', ['-S', `(localdb)\\${env.LOCALDB}`, '-d', env.DB, '-E', '-b', '-h', '-1', '-W', '-Q', 'SET NOCOUNT ON; ' + q], { encoding: 'utf8' }); return (r.stdout + r.stderr).trim(); };
  R.before = sql("SELECT ParameterCode + '|' + CONVERT(varchar(30),NumericValue) + '|' + ISNULL(Unit,'') + '|' + ISNULL(Condition,'<blank>') FROM eq.ParameterObservation WHERE ParameterCode IN ('hoist-speed-65t','hoist-speed-empty','boom-hoisting-time') ORDER BY ParameterCode");
  // hoist-speed-65t: the blank observation gets a DIFFERENT non-blank condition -> conflict expected everywhere.
  R.upd1 = sql("UPDATE eq.ParameterObservation SET Condition = N'Reviewer test: different stated condition' WHERE ParameterCode = 'hoist-speed-65t' AND (Condition IS NULL OR LTRIM(RTRIM(Condition)) = ''); SELECT @@ROWCOUNT");
  // boom-hoisting-time: the blank observation gets the SAME condition (plus a trailing space) -> still agreeing.
  R.upd2 = sql("UPDATE o SET Condition = x.c + N' ' FROM eq.ParameterObservation o CROSS APPLY (SELECT TOP 1 y.Condition AS c FROM eq.ParameterObservation y WHERE y.ParameterCode = o.ParameterCode AND y.Condition IS NOT NULL AND LTRIM(RTRIM(y.Condition)) <> '') x WHERE o.ParameterCode = 'boom-hoisting-time' AND (o.Condition IS NULL OR LTRIM(RTRIM(o.Condition)) = ''); SELECT @@ROWCOUNT");
  // hoist-speed-empty: stays one blank + one stated (unchanged control).
  R.after = sql("SELECT ParameterCode + '|' + CONVERT(varchar(30),NumericValue) + '|' + ISNULL(Unit,'') + '|' + ISNULL(Condition,'<blank>') FROM eq.ParameterObservation WHERE ParameterCode IN ('hoist-speed-65t','hoist-speed-empty','boom-hoisting-time') ORDER BY ParameterCode");
  const td = await env.need('eq', 'GET', '/eq/technical-data'); const modelId = td.model?.id ?? td.models?.[0]?.id;
  const j = (c) => td.items.find((i) => i.code === c);
  const adm = await env.need('admin', 'GET', `/equipment-models/${modelId}/parameters`); const admList = adm.items ?? adm.parameters ?? adm;
  const a = (c) => admList.find((p) => p.code === c);
  const crane = await env.need('eq', 'GET', `/equipment/${qc1}/current-state/technical?scope=equipment`); const cr = (c) => crane.parameters.find((p) => p.code === c);
  const recDiff = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId, parameterCode: 'hoist-speed-65t', value: '75', reason: 'Reviewer edge-case probe', sourceNote: null, expectedCurrentValueId: null });
  const recDiffAdmin = await env.api('admin', 'POST', '/eq/technical-data/values', { modelId, parameterCode: 'hoist-speed-65t', value: '75', reason: 'Reviewer edge-case probe', sourceNote: null, expectedCurrentValueId: null });
  const recSame = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId, parameterCode: 'boom-hoisting-time', value: '5', reason: 'Reviewer edge-case probe', sourceNote: null, expectedCurrentValueId: null });
  const recBlank = await env.api('eq', 'POST', '/eq/technical-data/values', { modelId, parameterCode: 'hoist-speed-empty', value: '180', reason: 'Reviewer edge-case probe', sourceNote: null, expectedCurrentValueId: null });
  const d = {
    jobs: { diff: j('hoist-speed-65t')?.conflict, same: j('boom-hoisting-time')?.conflict, blank: j('hoist-speed-empty')?.conflict, conflicts: td.items.filter((i) => i.conflict).map((i) => i.code).sort() },
    admin: { diff: a('hoist-speed-65t')?.effective?.basis, same: a('boom-hoisting-time')?.effective?.basis, blank: a('hoist-speed-empty')?.effective?.basis, keys: Object.keys(a('hoist-speed-65t') ?? {}) },
    crane: { diff: cr('hoist-speed-65t')?.verification, diffValue: cr('hoist-speed-65t')?.value ?? null, same: cr('boom-hoisting-time')?.verification, blank: cr('hoist-speed-empty')?.verification },
    record: { diffEq: [recDiff.status, recDiff.body?.code ?? recDiff.body?.errorCode ?? recDiff.body?.title ?? null], diffAdmin: [recDiffAdmin.status, recDiffAdmin.body?.code ?? recDiffAdmin.body?.title ?? null], same: recSame.status, blank: recBlank.status },
  };
  check('Q1-edge', 'D-380: different non-blank conditions = conflict in Jobs/Admin/crane panel and 409 in Jobs (EQ Team and Admin); same condition and one-blank agree and can be recorded',
    d.jobs.diff === true && d.jobs.same === false && d.jobs.blank === false && d.admin.diff === 'unresolvedConflict' && d.admin.same === 'singleObservation' && d.admin.blank === 'singleObservation'
    && d.crane.diff === 'conflictingSources' && d.crane.diffValue === null && d.crane.same !== 'conflictingSources' && d.crane.blank !== 'conflictingSources' && recDiff.status === 409 && recDiffAdmin.status === 409 && recSame.status === 201 && recBlank.status === 201, d);
  R.q1 = d;
  // Admin decision path still works for the different-conditions conflict (resolvedConflict, observations kept).
  const obsIds = (a('hoist-speed-65t')?.observations ?? []).map((o) => o.id);
  const res = await env.api('admin', 'POST', '/admin/parameters/values', { parameterCode: 'hoist-speed-65t', scopeType: 'equipmentModel', scopeId: modelId, numericValue: 75, unit: 'm/min', condition: null, selectedObservationId: obsIds[0] ?? null, reason: 'Reviewer: Admin decision on the edge case' });
  const adm2 = await env.need('admin', 'GET', `/equipment-models/${modelId}/parameters`); const after = (adm2.items ?? adm2.parameters ?? adm2).find((p) => p.code === 'hoist-speed-65t');
  check('Q1-edge-admin', 'Admin decides the different-conditions conflict (basis resolvedConflict), both observations kept', res.status >= 200 && res.status < 300 && JSON.stringify(after).includes('resolvedConflict') && (after.observations?.length ?? 0) === 2, { status: res.status, body: res.status >= 300 ? res.body : undefined, effective: after?.effective, observations: after?.observations?.length });

  // ------------------------------------------------ (2) guard with real input
  const b = await env.browser({ port: 9475, gpu: 'swiftshader' });
  const { waitFor, signIn } = env.helpers(b);
  const realClick = async (expr) => { const p = await b.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); if (!p) throw new Error('no element ' + expr);
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 }); await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 }); await sleep(350); };
  const type = async (text) => { for (const ch of text) { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await sleep(150); };
  const state = () => b.eval("(()=>{const ds=[...document.querySelectorAll('dialog')].map(x=>({t:x.querySelector('h2')?.textContent,open:x.open,shown:x.open&&x.getBoundingClientRect().width>0&&getComputedStyle(x).display!=='none'&&(!x.parentElement?.closest('dialog')||x.parentElement.closest('dialog').open)}));return {dialogs:ds,focus:document.activeElement?.textContent?.trim().slice(0,30)||document.activeElement?.tagName}})()");
  const btn = (t) => `[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(t)})`;
  await b.viewport(1440, 900); await signIn('eq', '/eq/jobs/special'); await waitFor("document.querySelector('.work-card')"); await sleep(500);
  const seq = [];
  await realClick(btn('Add special job')); await waitFor("document.querySelector('dialog[open]')");
  await realClick("document.querySelector('#jf-title input, input#jf-title') ?? [...document.querySelectorAll('dialog[open] input')].find(i=>i.maxLength===200)"); await type('Draft');
  await b.key('Escape'); await sleep(300); seq.push(['Esc on form', await state()]);
  await b.key('Escape'); await sleep(300); seq.push(['Esc on guard', await state()]);
  await b.key('Escape'); await sleep(300); seq.push(['Esc on form again (no click between)', await state()]);
  await b.key('Escape'); await sleep(300); seq.push(['Esc on guard again', await state()]);
  await sleep(200); seq.push(['settled', await state()]);
  R.seqEscape = seq;
  const shownTitles = (s) => s.dialogs.filter((x) => x.shown).map((x) => x.t);
  const openTitles = (s) => s.dialogs.filter((x) => x.open).map((x) => x.t);
  check('F7-guard-esc', 'Real keys: Escape on a dirty form shows the guard; Escape on the guard keeps editing (form visible)', shownTitles(seq[0][1]).includes('Discard unsaved changes?') && JSON.stringify(shownTitles(seq[1][1])) === '["Add special job"]', seq.slice(0, 2).map(([k, s]) => [k, s.dialogs, s.focus]));
  check('F7-guard-esc-repeat', 'Real keys: repeated Escape never leaves the form invisible with an open/hidden guard (React and DOM agree)', seq.every(([, s]) => s.dialogs.every((x) => x.open === x.shown)) && (openTitles(seq[2][1]).length === 0 || shownTitles(seq[2][1]).includes('Discard unsaved changes?')), seq.slice(2).map(([k, s]) => [k, s.dialogs, s.focus]));
  // Cancel button (real click), Escape on guard, Keep editing, Discard
  await b.goto(env.ORIGIN + '/eq-maintenance/eq/jobs/special'); await waitFor("document.querySelector('.work-card')"); await sleep(400);
  await realClick(btn('Add special job')); await waitFor("document.querySelector('dialog[open]')");
  await realClick("[...document.querySelectorAll('dialog[open] input')].find(i=>i.maxLength===200)"); await type('Draft');
  await realClick(`[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>x.textContent.trim()==='Cancel')`); const c1 = await state();
  await b.key('Escape'); await sleep(300); const c2 = await state();
  await realClick(`[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>x.textContent.trim()==='Cancel')`); await realClick(btn('Keep editing')); const c3 = await state();
  await realClick(`[...document.querySelectorAll('dialog[open] .dlg-foot button')].find(x=>x.textContent.trim()==='Cancel')`); await realClick(btn('Discard changes')); const c4 = await state();
  await realClick(btn('Add special job')); await sleep(300); const c5 = await state();
  R.seqCancel = { c1, c2, c3, c4, c5 };
  check('F7-guard-cancel', 'Real clicks: Cancel -> guard (Keep editing focused); Escape -> back to form; Keep editing -> form; Discard -> closed; Add special job opens a fresh form',
    shownTitles(c1).includes('Discard unsaved changes?') && c1.focus === 'Keep editing' && JSON.stringify(shownTitles(c2)) === '["Add special job"]' && JSON.stringify(shownTitles(c3)) === '["Add special job"]' && openTitles(c4).length === 0 && JSON.stringify(shownTitles(c5)) === '["Add special job"]', R.seqCancel);
} catch (err) { R.error = String(err.stack ?? err.message).slice(0, 1500); console.log(R.error); }
finally { cleanup = await env.stop(); }
R.cleanup = cleanup;
writeJson(path.join(outDir, 'app-probe2.json'), R);
