// Demo-U2 evidence: walks the built static demo (served by tools/demo/serve.mjs under the Pages sub-path) in an isolated headless
// Chrome and saves the screenshots and a JSON of what each screen showed. Nothing is written anywhere but the output folder.
// Usage: node tools/demo/screens.mjs [baseUrl=http://127.0.0.1:5470/EQ_MAINTENANCE] [outDir=docs/evidence/Demo-U2/screens] [cdpPort=9471]
import fs from 'node:fs';
import path from 'node:path';
import { launch } from '../p03/cdp.mjs';

const base = (process.argv[2] ?? 'http://127.0.0.1:5470/EQ_MAINTENANCE').replace(/\/$/, '');
const out = path.resolve(process.argv[3] ?? 'docs/evidence/Demo-U2/screens');
const port = Number(process.argv[4] ?? 9471);
const origin = new URL(base).origin;
fs.mkdirSync(out, { recursive: true });

const b = await launch({ port, gpu: 'swiftshader' });
const results = [];
const settle = async (ms = 600) => {
  for (let i = 0; i < 60; i++) {
    const busy = await b.eval("!!document.querySelector('.state-loading, [aria-busy=true], .spinner') || !document.querySelector('main h1, main h2, .state-card')");
    if (!busy) break;
    await b.wait(250);
  }
  await b.wait(ms);
};
const info = () => b.eval(`(()=>({ url: location.pathname + location.search, title: document.title,
  banner: document.querySelector('.demo-banner')?.innerText.replace(/\\s+/g, ' ') ?? null,
  h1: document.querySelector('main h1')?.innerText.replace(/\\s+/g, ' ') ?? null,
  errorCards: [...document.querySelectorAll('.state-card')].map((s) => s.innerText.replace(/\\s+/g, ' ').slice(0, 160)),
  notices: [...document.querySelectorAll('[role=alert], .notice, .demo-toast:not([hidden])')].map((s) => s.innerText.replace(/\\s+/g, ' ').slice(0, 200)).filter(Boolean),
  text: (document.querySelector('main')?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 400) }))()`);
async function shot(name, extra = {}) {
  const file = path.join(out, `${name}.png`);
  await b.screenshot(file);
  const r = { name, file: path.relative(process.cwd(), file).replace(/\\/g, '/'), ...(await info()), consoleErrors: b.errors().filter((e) => !/status of 404/.test(e)).slice(0, 5), ...extra };
  results.push(r);
  console.log(`${name}: ${r.h1 ?? '-'} | ${r.errorCards.join(' / ') || 'no error card'}${r.notices.length ? ` | notice: ${r.notices.join(' / ')}` : ''}`);
}
async function open(route, w = 1440, h = 900) {
  b.clearEvents();
  await b.viewport(w, h, w < 768);
  await b.goto(`${base}${route}`);
  await settle();
}

try {
  // Fleet (1440 and 390), the default role (Admin).
  await open('/eq/fleet?role=admin');
  await shot('01-fleet-1440');
  const qc01 = await b.eval(`[...document.querySelectorAll('a')].find((a) => a.textContent.trim().startsWith('QC01'))?.getAttribute('href') ?? null`);
  await open('/eq/fleet', 390, 844);
  await shot('02-fleet-390');

  // QC01 with the 3D model, then a part picked in the right card and its Technical tab.
  if (!qc01) throw new Error('QC01 card link not found on Fleet');
  b.clearEvents();
  await b.viewport(1440, 900);
  await b.goto(`${origin}${qc01}`);
  await settle(6000);
  const canvas = await b.eval("!!document.querySelector('canvas')");
  await shot('03-qc01-3d-1440', { canvas });
  const picked = await b.eval(`(()=>{ const rows = [...document.querySelectorAll('aside button, .right-card button, main button')].filter((x) => /Overdue|Due soon/.test(x.textContent) && !/Update|History/.test(x.textContent));
    const row = rows[0]; if (!row) return null; row.scrollIntoView({ block: 'center' }); row.click(); return row.textContent.trim().slice(0, 80); })()`);
  await b.wait(1500);
  const tabs = await b.eval(`[...document.querySelectorAll('[role=tab]')].filter((t) => t.textContent.trim() === 'Technical').length`);
  await b.eval(`(()=>{ const t = [...document.querySelectorAll('[role=tab]')].filter((x) => x.textContent.trim() === 'Technical').pop(); t?.click(); return !!t; })()`);
  await b.wait(2500);
  await shot('04-qc01-part-technical-1440', { picked, technicalTabs: tabs, canvas: await b.eval("!!document.querySelector('canvas')") });

  // EQ Jobs > Spare parts condition with the Due filter (next 3 months, include overdue).
  await open('/eq/jobs/spare-parts?due=3m&dueOverdue=1');
  await shot('05-spare-parts-due-1440');

  // FAC Dashboard and FAC Jobs.
  await open('/fac/dashboard');
  await b.wait(1500);
  await shot('06-fac-dashboard-1440');
  await open('/fac/jobs');
  await shot('07-fac-jobs-1440');

  // Approvals (sample requests recorded for the demo).
  await open('/approvals');
  await shot('08-approvals-1440');

  // Deep link: a direct load and a reload of a nested route both open the page (404.html carries the app on Pages).
  b.clearEvents();
  await b.viewport(1440, 900);
  const deep = `${base}/eq/jobs/special`;
  const status = (await fetch(deep)).status;
  await b.goto(deep);
  await settle();
  await b.send('Page.reload', { ignoreCache: true });
  await b.wait(800);
  await settle();
  await shot('09-deep-link-reload-1440', { httpStatusOfDeepLink: status });

  // A save attempt: Update status on QC01 with a reason, Save -> "Demo: changes are not saved."
  b.clearEvents();
  await b.goto(`${origin}${qc01}`);
  await settle(3000);
  await b.clickText('main button', 'Update status');
  await b.wait(800);
  await b.eval(`(()=>{ const r = document.querySelector('dialog input[type=radio], [role=dialog] input[type=radio]'); r?.click(); return !!r; })()`);
  await b.setValue('dialog textarea, [role=dialog] textarea', 'Demo check');
  await b.clickText('dialog button, [role=dialog] button', 'Save status');
  await b.wait(1500);
  const dialogText = await b.eval(`(document.querySelector('dialog[open], [role=dialog]')?.innerText ?? '').replace(/\\s+/g, ' ').slice(0, 400)`);
  await shot('10-save-attempt-1440', { dialogText, saidNotSaved: dialogText.includes('Demo: changes are not saved.') });

  // An Excel export link -> "Not available in the demo." notice, no request to an API.
  await open('/fac/jobs');
  const exported = await b.eval(`(()=>{ const a = [...document.querySelectorAll('a')].find((x) => /Export/.test(x.textContent)); if (!a) return null; a.click(); return a.getAttribute('href'); })()`);
  await b.wait(500);
  await shot('11-export-not-available-1440', { exportHref: exported, toast: await b.eval(`document.querySelector('.demo-toast:not([hidden])')?.innerText ?? null`) });

  // Role views: Management on Fleet, FAC team on the FAC Dashboard.
  await open('/eq/fleet?role=management');
  await shot('12-fleet-management-1440');
  await open('/fac/dashboard?role=fac-team');
  await shot('13-fac-dashboard-fac-team-1440');
  await open('/eq/fleet?role=admin');
} finally {
  fs.writeFileSync(path.join(out, 'screens.json'), `${JSON.stringify(results, null, 2)}\n`);
  await b.close();
}
