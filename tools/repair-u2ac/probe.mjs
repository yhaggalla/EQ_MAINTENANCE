// Repair-U2ac (U2-C63, D-528..D-531): API probe of the back-dated register replacement on a freshly seeded task database (real host,
// harness roles: eq = EQ Team, eqfac = EQ + FAC Team, admin = Admin).
//   request   QC03 "Trolley sheave 3" (workbook replaced 2025-03-19): 2024-02-13 by EQ Team without a reason (422), with a reason (202,
//             row unchanged), a second request (409), own approval (403), Admin approval (applied on 2024-02-13).
//   reject    QC03 "Trolley sheave 4": request by EQ Team, Admin rejects, row unchanged.
//   direct    QC05 "Trolley sheave 3" (workbook replaced 2020-10-27): Admin 2020-01-01 without a reason (422), with a reason (200,
//             self-authorised).
//   sameDate  QC06 first replaced workbook part: EQ Team on its latest date (200, immediate).
// Usage: EQ_LOCALDB_INSTANCE=EqU2ac* EQ_ARTIFACTS=<isolated build> node tools/repair-u2ac/probe.mjs <out.json>
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';

assert(/^EqU2ac[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2ac* LocalDB instance and isolated build outputs.');
const out = path.resolve(process.argv[2] ?? path.join(root, 'tmp', 'u2ac', 'probe.json'));
const env = await startEnv({ tag: 'U2acP', portalPort: 5395, hostPort: 5396, displaySuffix: '' });
const result = {};
const fields = ['condition', 'replacedOn', 'fittedOn', 'brand', 'itemDescription', 'nextPredictedReplacement', 'predictionSource', 'flag', 'lastSource', 'currentInstallationId'];
const state = (row) => Object.fromEntries(fields.map((f) => [f, row?.[f] ?? null]));
const brief = (r) => ({ status: r.status, code: r.body?.code ?? null, latestRecordedOn: r.body?.latestRecordedOn ?? null, state: r.body?.state ?? null });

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
  const replacement = (r, date, reason) => ({ version: r.version, expectedCurrentInstallationId: null, replacedOn: date, itemDescription: 'Probe back-dated item',
    brand: 'Probe brand', quantity: 1, uom: r.position.uom, ...(reason ? { reason } : {}) });

  // ---- request -> approve
  const s3 = await row('QC03', 'Trolley sheave 3');
  const request = { part: `QC03 ${s3.position.displayName}`, before: state(s3) };
  request.noReason = brief(await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(s3, '2024-02-13')));
  const queued = await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(s3, '2024-02-13', 'Probe: 2024 work order found'));
  request.queued = { ...brief(queued), approvalId: queued.body?.approvalId ?? null, targetKey: queued.body?.targetKey ?? null };
  request.rowUnchanged = JSON.stringify(state(await reload('QC03', s3))) === JSON.stringify(request.before);
  request.pendingBadge = (await env.need('eq', 'GET', '/approvals/pending-targets')).items.some((i) => i.targetKey === `position:${s3.position.id}`);
  request.secondRequest = brief(await env.api('eqfac', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(s3, '2024-03-01', 'Probe: second')));
  request.ownApprove = brief(await env.api('eq', 'POST', `/approvals/${queued.body.approvalId}/approve`, { reason: null }));
  const inboxItem = (await env.need('admin', 'GET', '/approvals')).pending.find((i) => i.id === queued.body.approvalId);
  request.inbox = { operation: inboxItem?.operation, label: inboxItem?.label, oldValue: inboxItem?.oldValue, requestedValue: inboxItem?.requestedValue };
  request.approve = brief(await env.api('admin', 'POST', `/approvals/${queued.body.approvalId}/approve`, { reason: null }));
  request.after = state(await reload('QC03', s3));
  request.historyTop = (await env.need('admin', 'GET', `${base('QC03', s3)}/history`)).history.slice(0, 2).map((h) => ({ source: h.source, reason: h.reason, actor: h.actor?.displayName ?? null }));
  result.request = request;

  // ---- request -> reject
  const s4 = await row('QC03', 'Trolley sheave 4');
  const reject = { part: `QC03 ${s4.position.displayName}`, before: state(s4) };
  const earlier = new Date(Date.parse(s4.replacedOn ?? s4.fittedOn) - 30 * 86400000).toISOString().slice(0, 10);
  const rq = await env.api('eq', 'POST', `${base('QC03', s4)}/record-replacement`, replacement(s4, earlier, 'Probe: to be rejected'));
  reject.queued = { ...brief(rq), replacedOn: earlier };
  reject.reject = brief(await env.api('admin', 'POST', `/approvals/${rq.body.approvalId}/reject`, { reason: 'Probe: no evidence' }));
  reject.rowUnchanged = JSON.stringify(state(await reload('QC03', s4))) === JSON.stringify(reject.before);
  result.reject = reject;

  // ---- Admin direct
  const v = await row('QC05', 'Trolley sheave 3');
  const direct = { part: `QC05 ${v.position.displayName}`, before: state(v) };
  direct.noReason = brief(await env.api('admin', 'POST', `${base('QC05', v)}/record-replacement`, replacement(v, '2020-01-01')));
  const saved = await env.api('admin', 'POST', `${base('QC05', v)}/record-replacement`, replacement(v, '2020-01-01', 'Probe: Admin record found'));
  direct.saved = { status: saved.status, after: state(saved.body) };
  direct.selfAuthorised = (await env.need('admin', 'GET', '/approvals')).mine.filter((i) => i.targetKey === `position:${v.position.id}`)
    .map((i) => ({ state: i.state, operation: i.operation, reason: i.reason }));
  result.direct = direct;

  // ---- on the latest date: immediate
  const qc06 = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${id('QC06')}`)).rows
    .find((r) => r.condition === 'replaced' && r.currentInstallationId === null && r.position.kind === 'serialized');
  const same = await env.api('eq', 'POST', `${base('QC06', qc06)}/record-replacement`, replacement(qc06, qc06.replacedOn));
  result.sameDate = { part: `QC06 ${qc06.position.displayName}`, replacedOn: qc06.replacedOn, status: same.status, after: state(same.body) };
} finally {
  result.cleanup = await env.stop();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 1).slice(0, 6000));
}
