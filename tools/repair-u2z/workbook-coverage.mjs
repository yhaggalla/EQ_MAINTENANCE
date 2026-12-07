// Repair-U2z (U2-C59, D-498): workbook coverage for every QC (14 x 341) and RTG (46 x 164) row in the running app, through the real API.
// For each workbook row (mechanism > assembly > sub assembly > component) of each crane it checks that exactly one active major spare part
// with that path and name is listed in Jobs > Spare parts for the crane, is in the equipment tree and the equipment page register (Current),
// and is found by the Jobs search for its name. The reverse check lists active major spare parts whose path and name match no workbook
// row (renamed, leftover or duplicate). Repair-U2z2 (D-503): on every QC the left short-rail mesh (trolley.rail.short-rail.left) opens
// "Short rail - left side" and the hinge-joint mesh opens no register part (geometry / area only).
//
// Scenarios (argument 1):
//   fresh     reference setup, seed-fixtures and seed-demo (which imports both workbooks).
//   upgraded  the preview history: historical AdminCli builds replay legacy fixtures (7f65067), the U2h demo seed (9e2fadd), the U2r QC
//             import (3122c18) and the U2u QC + first RTG import (3eeb4e2) on the same database, then this build migrates and seed-demo
//             re-imports. Set EQ_U2Z_HISTORY to the folder that holds art-<commit>/ builds and wt-<commit>/ checkouts, and
//             EQ_LEGACY_FIXTURE_CLI / EQ_LEGACY_FIXTURE_ROOT / EQ_LEGACY_CATALOGUE_ROOT as for tools/repair-u2f/legacy-fixtures.mjs.
//   drift     fresh, then through the Admin API an Admin retires QC01 "Short rail - left side" and renames one RTG07 part (the preview
//             symptom); the attempt to take "Short rail - right side" out of the register is refused by the API (400, recorded as
//             undesignateStatus), so that case is covered by the integration test. The coverage is measured, and the Admin workbook
//             preview + confirm restores them.
// Argument 2: output folder for coverage-<scenario>.json and missing-<scenario>.csv. Task LocalDB only (EQ_LOCALDB_INSTANCE=EqU2z*, EqU2y2*
// or EqU2ab*).
//
// Repair-U2ab (U2-C62, D-514): before the repeat import every scenario also records a register replacement on one QC and one RTG
// workbook part and has an Admin void it; the part must return to its workbook state (condition, dates, brand, flag, right card) and the
// repeat preview / import must stay empty / unchanged (voidRestore in the JSON; a mismatch is a problem).
//
// Repair-U2y step 2 (U2-C58 / U2-C59, D-504..D-510): the 03_12 lists. The upgraded history adds the Repair-U2z2 build (887ed10, the
// 02_12 lists) as the last historical step, so the run starts from the user's preview state. Each scenario also records the right-card
// and due impact at 2026-12-04 (EQ_IMPACT_DATE) for QC and RTG, the stored workbook history against the workbook History sheet (missing,
// duplicate, extra) and the Admin preview counts (refreshed, remapped, held, commissioning). The upgraded run records user data through the
// API before the import (a register Original, a register replacement, a manual next replacement date, a correction and an app remark on
// QC03 and RTG05) and checks the import kept them.
//
// Repair-U2y step 3 (D-521..D-525): RTG Commissioned on (D-523) and per type the commissioning before -> after, what waits for pending
// approvals (heldNotes, heldHistoryEvents) and the parts newly shown on the right card (newlyShown, unticksEnded) in every preview summary.
// The upgraded run also has an EQ Team user raise a pending next-replacement request on one QC and one RTG workbook part predicted from
// Commissioned on (original, no fitted / corrected / manual date; no date yet while Commissioned on is not set), confirms both imports through the Admin API (the confirm must equal its preview; the cranes' commissioning waits),
// approves the requests (none may be stale) and lets seed-demo apply what waited; after it every QC / RTG carries its rule date.
// Task LocalDB EqU2y3* is accepted too, and EqU2ac* (Repair-U2ac).
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';
import { leaves } from '../p11/qc-register-reconcile.mjs';
import { seedLegacyBeforeMigrate } from '../repair-u2f/legacy-fixtures.mjs';

const scenario = process.argv[2] ?? 'fresh';
const out = path.resolve(process.argv[3] ?? path.join(root, 'tmp', 'u2z', 'coverage'));
assert(['fresh', 'upgraded', 'drift'].includes(scenario), 'Scenario: fresh, upgraded or drift.');
assert(/^EqU2(?:z|y2|y3|ab|ac)[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2z* / EqU2y2* / EqU2y3* / EqU2ab* / EqU2ac* LocalDB instance and isolated build outputs.');
fs.mkdirSync(out, { recursive: true });

const reader = `
import json, sys
from openpyxl import load_workbook
rows = {}
for kind, file, sheet in (('QC', sys.argv[1], 'All QCs'), ('RTG', sys.argv[2], 'All RTGs')):
    book = load_workbook(file, read_only=True, data_only=True)
    due = 10 if kind == 'QC' else 11
    rows[kind] = [[i, *r[:5], r[due].date().isoformat() if r[due] else None] for i, r in enumerate(book[sheet].iter_rows(min_row=5, max_col=12, values_only=True), 5)
                  if isinstance(r[0], str) and r[0].startswith(kind)]
    rows[kind + 'History'] = [[*h[:5], h[5], h[6].date().isoformat()] for h in book['History'].iter_rows(min_row=5, max_col=7, values_only=True)
                              if isinstance(h[0], str) and h[0].startswith(kind)]
print(json.dumps(rows))
`;
// The stored workbook history (task database only; read-only). One line per entry: crane, workbook row, position, kind, date.
const historyReader = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($env:EQ_COVERAGE_INSTANCE -notmatch '^EqU2(?:z|y2|y3|ab|ac)[\\w.-]+$' -or $env:EQ_COVERAGE_DB -notmatch '^EqMaintenanceDisposable_P11U2[zy]\\w*_[0-9]+$') { throw 'Not the task database' }
$connection = [System.Data.SqlClient.SqlConnection]::new("Server=(localdb)\\$env:EQ_COVERAGE_INSTANCE;Database=$env:EQ_COVERAGE_DB;Integrated Security=true;TrustServerCertificate=true")
try {
  $connection.Open()
  $command = $connection.CreateCommand()
  $command.CommandTimeout = 300
  $command.CommandText = @"
SELECT e.Code + '|' + CONVERT(varchar(12), p.ComponentWorkbookRow) + '|' + LOWER(CONVERT(varchar(36), p.Id)) + '|' + h.Source + '|'
  + ISNULL(JSON_VALUE(h.AfterJson, '$.condition'), '') + '|'
  + ISNULL(CASE WHEN JSON_VALUE(h.AfterJson, '$.condition') = 'original' THEN JSON_VALUE(h.AfterJson, '$.fittedOn') ELSE JSON_VALUE(h.AfterJson, '$.replacedOn') END, '')
FROM eq.SparePartConditionHistory h JOIN eq.PartPosition p ON p.Id = h.PartPositionId JOIN eq.Equipment e ON e.Id = p.EquipmentId
WHERE h.Source IN ('qcWorkbook', 'rtgWorkbook') AND p.ComponentWorkbookRow IS NOT NULL AND p.State = 'active' AND p.IsMajorSparePart = 1;
"@
  $reader = $command.ExecuteReader()
  $lines = [System.Collections.Generic.List[string]]::new()
  while ($reader.Read()) { $lines.Add($reader.GetString(0)) }
  [Console]::Out.Write(($lines -join [Environment]::NewLine))
} finally { $connection.Dispose() }
`;
const clean = (value) => (value == null ? '' : String(value).trim().replace(/\s+/g, ' '));
// Repair-U2y step 2 (U2-C58, D-504): the 03_12 lists embedded in the build.
const source = JSON.parse(execFileSync('python', ['-I', '-c', reader, path.join(root, 'assets/reference/qc-selected-part-list-history-20261207.xlsx'),
  path.join(root, 'assets/reference/rtg-selected-part-list-final-20261206.xlsx')], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }));
assert.equal(source.QC.length, 14 * 341);
assert.equal(source.RTG.length, 46 * 164);
assert.deepEqual([source.QCHistory.length, source.RTGHistory.length], [5302, 8781]);
const impactDate = process.env.EQ_IMPACT_DATE ?? '2026-12-04';
const addDays = (date, days) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

function historical(connection, storage) {
  const history = path.resolve(process.env.EQ_U2Z_HISTORY ?? path.join(root, 'tmp', 'u2z'));
  const run = (commit, command) => {
    const dll = path.join(history, `art-${commit}`, 'bin', 'Cict.EqMaintenance.AdminCli', 'debug', 'Cict.EqMaintenance.AdminCli.dll');
    const r = spawnSync('dotnet', [dll, command, '--root', path.join(history, `wt-${commit}`)], {
      env: { ...process.env, ConnectionStrings__EqMaintenance: connection, EqStorage__RootPath: storage }, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    assert.equal(r.status, 0, `Historical ${commit} ${command} failed: ${(r.stderr || r.stdout || '').slice(-400)}`);
    console.log(`history: ${commit} ${command} ok`);
  };
  run('9e2fadd', 'migrate'); run('9e2fadd', 'seed-fixtures'); run('9e2fadd', 'seed-demo');
  run('3122c18', 'migrate'); run('3122c18', 'import-qc-parts');
  run('3eeb4e2', 'migrate'); run('3eeb4e2', 'seed-demo');
  // Repair-U2y step 2: the Repair-U2z2 build with the 02_12 lists (the user's preview before this step).
  run('887ed10', 'migrate'); run('887ed10', 'seed-demo');
}

const ports = { fresh: [5371, 5372], upgraded: [5373, 5374], drift: [5375, 5376] }[scenario];
const env = await startEnv({ tag: `U2y${scenario[0].toUpperCase()}`, portalPort: ports[0], hostPort: ports[1], displaySuffix: '',
  beforeMigrate: scenario === 'upgraded' ? async ({ connection, storage }) => { await seedLegacyBeforeMigrate({ connection, storage }); historical(connection, storage); } : undefined });
const result = { scenario, runs: [] };
const pathKey = (parts) => parts.map(clean).join(' > ');
const workbookCodes = new Set([...source.QC, ...source.RTG].map((r) => r[1]));
const floors = { QC: '2027-02-01', RTG: '2027-04-01' };

// Repair-U2y step 2 (D-472 impact): per type, the parts the right card lists by default (a recorded condition or a predicted date) and
// the due spread at impactDate from the app's own prediction (Jobs > Spare parts rows), plus whether workbook parts use the workbook
// Next Due (prediction source "workbook" and the same date) and how many sit on the due floor.
async function impact(equipment) {
  const soon = addDays(impactDate, 90);
  const out = { date: impactDate, within: soon, commissionedOn: {} };
  for (const type of ['QC', 'RTG']) {
    const due = new Map(source[type].map((r) => [`${r[1]}|${pathKey(r.slice(2, 6))}`, r[6]]));
    const t = { parts: 0, recorded: 0, notRecorded: 0, dated: 0, visibleByDefault: 0, shownInRightCard: 0, overdue: 0, dueWithin90Days: 0, later: 0, noDate: 0,
      predictionSource: {}, onFloor: 0, workbookFloorRows: source[type].filter((r) => r[6] === floors[type]).length, workbookDueRows: 0, usesWorkbookDue: 0, otherDate: [] };
    for (const asset of equipment.filter((e) => e.code.startsWith(type) && workbookCodes.has(e.code))) {
      const jobs = await env.need('eq', 'GET', `/spare-parts?equipmentId=${asset.id}`);
      out.commissionedOn[asset.code] = jobs.rows[0]?.equipment?.commissionedOn ?? null;
      for (const row of jobs.rows) {
        const next = row.nextPredictedReplacement;
        t.parts++;
        if (row.condition) t.recorded++; else t.notRecorded++;
        if (next) t.dated++;
        if (row.condition || next) t.visibleByDefault++;
        if (row.shownInRightCard) t.shownInRightCard++;
        if (!next) t.noDate++; else if (next < impactDate) t.overdue++; else if (next <= soon) t.dueWithin90Days++; else t.later++;
        t.predictionSource[row.predictionSource ?? 'none'] = (t.predictionSource[row.predictionSource ?? 'none'] ?? 0) + 1;
        if (next === floors[type]) t.onFloor++;
        const workbookDue = due.get(`${asset.code}|${pathKey([row.position.mechanism, row.position.majorAssembly, row.position.subAssembly, row.position.displayName])}`);
        if (workbookDue) {
          t.workbookDueRows++;
          if (next === workbookDue && row.predictionSource === 'workbook') t.usesWorkbookDue++;
          else if (t.otherDate.length < 40) t.otherDate.push({ crane: asset.code, part: row.position.displayName, workbookDue, app: next, source: row.predictionSource, condition: row.condition, lastSource: row.lastSource });
        }
      }
    }
    out[type] = t;
  }
  return out;
}

// The stored workbook history of every active workbook part against the History sheet: each event once (no missing, no duplicate);
// extra entries are older workbook events no longer in the list (kept, never deleted).
function workbookHistory() {
  const text = execFileSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(historyReader, 'utf16le').toString('base64')], {
    encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, env: { ...process.env, EQ_COVERAGE_INSTANCE: env.LOCALDB, EQ_COVERAGE_DB: env.DB } });
  const stored = text.split(/\r?\n/).filter(Boolean).map((line) => line.split('|'));
  const out = {};
  for (const type of ['QC', 'RTG']) {
    const expected = Map.groupBy(source[`${type}History`], (h) => pathKey(h.slice(0, 5)));
    const byRow = Map.groupBy(stored.filter((x) => x[3] === `${type.toLowerCase()}Workbook`), (x) => `${x[0]}|${x[1]}`);
    const t = { expected: 0, stored: 0, missing: 0, duplicate: 0, extra: 0, examples: [] };
    for (const r of source[type]) {
      const want = (expected.get(pathKey(r.slice(1, 6))) ?? []).map((h) => `${h[5] === 'Original' ? 'original' : 'replaced'}|${h[6]}`);
      const have = (byRow.get(`${r[1]}|${r[0]}`) ?? []).map((x) => `${x[4]}|${x[5]}`);
      t.expected += want.length;
      t.stored += have.length;
      const counts = new Map();
      for (const k of have) counts.set(k, (counts.get(k) ?? 0) + 1);
      for (const k of want) {
        const n = counts.get(k) ?? 0;
        if (n === 0) { t.missing++; if (t.examples.length < 20) t.examples.push({ crane: r[1], row: r[0], component: r[5], missing: k }); }
        if (n > 1) { t.duplicate += n - 1; if (t.examples.length < 20) t.examples.push({ crane: r[1], row: r[0], component: r[5], duplicate: k, count: n }); }
        counts.delete(k);
      }
      for (const [k, n] of counts) { t.extra += n; if (t.examples.length < 20) t.examples.push({ crane: r[1], row: r[0], component: r[5], extra: k, count: n }); }
    }
    out[type] = t;
  }
  return out;
}

const previewSummary = (p) => ({ outcome: p.outcome, historyEvents: p.historyEvents, newHistoryEvents: p.newHistoryEvents, heldHistoryEvents: p.heldHistoryEvents ?? 0,
  ...Object.fromEntries(['new', 'retired', 'restored', 'refreshed', 'remapped', 'held', 'newlyShown', 'unticksEnded'].map((k) => [k, p.equipment.reduce((n, e) => n + (e[k] ?? 0), 0)])),
  commissioned: p.equipment.filter((e) => e.commissioning || e.commissionedOn).map((e) => `${e.code} ${e.commissionedOnBefore ?? 'not set'} -> ${e.commissionedOn} ${e.commissioning ?? 'set'}`),
  heldNotes: p.equipment.flatMap((e) => (e.heldNotes ?? []).map((note) => `${e.code}: ${note}`)),
  perCrane: Object.fromEntries(p.equipment.filter((e) => e.refreshed || e.remapped || e.held || e.restored || e.new || e.retired)
    .map((e) => [e.code, { refreshed: e.refreshed ?? 0, remapped: e.remapped ?? 0, held: e.held ?? 0, restored: e.restored ?? 0, new: e.new, retired: e.retired }])) });

// Upgraded only: user data recorded through the API before the import (Admin, so no request waits for approval).
async function recordUserData(equipment) {
  const records = [];
  for (const code of ['QC03', 'RTG05']) {
    const asset = equipment.find((e) => e.code === code);
    const rows = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${asset.id}`)).rows
      .filter((r) => r.position.kind === 'serialized' && !r.currentInstallationId && r.rightCard?.basis !== 'choice');
    const pick = (predicate) => rows.find((r) => predicate(r) && !records.some((x) => x.id === r.position.id));
    const post = async (kind, row, action, body, expect) => {
      const response = await env.api('admin', 'POST', `/equipment/${asset.id}/positions/${row.position.id}/spare-part/${action}`, { version: row.version, ...body },
        { headers: { 'X-Eq-Approval-Reason': encodeURIComponent('Repair-U2y step 2 upgraded rehearsal: user data before the import') } });
      records.push({ kind, crane: code, id: row.position.id, part: row.position.displayName, status: response.status, before: { condition: row.condition, next: row.nextPredictedReplacement }, expect });
      assert.equal(response.status, 200, `${code} ${kind}: ${response.status} ${JSON.stringify(response.body).slice(0, 300)}`);
    };
    const notRecorded = (r) => r.condition === null;
    const dated = (r) => r.condition === 'replaced' && r.nextPredictedReplacement && r.nextPredictedReplacement > addDays(impactDate, 60);
    await post('registerOriginal', pick(notRecorded), 'record-original', { itemDescription: 'U2y2 original item', brand: 'U2y2 brand O', remarks: 'U2y2 original remark' },
      { condition: 'original', brand: 'U2y2 brand O', remarks: 'U2y2 original remark', installation: true });
    await post('registerReplacement', pick(notRecorded), 'record-replacement', { expectedCurrentInstallationId: null, replacedOn: '2026-11-20', itemDescription: 'U2y2 replacement item',
      brand: 'U2y2 brand R', remarks: 'U2y2 replacement remark' }, { condition: 'replaced', replacedOn: '2026-11-20', brand: 'U2y2 brand R', remarks: 'U2y2 replacement remark', installation: true });
    const sched = pick(dated);
    const manual = addDays(sched.nextPredictedReplacement, -30);
    await post('manualNextReplacement', sched, 'change-next-replacement', { nextReplacementOn: manual, reason: 'U2y2 manual next replacement date' },
      { nextPredictedReplacement: manual, predictionSource: 'manual' });
    await post('correction', pick(notRecorded), 'amend', { currentItemOn: '2014-03-01', brand: 'U2y2 amended brand', reason: 'U2y2 correction of the fitted date' },
      { condition: 'original', fittedOn: '2014-03-01', brand: 'U2y2 amended brand' });
    await post('appRemark', pick((r) => r.condition === 'replaced' && r !== sched), 'remarks', { remarks: 'U2y2 app remark' }, { remarks: 'U2y2 app remark' });
  }
  return records;
}

// Repair-U2ab (D-514): one QC05 and one RTG05 workbook part (replaced, workbook due, no app record): record, void, compare.
async function voidRestore(equipment) {
  const fields = ['condition', 'replacedOn', 'fittedOn', 'brand', 'serialNumber', 'remarks', 'nextPredictedReplacement', 'predictionSource', 'flag', 'shownInRightCard', 'currentInstallationId'];
  const state = (row) => Object.fromEntries(fields.map((f) => [f, row[f] ?? null]));
  const out = [];
  for (const code of ['QC05', 'RTG05']) {
    const asset = equipment.find((e) => e.code === code);
    const row = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${asset.id}`)).rows.find((r) => r.position.kind === 'serialized'
      && r.condition === 'replaced' && r.predictionSource === 'workbook' && !r.currentInstallationId && r.lastSource === `${code.startsWith('QC') ? 'qc' : 'rtg'}Workbook`);
    const base = `/equipment/${asset.id}/positions/${row.position.id}/spare-part`;
    const recorded = await env.need('eq', 'POST', `${base}/record-replacement`, { version: row.version, expectedCurrentInstallationId: null, replacedOn: '2026-11-20',
      itemDescription: 'U2ab coverage item', brand: 'U2ab brand', remarks: 'U2ab remark', quantity: 1, uom: row.position.uom });
    const voided = await env.need('admin', 'POST', `${base}/void-latest`, { version: recorded.version, reason: 'Repair-U2ab coverage: void restores the workbook state' });
    const after = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${asset.id}&positionId=${row.position.id}`)).rows[0];
    out.push({ crane: code, part: row.position.displayName, before: state(row), recorded: state(recorded), voided: state(voided),
      restored: JSON.stringify(state(row)) === JSON.stringify(state(after)) });
  }
  return out;
}

// Repair-U2y step 3 (L2, D-521): an EQ Team user's next-replacement extension (pending approval) on one QC and one RTG part whose
// prediction is Commissioned on + life (original, life source, no fitted date), on cranes the other checks do not use.
async function pendingRequests(equipment) {
  const out = [];
  for (const type of ['QC', 'RTG']) {
    for (const asset of equipment.filter((e) => e.code.startsWith(type) && workbookCodes.has(e.code) && !['QC03', 'QC05', 'RTG05'].includes(e.code))) {
      const rows = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${asset.id}`)).rows;
      const predictedFromCommissioning = (r) => r.condition === 'original' && !r.fittedOn && !['manual', 'workbook'].includes(r.predictionSource);
      let row = rows.find((r) => predictedFromCommissioning(r) && !r.currentInstallationId);
      let recorded = null;
      if (!row) {
        // Before the import few parts carry a condition: an Admin records one Not recorded part as Original (no fitted date), so its prediction uses Commissioned on.
        const blank = rows.find((r) => r.condition === null && r.position.kind === 'serialized' && !r.currentInstallationId && r.rightCard?.basis !== 'choice');
        if (!blank) continue;
        const response = await env.api('admin', 'POST', `/equipment/${asset.id}/positions/${blank.position.id}/spare-part/record-original`,
          { version: blank.version, itemDescription: 'U2y3 original item', brand: 'U2y3 brand', remarks: 'U2y3 original remark' },
          { headers: { 'X-Eq-Approval-Reason': encodeURIComponent('Repair-U2y step 3 upgraded rehearsal: original part before the request') } });
        recorded = response.status;
        row = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${asset.id}&positionId=${blank.position.id}`)).rows[0];
        if (response.status !== 200 || !predictedFromCommissioning(row)) continue;
      }
      // Without Commissioned on the part has no date yet (any requested date is an extension); with it, life from that date.
      const next = addDays(row.nextPredictedReplacement && row.nextPredictedReplacement > impactDate ? row.nextPredictedReplacement : impactDate, 3650);
      const reason = 'Repair-U2y step 3 upgraded rehearsal: pending request before the import';
      const response = await env.api('eq', 'POST', `/equipment/${asset.id}/positions/${row.position.id}/spare-part/change-next-replacement`,
        { version: row.version, nextReplacementOn: next, reason }, { headers: { 'X-Eq-Approval-Reason': encodeURIComponent(reason) } });
      out.push({ type, crane: asset.code, id: row.position.id, part: row.position.displayName, recordedOriginal: recorded, status: response.status, approvalId: response.body?.approvalId ?? null,
        commissionedOn: row.equipment?.commissionedOn ?? null, before: row.nextPredictedReplacement, nextReplacementOn: next });
      break;
    }
  }
  return out;
}

// Repair-U2y step 3: the Admin page's path (preview, then confirm with its SHA-256); the confirm must report what its preview reported.
async function confirmImports() {
  const out = {};
  for (const kind of ['qc', 'rtg']) {
    const preview = await env.need('admin', 'GET', `/admin/${kind}-parts/import-preview`);
    const confirm = await env.need('admin', 'POST', `/admin/${kind}-parts/import`, { sourceSha256: preview.sourceSha256 });
    const shape = (r) => JSON.stringify({ equipment: r.equipment, newHistoryEvents: r.newHistoryEvents, heldHistoryEvents: r.heldHistoryEvents ?? 0, historyEvents: r.historyEvents });
    out[kind] = { outcome: confirm.outcome, equalsPreview: shape(preview) === shape(confirm), preview: previewSummary(preview), confirm: previewSummary(confirm),
      commissioning: Object.fromEntries(confirm.equipment.filter((e) => e.commissioning).map((e) => [e.code, { before: e.commissionedOnBefore, after: e.commissionedOn, status: e.commissioning }])) };
  }
  return out;
}

async function checkUserData(equipment, records) {
  const failures = [];
  for (const record of records) {
    const asset = equipment.find((e) => e.code === record.crane);
    const row = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${asset.id}&positionId=${record.id}`)).rows[0];
    const actual = { condition: row.condition, replacedOn: row.replacedOn, fittedOn: row.fittedOn, brand: row.brand, remarks: row.remarks,
      nextPredictedReplacement: row.nextPredictedReplacement, predictionSource: row.predictionSource, installation: !!row.currentInstallationId };
    record.after = actual;
    for (const [field, value] of Object.entries(record.expect)) if (actual[field] !== value) failures.push(`${record.crane} ${record.kind} ${record.part}: ${field} ${JSON.stringify(actual[field])} (expected ${JSON.stringify(value)})`);
  }
  return failures;
}

try {
  if (scenario === 'upgraded') {
    // The preview state before this step (887ed10 with the 02_12 lists), then user data, then the Admin previews the user would see.
    const before = (await env.need('mgmt', 'GET', '/fleet')).groups.flatMap((g) => g.items);
    result.impactBefore = await impact(before);
    result.historyBefore = workbookHistory();
    result.userData = await recordUserData(before);
    result.pending = await pendingRequests(before);
    result.previewBefore = { qc: previewSummary(await env.need('admin', 'GET', '/admin/qc-parts/import-preview')),
      rtg: previewSummary(await env.need('admin', 'GET', '/admin/rtg-parts/import-preview')) };
    // Repair-U2y step 3: confirm through the Admin API while the requests wait, then decide them; seed-demo applies what waited.
    result.confirmBefore = await confirmImports();
    for (const p of result.pending) {
      const crane = result.confirmBefore[p.type.toLowerCase()].commissioning[p.crane];
      p.commissioningAtConfirm = crane ?? null;
      const decided = p.approvalId ? await env.api('admin', 'POST', `/approvals/${p.approvalId}/approve`, {}) : null;
      p.decision = decided ? { status: decided.status, state: decided.body?.state ?? null, code: decided.body?.code ?? null } : null;
    }
  }
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  const seeded = env.cli('seed-demo');
  result.seedDemo = typeof seeded === 'string' ? seeded.slice(0, 200) : seeded.outcome;
  const fleet = await env.need('mgmt', 'GET', '/fleet');
  const equipment = fleet.groups.flatMap((g) => g.items);
  result.impactAfter = await impact(equipment);
  result.history = workbookHistory();
  const userFailures = scenario === 'upgraded' ? await checkUserData(equipment, result.userData) : [];
  result.userDataKept = scenario === 'upgraded' ? userFailures.length === 0 : null;
  result.userDataFailures = userFailures;
  // Repair-U2ab (D-514): a register replacement voided by an Admin returns the workbook part to its workbook state.
  result.voidRestore = await voidRestore(equipment);
  // The repeat through the Admin page's API (preview, then confirm with its SHA-256): nothing left to change.
  result.previewAfter = {};
  result.repeatImport = {};
  for (const kind of ['qc', 'rtg']) {
    const preview = await env.need('admin', 'GET', `/admin/${kind}-parts/import-preview`);
    result.previewAfter[kind] = previewSummary(preview);
    result.repeatImport[kind] = (await env.need('admin', 'POST', `/admin/${kind}-parts/import`, { sourceSha256: preview.sourceSha256 })).outcome;
  }
  result.commissioning = result.impactAfter.commissionedOn;

  async function coverage(label) {
    const problems = [];
    const counts = {};
    for (const type of ['QC', 'RTG']) {
      const rows = source[type];
      // One Jobs search per distinct component name and type (the user's search path), mapped back to each crane.
      const found = new Map();
      for (const name of [...new Set(rows.map((r) => clean(r[5])))]) {
        const hits = await env.need('eq', 'GET', `/spare-parts?type=${type}&q=${encodeURIComponent(name)}`);
        found.set(name, new Set(hits.rows.map((h) => h.position.id)));
      }
      for (const [code, expected] of Map.groupBy(rows, (r) => r[1])) {
        const asset = equipment.find((e) => e.code === code);
        assert(asset, `Missing ${code}`);
        const [tree, current, jobs] = await Promise.all([
          env.need('eq', 'GET', `/equipment/${asset.id}/hierarchy`),
          env.need('eq', 'GET', `/equipment/${asset.id}/current-state/spare-parts?scope=equipment`),
          env.need('eq', 'GET', `/spare-parts?equipmentId=${asset.id}`),
        ]);
        const key = (parts) => parts.map(clean).join(' > ');
        const jobsByPath = Map.groupBy(jobs.rows, (r) => key([r.position.mechanism, r.position.majorAssembly, r.position.subAssembly, r.position.displayName]));
        const treeIds = new Set(leaves(tree.workbook ?? []).map((l) => l.positionId).filter(Boolean));
        const currentIds = new Set(current.rows.map((r) => r.position.id));
        const wanted = new Set();
        let ok = 0;
        for (const [index, , mechanism, assembly, sub, component] of expected) {
          const pathKey = key([mechanism, assembly, sub, component]);
          wanted.add(pathKey);
          const add = (problem) => problems.push({ scenario: label, crane: code, type, workbookRow: index, mechanism: clean(mechanism), assembly: clean(assembly), sub: clean(sub), component: clean(component), problem });
          const listed = jobsByPath.get(pathKey) ?? [];
          if (listed.length === 0) { add('not an active major spare part with this path and workbook name (missing from Jobs > Spare parts for the crane)'); continue; }
          if (listed.length > 1) add(`listed ${listed.length} times in Jobs for the crane (duplicate)`);
          const id = listed[0].position.id;
          const before = problems.length;
          if (!treeIds.has(id)) add('not in the equipment page tree');
          if (!currentIds.has(id)) add('not in the equipment page Spare part status register (Current)');
          if (!found.get(clean(component))?.has(id)) add('not found by the Jobs search for its name');
          if (problems.length === before && listed.length === 1) ok++;
        }
        for (const [pathKey, extra] of jobsByPath) {
          if (wanted.has(pathKey)) continue;
          for (const row of extra) problems.push({ scenario: label, crane: code, type, workbookRow: '', mechanism: clean(row.position.mechanism), assembly: clean(row.position.majorAssembly),
            sub: clean(row.position.subAssembly), component: clean(row.position.displayName), problem: `active major spare part whose path and name match no workbook row: renamed, leftover or duplicate (${row.position.semanticKey})` });
        }
        if (type === 'QC') {
          const scene = await env.need('eq', 'GET', `/equipment/${asset.id}/scene`);
          const opens = (node) => scene.entries?.find((e) => e.nodeKey === node)?.partPositionId ?? null;
          const leftRow = jobsByPath.get(key(['Trolley', 'Trolley Rail System', 'Short rail', 'Short rail - left side']))?.[0];
          const add3d = (problem) => problems.push({ scenario: label, crane: code, type, workbookRow: '', mechanism: 'Trolley', assembly: 'Trolley Rail System',
            sub: 'Short rail', component: 'Short rail - left side', problem });
          if (!leftRow || opens('trolley.rail.short-rail.left') !== leftRow.position.id) add3d('3D: the left short-rail mesh does not open this part');
          if (jobs.rows.some((r) => r.position.id === opens('trolley.rail.hinge-joint'))) add3d('3D: the hinge-joint mesh opens a register part');
        }
        counts[code] = { workbookRows: expected.length, jobsRows: jobs.rows.length, treeLeaves: treeIds.size, currentRows: current.rows.length, ok,
          problems: problems.filter((p) => p.crane === code && p.scenario === label).length };
      }
    }
    result.runs.push({ label, counts, problems: problems.length });
    console.log(`${label}: ${problems.length} problem(s); ${Object.entries(counts).filter(([, c]) => c.problems).map(([k, c]) => `${k}:${c.problems}`).join(' ') || 'every crane complete'}`);
    return problems;
  }

  let problems = await coverage(scenario);
  if (scenario === 'drift') {
    const qc01 = equipment.find((e) => e.code === 'QC01');
    const rtg07 = equipment.find((e) => e.code === 'RTG07');
    const jobs = await env.need('eq', 'GET', `/spare-parts?equipmentId=${qc01.id}&q=${encodeURIComponent('Short rail -')}`);
    const left = jobs.rows.find((r) => r.position.displayName === 'Short rail - left side');
    const right = jobs.rows.find((r) => r.position.displayName === 'Short rail - right side');
    const positionVersion = async (assetId, id) => {
      const structure = await env.need('admin', 'GET', `/admin/equipment/${assetId}/structure`);
      return structure.mains.flatMap((m) => m.subs.flatMap((s) => s.positions)).find((p) => p.id === id);
    };
    const l = await positionVersion(qc01.id, left.position.id);
    await env.need('admin', 'POST', `/admin/equipment/${qc01.id}/positions/${l.id}/deactivate`, { version: l.version, reason: 'Repair-U2z drift rehearsal' });
    const r = await positionVersion(qc01.id, right.position.id);
    const undesignate = await env.api('admin', 'PUT', `/admin/equipment/${qc01.id}/positions/${r.id}/spare-part`, { version: r.version, isMajorSparePart: false, reason: 'Repair-U2z drift rehearsal' });
    result.undesignateStatus = undesignate.status;
    const rtgRow = (await env.need('eq', 'GET', `/spare-parts?equipmentId=${rtg07.id}`)).rows[0];
    const p = await positionVersion(rtg07.id, rtgRow.position.id);
    await env.need('admin', 'PUT', `/admin/equipment/${rtg07.id}/positions/${p.id}`, { version: p.version, name: 'Renamed by an earlier step' });
    result.searchShortAfterDrift = (await env.need('eq', 'GET', `/spare-parts?equipmentId=${qc01.id}&q=short`)).rows.map((x) => x.position.displayName);
    problems = problems.concat(await coverage('drift-before-import'));
    for (const kind of ['qc', 'rtg']) {
      const preview = await env.need('admin', 'GET', `/admin/${kind}-parts/import-preview`);
      result[`${kind}Preview`] = preview.equipment.filter((e) => e.restored || e.new || e.retired);
      const confirmed = await env.need('admin', 'POST', `/admin/${kind}-parts/import`, { sourceSha256: preview.sourceSha256 });
      result[`${kind}Import`] = confirmed.outcome;
    }
    result.searchShortAfterImport = (await env.need('eq', 'GET', `/spare-parts?equipmentId=${qc01.id}&q=short`)).rows.map((x) => x.position.displayName);
    problems = problems.concat(await coverage('drift-after-import'));
    result.repeat = (await env.need('admin', 'GET', '/admin/qc-parts/import-preview')).equipment.reduce((n, e) => n + (e.restored ?? 0) + e.new + e.retired, 0);
  }
  // Repair-U2y step 2: history, user data and the repeat import are part of the pass.
  for (const type of ['QC', 'RTG']) {
    if (result.history[type].missing || result.history[type].duplicate) problems.push({ scenario, crane: '', type, workbookRow: '', mechanism: '', assembly: '', sub: '', component: '',
      problem: `workbook history: ${result.history[type].missing} missing, ${result.history[type].duplicate} duplicate` });
  }
  for (const v of result.voidRestore.filter((x) => !x.restored)) problems.push({ scenario, crane: v.crane, type: '', workbookRow: '', mechanism: '', assembly: '', sub: '',
    component: v.part, problem: `void did not restore the workbook state: ${JSON.stringify(v.voided)}` });
  if (scenario === 'upgraded') {
    for (const [kind, c] of Object.entries(result.confirmBefore)) if (!c.equalsPreview) problems.push({ scenario, crane: '', type: kind.toUpperCase(), workbookRow: '',
      mechanism: '', assembly: '', sub: '', component: '', problem: `confirm differs from its preview: ${JSON.stringify(c.confirm)} vs ${JSON.stringify(c.preview)}` });
    for (const type of ['QC', 'RTG']) if (!result.pending.some((p) => p.type === type)) problems.push({ scenario, crane: '', type, workbookRow: '', mechanism: '',
      assembly: '', sub: '', component: '', problem: 'no pending request raised before the import (the hold was not exercised)' });
    for (const p of result.pending) {
      const fail = (problem) => problems.push({ scenario, crane: p.crane, type: p.type, workbookRow: '', mechanism: '', assembly: '', sub: '', component: p.part, problem });
      if (p.status !== 202) fail(`pending request not raised: ${p.status}`);
      else if (p.decision?.status !== 200 || p.decision?.state !== 'approved') fail(`request after the import not approvable: ${JSON.stringify(p.decision)}`);
      if (p.status === 202 && p.commissionedOn !== result.commissioning[p.crane] && p.commissioningAtConfirm?.status !== 'held') fail(`commissioning did not wait: ${JSON.stringify(p.commissioningAtConfirm)}`);
    }
  }
  // Repair-U2y step 3 (D-507, D-523): after the import every QC / RTG carries its rule date (QC01-12 / RTG01-40 2013-02-01, else 2019-02-01).
  for (const [code, date] of Object.entries(result.commissioning)) {
    const n = Number(code.replace(/^\D+/, ''));
    const want = code.startsWith('QC') ? (n <= 12 ? '2013-02-01' : '2019-02-01') : (n <= 40 ? '2013-02-01' : '2019-02-01');
    if (date !== want) problems.push({ scenario, crane: code, type: code.startsWith('QC') ? 'QC' : 'RTG', workbookRow: '', mechanism: '', assembly: '', sub: '', component: '',
      problem: `Commissioned on ${date} (expected ${want})` });
  }
  for (const failure of userFailures) problems.push({ scenario, crane: '', type: '', workbookRow: '', mechanism: '', assembly: '', sub: '', component: '', problem: `user data: ${failure}` });
  for (const [kind, summary] of Object.entries(result.previewAfter)) {
    if (summary.new || summary.retired || summary.restored || summary.refreshed || summary.remapped || summary.commissioned.length)
      problems.push({ scenario, crane: '', type: kind.toUpperCase(), workbookRow: '', mechanism: '', assembly: '', sub: '', component: '', problem: `repeat preview not empty: ${JSON.stringify(summary)}` });
    if (result.repeatImport[kind] !== 'unchanged') problems.push({ scenario, crane: '', type: kind.toUpperCase(), workbookRow: '', mechanism: '', assembly: '', sub: '', component: '', problem: `repeat import ${result.repeatImport[kind]}` });
  }
  result.problems = problems.length;
  const csv = ['scenario,crane,type,workbookRow,mechanism,majorAssembly,subAssembly,component,problem',
    ...problems.map((p) => [p.scenario, p.crane, p.type, p.workbookRow, p.mechanism, p.assembly, p.sub, p.component, p.problem]
      .map((v) => `"${String(v).replaceAll('"', '""')}"`).join(','))].join('\n');
  fs.writeFileSync(path.join(out, `missing-${scenario}.csv`), csv + '\n');
  fs.writeFileSync(path.join(out, `coverage-${scenario}.json`), JSON.stringify(result, null, 2));
} finally {
  result.cleanup = await env.stop();
  fs.writeFileSync(path.join(out, `coverage-${scenario}.json`), JSON.stringify(result, null, 2));
  console.log('cleanup', JSON.stringify(result.cleanup));
}
