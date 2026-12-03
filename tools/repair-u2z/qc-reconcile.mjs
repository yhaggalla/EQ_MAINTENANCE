// Repair-U2z (D-498): runs the QC workbook reconciliation (tools/p11/qc-register-reconcile.mjs, now with the Jobs search check) on a
// fresh seeded task database without the browser part of equipment-layout.mjs. Task LocalDB only (EQ_LOCALDB_INSTANCE=EqU2zU* or EqU2z2U*).
import assert from 'node:assert/strict';
import { startEnv } from '../p11/harness.mjs';
import { reconcileQc } from '../p11/qc-register-reconcile.mjs';

assert(process.env.EQ_ARTIFACTS && /^EqU2z2?U[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated build outputs and a task-owned EqU2zU* / EqU2z2U* LocalDB instance.');
const env = await startEnv({ tag: 'U2zR', portalPort: 5367, hostPort: 5368, displaySuffix: '' });
try {
  env.cli('seed-fixtures');
  env.cli('seed-demo');
  const fleet = await env.need('eq', 'GET', '/fleet');
  await reconcileQc(env, fleet.groups.flatMap(group => group.items));
  const repeated = env.cli('import-qc-parts');
  assert.equal(repeated.outcome, 'unchanged');
  assert(repeated.equipment.every(item => item.existing === 341 && item.new === 0 && item.retired === 0 && item.restored === 0));
  console.log('PASS: repeat QC import unchanged (0 new, 0 retired, 0 restored).');
} finally {
  console.log('cleanup', JSON.stringify(await env.stop()));
}
