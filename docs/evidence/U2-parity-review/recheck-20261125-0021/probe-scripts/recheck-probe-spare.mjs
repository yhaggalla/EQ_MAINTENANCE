// U2 parity RE-CHECK supplement: the spare-part "Update condition" dialog (the main probe found no registered line in the standard seed).
// Registers one synthetic spare line through the API, then real click / real Escape (CDP Input events). Ports 5493/5494, CDP 9493.
import { startEnv, seedStandard, sleep, writeJson } from '../../tools/p11/harness.mjs';

const [outFile] = process.argv.slice(2);
const R = { started: new Date().toISOString(), checks: [] };
const check = (id, name, ok, actual) => { R.checks.push({ id, name, status: ok ? 'PASS' : 'FAIL', actual }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name} :: ${JSON.stringify(actual).slice(0, 400)}`); };
const env = await startEnv({ tag: 'RecheckSp', portalPort: 5493, hostPort: 5494 });
try {
  const { byCode } = await seedStandard(env);
  const qc = byCode['SYN-QC01'];
  const type = await env.need('admin', 'POST', '/admin/spare-part-types', { code: 'recheck-motor', name: 'Drive motor (recheck type)', defaultExpectedLifeMonths: 120, sortOrder: 1 }, 201);
  const st = await env.need('admin', 'GET', `/admin/equipment/${qc.id}/structure`);
  const pos = st.mains.flatMap((m) => m.subs.flatMap((s) => s.positions)).filter((p) => p.kind === 'serialized')[5];
  await env.need('eq', 'POST', `/equipment/${qc.id}/spare-parts`, { positionId: pos.id, sparePartTypeId: type.id, condition: 'original', itemDescription: 'Synthetic recheck motor' }, 201);
  const b = await env.browser({ port: 9493, gpu: 'swiftshader' }); const { waitFor, signIn } = env.helpers(b); await b.viewport(1440, 900);
  const opener = "[...document.querySelectorAll('main button')].find(x=>!x.closest('dialog')&&x.title==='Update condition (replacement, amendment or remarks)')";
  const click = async (expr) => { const p = await b.eval(`(()=>{const e=${expr};if(!e)return null;e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`); if (!p) return false;
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...p }); await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...p, button: 'left', clickCount: 1 }); await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...p, button: 'left', clickCount: 1 }); await sleep(500); return true; };
  const esc = async () => { await b.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await b.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }); await sleep(450); };
  const state = () => b.eval("(()=>{const a=document.activeElement;return {open:[...document.querySelectorAll('dialog')].filter(d=>d.open).map(d=>d.querySelector('h2')?.textContent?.trim()),focusDialog:a?.closest('dialog')?.querySelector('h2')?.textContent?.trim()??null,focusOpener:a?.dataset?.probeOpener==='1'}})()");
  await signIn('eq', '/eq/jobs/spare-parts'); const found = await waitFor(opener, 15000); await sleep(800);
  await b.eval(`(()=>{const e=${opener};if(e)e.dataset.probeOpener='1'})()`);
  await click(opener); const s0 = await state(); await esc(); const s1 = await state();
  await click(opener); const s2 = await state(); await esc(); const s3 = await state();
  check('D-spare-update', 'Update condition: real click opens with focus inside; one Escape closes it, focus returns to the opener; opens and closes again',
    found && s0.open.length === 1 && s0.open[0].startsWith('Update condition') && !!s0.focusDialog?.startsWith('Update condition') && s1.open.length === 0 && s1.focusOpener && s2.open.length === 1 && s3.open.length === 0 && s3.focusOpener, { found, s0, s1, s2, s3 });
  R.pageErrors = b.errors(); check('ERR', 'No page errors', R.pageErrors.length === 0, R.pageErrors.slice(0, 5));
} catch (e) { R.error = String(e.stack ?? e.message).slice(0, 1500); check('RUN', 'Run completed', false, R.error); }
finally { R.cleanup = await env.stop(); }
R.summary = { pass: R.checks.filter((c) => c.status === 'PASS').length, fail: R.checks.filter((c) => c.status !== 'PASS').length };
writeJson(outFile, R); console.log(JSON.stringify(R.summary), 'cleanup', JSON.stringify(R.cleanup).slice(0, 200));
process.exit(R.summary.fail ? 1 : 0);
