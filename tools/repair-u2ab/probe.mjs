// Repair-U2ab (U2-C62, D-514..D-517): reruns the full pre-U2 review's two probes on a freshly seeded task database (real host, harness
// roles) and measures the read and export costs with the full QC / RTG registers.
//   voidRecovery     QC05 "Trolley sheave 3" (workbook replaced 2020-10-27, Overdue): the review's back-dated replacement (2020-01-01) is now
//                    refused; a replacement dated 2026-11-20 is recorded by EQ Team and voided by an Admin; then Admin QC preview + confirm.
//   workbookOrder    QC03 "Trolley sheave 3" (workbook replaced 2025-03-19): record-replacement 2024-02-13 by EQ Team; QC03 "Trolley sheave 4":
//                    record-original via the API.
//   timing           GET /fleet (15 samples after 2 warm-ups), GET /spare-parts?type=QC|RTG (5 samples), GET /exports/spare-parts.xlsx unfiltered
//                    and per type (3 samples each).
// Usage: EQ_LOCALDB_INSTANCE=EqU2ab* EQ_ARTIFACTS=<isolated build> node tools/repair-u2ab/probe.mjs <out.json>
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';

assert(/^EqU2ab[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2ab* LocalDB instance and isolated build outputs.');
const out = path.resolve(process.argv[2] ?? path.join(root, 'tmp', 'u2ab', 'probe.json'));
const env = await startEnv({ tag: 'U2abP', portalPort: 5391, hostPort: 5392, displaySuffix: '' });
const result = {};
const fields = ['condition', 'replacedOn', 'fittedOn', 'brand', 'serialNumber', 'remarks', 'nextPredictedReplacement', 'predictionSource', 'flag', 'lastSource',
  'currentInstallationId', 'shownInRightCard'];
const state = (row) => Object.fromEntries(fields.map((f) => [f, row?.[f] ?? null]));
const p50 = (xs) => { const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.floor((s.length - 1) / 2)]); };
async function sample(user, url, n, warm = 0) {
  for (let i = 0; i < warm; i++) await env.api(user, 'GET', url, undefined, { raw: true });
  const runs = [];
  for (let i = 0; i < n; i++) runs.push(await env.api(user, 'GET', url, undefined, { raw: true }));
  const ms = runs.map((r) => r.ms);
  return { status: runs[0].status, bytes: runs[0].bytes, samples: n, p50: p50(ms), min: Math.round(Math.min(...ms)), max: Math.round(Math.max(...ms)) };
}
function downGuards() {
  const dir = path.join(root, 'src', 'Cict.EqMaintenance.Infrastructure', 'Persistence', 'Migrations');
  const files = ['20261123101518_TechnicalDataRecordedValues', '20261125170219_EngineeringApprovals', '20261201183956_MajorComponentRegister',
    '20261202082403_EnsureRtgWorkbookImportKind'];
  const out = {};
  for (const name of files) {
    const text = fs.readFileSync(path.join(dir, `${name}.cs`), 'utf8');
    const down = text.slice(text.indexOf('protected override void Down'));
    const sql = [...down.matchAll(/migrationBuilder\.Sql\((?:"""([\s\S]*?)"""|"((?:[^"\\]|\\.)*)")\)/g)].map((m) => (m[1] ?? m[2]).trim()).join('\n');
    // Inside a transaction that is always rolled back: a guard only reads, the THROW reports whether it would refuse.
    const script = `
$ErrorActionPreference = 'Stop'
if ($env:EQ_GUARD_INSTANCE -notmatch '^EqU2ab[\\w.-]+$' -or $env:EQ_GUARD_DB -notmatch '^EqMaintenanceDisposable_P11U2abP_[0-9]+$') { throw 'Not the task database' }
$c = [System.Data.SqlClient.SqlConnection]::new("Server=(localdb)\\$env:EQ_GUARD_INSTANCE;Database=$env:EQ_GUARD_DB;Integrated Security=true;TrustServerCertificate=true")
$c.Open()
$t = $c.BeginTransaction()
try { $k = $c.CreateCommand(); $k.Transaction = $t; $k.CommandText = [Console]::In.ReadToEnd(); [void]$k.ExecuteNonQuery(); 'allowed' }
catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; 'refused: ' + $e.Message }
finally { $t.Rollback(); $c.Dispose() }
`;
    const run = spawnSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
      input: sql, encoding: 'utf8', env: { ...process.env, EQ_GUARD_INSTANCE: env.LOCALDB, EQ_GUARD_DB: env.DB } });
    out[name] = { guard: sql.replace(/\s+/g, ' ').slice(0, 400), result: (run.stdout || run.stderr).trim().split(/\r?\n/).pop() };
  }
  return out;
}

try {
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  const t0 = Date.now();
  env.cli('seed-demo');
  result.seedDemoSeconds = Math.round((Date.now() - t0) / 1000);
  const equipment = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items);
  const id = (code) => equipment.find((e) => e.code === code).id;
  const row = async (code, name, replacedOn) => {
    const rows = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${id(code)}&q=${encodeURIComponent(name)}`)).rows.filter((r) => r.position.displayName === name);
    return rows.find((r) => r.replacedOn === replacedOn) ?? rows[0];
  };
  const reload = async (code, r) => (await env.need('admin', 'GET', `/spare-parts?equipmentId=${id(code)}&positionId=${r.position.id}`)).rows[0];
  const base = (code, r) => `/equipment/${id(code)}/positions/${r.position.id}/spare-part`;
  const replacement = (r, date) => ({ version: r.version, expectedCurrentInstallationId: null, replacedOn: date, itemDescription: 'Probe item', brand: null,
    quantity: 1, uom: r.position.uom });

  // ---- Probe 2 of the review (probe2.json): void recovery on QC05 Trolley sheave 3, then the Admin QC import.
  const v = await row('QC05', 'Trolley sheave 3', '2020-10-27');
  const recovery = { part: v.position.displayName, start: state(v) };
  const early = await env.api('eq', 'POST', `${base('QC05', v)}/record-replacement`, replacement(v, '2020-01-01'));
  recovery.recordEarlier = { replacedOn: '2020-01-01', status: early.status, code: early.body?.code, latestRecordedOn: early.body?.latestRecordedOn ?? null };
  const recorded = await env.api('eq', 'POST', `${base('QC05', v)}/record-replacement`, replacement(v, '2026-11-20'));
  recovery.recordLater = { replacedOn: '2026-11-20', status: recorded.status };
  recovery.afterRecord = state(recorded.body);
  const voided = await env.api('admin', 'POST', `${base('QC05', v)}/void-latest`, { version: recorded.body.version, reason: 'Repair-U2ab probe: entered on the wrong part' });
  recovery.adminVoid = { status: voided.status };
  recovery.afterVoid = state(await reload('QC05', v));
  recovery.restoredInPlace = JSON.stringify({ ...recovery.afterVoid, lastSource: null }) === JSON.stringify({ ...recovery.start, lastSource: null });
  const preview = await env.need('admin', 'GET', '/admin/qc-parts/import-preview');
  const confirm = await env.need('admin', 'POST', '/admin/qc-parts/import', { sourceSha256: preview.sourceSha256 });
  recovery.import = { refreshedQc05: preview.equipment.find((e) => e.code === 'QC05').refreshed ?? 0, outcome: confirm.outcome };
  recovery.afterImport = state(await reload('QC05', v));
  const history = await env.need('admin', 'GET', `${base('QC05', v)}/history`);
  recovery.historySources = history.history.map((h) => h.source);
  result.voidRecovery = recovery;

  // ---- Probe 1 of the review (probe.json): back-dated replacement and Record Original on QC03 workbook parts.
  const s3 = await row('QC03', 'Trolley sheave 3', '2025-03-19');
  const order = { part: s3.position.displayName, before: state(s3) };
  const back = await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(s3, '2024-02-13'));
  order.recordEarlier = { requestedReplacedOn: '2024-02-13', status: back.status, code: back.body?.code, latestRecordedOn: back.body?.latestRecordedOn ?? null };
  order.after = state(await reload('QC03', s3));
  order.unchanged = JSON.stringify(order.after) === JSON.stringify(order.before);
  const s4 = await row('QC03', 'Trolley sheave 4', '2024-03-13');
  const original = await env.api('eq', 'POST', `${base('QC03', s4)}/record-original`, { version: s4.version, itemDescription: 'Probe original' });
  order.recordOriginal = { part: s4.position.displayName, replacedOn: s4.replacedOn, status: original.status, code: original.body?.code };
  order.originalUnchanged = JSON.stringify(state(await reload('QC03', s4))) === JSON.stringify(state(s4));
  const allowed = await env.api('eq', 'POST', `${base('QC03', s3)}/record-replacement`, replacement(s3, '2025-03-19'));
  order.sameDateAllowed = { replacedOn: '2025-03-19', status: allowed.status };
  result.workbookOrder = order;

  // ---- Timing (D-516, D-517). The task database holds the full registers (QC 14 x 341, RTG 46 x 164).
  result.timing = {
    fleet: await sample('mgmt', '/fleet', 15, 2),
    fleetQc: await sample('mgmt', '/fleet?type=QC', 15, 2),
    sparePartsQcType: await sample('eq', '/spare-parts?type=QC', 5, 1),
    sparePartsRtgType: await sample('eq', '/spare-parts?type=RTG', 5, 1),
    exportAll: await sample('eq', '/exports/spare-parts.xlsx', 3),
    exportQc: await sample('eq', '/exports/spare-parts.xlsx?type=QC', 3),
    exportRtg: await sample('eq', '/exports/spare-parts.xlsx?type=RTG', 3),
  };
  result.registerTotal = (await env.need('eq', 'GET', '/spare-parts')).counts.total;

  // ---- F5 (D-518): each new Down guard, taken verbatim from its migration, run alone against the seeded task database.
  result.downGuards = downGuards();
} finally {
  result.cleanup = await env.stop();
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 1).slice(0, 4000));
}
