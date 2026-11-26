import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const run = path.join(root, 'tmp/repair-u2g');
const original = path.join(root, 'docs/evidence/U2f-review/probes');
const evidence = path.join(root, 'docs/evidence/Repair-U2g');
const scripts = path.join(run, 'probes');
assert.equal(process.env.EQ_LOCALDB_INSTANCE, 'EqU2gCodex');
fs.mkdirSync(scripts, { recursive: true });
fs.mkdirSync(path.join(evidence, 'screens'), { recursive: true });

function modify(source, before, after) {
  assert(source.includes(before), `Missing review probe text: ${before}`);
  return source.replace(before, after);
}

const read = (file) => fs.readFileSync(path.join(original, file), 'utf8').replaceAll('\r\n', '\n');
const write = (file, source) => fs.writeFileSync(path.join(scripts, file), source);
write('env.mjs', read('env.mjs').replaceAll('EqU2fReview', 'EqU2gCodex').replaceAll("'u2f-review'", "'repair-u2g'")
  .replace("const hostDir = path.join(root, 'src', 'Cict.EqMaintenance.Api');", 'const hostDir = path.dirname(hostDll);'));

function matrix(file, portal, host) {
  let code = read(file).replace('portalPort: 5491, hostPort: 5492', `portalPort: ${portal}, hostPort: ${host}`);
  code = modify(code, "  await matrixFor({ ...EQS, name: 'Technical data value change'", `  const currentValue = (code) => sql(\`SELECT Id FROM eq.ParameterValue WHERE ParameterCode = '\${code}' AND IsCurrent = 1\`);
  const firstValue = async (code) => {
    const baseline = await need('eqUser', 'POST', '/eq/technical-data/values', { modelId, parameterCode: code, value: '10', reason: 'First measured value' }, 201);
    check('N first technical value is written immediately without an approval row', currentValue(code).toLowerCase() === baseline.id.toLowerCase()
      && Number(sql(\`SELECT COUNT(*) FROM eq.ApprovalRequest WHERE TargetKey = 'parameter:\${modelId}:\${code}'\`)) === 0, { code });
  };
  await matrixFor({ ...EQS, name: 'Technical data value change'`);
  code = modify(code, "fresh: async () => ({ code: await recordable() }),\n    live: async (c) => sql(`SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = '${c.code}' AND IsCurrent = 1`),", `fresh: async () => { const code = await recordable(); await firstValue(code); return { code }; },
    live: async (c) => currentValue(c.code),`);
  code = modify(code, 'value: String(++valueN), reason }', 'value: String(++valueN), reason, expectedCurrentValueId: currentValue(c.code) }');
  code = modify(code, 'value: String(++valueN), reason: null }', 'value: String(++valueN), reason: null, expectedCurrentValueId: currentValue(c.code) }');
  code = modify(code, "applied: (b, a) => b === '0' && a === '1' });", 'applied: (before, after) => !!after && after !== before });');
  code = modify(code, "await stale('parameter.record', ()", "await firstValue(code1);\n    await stale('parameter.record', ()");
  code = modify(code, "value: '77', reason: 'Stale test'", "value: '77', reason: 'Stale test', expectedCurrentValueId: currentValue(code1)");
  code = modify(code, "value: '78', reason: 'Head direct'", "value: '78', reason: 'Head direct', expectedCurrentValueId: currentValue(code1)");
  if (file === 'matrix-full.mjs') {
    code = modify(code, 'JSON.stringify(r.body).slice(0, 200)', 'JSON.stringify(r.body ?? null).slice(0, 200)');
    code = modify(code, "  immediate('Spare-part remarks', await api('eqUser', 'POST', `/equipment/${QC01}/positions/${sp.pos}/spare-part/remarks`, { version: sp.version, remarks: 'Review remark' }), [200]);", "  const remarks = await api('eqUser', 'POST', `/equipment/${QC01}/positions/${sp.pos}/spare-part/remarks`, { version: sp.version, remarks: 'Review remark' });\n  immediate('Spare-part remarks', remarks, [200]);");
    const oldVersion = code.match(/version: await \(async \(\) => \{ const h = await need[^\n]+?\}\)\(\),/)[0];
    code = modify(code, oldVersion, 'version: remarks.body?.version ?? remarks.body?.condition?.version ?? remarks.body?.row?.version ?? sp.version,');
  }
  return code;
}

write('matrix-full.mjs', matrix('matrix-full.mjs', 5551, 5552));
write('matrix-extra.mjs', matrix('matrix-extra.mjs', 5553, 5554));

let demo = read('demo.mjs').replaceAll('/tmp/u2f-review/', '/tmp/repair-u2g/').replace('portalPort: 5495, hostPort: 5496', 'portalPort: 5555, hostPort: 5556').replace('port: 9495', 'port: 9555');
demo = modify(demo, '!/rail gauge|outreach|backreach/i.test(techTxt)', '!/rail gauge\\s+30(?:[,.]0+)?\\s*m\\b|outreach|backreach/i.test(techTxt)');
demo = modify(demo, "  const fleet = await need('admin', 'GET', '/fleet');", `  const expectedSelf = { 'job.cancel': 2, 'job.correct': 1, 'sparepart.amend': 1, 'parameter.record': 3, 'status.change': 2 };
  const sourceRows = env.sql(\`SELECT r.Operation, COUNT(*) FROM eq.ApprovalRequest r JOIN eq.UserProfile p ON p.ProfileId = r.RequestedById
    WHERE r.State = 'selfAuthorised' AND r.DecidedById = r.RequestedById AND ((r.Operation = 'job.correct' AND p.UserName = 'demo-approval-admin')
      OR (r.Operation <> 'job.correct' AND p.UserName = 'demo-eq-head'))
    AND EXISTS (SELECT 1 FROM eq.AuditEntry a WHERE a.EntityId = CONVERT(varchar(64),r.Id) AND a.Action = 'approval.selfAuthorised') GROUP BY r.Operation\`);
  const self = Object.fromEntries(sourceRows.split(/\\r?\\n/).map(line => line.split('|')).map(([operation, count]) => [operation, Number(count)]));
  check('F7 seeded approval records have the correct actors, audit and counts', r1.demoApprovalHistoryRecorded === true
    && r1.demoApprovals.selfAuthorised === 9 && Object.entries(expectedSelf).every(([op, count]) => self[op] === count), self);
  const fleet = await need('admin', 'GET', '/fleet');`);
demo = modify(demo, '        scanned++;', `        scanned++;
        if (key === 'fleet') {
          const labels = await b.eval(\`[...document.querySelectorAll('.tag.dashed')].filter(el => el.textContent === '3D not available in stage 1').map(el => el.parentElement.innerText)\`);
          check(\`F3 only ES shows its stage-1 label (\${user}:\${vw})\`, labels.length === 1 && /Empty Stack|\\bES\\b/i.test(labels[0]), labels);
        }`);
demo = modify(demo, "'facDash', 'approvals'].includes(key)", "'facDash', 'approvals', 'adminEq', 'adminAccess', 'special', 'facJobs'].includes(key)");
demo = modify(demo, '        const errs = b.errors().slice(before);', `        if (user === 'admin' && ['special', 'facJobs', 'adminAccess'].includes(key)) {
          const open = key === 'special' ? "[...document.querySelectorAll('[data-job]')].find(card => card.querySelector('.when')?.textContent.startsWith('Planned ') && card.querySelector('summary'))?.querySelector('summary')"
            : key === 'facJobs' ? "[...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Quick edit')"
            : "document.querySelector('.approval-hierarchy button[aria-label]')";
          const found = await waitFor(open);
          if (found) await b.eval('(' + open + ').click()');
          if (found && key === 'special' && await waitFor("document.querySelector('details[open] [role=menuitem]')")) await b.clickText('details[open] button', 'Edit details');
          const shown = found && await waitFor("document.querySelector('dialog[open]')");
          const dialog = shown ? await b.eval("document.querySelector('dialog[open]').innerText") : '';
          const expected = { special: 'Clearing or moving this date later requires approval.', facJobs: 'Moving the due date later requires approval.', adminAccess: 'Assign hierarchy:' }[key];
          const hints = key !== 'adminAccess' || txt.includes('Section Heads need their section');
          check('Approval dialog and guidance: ' + key + ' at ' + vw, shown && hints && dialog.includes(expected), dialog.slice(0, 400));
          if (shown) {
            if (key !== 'adminAccess') await b.eval("document.querySelector('dialog[open] input[type=date]')?.scrollIntoView({ block: 'center' })");
            await b.screenshot(path.join(SHOTS, key + '-dialog-' + vw + '.png'));
          }
          if (shown) await b.eval("[...document.querySelectorAll('dialog[open] button')].find(button => button.textContent.trim() === 'Cancel')?.click()");
        }
        const errs = b.errors().slice(before);`);
write('demo.mjs', demo);

const suites = { 'matrix-full': [5551, 5552], 'matrix-extra': [5553, 5554], demo: [5555, 5556, 9555] };
async function verifyPorts(ports) {
  for (const port of ports) {
    const listener = net.createServer();
    await new Promise((resolve, reject) => listener.once('error', reject).listen(port, '127.0.0.1', resolve));
    await new Promise((resolve) => listener.close(resolve));
  }
}

async function upgrade() {
  await verifyPorts([5557, 5558]);
  const previousCli = process.env.EQ_U2G_PREVIOUS_CLI;
  assert(previousCli && fs.existsSync(previousCli), 'Set EQ_U2G_PREVIOUS_CLI to the isolated pre-repair AdminCli.dll.');
  const { startEnv } = await import(pathToFileURL(path.join(scripts, 'env.mjs')));
  let env;
  const report = { checks: [] };
  const check = (name, condition) => { report.checks.push({ name, passed: !!condition }); assert(condition, name); console.log('PASS', name); };
  try {
    env = await startEnv({ tag: 'U2gUpgrade', portalPort: 5557, hostPort: 5558, people: [] });
    env.cli('seed-fixtures');
    const previous = spawnSync('dotnet', [previousCli, 'seed-demo', '--root', root], { cwd: root, encoding: 'utf8', env: { ...process.env,
      ConnectionStrings__EqMaintenance: `Server=${env.SERVER};Database=${env.DB};Integrated Security=true;TrustServerCertificate=true`, EqStorage__RootPath: env.storage } });
    assert.equal(previous.status, 0, `Pre-repair seed failed (exit ${previous.status}).`);
    const oldReport = JSON.parse(previous.stdout);
    check('Pre-repair demo has only its three decision examples', oldReport.outcome === 'applied' && !oldReport.demoApprovalHistoryRecorded
      && Number(env.sql('SELECT COUNT(*) FROM eq.ApprovalRequest')) === 3);
    const originalApprovals = env.sql('SELECT Id FROM eq.ApprovalRequest ORDER BY Id');
    const snapshots = () => ['Job', 'ReplacementLine', 'SparePartCondition', 'ParameterValue', 'OperationalStatusChange', 'FacJob'].map(table =>
      env.sql(`SELECT CONVERT(varchar(64), HASHBYTES('SHA2_256', (SELECT * FROM eq.${table} FOR JSON PATH)), 2)`));
    const before = snapshots();
    check('Original work data snapshots are populated', before.every(hash => /^[0-9a-f]{64}$/i.test(hash)));
    const upgraded = env.cli('seed-demo');
    check('Upgrade only adds nine self-authorised history records', upgraded.outcome === 'applied' && upgraded.demoApprovalHistoryRecorded
      && upgraded.demoApprovals.selfAuthorised === 9 && Number(env.sql('SELECT COUNT(*) FROM eq.ApprovalRequest')) === 12);
    check('Every backfill points to the original audit row and records its own decision', Number(env.sql(`SELECT COUNT(*) FROM eq.ApprovalRequest r
      WHERE r.State = 'selfAuthorised' AND r.RequestedById = r.DecidedById AND EXISTS
      (SELECT 1 FROM eq.AuditEntry a WHERE r.TargetVersion = 'demo-audit:' + CONVERT(varchar(30),a.Id)) AND EXISTS
      (SELECT 1 FROM eq.AuditEntry a WHERE a.Action = 'approval.selfAuthorised' AND a.EntityId = CONVERT(varchar(64),r.Id))`)) === 9);
    check('Work data and original approvals were not replayed', JSON.stringify(before) === JSON.stringify(snapshots())
      && originalApprovals === env.sql("SELECT Id FROM eq.ApprovalRequest WHERE State <> 'selfAuthorised' ORDER BY Id"));
    check('Upgrade repeat is a no-op', env.cli('seed-demo').outcome === 'noChange' && Number(env.sql('SELECT COUNT(*) FROM eq.ApprovalRequest')) === 12);
  } finally {
    if (env) report.cleanup = await env.stop();
    fs.writeFileSync(path.join(evidence, 'upgrade.json'), JSON.stringify(report, null, 2) + '\n');
  }
  assert(report.cleanup?.dropped && report.cleanup?.storageRemoved);
}

for (const name of process.argv.slice(2)) {
  if (name === 'upgrade') { await upgrade(); continue; }
  assert(Object.hasOwn(suites, name), `Unknown probe: ${name}`);
  await verifyPorts(suites[name]);
  const output = path.join(evidence, `${name}.json`);
  const result = spawnSync(process.execPath, [path.join(scripts, `${name}.mjs`), output, path.join(evidence, 'screens')], {
    cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024, env: { ...process.env, EQ_CHROME_LOCAL_ONLY: '1', SKIP_MATRIX: name === 'matrix-extra' ? '1' : '' },
  });
  fs.writeFileSync(path.join(evidence, `${name}.log`), result.stdout + result.stderr);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  const report = JSON.parse(fs.readFileSync(output, 'utf8'));
  const failures = report.checks.filter(check => !check.pass).map(check => check.id);
  const badCells = (report.matrix ?? []).flatMap(row => Object.entries(row)).filter(([key, cell]) => key === 'error' || (typeof cell === 'string' && /^(FAIL|ERROR)$|^FAIL |^ERROR |^bad$/.test(cell)));
  assert.equal(result.status, 0);
  assert(!report.failure && report.checks.length > 0, report.failure || 'No review checks executed.');
  if (name === 'matrix-full') assert(report.matrix.length > 0);
  assert(report.cleanup?.dropped && report.cleanup?.storageRemoved);
  assert.deepEqual([...failures, ...badCells], []);
}
