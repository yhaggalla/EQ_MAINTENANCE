// P11 authenticated browser regression suite: runs the seven repository walkthroughs (P06-P10) and the three archived R04 probes
// (FAC date/due repairs, binding guards, two-QC delayed history) sequentially, each with its own disposable database, ports and store.
// The R04 probes are copied to tmp/p11-probes/ with ONLY their disposable DB/store prefixes and LocalDB instance changed; their
// sha256 before/after is recorded in probe-provenance.json. Exits non-zero if any child fails.
// Run: node tools/p11/run-suite.mjs docs/evidence/P11/walkthroughs
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { root, writeJson } from './harness.mjs';

const outDir = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P11', 'walkthroughs'));
fs.mkdirSync(outDir, { recursive: true });
const only = process.env.P11_ONLY ? process.env.P11_ONLY.split(',') : null;
const suffix = only ? '-rerun' : ''; // reruns never overwrite the first attempt's evidence
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const archive = path.join(root, 'docs', 'evidence', 'R04', 'repeat-20261123-61sol-093839', 'drivers');
const probes = path.join(root, 'tmp', 'p11-probes');
fs.mkdirSync(probes, { recursive: true });
const provenance = [];
const bs2 = String.fromCharCode(92, 92);
for (const [file, from, to] of [['fac.mjs', 'RepeatR04Fac', 'P11R04Fac'], ['guards.mjs', 'RepeatR04Guard', 'P11R04Guard'], ['history-race.mjs', 'RepeatR04History', 'P11R04History']]) {
  const src = path.join(archive, file); let s = fs.readFileSync(src, 'utf8');
  s = s.replaceAll(`EqMaintenanceDisposable_${from}_`, `EqMaintenanceDisposable_${to}_`).replaceAll('eq-repeat-r04-', 'eq-p11-r04-');
  s = s.replace('Server=(localdb)' + bs2 + 'MSSQLLocalDB;', 'Server=(localdb)' + bs2 + '${/^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? "") ? process.env.EQ_LOCALDB_INSTANCE : "MSSQLLocalDB"};');
  const dst = path.join(probes, file); fs.writeFileSync(dst, s);
  provenance.push({ source: path.relative(root, src).replaceAll('\\', '/'), sha256: sha(src), copy: path.relative(root, dst).replaceAll('\\', '/'), copySha256: sha(dst), changes: 'Only disposable DB/store prefixes and the optional LocalDB instance (D-346) changed.' });
}
writeJson(path.join(outDir, 'probe-provenance.json'), provenance);

const suite = [
  ['admin', 'tools/p06/admin-walkthrough.mjs'], ['eq-work', 'tools/p07/work-walkthrough.mjs'], ['manual-status', 'tools/p07b/manual-status-walkthrough.mjs'],
  ['files-history', 'tools/p08/evidence-walkthrough.mjs'], ['fac', 'tools/p08b/fac-walkthrough.mjs'], ['dashboards', 'tools/p09/dashboard-walkthrough.mjs'],
  ['qc-viewer', 'tools/p10/viewer-walkthrough.mjs'], ['fac-repairs', 'tmp/p11-probes/fac.mjs'], ['guard-repairs', 'tmp/p11-probes/guards.mjs'], ['history-race', 'tmp/p11-probes/history-race.mjs'],
].filter(([n]) => !only || only.includes(n));
const exits = [];
for (const [name, script] of suite) {
  const dir = path.join(outDir, name + suffix); fs.mkdirSync(dir, { recursive: true });
  const startedUtc = new Date().toISOString();
  const r = spawnSync('node', [script, dir], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: process.env });
  fs.writeFileSync(path.join(outDir, `${name}${suffix}.log`), (r.stdout ?? '') + (r.stderr ? '\n[stderr]\n' + r.stderr : ''));
  let counts = null; try { const res = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8')); const rs = res.results ?? []; counts = { pass: rs.filter((x) => x.result === 'PASS').length, total: rs.length, dropped: res.summary?.dropped ?? null }; } catch { /* no result */ }
  exits.push({ name: name + suffix, command: `node ${script} ${path.relative(root, dir).replaceAll('\\', '/')}`, startedUtc, finishedUtc: new Date().toISOString(), exit: r.status, ...counts });
  console.log(`${name}: exit ${r.status} ${counts ? `${counts.pass}/${counts.total}` : ''}`);
  writeJson(path.join(outDir, `walkthrough-exits${suffix}.json`), exits);
}
process.exit(exits.some((e) => e.exit !== 0) ? 1 : 0);
