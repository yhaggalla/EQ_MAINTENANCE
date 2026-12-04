// Repair-U2ab2 (N1, D-520): reruns the re-check's probes C and D on a freshly seeded task database (real host, harness roles).
//   C  QC05 "Trolley wheel 01": Admin Edit current data (brand UserBrand, current item date 2025-03-26), EQ Team replacement 2025-04-25,
//      Admin void-latest, then Admin QC preview + confirm. Expected: the amended state comes back and the import leaves it.
//   D  QC05 "Trolley wheel 04": Admin change next replacement to 2027-06-30, EQ Team replacement 2026-11-20, Admin void-latest, then the
//      QC import. Expected: the manual next date is in force again, the rest is the workbook's.
// Usage: EQ_LOCALDB_INSTANCE=EqU2ab* EQ_ARTIFACTS=<isolated build> node tools/repair-u2ab/probe-n1.mjs <out.json>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';

assert(/^EqU2ab[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2ab* LocalDB instance and isolated build outputs.');
const out = path.resolve(process.argv[2] ?? path.join(root, 'tmp', 'u2ab2', 'probe-n1.json'));
const env = await startEnv({ tag: 'U2ab2P', portalPort: 5395, hostPort: 5396, displaySuffix: '' });
const result = {};
const fields = ['condition', 'replacedOn', 'fittedOn', 'brand', 'serialNumber', 'remarks', 'itemDescription', 'nextPredictedReplacement', 'predictionSource', 'flag',
  'lastSource', 'currentInstallationId', 'shownInRightCard'];
const state = (row) => Object.fromEntries(fields.map((f) => [f, row?.[f] ?? null]));
const diff = (a, b) => fields.filter((f) => f !== 'lastSource' && JSON.stringify(a[f]) !== JSON.stringify(b[f]));
try {
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  env.cli('seed-demo');
  const equipment = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items);
  const qc05 = equipment.find((e) => e.code === 'QC05').id;
  const row = async (name) => (await env.need('admin', 'GET', `/spare-parts?equipmentId=${qc05}&q=${encodeURIComponent(name)}`)).rows.find((r) => r.position.displayName === name);
  const reload = async (r) => (await env.need('admin', 'GET', `/spare-parts?equipmentId=${qc05}&positionId=${r.position.id}`)).rows[0];
  const base = (r) => `/equipment/${qc05}/positions/${r.position.id}/spare-part`;
  const replacement = (r, date) => ({ version: r.version, expectedCurrentInstallationId: null, replacedOn: date, itemDescription: 'Recheck item', brand: 'RecheckBrand',
    quantity: 1, uom: r.position.uom });
  async function importQc() {
    const preview = await env.need('admin', 'GET', '/admin/qc-parts/import-preview');
    const confirm = await env.need('admin', 'POST', '/admin/qc-parts/import', { sourceSha256: preview.sourceSha256 });
    return { refreshedQc05: preview.equipment.find((e) => e.code === 'QC05').refreshed ?? 0, outcome: confirm.outcome };
  }

  // ---- C: amendment, replacement, void.
  const c = await row('Trolley wheel 01');
  const C = { part: c.position.displayName, start: state(c) };
  const amend = await env.api('admin', 'POST', `${base(c)}/amend`, { version: c.version, reason: 'Recheck: verified at the crane', brand: 'UserBrand', currentItemOn: '2025-03-26' });
  C.amend = { status: amend.status };
  C.afterAmend = state(amend.body);
  const recorded = await env.api('eq', 'POST', `${base(c)}/record-replacement`, replacement(amend.body, '2025-04-25'));
  C.recordBetween = { replacedOn: '2025-04-25', status: recorded.status };
  C.afterRecord = state(recorded.body);
  const voided = await env.api('admin', 'POST', `${base(c)}/void-latest`, { version: recorded.body.version, reason: 'Recheck: entered on the wrong part' });
  C.void = { status: voided.status };
  C.afterVoid = state(await reload(c));
  C.diffVsAmended = diff(C.afterVoid, C.afterAmend);
  C.diffVsWorkbook = diff(C.afterVoid, C.start);
  C.import = await importQc();
  C.afterImport = diff(state(await reload(c)), C.afterVoid);
  C.history = (await env.need('admin', 'GET', `${base(c)}/history`)).history.map((h) => h.source);
  result.C = C;

  // ---- D: manual next date, replacement, void.
  const d = await row('Trolley wheel 04');
  const D = { part: d.position.displayName, start: state(d) };
  const schedule = await env.api('admin', 'POST', `${base(d)}/change-next-replacement`, { version: d.version, nextReplacementOn: '2027-06-30', reason: 'Recheck: window set' });
  D.schedule = { status: schedule.status };
  D.afterSchedule = state(schedule.body);
  const recordedD = await env.api('eq', 'POST', `${base(d)}/record-replacement`, replacement(schedule.body, '2026-11-20'));
  D.record = { replacedOn: '2026-11-20', status: recordedD.status, nextPredictedReplacement: recordedD.body?.nextPredictedReplacement, predictionSource: recordedD.body?.predictionSource };
  const voidedD = await env.api('admin', 'POST', `${base(d)}/void-latest`, { version: recordedD.body.version, reason: 'Recheck: entered on the wrong part' });
  D.void = { status: voidedD.status };
  D.afterVoid = state(await reload(d));
  D.diffVsSchedule = diff(D.afterVoid, D.afterSchedule);
  D.diffVsStart = diff(D.afterVoid, D.start);
  D.import = await importQc();
  D.afterImport = diff(state(await reload(d)), D.afterVoid);
  result.D = D;
} finally {
  result.cleanup = await env.stop();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ C: { diffVsAmended: result.C?.diffVsAmended, import: result.C?.import, afterImport: result.C?.afterImport },
    D: { diffVsSchedule: result.D?.diffVsSchedule, import: result.D?.import, afterImport: result.D?.afterImport }, cleanup: result.cleanup }, null, 1));
}
