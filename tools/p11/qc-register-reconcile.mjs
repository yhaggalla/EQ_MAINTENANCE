import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { root } from './harness.mjs';

const sourceReader = `
import json, sys
from openpyxl import load_workbook
book = load_workbook(sys.argv[1], read_only=True, data_only=True)
sheet = book['All QCs']
rows = []
for index, row in enumerate(sheet.iter_rows(min_row=5, max_col=12, values_only=True), start=5):
    if isinstance(row[0], str) and row[0].startswith('QC'):
        rows.append([index, *row])
print(json.dumps({'rows':rows, 'events':list(book['History'].values)[4:]}, default=lambda date: date.date().isoformat()))
`;

const historyReader = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($env:EQ_RECONCILE_INSTANCE -notmatch '^EqU2(?:p[RTUV]|[wxz]U|z2U|y2U|y3U|aaU|ae)[\\w.-]+$' -or $env:EQ_RECONCILE_DB -notmatch '^EqMaintenanceDisposable_P11[\\w]+_[0-9]+$') { throw 'Not the task database' }
$connection = [System.Data.SqlClient.SqlConnection]::new("Server=(localdb)\\$env:EQ_RECONCILE_INSTANCE;Database=$env:EQ_RECONCILE_DB;Integrated Security=true;TrustServerCertificate=true")
try {
  $connection.Open()
  $command = $connection.CreateCommand()
  $command.CommandText = @"
SELECT LOWER(CONVERT(varchar(36),h.PartPositionId)), h.Source, h.AfterJson, LOWER(CONVERT(varchar(36),h.InstallationEventId)), h.Reason
FROM eq.SparePartConditionHistory h JOIN eq.PartPosition p ON p.Id=h.PartPositionId
JOIN eq.Equipment e ON e.Id=p.EquipmentId WHERE p.ComponentWorkbookRow IS NOT NULL AND e.NormalizedCode LIKE 'QC%';
SELECT LOWER(CONVERT(varchar(36),p.Id)), LOWER(CONVERT(varchar(36),i.Id)), CONVERT(varchar(10),ev.BusinessDate,23),
       i.Manufacturer, l.ConditionRemarks, LOWER(CONVERT(varchar(36),ev.Id))
FROM eq.PartPosition p JOIN eq.Installation i ON i.PartPositionId=p.Id
JOIN eq.InstallationEvent ev ON ev.Id=i.InstalledByEventId JOIN eq.ReplacementLine l ON l.Id=ev.ReplacementLineId
JOIN eq.Equipment e ON e.Id=p.EquipmentId
WHERE p.ComponentWorkbookRow IS NOT NULL AND e.NormalizedCode LIKE 'QC%' AND i.State='open' AND ev.VoidedUtc IS NULL;
"@
  $reader = $command.ExecuteReader()
  $items = [System.Collections.Generic.List[object]]::new()
  while ($reader.Read()) { $items.Add(@{ id=$reader.GetString(0); source=$reader.GetString(1); reason=if (!$reader.IsDBNull(4)) { $reader.GetString(4) }; after=($reader.GetString(2) | ConvertFrom-Json); eventId=if (!$reader.IsDBNull(3)) { $reader.GetString(3) } else { $null } }) }
  $null = $reader.NextResult()
  $jobs = [System.Collections.Generic.List[object]]::new()
  while ($reader.Read()) { $jobs.Add(@{
    id=$reader.GetString(0); installationId=$reader.GetString(1); replacedOn=$reader.GetString(2);
    brand=if (!$reader.IsDBNull(3)) { $reader.GetString(3) } else { $null };
    remark=if (!$reader.IsDBNull(4)) { $reader.GetString(4) } else { $null }; eventId=$reader.GetString(5)
  }) }
  ConvertTo-Json -Depth 10 -Compress -InputObject @{ history=$items; jobs=$jobs }
} finally { $connection.Dispose() }
`;

const clean = value => value == null ? null : String(value).trim() || null;
const name = value => clean(value)?.replace(/\s+/g, ' ');
// Repair-U2y step 2 (U2-C58, D-504): the 3 December 2026 list (commissioning Original events, D-487 as amended).
const sourcePath = path.join(root, 'assets', 'reference', 'qc-selected-part-list-history-20261206.xlsx');

function predictedDate(replacedOn, months) {
  if (months == null) return null;
  const date = new Date(`${replacedOn}T00:00:00Z`);
  if (Number.isInteger(months)) {
    const day = date.getUTCDate();
    date.setUTCDate(1);
    date.setUTCMonth(date.getUTCMonth() + months);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
  } else date.setUTCDate(date.getUTCDate() + Math.round(months * 365.25 / 12));
  return date.toISOString().slice(0, 10);
}

export const leaves = (branches, parent = []) => branches.flatMap(branch => {
  const names = [...parent, branch.name];
  return [...branch.items.map(item => ({ ...item, names })), ...leaves(branch.groups, names)];
});

export async function reconcileQc(env, equipment) {
  const { rows: source, events } = JSON.parse(execFileSync('python', ['-c', sourceReader, sourcePath], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }));
  assert.equal(source.length, 4774);
  assert.equal(events.length, 5302);
  assert.deepEqual([events.filter(event => event[5] === 'Original').length, events.filter(event => event[5] === 'Replacement').length], [4769, 533]);
  const byPart = Map.groupBy(events, row => JSON.stringify(row.slice(0, 5)));
  const { history, jobs: jobInstalls } = JSON.parse(execFileSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(historyReader, 'utf16le').toString('base64')], {
    encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, env: { ...process.env, EQ_RECONCILE_INSTANCE: env.LOCALDB, EQ_RECONCILE_DB: env.DB },
  }));
  const histories = new Map();
  for (const entry of history) histories.set(entry.id, [...(histories.get(entry.id) ?? []), entry]);
  const jobByPosition = new Map(jobInstalls.map(install => [install.id, install]));
  assert.equal(jobByPosition.size, jobInstalls.length, 'Expected a single open retained job installation at each fixture position');
  // Repair-U2z (D-498): the user's search path. Every workbook row must be found by the Jobs search for its component name on its crane
  // (one type-wide search per distinct name). A fresh-database count match alone missed parts that an existing database had lost.
  const searched = new Map();
  for (const component of new Set(source.map(row => name(row[5])))) {
    const hits = await env.need('eq', 'GET', `/spare-parts?type=QC&q=${encodeURIComponent(component)}`);
    searched.set(component, new Set(hits.rows.map(row => row.position.id)));
  }
  let dated = 0;
  let verifiedJobs = 0;
  for (const [code, expected] of Map.groupBy(source, row => row[1])) {
    const asset = equipment.find(item => item.code === code);
    assert(asset, `Missing ${code}`);
    const [tree, current, jobs] = await Promise.all([
      env.need('eq', 'GET', `/equipment/${asset.id}/hierarchy`),
      env.need('eq', 'GET', `/equipment/${asset.id}/current-state/spare-parts?scope=equipment`),
      env.need('eq', 'GET', `/spare-parts?equipmentId=${asset.id}`),
    ]);
    const treeRows = leaves(tree.workbook);
    assert.deepEqual([expected.length, treeRows.length, current.rows.length, jobs.rows.length], [341, 341, 341, 341], code);
    const ids = rows => rows.map(row => row.position.id).sort();
    assert.deepEqual(ids(current.rows), ids(jobs.rows), `${code}: current vs jobs`);
    assert.deepEqual(ids(jobs.rows), treeRows.map(row => row.positionId).sort(), `${code}: jobs vs tree`);
    const byPosition = new Map(jobs.rows.map(row => [row.position.id, row]));
    const currentByPosition = new Map(current.rows.map(row => [row.position.id, row]));
    const byRow = new Map(treeRows.map(row => [row.workbookRow, row]));
    let assetDated = 0;
    for (const [index, , mechanism, assembly, sub, component, quantity, spec, replacedOn, brand, remark, due, life] of expected) {
      const leaf = byRow.get(index);
      assert(leaf, `Missing ${code} workbook row ${index}`);
      const record = byPosition.get(leaf.positionId);
      const rightCard = currentByPosition.get(leaf.positionId);
      const approved = [mechanism, assembly, sub, component].map(name);
      assert.deepEqual([...leaf.names, leaf.name], approved, `${code}:${index} tree path`);
      assert.deepEqual([record.position.mechanism, record.position.majorAssembly, record.position.subAssembly, record.position.displayName], approved, `${code}:${index} Jobs path`);
      assert(searched.get(name(component))?.has(leaf.positionId), `${code}:${index} not found by the Jobs search for "${name(component)}"`);
      const entries = histories.get(leaf.positionId) ?? [];
      const expectedHistory = byPart.get(JSON.stringify([code, mechanism, assembly, sub, component])) ?? [];
      // D-505: an Original event (commissioning or a specific earlier original) carries the fitted date, a Replacement the
      // replacement date; the import stores Originals first, then by date (an upgraded database may hold them in another revision order).
      const order = (original, date) => `${original ? 0 : 1}${date}`;
      const workbookEntries = entries.filter(entry => entry.source === 'qcWorkbook')
        .sort((left, right) => order(left.after.condition === 'original', left.after.fittedOn ?? left.after.replacedOn)
          .localeCompare(order(right.after.condition === 'original', right.after.fittedOn ?? right.after.replacedOn)));
      const sortedHistory = expectedHistory.toSorted((left, right) => order(left[5] === 'Original', left[6]).localeCompare(order(right[5] === 'Original', right[6])));
      assert.deepEqual(workbookEntries.map(({ after, reason }) =>
        [after.condition, after.replacedOn, after.fittedOn, after.brand, after.serialNumber, after.remarks, after.effectiveLifeMonths, reason]),
        sortedHistory.map(event => [event[5] === 'Original' ? 'original' : 'replaced', event[5] === 'Original' ? null : event[6], event[5] === 'Original' ? event[6] : null,
          clean(event[7]), clean(event[8]), clean(event[9]), life,
          [event[10].trim() + '!' + event[11], clean(event[12])].filter(Boolean).join(' / ')]), code + ':' + index + ' history');
      // D-505: only the latest Replacement fills a blank current brand or remark; the fitted date is the latest event.
      const latestEvent = sortedHistory.filter(event => event[5] === 'Replacement').at(-1);
      const fittedOn = sortedHistory.map(event => event[6]).sort().at(-1) ?? null;
      const job = jobByPosition.get(leaf.positionId);
      const expectedDate = job?.replacedOn ?? replacedOn;
      const expectedDue = job && job.replacedOn !== replacedOn ? predictedDate(job.replacedOn, life) : due;
      const expectedCondition = expectedDate ? 'replaced' : fittedOn ? 'original' : null;
      const expectedValues = [quantity, clean(spec), expectedCondition, expectedDate, expectedDate ?? fittedOn, job ? job.brand : clean(brand) ?? clean(latestEvent ? latestEvent[7] : null), job ? job.remark : clean(remark) ?? clean(latestEvent ? latestEvent[9] : null), expectedDue, life];
      const values = r => [r.position.quantity, r.position.specification, r.condition, r.replacedOn, r.fittedOn, r.brand, r.remarks, r.nextPredictedReplacement, r.expectedLifeMonths];
      assert.deepEqual(values(record), expectedValues, `${code}:${index} Jobs values`);
      assert.deepEqual(values(rightCard), expectedValues, `${code}:${index} Current values`);
      // D-472: a part with a workbook event (Original or Replacement) has history and is shown in the right card by default.
      assert.equal(rightCard.hasHistory, expectedCondition !== null, `${code}:${index} Current history marker`);
      if (record.rightCard?.basis === 'default') assert.equal(rightCard.shownInRightCard, expectedCondition !== null || expectedDue !== null, `${code}:${index} right card default`);
      if (expectedDue) assert.equal(record.predictionSource, job ? 'life' : 'workbook', `${code}:${index} prediction source`);
      if (replacedOn) assetDated++;
      if (job) {
        verifiedJobs++;
        assert.equal(record.currentInstallationId, job.installationId, `${code}:${index} retained job installation`);
        const latest = entries.find(entry => entry.eventId === job.eventId);
        assert(latest, `${code}:${index} retained installation event and history link`);
        assert.deepEqual([latest.after.condition, latest.after.replacedOn, latest.after.brand, latest.after.currentInstallationId],
          ['replaced', job.replacedOn, job.brand, job.installationId], `${code}:${index} retained job history values`);
      }
    }
    dated += assetDated;
    console.log(`PASS: ${code}: 341 workbook = tree = Current = Jobs = search; ${assetDated} dated workbook rows verified.`);
  }
  assert.equal(dated, 389);
  assert.equal(verifiedJobs, jobByPosition.size);
  assert(verifiedJobs >= 2);
  assert.equal(history.filter(entry => entry.source === 'qcWorkbook').length, events.length);
  console.log(`PASS: 4,774 rows across 14 QCs, ${events.length} workbook history events (4,769 Original, 533 Replacement), ${dated} dated rows, ${verifiedJobs} retained current job installations (${history.length} total history entries).`);
}
