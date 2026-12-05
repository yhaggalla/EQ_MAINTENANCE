import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from './harness.mjs';
import { leaves } from './qc-register-reconcile.mjs';

assert(process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT && /^EqU2(?:pT|xU|y2U|y3U)[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''),
  'Use isolated outputs and a task-owned RTG reconciliation LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const screenDir = process.argv[2];
if (screenDir) fs.mkdirSync(screenDir, { recursive: true });

const readWorkbook = `
import json, sys
from openpyxl import load_workbook
book = load_workbook(sys.argv[1], read_only=True, data_only=True)
parts = [[i, *row] for i, row in enumerate(book['All RTGs'].iter_rows(min_row=5, values_only=True), 5)]
history = list(book['History'].iter_rows(min_row=5, values_only=True))
print(json.dumps({'parts': parts, 'history': history}, default=lambda date: date.date().isoformat()))
`;

const readHistory = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
if ($env:EQ_RECONCILE_INSTANCE -notmatch '^EqU2(?:pT|xU|y2U|y3U)[\\w.-]+$' -or $env:EQ_RECONCILE_DB -notmatch '^EqMaintenanceDisposable_P11U2t_[0-9]+$') { throw 'Not the task database' }
$connection = [System.Data.SqlClient.SqlConnection]::new("Server=(localdb)\\$env:EQ_RECONCILE_INSTANCE;Database=$env:EQ_RECONCILE_DB;Integrated Security=true;TrustServerCertificate=true")
try {
  $connection.Open()
  $command = $connection.CreateCommand()
  $command.CommandText = @"
SELECT LOWER(CONVERT(varchar(36),h.PartPositionId)), h.AfterJson, h.Reason
FROM eq.SparePartConditionHistory h WHERE h.Source='rtgWorkbook'
ORDER BY h.PartPositionId, h.Revision;
"@
  $reader = $command.ExecuteReader()
  $items = [System.Collections.Generic.List[object]]::new()
  while ($reader.Read()) { $items.Add(@{ id=$reader.GetString(0); after=($reader.GetString(1) | ConvertFrom-Json); reference=$reader.GetString(2) }) }
  ConvertTo-Json -Depth 8 -Compress -InputObject $items
} finally { $connection.Dispose() }
`;

const clean = value => value == null ? null : String(value).trim() || null;
const name = value => clean(value)?.replace(/\s+/g, ' ');
const key = values => JSON.stringify(values.map(name));
// Repair-U2y step 2 (U2-C58, D-504): the 3 December 2026 list (an Original event with the fitted date on every part).
const sourceFile = path.join(root, 'assets/reference/rtg-selected-part-list-final-20261206.xlsx');
const source = JSON.parse(execFileSync('python', ['-c', readWorkbook, sourceFile], { encoding: 'utf8', maxBuffer: 12 * 1024 * 1024 }));
const expectedHistory = Map.groupBy(source.history, row => key(row.slice(0, 5)));
assert.equal(source.parts.length, 7544);
assert.equal(source.history.length, 8781);

const env = await startEnv({ tag: 'U2t', portalPort: 5991, hostPort: 5992, displaySuffix: '' });
try {
  env.cli('seed-fixtures');
  const preview = '/admin/rtg-parts/import-preview';
  const confirm = '/admin/rtg-parts/import';
  const before = await env.need('admin', 'GET', preview);
  assert.equal(before.outcome, 'preview');
  assert.equal(before.equipment.length, 46);
  assert(before.equipment.every(row => row.sourceRows === 164 && row.new === 164));
  assert.equal(before.missingEquipment.length, 0);
  await env.need('admin', 'POST', confirm, { sourceSha256: 'stale' }, 409);

  const seeded = env.cli('seed-demo');
  assert.equal(seeded.outcome, 'applied');
  assert.equal(env.cli('seed-demo').outcome, 'noChange');
  const fleet = await env.need('eq', 'GET', '/fleet');
  const equipment = fleet.groups.flatMap(group => group.items);
  const actualHistory = JSON.parse(execFileSync('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(readHistory, 'utf16le').toString('base64')], {
    encoding: 'utf8', maxBuffer: 12 * 1024 * 1024, env: { ...process.env, EQ_RECONCILE_INSTANCE: env.LOCALDB, EQ_RECONCILE_DB: env.DB },
  }));
  assert.equal(actualHistory.length, source.history.length);
  const historyById = Map.groupBy(actualHistory, entry => entry.id);
  let dated = 0, serials = 0, originals = 0, bound = 0;
  let tyre;
  for (const [code, expected] of Map.groupBy(source.parts, row => row[1])) {
    const asset = equipment.find(item => item.code === code);
    assert(asset, `Missing ${code}`);
    const endpoint = `/equipment/${asset.id}`;
    const [tree, current, jobs, scene] = await Promise.all([
      env.need('eq', 'GET', `${endpoint}/hierarchy`),
      env.need('eq', 'GET', `${endpoint}/current-state/spare-parts?scope=equipment`),
      env.need('eq', 'GET', `/spare-parts?equipmentId=${asset.id}`),
      env.need('eq', 'GET', `${endpoint}/scene`),
    ]);
    const treeRows = leaves(tree.workbook);
    assert.deepEqual([expected.length, treeRows.length, current.rows.length, jobs.rows.length, jobs.counts.total], [164, 164, 164, 164, 164], code);
    const ids = rows => rows.map(row => row.position.id).sort();
    assert.deepEqual(ids(current.rows), ids(jobs.rows), `${code}: right card vs Jobs`);
    assert.deepEqual(ids(jobs.rows), treeRows.map(row => row.positionId).sort(), `${code}: Jobs vs tree`);
    const positions = new Map(jobs.rows.map(row => [row.position.id, row]));
    const cardPositions = new Map(current.rows.map(row => [row.position.id, row]));
    const byRow = new Map(treeRows.map(row => [row.workbookRow, row]));
    const anchors = new Map(scene.entries.filter(entry => entry.partPositionId).map(entry => [entry.partPositionId, entry.nodeKey]));
    assert.equal(treeRows.filter(leaf => /^Anti Sway /.test(leaf.name)).length, Number(code.slice(3)) >= 41 ? 4 : 0);
    for (const [index, , mechanism, assembly, sub, component, quantity, spec, last, brand, serial, remark, due, life, manual, condition, fitted] of expected) {
      const leaf = byRow.get(index);
      const location = `${code} row ${index} ${component}`;
      assert(leaf, location);
      const expectedPath = [mechanism, assembly, sub, component].map(name);
      assert.deepEqual([...leaf.names, leaf.name], expectedPath, location);
      const record = positions.get(leaf.positionId);
      const card = cardPositions.get(leaf.positionId);
      assert.deepEqual([record.position.mechanism, record.position.majorAssembly, record.position.subAssembly, record.position.displayName], expectedPath, location);
      const values = row => [row.position.quantity, row.position.specification, row.condition, row.replacedOn, row.fittedOn, row.brand, row.serialNumber, row.remarks, row.nextPredictedReplacement, row.expectedLifeMonths];
      const expectedValues = [quantity, clean(spec), condition, last, fitted, clean(brand), clean(serial), clean(remark), due, life];
      assert.deepEqual(values(record), expectedValues, `${location}: Jobs values`);
      assert.deepEqual(values(card), expectedValues, `${location}: Current values`);
      const entries = expectedHistory.get(key([code, ...expectedPath])) ?? [];
      const stored = historyById.get(leaf.positionId) ?? [];
      // The import stores Originals first, then by date (D-505); the 03_12 History sheet has the same order.
      const events = entries.map(row => [row[5] === 'Original' ? 'original' : 'replaced', row[6], clean(row[7]), clean(row[8]), clean(row[9]), [`${row[10]}!${row[11]}`, clean(row[12])].filter(Boolean).join(' / ')])
        .toSorted((left, right) => `${left[0] === 'original' ? 0 : 1}${left[1]}`.localeCompare(`${right[0] === 'original' ? 0 : 1}${right[1]}`));
      assert.deepEqual(stored.map(({ after, reference }) => [after.condition, after.fittedOn ?? after.replacedOn, after.brand, after.serialNumber, after.remarks, reference]), events, `${location}: ordered history`);
      assert.equal(card.hasHistory, entries.length > 0, `${location}: History action`);
      dated += Number(!!last);
      originals += Number(condition === 'original');
      serials += Number(!!serial);
      if (anchors.has(leaf.positionId)) {
        assert.equal(leaf.anchorKey, anchors.get(leaf.positionId), location);
        bound++;
      }
      if (code === 'RTG01' && component === 'Gantry tyre 01') tyre = { asset, id: leaf.positionId, events, serial, manual, spec, quantity, brand };
    }
    console.log(`PASS ${code}: 164 paths and matching register values and history.`);
  }
  assert.equal(dated, 981);
  assert.equal(originals, 6563);
  assert.equal(serials, 346);
  assert(bound > 0);
  const rtg = `/equipment/${tyre.asset.id}`;
  const body = await env.need('eq', 'GET', `${rtg}/positions/${tyre.id}/spare-part/history`);
  assert.deepEqual(body.history.map(({ after }) => [after.condition, after.fittedOn ?? after.replacedOn]),
    [...tyre.events].reverse().map(event => event.slice(0, 2)));
  const technical = await env.need('eq', 'GET', `${rtg}/current-state/technical?scope=part&targetId=${tyre.id}`);
  assert.deepEqual(technical.component, { specification: tyre.spec, quantity: tyre.quantity, brand: tyre.brand, serialNumber: tyre.serial, manualPage: tyre.manual });
  console.log(`PASS RTG fleet: 7,544 parts, 8,781 workbook events (7,544 Original, 1,237 Replacement), 981 replacement dates, 6,563 current Original, 346 serials and ${bound} retained 3D-bound IDs.`);

  const browser = await env.browser({ port: 9591, gpu: 'swiftshader', width: 1440, height: 960 });
  const { signIn, waitFor } = env.helpers(browser);
  const click = selector => browser.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const button = label => `[...document.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
  const screen = async name => { if (screenDir) await browser.screenshot(path.join(screenDir, name + '.png')); };
  const route = `/eq${rtg}`;
  await signIn('eq', route);
  const current = await env.need('eq', 'GET', `${rtg}/current-state/spare-parts?scope=equipment`);
  const shown = current.rows.filter(row => row.shownInRightCard).length;
  assert(shown > 0);
  assert(await waitFor(`document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready' && document.querySelectorAll('#current-state .sp-row').length === ${shown}`, 45000),
    await browser.eval("location.pathname + ' | ' + document.querySelector('.equipment-model-slot')?.innerText.slice(0, 550)")
    + ' | ' + browser.errors().slice(-3).join(' | '));
  if (await browser.eval("document.querySelector('#equipment-mechanisms').hidden")) await click('[aria-controls="equipment-mechanisms"]');
  assert(await waitFor("document.querySelector('.tree-count')?.textContent.includes('164')"));
  await screen('rtg01-tree-current-1440');
  await browser.setValue('#tf', 'Gantry tyre 01');
  const leaf = "[...document.querySelectorAll('#equipment-mechanisms .ti')].find(item => item.textContent.includes('Gantry tyre 01'))";
  assert(await waitFor(leaf));
  await browser.eval(`${leaf}.click()`);
  const anchor = 'gantry.tyre.left.rear.outer';
  const scene = await env.need('eq', 'GET', `${rtg}/scene`);
  assert.equal(scene.entries.find(entry => entry.nodeKey === anchor)?.partPositionId, tyre.id);
  assert(await waitFor(`window.__EQ_QC_DIAG__?.probe?.selected().includes('${anchor}')`));
  await click('#tab-technical');
  assert(await waitFor("document.querySelector('.major-component-facts')?.textContent.includes('Manual page')"));
  await click('#tab-spareParts');
  assert(await waitFor(button('History')));
  await browser.eval(`${button('History')}.click()`);
  assert(await waitFor(`document.querySelectorAll('#equipment-history tbody tr').length === ${tyre.events.length}`));
  await screen('rtg01-tyre-history-1440');

  await signIn('admin', '/admin/eq/component-hierarchy');
  assert(await waitFor("document.querySelector('select option')"));
  const typeId = await browser.eval("[...document.querySelector('select').options].find(option => option.textContent.startsWith('RTG')).value");
  await browser.setValue('select', typeId);
  assert(await waitFor(button('Preview RTG workbook')));
  await browser.eval(`${button('Preview RTG workbook')}.click()`);
  assert(await waitFor("document.querySelectorAll('dialog[open] tbody tr').length === 46"));
  if (!screenDir || !fs.existsSync(path.join(screenDir, 'admin-preview-rtg-1440.png'))) await screen('admin-preview-rtg-1440');
  await browser.eval(`${button('Confirm import')}.click()`);
  assert(await waitFor("[...document.querySelectorAll('[role=status]')].some(status => status.textContent.includes('RTG import unchanged'))", 90000));
  const repeatedHistory = await env.need('eq', 'GET', `${rtg}/positions/${tyre.id}/spare-part/history`);
  assert.deepEqual(repeatedHistory.history, body.history);
  const repeatedTree = await env.need('eq', 'GET', `${rtg}/hierarchy`);
  assert.equal(leaves(repeatedTree.workbook).find(leaf => leaf.name === 'Gantry tyre 01')?.positionId, tyre.id);
  const repeatedScene = await env.need('eq', 'GET', `${rtg}/scene`);
  assert.deepEqual(repeatedScene.entries.find(entry => entry.nodeKey === anchor), scene.entries.find(entry => entry.nodeKey === anchor));

  const job = await env.need('eq', 'GET', `${rtg}/current-state/special?scope=equipment`);
  const tyreJob = job.jobs.find(item => item.title === 'Replace tyre set A');
  assert(tyreJob, 'RTG01 retained the demo tyre lot job');
  const jobDetail = await env.need('eq', 'GET', `/jobs/${tyreJob.id}`);
  assert.equal(jobDetail.target.partState, 'deactivated');
  const retained = await env.need('eq', 'GET', `${rtg}/current-state/technical?scope=part&targetId=${jobDetail.target.partPositionId}`);
  assert(retained.readOnly);
  assert(retained.currentInstallations.some(item => item.manufacturer === 'Tyres'));
  console.log('PASS RTG browser evidence, linked tyre selection, stable position and binding after repeat confirmation, and retained job installation.');
} finally {
  const removed = await env.stop();
  assert(removed.dropped && removed.storageRemoved);
}
