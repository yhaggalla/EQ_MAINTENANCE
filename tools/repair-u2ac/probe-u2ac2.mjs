// Repair-U2ac2 (D-532..D-534): rerun of the focused review's P1 and P3 probes on a freshly seeded task database (real host, harness
// roles: eq = EQ Team, admin = Admin).
//   P1        QC03 "Trolley sheave 3" (workbook replaced 2025-03-19): EQ Team 2024-02-13 with a reason, Admin approves; then EQ Team
//             2024-12-09: 422 without a reason, 202 with one (was 200 before the fix); below the event 409 (no approval); the second
//             request approved; EQ Team on the workbook date 200.
//   P1direct  QC05 "Trolley sheave 3" (workbook replaced 2020-10-27): Admin 2020-01-01 directly with a reason; EQ Team 2020-06-01: 422 / 202.
//   P1job     QC03 "Trolley sheave 4": Admin job completion of a back-dated line without (422) and with a reason (200, audit reason);
//             EQ Team register 422 / 202 in the band, EQ Team job completion in the band 409 (approvalAvailable true).
//   P3        QC03 "Trolley sheave 1" (Original, fitted 2013-02-01): 2013-01-02 refused before the Commissioned on for Admin, EQ Team
//             (with a reason) and an Admin job completion (422 replacement_before_commissioning); no approval request, row unchanged.
// Usage: EQ_LOCALDB_INSTANCE=EqU2ac* EQ_ARTIFACTS=<isolated build> node tools/repair-u2ac/probe-u2ac2.mjs <out.json>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';

assert(/^EqU2ac[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2ac* LocalDB instance and isolated build outputs.');
const out = path.resolve(process.argv[2] ?? path.join(root, 'tmp', 'u2ac2', 'probe-u2ac2.json'));
const env = await startEnv({ tag: 'U2ac2P', portalPort: 5397, hostPort: 5398, displaySuffix: '' });
const result = {};
const fields = ['condition', 'replacedOn', 'fittedOn', 'brand', 'itemDescription', 'nextPredictedReplacement', 'predictionSource', 'lastSource', 'currentInstallationId'];
const state = (row) => Object.fromEntries(fields.map((f) => [f, row?.[f] ?? null]));
const brief = (r) => ({ status: r.status, code: r.body?.code ?? null, latestRecordedOn: r.body?.latestRecordedOn ?? null, approvalAvailable: r.body?.approvalAvailable ?? null,
  commissionedOn: r.body?.commissionedOn ?? null, field: r.body?.field ?? null, state: r.body?.state ?? null });
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

try {
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  const t0 = Date.now();
  env.cli('seed-demo');
  result.seedDemoSeconds = Math.round((Date.now() - t0) / 1000);
  const equipment = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items);
  const id = (code) => equipment.find((e) => e.code === code).id;
  const row = async (code, name) => (await env.need('admin', 'GET', `/spare-parts?equipmentId=${id(code)}&q=${encodeURIComponent(name)}`)).rows
    .find((r) => r.position.displayName === name && r.currentInstallationId === null);
  const reload = async (code, r) => (await env.need('admin', 'GET', `/spare-parts?equipmentId=${id(code)}&positionId=${r.position.id}`)).rows[0];
  const base = (code, r) => `/equipment/${id(code)}/positions/${r.position.id}/spare-part`;
  const floor = async (code, r) => (await env.need('admin', 'GET', `/equipment/${id(code)}/positions/${r.position.id}/installations`)).dateFloor;
  const replacement = (r, date, reason) => ({ version: r.version, expectedCurrentInstallationId: r.currentInstallationId ?? null, replacedOn: date, itemDescription: 'Probe U2ac2 item',
    brand: 'Probe brand', quantity: 1, uom: r.position.uom, ...(reason ? { reason } : {}) });
  const line = (r, date, expected = null) => ({ partPositionId: r.position.id, mode: 'full', expectedCurrentInstallationId: expected, removedQuantity: null, removedItemKnown: false,
    removedItemDescription: null, removedItemSerial: null, itemDescription: 'Probe U2ac2 job item', manufacturer: null, modelOrPartNumber: null, serialNumber: null,
    quantity: 1, uom: r.position.uom, replacedOn: date, note: null, conditionRemarks: null });
  const job = async (code, title) => env.need('admin', 'POST', '/jobs', { equipmentId: id(code), target: { level: 'equipment' }, kind: 'replacement', title, initialStatus: 'pending' }, 201);
  const complete = (user, j, lines, reason) => env.api(user, 'POST', `/jobs/${j.id}/complete`, { version: j.version, completedOn: today, completionNote: 'Probe U2ac2 completion', lines, ...(reason ? { reason } : {}) });
  const gated = async (code, r, date, because) => {
    const current = await reload(code, r);
    const noReason = brief(await env.api('eq', 'POST', `${base(code, r)}/record-replacement`, replacement(current, date)));
    const withReason = await env.api('eq', 'POST', `${base(code, r)}/record-replacement`, replacement(current, date, `Probe U2ac2: ${because}`));
    return { date, noReason, withReason: { ...brief(withReason), approvalId: withReason.body?.approvalId ?? null },
      rowUnchanged: JSON.stringify(state(await reload(code, r))) === JSON.stringify(state(current)) };
  };

  // ---- P1: approve 2024-02-13, then EQ Team 2024-12-09 -> 422 / 202
  const s3 = await row('QC03', 'Trolley sheave 3');
  const p1 = { part: `QC03 ${s3.position.displayName}`, start: state(s3), floorBefore: await floor('QC03', s3) };
  const first = await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(s3, '2024-02-13', 'Probe U2ac2: old log book'));
  p1.firstRequest = brief(first);
  p1.firstApprove = brief(await env.api('admin', 'POST', `/approvals/${first.body.approvalId}/approve`, { reason: null }));
  p1.afterApprove = state(await reload('QC03', s3));
  p1.floorAfterApprove = await floor('QC03', s3);
  p1.between = await gated('QC03', s3, '2024-12-09', 'between the approved event and the workbook date');
  p1.belowEvent = brief(await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(await reload('QC03', s3), '2024-01-01', 'Probe U2ac2: below the event')));
  p1.secondApprove = brief(await env.api('admin', 'POST', `/approvals/${p1.between.withReason.approvalId}/approve`, { reason: null }));
  p1.afterSecondApprove = state(await reload('QC03', s3));
  p1.onWorkbookDate = brief(await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(await reload('QC03', s3), '2025-03-19')));
  p1.final = state(await reload('QC03', s3));
  result.P1 = p1;

  // ---- after an Admin direct entry
  const v = await row('QC05', 'Trolley sheave 3');
  const direct = { part: `QC05 ${v.position.displayName}`, start: state(v) };
  direct.adminDirect = brief(await env.api('admin', 'POST', `${base('QC05', v)}/record-replacement`, replacement(v, '2020-01-01', 'Probe U2ac2: Admin record found')));
  direct.floor = await floor('QC05', v);
  direct.between = await gated('QC05', v, '2020-06-01', 'after an Admin direct entry');
  result.P1direct = direct;

  // ---- after an Admin job completion
  const s4 = await row('QC03', 'Trolley sheave 4');
  const jobCase = { part: `QC03 ${s4.position.displayName}`, start: state(s4) };
  const latest4 = s4.replacedOn ?? s4.fittedOn;
  const date4 = new Date(Date.parse(latest4) - 60 * 86400000).toISOString().slice(0, 10);
  const band4 = new Date(Date.parse(latest4) - 30 * 86400000).toISOString().slice(0, 10);
  const j1 = await job('QC03', 'Probe U2ac2 back-dated completion');
  jobCase.adminNoReason = brief(await complete('admin', j1, [line(s4, date4)]));
  const done = await complete('admin', j1, [line(s4, date4)], 'Probe U2ac2: job card found');
  jobCase.adminWithReason = { status: done.status, replacedOn: date4 };
  jobCase.after = state(await reload('QC03', s4));
  jobCase.floor = await floor('QC03', s4);
  jobCase.between = await gated('QC03', s4, band4, 'after an Admin job completion');
  const j2 = await job('QC03', 'Probe U2ac2 EQ Team completion in the band');
  jobCase.eqJobInBand = brief(await complete('eq', j2, [line(s4, band4, (await reload('QC03', s4)).currentInstallationId)], 'Probe U2ac2: EQ reason'));
  result.P1job = jobCase;

  // ---- P3: before the Commissioned on, refused for every role
  const s1 = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${id('QC03')}&q=${encodeURIComponent('Trolley sheave 1')}`)).rows
    .find((r) => r.position.displayName === 'Trolley sheave 1');
  const p3 = { part: `QC03 ${s1.position.displayName}`, start: state(s1), commissionedOn: equipment.find((e) => e.code === 'QC03').commissionedOn ?? null, floor: await floor('QC03', s1) };
  p3.adminNoReason = brief(await env.api('admin', 'POST', `${base('QC03', s1)}/record-replacement`, replacement(s1, '2013-01-02')));
  p3.adminWithReason = brief(await env.api('admin', 'POST', `${base('QC03', s1)}/record-replacement`, replacement(s1, '2013-01-02', 'Probe U2ac2: before commissioning')));
  p3.eqWithReason = brief(await env.api('eq', 'POST', `${base('QC03', s1)}/record-replacement`, replacement(s1, '2013-01-02', 'Probe U2ac2: before commissioning')));
  const j3 = await job('QC03', 'Probe U2ac2 line before commissioning');
  p3.adminJob = brief(await complete('admin', j3, [line(s1, '2013-01-02', s1.currentInstallationId)], 'Probe U2ac2: before commissioning'));
  p3.rowUnchanged = JSON.stringify(state(await reload('QC03', s1))) === JSON.stringify(p3.start);
  p3.approvalRequests = (await env.need('admin', 'GET', '/approvals')).pending.filter((i) => i.targetKey === `position:${s1.position.id}`).length;
  p3.onCommissioningDate = brief(await env.api('eq', 'POST', `${base('QC03', s1)}/record-replacement`, replacement(s1, '2013-02-01')));
  result.P3 = p3;
} finally {
  result.cleanup = await env.stop();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 1).slice(0, 8000));
}
