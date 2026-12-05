// Repair-U2af: before / after flag counts of the QC01 and RTG01 spare-part registers, and the user's refresh path with the 06_12 lists,
// through the real host on a task-owned disposable LocalDB database.
//   1. EQ_ARTIFACTS = the BASE build (the 03_12 lists): the harness seeds the database (promote-scene-assets, seed-fixtures, seed-demo) and
//      runs its host. Measure QC01 / RTG01 ("before").
//   2. the base host is stopped and the NEW build's host (EQ_NEW_ARTIFACTS, the 06_12 lists) starts on the same database and port. Through its
//      Admin API: import preview for QC and RTG (what a re-import would refresh), confirm with the preview's SHA-256, preview again (must be
//      unchanged), confirm again. Measure ("after").
//   3. optional one 1440 px capture of EQ Jobs > Spare parts condition on a filled row (EQ_WEBROOT = isolated SPA build, EQ_SHOT_DIR = folder).
// Categories (Jobs > Spare parts, same rule as the tiles): Overdue = flag overdue; Due soon = flag dueSoon; Not recorded = no condition;
// No due date = condition recorded and no predicted date; OK = predicted date, no flag. Also: prediction source, rows carrying the
// placeholder remark, and one filled row.
// Usage (from the base checkout, which holds the 03_12 lists): EQ_LOCALDB_INSTANCE=EqU2af* EQ_ARTIFACTS=<base build> EQ_NEW_ARTIFACTS=<new build> [EQ_WEBROOT=<spa> EQ_SHOT_DIR=<dir>] node tools/repair-u2af/probe.mjs <out.json>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';

assert(/^EqU2af[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2af* LocalDB instance and isolated build outputs.');
assert(process.env.EQ_NEW_ARTIFACTS, 'EQ_NEW_ARTIFACTS names the build with the 06_12 lists.');
const out = path.resolve(process.argv[2] ?? path.join(root, 'tmp', 'u2af', 'probe.json'));
const HOST_PORT = 5400;
const env = await startEnv({ tag: 'U2afP', portalPort: 5399, hostPort: HOST_PORT, displaySuffix: '' });
const result = {};
let newHostRef = null;
const MARK = 'Need to update previous records';

async function measure(label, codes = ['QC01', 'RTG01']) {
  const equipment = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items);
  const o = {};
  for (const code of codes) {
    const e = equipment.find((x) => x.code === code);
    const r = await env.need('admin', 'GET', `/spare-parts?equipmentId=${e.id}`);
    const c = { rows: r.rows.length, truncated: r.truncated, tiles: r.counts, overdue: 0, dueSoon: 0, ok: 0, noDueDate: 0, notRecorded: 0, shownInRightCard: 0,
      predictionSource: {}, placeholderRemark: 0, withLife: 0, noDueDateReasons: {} };
    for (const row of r.rows) {
      if (row.flag === 'overdue') c.overdue++;
      else if (row.flag === 'dueSoon') c.dueSoon++;
      if (!row.condition) c.notRecorded++;
      else if (!row.nextPredictedReplacement) { c.noDueDate++; c.noDueDateReasons[row.predictionUnavailableReason ?? 'none'] = (c.noDueDateReasons[row.predictionUnavailableReason ?? 'none'] ?? 0) + 1; }
      else if (!row.flag) c.ok++;
      if (row.shownInRightCard) c.shownInRightCard++;
      c.predictionSource[row.predictionSource ?? 'none'] = (c.predictionSource[row.predictionSource ?? 'none'] ?? 0) + 1;
      if ((row.remarks ?? '').includes(MARK)) c.placeholderRemark++;
      if (row.expectedLifeMonths != null) c.withLife++;
    }
    const sample = r.rows.find((x) => (x.remarks ?? '').includes(MARK) && x.nextPredictedReplacement);
    c.sample = sample ? { part: `${code} ${sample.position.mechanism} > ${sample.position.majorAssembly} > ${sample.position.subAssembly} > ${sample.position.displayName}`,
      condition: sample.condition, fittedOn: sample.fittedOn, next: sample.nextPredictedReplacement, source: sample.predictionSource, lifeMonths: sample.expectedLifeMonths,
      remarks: sample.remarks, flag: sample.flag, shownInRightCard: sample.shownInRightCard } : null;
    o[code] = c;
  }
  result[label] = o;
}

const summary = (p) => ({ outcome: p.outcome, newHistoryEvents: p.newHistoryEvents, refreshed: p.equipment?.reduce((n, e) => n + (e.refreshed ?? 0), 0), held: p.equipment?.reduce((n, e) => n + (e.held ?? 0), 0),
  created: p.equipment?.reduce((n, e) => n + (e.created ?? e.new ?? 0), 0) });

try {
  // 1. the user's current state: the harness seeds with the base build.
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  env.cli('seed-demo');
  await measure('before');
  // 2. swap the host for the new build on the same database and port.
  await env.stopHost();
  const newDll = path.join(path.resolve(process.env.EQ_NEW_ARTIFACTS), 'bin', 'Cict.EqMaintenance.Api', 'debug', 'Cict.EqMaintenance.Api.dll');
  const hostEnv = { ...process.env, ASPNETCORE_ENVIRONMENT: 'Development', ASPNETCORE_URLS: `http://127.0.0.1:${HOST_PORT}`,
    ConnectionStrings__EqMaintenance: `Server=(localdb)\\${env.LOCALDB};Database=${env.DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`,
    EqStorage__RootPath: env.storage, EqHost__CanonicalOrigin: env.ORIGIN, SharedAuth__Issuer: env.ORIGIN + '/auth', SharedAuth__JwksAddress: env.ORIGIN + '/auth/.well-known/jwks.json',
    SharedAuth__AccessCookieName: 'CictEng.Access.Dev', SharedAuth__AllowInsecureHttpForDevelopment: 'true',
    ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}) };
  const newHost = spawn('dotnet', [newDll, ...(process.env.EQ_WEBROOT ? ['--webroot', process.env.EQ_WEBROOT] : [])], { cwd: path.join(path.resolve(process.env.EQ_NEW_ROOT ?? root), 'src', 'Cict.EqMaintenance.Api'), env: hostEnv, stdio: 'ignore' });
  newHostRef = newHost;
  let ready = false;
  for (let i = 0; i < 120 && !ready; i++) { try { ready = (await fetch(`http://127.0.0.1:${HOST_PORT}/eq-maintenance/health/ready`)).status === 200; } catch { /* starting */ } if (!ready) await new Promise((r) => setTimeout(r, 500)); }
  assert(ready, 'The new host did not become ready.');
  result.newHost = path.basename(newDll);
  // 3. the refresh: Admin preview, confirm with its SHA-256, preview again, confirm again.
  result.refresh = {};
  for (const kind of ['qc', 'rtg']) {
    const preview = await env.need('admin', 'GET', `/admin/${kind}-parts/import-preview`);
    const confirm = await env.need('admin', 'POST', `/admin/${kind}-parts/import`, { sourceSha256: preview.sourceSha256 });
    const again = await env.need('admin', 'GET', `/admin/${kind}-parts/import-preview`);
    const repeat = await env.need('admin', 'POST', `/admin/${kind}-parts/import`, { sourceSha256: again.sourceSha256 });
    result.refresh[kind] = { sha256: preview.sourceSha256, fileName: preview.fileName ?? preview.sourceFileName ?? null, preview: summary(preview), confirm: summary(confirm), previewAfter: summary(again), repeatConfirm: summary(repeat) };
  }
  await measure('after');
  {
    if (process.env.EQ_WEBROOT && process.env.EQ_SHOT_DIR) {
      // One 1440 px capture of EQ Jobs > Spare parts condition on a filled row (date, frequency and remark).
      const equipment = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items);
      const sample = result.after.QC01.sample;
      const b = await env.browser({ port: 9374, gpu: 'none' });
      const { signIn, waitFor } = env.helpers(b);
      const name = sample.part.split(' > ').pop();
      const route = `/eq/jobs/spare-parts?equipment=${equipment.find((x) => x.code === 'QC01').id}&q=${encodeURIComponent(name)}`;
      await b.viewport(1440, 900, false);
      await signIn('eq', route);
      if (!await waitFor("document.querySelector('main h1') && !document.querySelector('main .state-loading')")) throw new Error('Spare parts did not load');
      await new Promise((r) => setTimeout(r, 1200));
      fs.mkdirSync(process.env.EQ_SHOT_DIR, { recursive: true });
      await b.screenshot(path.join(process.env.EQ_SHOT_DIR, 'spare-parts-filled-row-1440.png'));
      result.screenshot = { route, part: sample.part };
    }
  }
  result.ok = true;
} catch (e) {
  result.error = String(e?.stack ?? e).slice(0, 1500);
  throw e;
} finally {
  try { newHostRef?.kill(); } catch { /* already gone */ }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  await env.stop();
}
console.log(JSON.stringify(result, null, 1));
