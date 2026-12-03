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
// Argument 2: output folder for coverage-<scenario>.json and missing-<scenario>.csv. Task LocalDB only (EQ_LOCALDB_INSTANCE=EqU2z*).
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
assert(/^EqU2z[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqU2z* LocalDB instance and isolated build outputs.');
fs.mkdirSync(out, { recursive: true });

const reader = `
import json, sys
from openpyxl import load_workbook
rows = {}
for kind, file, sheet in (('QC', sys.argv[1], 'All QCs'), ('RTG', sys.argv[2], 'All RTGs')):
    book = load_workbook(file, read_only=True, data_only=True)
    rows[kind] = [[i, *r[:5]] for i, r in enumerate(book[sheet].iter_rows(min_row=5, max_col=5, values_only=True), 5)
                  if isinstance(r[0], str) and r[0].startswith(kind)]
print(json.dumps(rows))
`;
const clean = (value) => (value == null ? '' : String(value).trim().replace(/\s+/g, ' '));
const source = JSON.parse(execFileSync('python', ['-c', reader, path.join(root, 'assets/reference/qc-selected-part-list-history-20261202.xlsx'),
  path.join(root, 'assets/reference/rtg-selected-part-list-final-20261202.xlsx')], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }));
assert.equal(source.QC.length, 14 * 341);
assert.equal(source.RTG.length, 46 * 164);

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
}

const ports = { fresh: [5361, 5362], upgraded: [5363, 5364], drift: [5365, 5366] }[scenario];
const env = await startEnv({ tag: `U2z${scenario[0].toUpperCase()}`, portalPort: ports[0], hostPort: ports[1], displaySuffix: '',
  beforeMigrate: scenario === 'upgraded' ? async ({ connection, storage }) => { await seedLegacyBeforeMigrate({ connection, storage }); historical(connection, storage); } : undefined });
const result = { scenario, runs: [] };
try {
  env.cli('promote-scene-assets');
  env.cli('seed-fixtures');
  const seeded = env.cli('seed-demo');
  result.seedDemo = typeof seeded === 'string' ? seeded.slice(0, 200) : seeded.outcome;
  const fleet = await env.need('mgmt', 'GET', '/fleet');
  const equipment = fleet.groups.flatMap((g) => g.items);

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
