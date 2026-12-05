// Repair-U2ag browser checks (disposable data only; task LocalDB instance EqU2agDue, own ports).
import fs from 'node:fs';
import path from 'node:path';
const ROOT = 'F:/CODEX/EQ_MAINTENANCE';
process.env.EQ_CHROME_LOCAL_ONLY = '1';
process.env.EQ_LOCALDB_INSTANCE = 'EqU2agDue';
process.env.EQ_ARTIFACTS = ROOT + '/tmp/u2ag/build';
process.env.EQ_WEBROOT = ROOT + '/tmp/u2ag/webroot';
const { startEnv, seedStandard, colomboToday } = await import('file:///' + ROOT + '/tools/p11/harness.mjs');
const out = ROOT + '/docs/evidence/Repair-U2ag/screens';
fs.mkdirSync(out, { recursive: true });
const report = {};
const env = await startEnv({ tag: 'U2ag', portalPort: 5962, hostPort: 5963, displaySuffix: '' });
try {
  const seeded = await seedStandard(env);
  // Synthetic register rows on QC01 with predictions around the business date (12-month life): overdue, soon, 2, 5, 11, 12 months.
  let types = await env.need('admin', 'GET', '/spare-part-types');
  if (!types.length) { await env.need('admin', 'POST', '/admin/spare-part-types', { code: 'u2ag-motor', name: 'Motor (synthetic)', defaultExpectedLifeMonths: 120, sortOrder: 1 }, 201); types = await env.need('admin', 'GET', '/spare-part-types'); }
  const structure = await env.need('admin', 'GET', `/admin/equipment/${seeded.byCode.QC01.id}/structure`);
  const positions = structure.mains.flatMap((m) => m.subs.flatMap((x) => x.positions)).filter((x) => x.kind === 'serialized').slice(0, 8);
  const add = (d) => { const t = new Date(colomboToday() + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() - 12); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };
  const offsets = [-40, 12, 61, 150, 330, 360];
  report.added = [];
  for (const [i, d] of offsets.entries()) {
    const r = await env.api('admin', 'POST', `/equipment/${seeded.byCode.QC01.id}/spare-parts`, { positionId: positions[i].id, sparePartTypeId: types[0].id, expectedLifeMonthsOverride: 12, condition: 'replaced', itemDescription: positions[i].displayName, replacedOn: add(d) });
    report.added.push(r.status);
  }
  const browser = await env.browser({ port: 9662, width: 1440, height: 900 });
  const { signIn, go, waitFor } = env.helpers(browser);
  const shot = (n, full = false) => browser.screenshot(path.join(out, n + '.png'), { fullPage: full });
  const field = (selector, value) => browser.eval(`(()=>{ const n = document.querySelector(${JSON.stringify(selector)}); if (!n) return false;
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(n), 'value').set.call(n, ${JSON.stringify(value)});
    n.dispatchEvent(new Event(n.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true })); return true; })()`);
  const widths = () => browser.eval('({ layout: document.documentElement.clientWidth, content: document.documentElement.scrollWidth })');

  // FAC Jobs, List view, Next 3 months + Include overdue (1440)
  await signIn('admin', '/fac/jobs?view=list');
  report.facLoaded = await waitFor("document.querySelector('.fac-list')", 30000);
  report.facAll = await browser.eval("document.querySelector('.fac-viewbar p')?.innerText");
  await shot('fac-jobs-filters-any-1440');
  await field('#ff-due', '3m');
  await waitFor("location.search.includes('due=3m')");
  await browser.wait(800);
  report.fac3m = await browser.eval("document.querySelector('.fac-viewbar p')?.innerText");
  await browser.eval("document.querySelector('.fac-filters input[type=checkbox]').click()");
  await browser.wait(1000);
  report.fac3mOverdue = await browser.eval("document.querySelector('.fac-viewbar p')?.innerText");
  report.facUrl = await browser.eval('location.search');
  report.facExport = await browser.eval("document.querySelector('a[download]')?.getAttribute('href')");
  await shot('fac-jobs-due-3m-overdue-1440');
  await field('#ff-due', 'range');
  await waitFor("document.querySelector('#ff-from')");
  await field('#ff-from', '2026-12-10'); await field('#ff-to', '2026-12-31');
  await browser.wait(1000);
  report.facRange = await browser.eval("document.querySelector('.fac-viewbar p')?.innerText");
  await shot('fac-jobs-due-range-1440');

  // EQ Jobs > Spare parts condition (1440)
  await go('/eq/jobs/spare-parts');
  report.spareLoaded = await waitFor("document.querySelector('[data-testid=spare-parts-table]') || document.querySelector('.panel.empty')", 30000);
  report.spareTilesAny = await browser.eval("[...document.querySelectorAll('.kpi, .count-card')].map(n => n.innerText.replace(/\s+/g,' ')).slice(0,4)");
  await shot('spare-parts-filters-any-1440');
  await field('#spare-due', '12m');
  await waitFor("location.search.includes('due=12m')");
  await browser.wait(1200);
  report.spareTiles12m = await browser.eval("[...document.querySelectorAll('.kpi, .count-card')].map(n => n.innerText.replace(/\s+/g,' ')).slice(0,4)");
  await browser.eval("document.querySelector('input[type=checkbox][disabled]') ; [...document.querySelectorAll('label.check')].find(l => l.innerText.includes('Include overdue')).querySelector('input').click()");
  await browser.wait(1200);
  report.spareTiles12mOverdue = await browser.eval("[...document.querySelectorAll('.kpi, .count-card')].map(n => n.innerText.replace(/\s+/g,' ')).slice(0,4)");
  report.spareUrl = await browser.eval('location.search');
  report.spareExport = await browser.eval("[...document.querySelectorAll('a')].find(a => a.getAttribute('href')?.includes('spare-parts.xlsx'))?.getAttribute('href')");
  await shot('spare-parts-due-12m-overdue-1440');
  report.spareWidths1440 = await widths();

  // Mobile 390
  await browser.viewport(390, 844);
  await go('/fac/jobs?view=list&due=range&dueFrom=2026-12-10&dueTo=2026-12-31&dueOverdue=1');
  await waitFor("document.querySelector('.fac-list') || document.querySelector('.panel.empty')", 30000);
  await browser.eval("document.querySelector('.fac-filters').open = true");
  await browser.wait(500);
  await shot('fac-jobs-due-range-390');
  report.facWidths390 = await widths();
  await go('/eq/jobs/spare-parts?due=range&dueFrom=2026-12-10&dueTo=2027-03-01&dueOverdue=1');
  await waitFor("document.querySelector('[data-testid=spare-parts-table]') || document.querySelector('.panel.empty')", 30000);
  await browser.wait(500);
  await shot('spare-parts-due-range-390');
  report.spareWidths390 = await widths();
} catch (e) { report.error = String(e.stack ?? e); }
finally {
  report.stop = await env.stop();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
}
