// U2 parity RE-CHECK (independent, read-only reviewer script; not part of the app or its tools).
// Real input only: CDP Input.dispatchMouseEvent / Input.dispatchKeyEvent (never JS click()). Isolated build (EQ_ARTIFACTS / EQ_WEBROOT),
// task-owned LocalDB instance (EQ_LOCALDB_INSTANCE), task ports 5491/5492 and CDP 9491. Disposable database dropped by env.stop().
// Usage: node tmp/u2-recheck-0001/recheck-probe.mjs <out.json>
import { startEnv, seedStandard, sleep, writeJson, colomboToday } from '../../tools/p11/harness.mjs';

const [outFile] = process.argv.slice(2);
const R = { started: new Date().toISOString(), checks: [], traces: {} };
const check = (id, name, ok, actual) => { R.checks.push({ id, name, status: ok ? 'PASS' : 'FAIL', actual }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}${ok ? '' : ' :: ' + JSON.stringify(actual).slice(0, 400)}`); };

const env = await startEnv({ tag: 'RecheckN1', portalPort: 5491, hostPort: 5492 });
let b;
try {
  const { byCode } = await seedStandard(env);
  const qc = byCode['SYN-QC01'];
  const job = await env.need('eq', 'POST', '/jobs', { equipmentId: qc.id, target: { level: 'equipment' }, kind: 'repair', title: 'Synthetic recheck job', initialStatus: 'pending' }, 201);
  const done = await env.need('eq', 'POST', '/jobs', { equipmentId: qc.id, target: { level: 'equipment' }, kind: 'repair', title: 'Synthetic recheck completed job', initialStatus: 'current' }, 201);
  await env.need('eq', 'POST', `/jobs/${done.id}/complete`, { version: done.version, completedOn: colomboToday(), completionNote: 'Done (synthetic recheck)', lines: [] });

  b = await env.browser({ port: 9491, gpu: 'swiftshader' });
  const { waitFor, signIn } = env.helpers(b);
  await b.viewport(1440, 900);

  // ------------------------------------------------------------------ real input helpers
  const point = async (expr) => b.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  const click = async (expr) => {
    const p = await point(expr); if (!p) return false;
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 });
    await sleep(450); return true;
  };
  const type = async (text) => { for (const ch of text) { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await sleep(200); };
  const key = async (k, code, vk, { shift = false, text, pause = 350 } = {}) => {
    const modifiers = shift ? 8 : 0;
    await b.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) });
    await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk, modifiers });
    await sleep(pause);
  };
  const esc = (pause) => key('Escape', 'Escape', 27, { pause });
  const tab = (shift = false) => key('Tab', 'Tab', 9, { shift });
  const enter = () => key('Enter', 'Enter', 13, { text: '\r' });

  const GUARD = 'Discard unsaved changes?';
  const state = () => b.eval(`(()=>{const ds=[...document.querySelectorAll('dialog')].map(x=>{const r=x.getBoundingClientRect();return {t:x.querySelector('h2')?.textContent?.trim(),open:x.open,visible:x.open&&r.width>0&&r.height>0&&getComputedStyle(x).visibility!=='hidden',parentIsBody:x.parentElement===document.body,nested:!!x.parentElement?.closest('dialog'),modal:x.matches(':modal')}});
    const a=document.activeElement;const title=document.getElementById('jf-title');
    return {dialogs:ds,open:ds.filter(d=>d.open).map(d=>d.t),focus:(a?.getAttribute('aria-label')||a?.textContent?.trim()||a?.id||a?.tagName||'').slice(0,60),focusDialog:a?.closest('dialog')?.querySelector('h2')?.textContent?.trim()??null,focusOpener:a?.dataset?.probeOpener==='1',title:title?title.value:null}})()`);
  const guard = (s) => s.dialogs.find((d) => d.t === GUARD);
  const form = (s, t) => s.dialogs.find((d) => d.t?.startsWith(t));
  const guardUp = (s, t) => !!guard(s)?.visible && guard(s).modal && guard(s).parentIsBody && !guard(s).nested && !!form(s, t)?.open && s.focus === 'Keep editing';
  const formUp = (s, t, v) => !guard(s)?.open && !!form(s, t)?.visible && s.title === v && s.focusDialog?.startsWith(t);
  const btn = (text, { starts = false, scope = 'main' } = {}) => `[...document.querySelectorAll(${JSON.stringify(scope + ' button')})].find(x=>!x.closest('dialog')&&!x.disabled&&(${starts ? `x.textContent.trim().startsWith(${JSON.stringify(text)})` : `x.textContent.trim()===${JSON.stringify(text)}`}))`;
  const byTitle = (t) => `[...document.querySelectorAll('main button')].find(x=>!x.closest('dialog')&&x.title===${JSON.stringify(t)})`;
  const inDlg = (text, dlgTitle) => `[...document.querySelectorAll('dialog[open]')].filter(d=>d.querySelector('h2')?.textContent?.trim()${dlgTitle ? `===${JSON.stringify(dlgTitle)}` : ''}).flatMap(d=>[...d.querySelectorAll('button')]).find(x=>(x.getAttribute('aria-label')||x.textContent.trim())===${JSON.stringify(text)})`;
  const mark = (expr) => b.eval(`(()=>{document.querySelectorAll('[data-probe-opener]').forEach(e=>delete e.dataset.probeOpener);const e=${expr};if(!e)return false;e.dataset.probeOpener='1';return true})()`);

  // ------------------------------------------------------------------ N1: dirty guard form, Escape x4 + buttons + reopen
  async function n1(prefix, formTitle, openerExpr, typed) {
    const tr = []; const snap = async (label) => { const s = await state(); tr.push([label, s]); return s; };
    check(`${prefix}-0`, 'Opener present', await mark(openerExpr), null);
    await click(openerExpr); await sleep(400);
    let s = await snap('opened by real click');
    check(`${prefix}-open`, 'Real click opens the form', !!form(s, formTitle)?.visible, s.open);
    await click("document.getElementById('jf-title')"); await type(typed);
    const v = (await state()).title;
    s = await snap('Escape 1'); await esc(); s = await snap('after Escape 1');
    check(`${prefix}-esc1`, 'Escape 1: guard shown (modal, child of body, not nested), Keep editing focused, form still open', guardUp(s, formTitle), s);
    await esc(); s = await snap('after Escape 2');
    check(`${prefix}-esc2`, 'Escape 2: back to the form, typed input kept, focus inside the form', formUp(s, formTitle, v), s);
    await esc(); s = await snap('after Escape 3 (no click between)');
    check(`${prefix}-esc3`, 'Escape 3: guard shown again; the form did not close past the guard', guardUp(s, formTitle), s);
    await esc(); s = await snap('after Escape 4');
    check(`${prefix}-esc4`, 'Escape 4: back to the form, input kept', formUp(s, formTitle, v), s);
    for (let i = 0; i < 9; i++) await esc(40);
    await sleep(500); s = await snap('after rapid Escape x9 (odd)');
    check(`${prefix}-rapid`, 'Rapid Escape x9 (odd): guard shown, form still open with input', guardUp(s, formTitle) && s.title === v, s);
    // Guard reachable and labelled: Tab / Shift+Tab inside the guard, accessible name and modality from the browser AX tree.
    await tab(); const t1 = await snap('Tab in guard');
    await tab(true); const t2 = await snap('Shift+Tab in guard');
    const ax = (await b.send('Accessibility.getFullAXTree', {})).nodes.filter((n) => n.role?.value === 'dialog' && !n.ignored).map((n) => ({ name: n.name?.value, modal: n.properties?.find((p) => p.name === 'modal')?.value?.value }));
    const ids = await b.eval("(()=>{const c={};document.querySelectorAll('[id]').forEach(e=>{c[e.id]=(c[e.id]||0)+1});return {discard:c['discard-title']||0,form:c['job-form-title']||0,labelledBy:[...document.querySelectorAll('dialog[open]')].map(d=>[d.getAttribute('aria-labelledby'),document.getElementById(d.getAttribute('aria-labelledby'))?.textContent?.trim()])}})()");
    check(`${prefix}-a11y`, 'Guard: Tab reaches Discard changes, Shift+Tab returns to Keep editing; AX role dialog named "Discard unsaved changes?" (modal); unique ids',
      t1.focus === 'Discard changes' && t1.focusDialog === GUARD && t2.focus === 'Keep editing' && ax.some((d) => d.name === GUARD) && ids.discard === 1 && ids.form === 1, { tab: t1.focus, shiftTab: t2.focus, ax, ids });
    // Behind the modal guard the form is inert: a real click on the title input must not move focus there.
    await click("document.getElementById('jf-title')"); s = await snap('real click on form input behind guard');
    check(`${prefix}-inert`, 'Form behind the guard is inert to a real click (guard stays, focus not in the form)', !!guard(s)?.open && s.focusDialog !== formTitle && !s.focusDialog?.startsWith(formTitle), s);
    await click(inDlg('Keep editing', GUARD)); s = await snap('real click Keep editing');
    check(`${prefix}-keep`, 'Keep editing (real click) closes the guard and returns to the form with input', formUp(s, formTitle, v), s);
    await click(inDlg('Cancel')); s = await snap('real click form Cancel');
    check(`${prefix}-cancelbtn`, 'Form Cancel button (real click) shows the guard', guardUp(s, formTitle), s);
    await enter(); s = await snap('Enter on Keep editing');
    check(`${prefix}-enter`, 'Enter on the focused Keep editing returns to the form', formUp(s, formTitle, v), s);
    await click(inDlg('Close dialog')); s = await snap('real click close (x)');
    check(`${prefix}-xbtn`, 'Close (x) button (real click) shows the guard', guardUp(s, formTitle), s);
    await click(inDlg('Discard changes', GUARD)); await sleep(300); s = await snap('real click Discard changes');
    check(`${prefix}-discard`, 'Discard changes closes guard and form; focus returns to the opener', s.open.length === 0 && s.focusOpener, s);
    await click(openerExpr); await sleep(400); s = await snap('reopen by real click');
    check(`${prefix}-reopen`, 'The opener opens the form again (fresh, no guard)', !!form(s, formTitle)?.visible && !guard(s)?.open && (prefix.startsWith('ADD') ? s.title === '' : true), s);
    await esc(); await sleep(300); s = await snap('Escape on pristine form');
    check(`${prefix}-pristine`, 'Pristine form closes on one Escape (no guard); focus back on the opener', s.open.length === 0 && s.focusOpener, s);
    await click(openerExpr); await sleep(400); s = await snap('opens a third time');
    check(`${prefix}-reopen2`, 'And opens again', !!form(s, formTitle)?.visible, s.open);
    await esc(); await sleep(300);
    R.traces[prefix] = tr;
  }

  await signIn('eq', '/eq/jobs/special'); await waitFor(btn('Add special job')); await sleep(1000);
  await n1('ADD', 'Add special job', btn('Add special job'), 'Draft');
  await signIn('eq', `/eq/jobs/special/${job.id}`); await waitFor(btn('Edit')); await sleep(800);
  await n1('EDIT', `Edit job ${job.number}`, btn('Edit'), ' edited');
  await signIn('eq', `/eq/equipment/${qc.id}`); await waitFor(btn('Add special job', { scope: 'body' })); await sleep(1200);
  await n1('ADD-EQPAGE', 'Add special job', btn('Add special job', { scope: 'body' }), 'Draft');

  // ------------------------------------------------------------------ every other shared-Dialog user: Escape closes once, focus returns
  async function plain(id, role, route, openerExpr, titleStart, { type: typed } = {}) {
    await signIn(role, route); const found = await waitFor(openerExpr, 15000); await sleep(800);
    if (!found || !(await mark(openerExpr))) { check(id, `${titleStart}: opener found`, false, { route }); return; }
    await click(openerExpr); await sleep(500);
    let s = await state();
    const opened = s.open.length === 1 && s.open[0]?.startsWith(titleStart) && !!s.focusDialog?.startsWith(titleStart);
    if (typed) { await b.eval("(()=>{const e=document.querySelector('dialog[open] textarea, dialog[open] input[type=text], dialog[open] input:not([type])');e&&e.focus()})()"); await type(typed); }
    await esc(); await sleep(400);
    const s1 = await state();
    const closed = s1.open.length === 0 && s1.focusOpener;
    await click(openerExpr); await sleep(500);
    const s2 = await state();
    const again = s2.open.length === 1 && s2.open[0]?.startsWith(titleStart);
    await esc(); await sleep(400);
    const s3 = await state();
    check(id, `${titleStart}: real click opens with focus inside; one Escape closes it, focus returns to the opener; opens and closes again`, opened && closed && again && s3.open.length === 0 && s3.focusOpener,
      { opened: s.open, focusIn: s.focusDialog, afterEsc: s1.open, focusAfter: s1.focus, focusOpener: s1.focusOpener, again: s2.open, afterEsc2: s3.open, focusOpener2: s3.focusOpener });
  }
  await plain('D-cancel', 'eq', `/eq/jobs/special/${job.id}`, btn('Cancel', { starts: true }), `Cancel ${job.number}`, { type: 'typed reason' });
  await plain('D-progress', 'eq', `/eq/jobs/special/${job.id}`, btn('Update progress'), 'Update progress');
  await plain('D-reopen', 'admin', `/eq/jobs/special/${done.id}`, btn('Reopen (Admin)...'), 'Reopen');
  await plain('D-correct', 'admin', `/eq/jobs/special/${done.id}`, btn('Correct (Admin)...'), 'Admin correction');
  await plain('D-spare-add', 'eq', '/eq/jobs/spare-parts', btn('Add spare part'), 'Add spare part');
  await plain('D-spare-update', 'eq', '/eq/jobs/spare-parts', byTitle('Update condition (replacement, amendment or remarks)'), 'Update condition');
  await plain('D-status', 'eq', '/eq/jobs/status', btn('Update status of', { starts: true }), 'Update status', { type: 'x' });
  await plain('D-status-eqpage', 'eq', `/eq/equipment/${qc.id}`, btn('Update status', { scope: 'body' }), 'Update status');
  await plain('D-tech-value', 'eq', '/eq/jobs/technical', btn('Adjust value', { starts: true }), '');
  await plain('D-tech-resolve', 'admin', '/eq/jobs/technical', btn('Resolve...', { starts: true }), 'Resolve source conflict');
  await plain('D-assoc', 'admin', '/admin/eq/equipment', btn('Associate model...', { starts: true }), 'Verify model association');
  await plain('D-retire', 'admin', '/admin/eq/equipment', btn('Retire', { starts: true }), 'Retire');
  await plain('D-fac-update', 'fac', '/fac/jobs', btn('Update progress'), 'Update progress');
  await plain('D-fac-hold', 'fac', '/fac/jobs', btn('Hold'), 'Put on hold', { type: 'r' });
  await plain('D-fac-add', 'admin', '/fac/jobs?view=all', btn('Add job'), 'Add FAC job');
  await plain('D-fac-add-onetime', 'fac', '/fac/jobs', btn('Add one-time job'), 'Add one-time job');
  await plain('D-fac-edit', 'admin', '/fac/jobs?view=all', btn('Quick edit'), 'Edit job');
  R.pageErrors = b.errors();
  check('ERR', 'No page errors during the run', R.pageErrors.length === 0, R.pageErrors.slice(0, 5));
} catch (e) { R.error = String(e.stack ?? e.message).slice(0, 1500); check('RUN', 'Run completed', false, R.error); }
finally { R.cleanup = await env.stop(); }
R.finished = new Date().toISOString();
R.summary = { pass: R.checks.filter((c) => c.status === 'PASS').length, fail: R.checks.filter((c) => c.status !== 'PASS').length };
writeJson(outFile, R);
console.log(JSON.stringify(R.summary), 'cleanup', JSON.stringify(R.cleanup).slice(0, 300));
process.exit(R.summary.fail ? 1 : 0);
