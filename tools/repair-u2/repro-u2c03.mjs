// Repair-U2 / U2-C03: browser reproduction of "projects cannot be added" on a running capture-app --keep environment.
// For each synthetic role it opens EQ Jobs > Special/Projects, reports whether an add action is offered, and (when offered) tries to
// create one type-wide Project and one single-equipment Project through the visible form, then reads back /jobs.
// Usage: node tools/repair-u2/repro-u2c03.mjs <origin> <outJson> [mode=old|new]
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';

const [origin, outFile, mode = 'new'] = process.argv.slice(2);
if (new URL(origin).hostname !== '127.0.0.1' || new URL(origin).port !== '5371') throw new Error('Use the task-owned U2 harness origin.');
const results = [];
const b = await launch({ port: 9395, gpu: 'none' });
const waitFor = async (expr, ms = 15000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await b.eval(`(()=>{try{return !!(${expr})}catch{return false}})()`)) return true; await b.wait(150); } return false; };
const setSelect = (sel, text) => b.eval(`(()=>{const s=${sel};if(!s)return 'nosel';const o=[...s.options].find(o=>o.textContent.trim().startsWith(${JSON.stringify(text)}));if(!o)return 'noopt:'+[...s.options].map(o=>o.textContent.trim()).join('|');s.value=o.value;s.dispatchEvent(new Event('change',{bubbles:true}));return 'ok'})()`);
const setInput = (sel, value) => b.eval(`(()=>{const e=${sel};if(!e)return false;const d=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),'value');d.set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`);
// Controls are looked up inside the add form only (the page's filter bar has its own Kind/Equipment fields).
const ROOT = mode === 'old' ? "document.querySelector('form[aria-labelledby=create-job-title]')" : "document.querySelector('dialog[open]')";
const byLabel = (text, tag = 'select') => `(()=>{const ls=[...${ROOT}.querySelectorAll('label')];const l=ls.find(l=>l.textContent.trim().startsWith(${JSON.stringify(text)})&&(l.htmlFor||l.querySelector(${JSON.stringify(tag)})));return l?(l.htmlFor?document.getElementById(l.htmlFor):l.querySelector(${JSON.stringify(tag)})):null})()`;
const clickRadio = (text) => b.eval(`(()=>{const l=[...${ROOT}.querySelectorAll('label')].find(l=>l.textContent.trim().startsWith(${JSON.stringify(text)})&&l.querySelector('input[type=radio]'));if(!l)return false;l.querySelector('input').click();return true})()`);
const clickButton = (text) => b.eval(`(()=>{const e=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()===${JSON.stringify(text)}&&!x.disabled);if(!e)return false;e.click();return true})()`);

for (const user of ['admin', 'eq', 'mgmt', 'fac', 'eqfac']) {
  const r = { user };
  await b.goto(`${origin}/harness/sign-out?to=/eq-maintenance/`);
  await b.goto(`${origin}/harness/sign-in?user=${user}&to=${encodeURIComponent('/eq-maintenance/eq/jobs/special')}`);
  await waitFor("document.querySelector('h1')");
  await b.wait(1500);
  r.path = await b.eval('location.pathname');
  r.addOffered = await b.eval(`[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Add special job')`);
  r.readOnlyMark = await b.eval(`[...document.querySelectorAll('.tag,.pill-muted')].some(x=>x.textContent.trim()==='Read-only')`);
  if (!r.addOffered) {
    // Server-side refusal: the same POST the dialog sends, with a real CSRF value, must be refused for a read-only role.
    r.directPost = await b.eval(`(async()=>{const c=await (await fetch('/auth/csrf')).json();const t=await (await fetch('/eq-maintenance/api/v1/equipment-types')).json().catch(()=>null);const qc=(Array.isArray(t)?t:(t&&t.items)||[]).find(x=>x.code==='QC');const r=await fetch('/eq-maintenance/api/v1/jobs',{method:'POST',credentials:'same-origin',headers:{'content-type':'application/json','X-CICT-CSRF':c.csrfToken,'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({kind:'project',title:'U2-C03 read-only probe',equipmentTypeId:qc&&qc.id})});let j=null;try{j=await r.json()}catch{}return {status:r.status,code:j&&j.code}})()`);
  }
  if (r.addOffered) {
    for (const scope of ['type', 'one']) {
      await clickButton('Add special job'); await b.wait(700);
      const title = `U2-C03 ${user} ${scope} project ${Date.now()}`;
      if (mode === 'old') {
        await clickRadio(scope === 'type' ? 'All active equipment of one type' : 'One equipment item'); await b.wait(300);
        if (scope === 'type') r[`${scope}Type`] = await setSelect(byLabel('Equipment type'), 'QC');
        else r[`${scope}Eq`] = await setSelect(byLabel('Equipment'), 'SYN-QC01');
        await b.wait(300);
        r[`${scope}Kind`] = await setSelect(byLabel('Kind'), 'Project'); await b.wait(400);
        await setInput(byLabel('Title', 'input'), title); await b.wait(400);
        r[`${scope}Submit`] = await clickButton('Create job');
      } else {
        r[`${scope}Type`] = await setSelect(byLabel('EQ type'), 'QC'); await b.wait(400);
        r[`${scope}Eq`] = await setSelect(byLabel('Equipment'), scope === 'type' ? 'All QC equipment' : 'SYN-QC01'); await b.wait(400);
        r[`${scope}Kind`] = await clickRadio('Project'); await b.wait(400);
        await setInput(byLabel('Title', 'input'), title); await b.wait(400);
        r[`${scope}Submit`] = await clickButton('Create job');
      }
      await b.wait(2500);
      r[`${scope}Error`] = await b.eval(`(document.querySelector('[role=alert]')||{}).textContent||null`);
      r[`${scope}After`] = await b.eval('location.pathname');
      const list = await b.eval(`fetch('/eq-maintenance/api/v1/jobs?kind=project&limit=200').then(r=>r.json()).then(j=>j.items.filter(i=>i.title===${JSON.stringify(title)}).map(i=>({number:i.number,equipment:i.equipment&&i.equipment.code,type:i.equipmentTypeCode,kind:i.kind})))`);
      r[`${scope}Created`] = list;
      await b.goto(`${origin}/eq-maintenance/eq/jobs/special`); await waitFor("document.querySelector('h1')"); await b.wait(1200);
    }
  }
  results.push(r);
  console.log(JSON.stringify(r));
}
await b.close();
fs.writeFileSync(outFile, JSON.stringify({ origin: '(task-owned harness)', mode, results }, null, 2));
const ok = results.every(r => r.path.endsWith('/eq/jobs/special') && (['admin', 'eq', 'eqfac'].includes(r.user)
  ? r.addOffered && r.typeCreated?.length === 1 && r.typeCreated[0].type === 'QC' && !r.typeCreated[0].equipment
    && r.oneCreated?.length === 1 && r.oneCreated[0].equipment === 'SYN-QC01'
  : !r.addOffered && r.directPost?.status === 403));
if (!ok) process.exitCode = 1;
