// U2 parity review follow-up probes on the working app (task-owned disposable environment, same harness as app.mjs):
// Details drawer keyboard/Escape, Technical data conflict-rule counts, failing resource URLs, ticker link name, Admin conflict action,
// RTG records summary. Output: <outDir>/app-probes2.json
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, sleep } from '../../tools/p11/harness.mjs';
import { seedShowcase } from '../../tools/repair-u2/showcase.mjs';

const [outDir = 'docs/evidence/U2-parity-review/screens'] = process.argv.slice(2);
const P = {};
const env = await startEnv({ tag: 'U2PAR2', portalPort: 5393, hostPort: 5394 });
let summary;
try {
  const { byCode } = await seedStandard(env);
  await seedShowcase(env, byCode);
  const qc1 = byCode['SYN-QC01'].id, rtg = byCode['SYN-RTG01'].id;
  const b = await env.browser({ port: 9393, gpu: 'swiftshader' });
  const { waitFor, signIn } = env.helpers(b);
  const failed = [];
  b.send('Network.enable');
  // 1. phone Details drawer opened by keyboard, Escape from the opener, then from inside the drawer
  await b.viewport(390, 844, true); await signIn('eq', `/eq/equipment/${qc1}`); await waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'", 40000); await sleep(500);
  const where = "({open:!!document.querySelector('#equipment-details.open'),focus:document.activeElement.getAttribute('aria-label')||document.activeElement.textContent.trim().slice(0,40)||document.activeElement.tagName,focusInDrawer:!!document.activeElement.closest('#equipment-details')})";
  await b.eval("document.querySelector('button.drawer-btns[aria-controls=equipment-details]').focus()"); await b.key('Enter'); await sleep(400);
  P.drawerAfterOpen = await b.eval(where);
  await b.key('Escape'); await sleep(300);
  P.drawerAfterEscapeFromOpener = await b.eval(where);
  if (P.drawerAfterEscapeFromOpener.open) { await b.eval("document.querySelector('#equipment-details [role=tab]').focus()"); await b.key('Escape'); await sleep(300); P.drawerAfterEscapeFromInside = await b.eval(where); }
  // 2. Technical data conflict rule: app (value, unit, condition) vs prototype (value only)
  const td = await env.need('eq', 'GET', '/eq/technical-data');
  const valueOnly = (i) => new Set(i.observations.map((o) => String(o.value))).size > 1;
  const appRule = td.items.filter((i) => i.conflict), protoRule = td.items.filter(valueOnly);
  P.conflicts = { appRule: appRule.length, valueOnlyRule: protoRule.length, onlyInApp: appRule.filter((i) => !valueOnly(i)).map((i) => `${i.code}: ${i.observations.map((o) => `${o.value} ${o.unit ?? ''} [${o.condition ?? ''}]`).join(' | ')}`) };
  // 3. Admin conflict row action in Jobs > Technical data
  await b.viewport(1440, 900); await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn('admin', '/eq/jobs/technical'); await waitFor("document.querySelector('[data-testid=technical-data] tbody tr')");
  P.adminConflictAction = await b.eval("[...document.querySelectorAll('[data-testid=technical-data] tr[data-param]')].filter(r=>r.innerText.includes('Unresolved conflict')).map(r=>r.querySelector('td:last-child').innerText.trim()).slice(0,3)");
  // 4. RTG page: records summary (prototype 'Records for RTG01' card)
  await b.goto(env.ORIGIN + `/eq-maintenance/eq/equipment/${rtg}`); await waitFor("document.querySelector('main h1')"); await sleep(500);
  P.rtgRecordsSummary = await b.eval("/Records for/.test(document.querySelector('main').innerText)");
  // 5. failing resources while visiting the main screens as Management
  b.events.length = 0;
  await b.goto(env.ORIGIN + '/harness/sign-out?to=/eq-maintenance/'); await signIn('mgmt', '/eq/fleet'); await sleep(1500);
  for (const r of ['/eq/fleet', `/eq/equipment/${qc1}`, '/eq/jobs/spare-parts', '/eq/jobs/technical', '/fac/dashboard', '/fac/jobs']) { await b.goto(env.ORIGIN + '/eq-maintenance' + r); await sleep(2500); }
  for (const e of b.events) if (e.method === 'Network.responseReceived' && e.params.response.status >= 400) failed.push(`${e.params.response.status} ${e.params.response.url.replace(env.ORIGIN, '')}`);
  P.failedResponses = [...new Set(failed)];
  // 6. ticker link accessible name
  await b.goto(env.ORIGIN + '/eq-maintenance/fac/dashboard'); await waitFor("document.querySelector('.tick-link')"); await b.send('Accessibility.enable');
  const doc = await b.send('DOM.getDocument', { depth: 0 }); const n = await b.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '.ticker-copy:not(.dup) .tick-link' });
  const ax = await b.send('Accessibility.getPartialAXTree', { nodeId: n.nodeId, fetchRelatives: false }); P.tickerLinkName = ax.nodes?.[0]?.name?.value ?? null;
  // 7. FAC lanes in TV mode: tab stops
  await b.viewport(1920, 1080); await b.goto(env.ORIGIN + '/eq-maintenance/fac/dashboard?tv=1'); await waitFor("document.querySelector('.dashboard-job')"); await sleep(800);
  P.tvTabStops = await b.eval("[...document.querySelectorAll('.discipline-lane')].map(l=>[...l.querySelectorAll('a,[tabindex]')].filter(e=>e.tabIndex>=0&&!e.closest('[inert],[aria-hidden=true]')).length)");
} catch (e) { P.error = String(e.message).slice(0, 400); }
finally { summary = await env.stop(); }
fs.writeFileSync(path.join(outDir, 'app-probes2.json'), JSON.stringify({ probes: P, cleanup: summary }, null, 2));
console.log(JSON.stringify({ probes: P, cleanup: summary }, null, 2));
