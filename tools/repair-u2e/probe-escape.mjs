// Repair-U2e (U2 parity review repeat N1): real-input check of consecutive Escape on the dirty Add special job and Edit job forms.
// Real mouse clicks and typed text through CDP Input events (Input.dispatchMouseEvent / Input.dispatchKeyEvent, never JS click()),
// on the isolated build (EQ_ARTIFACTS / EQ_WEBROOT) and a task-owned LocalDB instance (EQ_LOCALDB_INSTANCE). The same key sequence is
// also recorded on the U1 prototype (served read-only by its own serve.mjs on a task port) for side-by-side comparison.
// Expected (U1 prototype dialogs.js, user decision 24 Nov 2026): with input entered, Escape 1 and 3 show "Discard unsaved changes?"
// (Keep editing focused, the guard a sibling of the form), Escape 2 and 4 return to the form with the input kept; the form never
// closes without the guard; afterwards "Add special job" / "Edit" open again. Pristine forms close on one Escape and focus returns.
// Usage: node tools/repair-u2e/probe-escape.mjs <outFile.json>   (app ports 5487/5488, CDP 9487; prototype 5489, CDP 9489)
import { spawn } from 'node:child_process';
import { startEnv, seedStandard, sleep, writeJson } from '../p11/harness.mjs';
import { launch } from '../p03/cdp.mjs';

const [outFile] = process.argv.slice(2);
if (!outFile) throw new Error('Usage: node tools/repair-u2e/probe-escape.mjs <outFile.json>');
const R = { started: new Date().toISOString(), method: 'Headless Chrome; real mouse (Input.dispatchMouseEvent) and keys (Input.dispatchKeyEvent)', checks: [] };
const check = (id, name, ok, actual) => { R.checks.push({ id, name, status: ok ? 'PASS' : 'FAIL', actual }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };

const tools = (b) => ({
  realClick: async (expr) => {
    const p = await b.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
    if (!p) return false;
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p });
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 });
    await sleep(400); return true;
  },
  type: async (text) => { for (const ch of text) { await b.send('Input.dispatchKeyEvent', { type: 'keyDown', key: ch, text: ch }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: ch }); } await sleep(200); },
  escape: async (pause = 350) => { await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(pause); },
  // Every <dialog>: heading, open, actually rendered, parent, plus the focused element and the dirty title value.
  state: (formTitle) => b.eval(`(()=>{const ds=[...document.querySelectorAll('dialog')].map(x=>({t:x.querySelector('h2')?.textContent?.trim(),open:x.open,shown:x.open&&x.getBoundingClientRect().width>0&&getComputedStyle(x).display!=='none',inBody:x.parentElement===document.body,insideOther:!!x.parentElement?.closest('dialog')}));
    const form=[...document.querySelectorAll('dialog')].find(x=>x.querySelector('h2')?.textContent?.trim().startsWith(${JSON.stringify(formTitle)}));
    const title=form?[...form.querySelectorAll('input')].find(i=>i.maxLength===200):null;
    const a=document.activeElement;return {dialogs:ds,focus:(a?.textContent?.trim()||a?.getAttribute('aria-label')||a?.tagName||'').slice(0,40),focusInGuard:!!a?.closest('dialog')?.querySelector('h2')?.textContent?.includes('Discard'),title:title?.value??null}})()`),
});
const btn = (t) => `[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(t)}&&!x.closest('dialog'))`;
const inDialog = (t) => `[...document.querySelectorAll('dialog[open] button')].find(x=>x.textContent.trim()===${JSON.stringify(t)})`;
const titleInput = "[...document.querySelectorAll('dialog[open] input')].find(i=>i.maxLength===200)";
const GUARD = 'Discard unsaved changes?';
const guardOf = (s) => s.dialogs.find((d) => d.t === GUARD);
const formOf = (s, title) => s.dialogs.find((d) => d.t?.startsWith(title));
const guardShown = (s, title) => { const g = guardOf(s); const f = formOf(s, title); return !!g?.shown && g.inBody && !g.insideOther && !!f?.open && s.focus === 'Keep editing'; };
const formOnly = (s, title, value) => { const f = formOf(s, title); return !guardOf(s)?.open && !!f?.shown && s.title === value; };

/** Escape x4 (plus a rapid burst) on a dirty form, then Discard, reopen, pristine Escape. Shared by the app and the prototype. */
async function sequence(t, prefix, formTitle, openerExpr, openerText, typed, record) {
  const out = [];
  const step = async (label, fn) => { if (fn) await fn(); const s = await t.state(formTitle); out.push([label, s]); return s; };
  await t.realClick(openerExpr); await sleep(500);
  const s0 = await step('opened');
  record?.(`${prefix}-open`, `${openerText} opens with a real click`, !!formOf(s0, formTitle)?.shown, s0);
  await t.realClick(titleInput); await t.type(typed);
  const v = (await t.state(formTitle)).title;
  const s1 = await step('Escape 1', () => t.escape());
  record?.(`${prefix}-esc1`, 'Escape 1: guard shown (sibling of the form), Keep editing focused, form still open', guardShown(s1, formTitle), s1);
  const s2 = await step('Escape 2', () => t.escape());
  record?.(`${prefix}-esc2`, 'Escape 2: back to the form, input kept', formOnly(s2, formTitle, v), s2);
  const s3 = await step('Escape 3 (no click in between)', () => t.escape());
  record?.(`${prefix}-esc3`, 'Escape 3: guard shown again (no bypass), form still open', guardShown(s3, formTitle), s3);
  const s4 = await step('Escape 4', () => t.escape());
  record?.(`${prefix}-esc4`, 'Escape 4: back to the form, input kept', formOnly(s4, formTitle, v), s4);
  for (let i = 0; i < 10; i++) await t.escape(60);
  await sleep(400);
  const s5 = await step('rapid Escape x10 (even)');
  record?.(`${prefix}-rapid`, 'Rapid Escape x10: still the form with the input, no guard left open', formOnly(s5, formTitle, v), s5);
  await t.escape();
  await t.realClick(inDialog('Discard changes'));
  const s6 = await step('Escape + real click Discard changes');
  record?.(`${prefix}-discard`, 'Discard changes closes the form and the guard', !s6.dialogs.some((d) => d.open), s6);
  await t.realClick(openerExpr); await sleep(500);
  const s7 = await step(`real click ${openerText} again`);
  record?.(`${prefix}-reopen`, `${openerText} opens again afterwards`, !!formOf(s7, formTitle)?.shown && !guardOf(s7)?.open, s7);
  const s8 = await step('Escape on the pristine form', () => t.escape());
  record?.(`${prefix}-pristine`, `Pristine form closes on one Escape without the guard; focus back on ${openerText}`, !s8.dialogs.some((d) => d.open) && s8.focus.endsWith(openerText), s8);
  return out;
}

// ------------------------------------------------ app
const env = await startEnv({ tag: 'U2eEsc', portalPort: 5487, hostPort: 5488 });
try {
  const { byCode } = await seedStandard(env);
  const job = await env.need('eq', 'POST', '/jobs', { equipmentId: byCode['SYN-QC01'].id, target: { level: 'equipment' }, kind: 'repair', title: 'Synthetic Repair-U2e job', initialStatus: 'pending' }, 201);
  const b = await env.browser({ port: 9487, gpu: 'swiftshader' }); const { waitFor, signIn } = env.helpers(b); const t = tools(b);
  await b.viewport(1440, 900);
  await signIn('eq', '/eq/jobs/special'); await waitFor("document.querySelector('h1')"); await sleep(1200);
  R.appAdd = await sequence(t, 'ADD', 'Add special job', btn('Add special job'), 'Add special job', 'Draft', check);
  await signIn('eq', `/eq/jobs/special/${job.id}`); await waitFor(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Edit')`); await sleep(800);
  R.appEdit = await sequence(t, 'EDIT', `Edit job ${job.number}`, btn('Edit'), 'Edit', ' edited', check);
  // Another shared-Dialog user without a guard: Escape closes it, focus returns, and it opens again.
  await t.realClick(btn('Cancel...')); await sleep(500);
  let s = await t.state('Cancel ');
  check('OTHER-open', 'Job "Cancel..." dialog opens with a real click', !!formOf(s, `Cancel ${job.number}`)?.shown, s);
  await t.realClick("[...document.querySelectorAll('dialog[open] textarea')][0]"); await t.type('typed reason');
  await t.escape(); s = await t.state('Cancel ');
  check('OTHER-esc', 'Escape closes it (no guard on this dialog, as before) and focus returns to Cancel...', !s.dialogs.some((d) => d.open) && s.focus.endsWith('Cancel...'), s);
  await t.realClick(btn('Cancel...')); await sleep(500); s = await t.state('Cancel ');
  check('OTHER-reopen', '"Cancel..." opens again after Escape', !!formOf(s, `Cancel ${job.number}`)?.shown, s);
  await t.escape();
  R.pageErrors = b.errors();
  check('ERR', 'No page errors during the app run', R.pageErrors.length === 0, R.pageErrors.slice(0, 5));
} catch (e) { R.appError = String(e.stack ?? e.message).slice(0, 1200); check('RUN', 'App run completed', false, R.appError); }
finally { R.appCleanup = await env.stop(); }

// ------------------------------------------------ U1 prototype (same keys; reference only, not scored)
const server = spawn(process.execPath, ['artifacts/prototypes/p02-ui/serve.mjs', '5489'], { stdio: 'ignore' }); await sleep(800);
let pb;
try {
  pb = await launch({ port: 9489, gpu: 'swiftshader' });
  const t = tools(pb); await pb.viewport(1440, 900);
  await pb.goto('http://127.0.0.1:5489/index.html?role=eqTeam#/eq/jobs/special'); await sleep(2000);
  R.prototypeAdd = await sequence(t, 'PROTO', 'Add special job', btn('Add special job'), 'Add special job', 'Draft', null);
} catch (e) { R.protoError = String(e.stack ?? e.message).slice(0, 800); }
finally { await pb?.close?.(); server.kill(); }

R.finished = new Date().toISOString();
R.summary = { pass: R.checks.filter((c) => c.status === 'PASS').length, fail: R.checks.filter((c) => c.status !== 'PASS').length };
writeJson(outFile, R);
console.log(JSON.stringify(R.summary), R.appCleanup ? `cleanup ${JSON.stringify(R.appCleanup).slice(0, 200)}` : '');
process.exit(R.summary.fail ? 1 : 0);
