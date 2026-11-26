import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

export const legacyMode = Boolean(process.env.EQ_LEGACY_FIXTURE_CLI);

export function seedLegacyBeforeMigrate({ connection, storage }) {
  const { EQ_LEGACY_FIXTURE_CLI: cli, EQ_LEGACY_FIXTURE_ROOT: root, EQ_LEGACY_CATALOGUE_ROOT: catalogue } = process.env;
  assert(cli && root && catalogue, 'Provide the historical CLI, its checkout and the checksum-matched catalogue checkout.');
  for (const command of ['migrate', 'import-equipment-types', 'import-mechanisms', 'import-parameters', 'register-scene-version', 'seed-fixtures']) {
    const run = spawnSync('dotnet', [path.resolve(cli), command, '--root', command === 'import-mechanisms' ? catalogue : root], {
      env: { ...process.env, ConnectionStrings__EqMaintenance: connection, EqStorage__RootPath: storage }, encoding: 'utf8',
    });
    assert.equal(run.status, 0, `Legacy AdminCli ${command} failed.`);
    if (command === 'seed-fixtures') {
      const report = JSON.parse(run.stdout);
      assert.deepEqual([...report.equipment].sort(), ['SYN-ES01', 'SYN-QC01', 'SYN-QC02', 'SYN-QC03', 'SYN-RTG01']);
      assert.equal(report.positionsPerEquipment['SYN-QC03'], 0);
      assert.equal(report.positionsPerEquipment['SYN-QC01'], 388);
    }
  }
}

export async function associateLegacyQc03(env) {
  const fleet = await env.need('eq', 'GET', '/fleet');
  const equipment = Object.fromEntries(fleet.groups.flatMap(group => group.items).map(item => [item.code, item]));
  const legacy = await env.need('admin', 'GET', `/admin/equipment/${equipment.QC03.id}`);
  const sample = await env.need('eq', 'GET', `/equipment/${equipment.QC01.id}`);
  await env.need('admin', 'POST', `/admin/equipment/${legacy.id}/model-association`, {
    equipmentModelId: sample.model.id, version: legacy.version, note: 'Legacy verified association without instantiated positions',
  });
  return legacy.id;
}
