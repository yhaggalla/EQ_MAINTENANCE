// P11 authenticated browser regression suite: runs the seven repository walkthroughs (P06-P10) and the three archived R04 probes
// (FAC date/due repairs, binding guards, two-QC delayed history) sequentially, each with its own disposable database, ports and store.
// The R04 probes are copied to tmp/p11-probes/ with their disposable DB/store prefixes and runtime paths adapted; their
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
  s = s.replace(/SYN-(?=(?:QC|RTG|ES)\d)/g, '');
  s = s.replaceAll(`EqMaintenanceDisposable_${from}_`, `EqMaintenanceDisposable_${to}_`).replaceAll('eq-repeat-r04-', 'eq-p11-r04-');
  s = s.replace('Server=(localdb)' + bs2 + 'MSSQLLocalDB;', 'Server=(localdb)' + bs2 + '${/^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? "") ? process.env.EQ_LOCALDB_INSTANCE : "MSSQLLocalDB"};');
  if (process.env.EQ_ARTIFACTS) {
    for (const name of ['AdminCli', 'Api']) {
      const project = 'Cict.EqMaintenance.' + name;
      const dll = path.join(path.resolve(process.env.EQ_ARTIFACTS), 'bin', project, 'debug', project + '.dll');
      const original = s.match(new RegExp(`^const (?:cliDll|hostDll) = (.+${name}\\.dll'\\));$`, 'm'));
      if (!original || !fs.existsSync(dll)) throw new Error('Cannot locate the isolated ' + name + ' assembly');
      s = s.replace(original[1], () => JSON.stringify(dll));
    }
    const hostDir = path.join(path.resolve(process.env.EQ_ARTIFACTS), 'bin', 'Cict.EqMaintenance.Api', 'debug');
    s = s.replace("path.join(root, 'src', 'Cict.EqMaintenance.Api')", () => JSON.stringify(hostDir));
  }
  if (process.env.EQ_WEBROOT) {
    s = s.replace(/\[hostDll\]/g, '[hostDll, "--webroot", process.env.EQ_WEBROOT]');
  }
  if (file === 'history-race.mjs') {
    // Repair-U2 (U1-C78 follow-up, D-357): Management has no crane-panel Jobs links, and the U1 Technical tab carries none. Management
    // still checks each QC's installed item; the per-QC "Open in Jobs" targets are read as EQ Team on the Spare part status tab, then the
    // probe signs back in as Management. The link and history assertions (R04-HIS06) are unchanged.
    const read = `[...document.querySelectorAll('a')].find(a=>a.textContent==='Open in Jobs')?.getAttribute('href')`;
    const first = `const histPath1=await b.eval("${read}");`, second = `const histPath2=await b.eval("${read}");`;
    if (!s.includes(first) || !s.includes(second)) throw new Error('history-race adaptation anchors not found');
    const u1Read = `[...document.querySelectorAll('a')].find(a=>a.textContent.trim()==='Open in Jobs')?.getAttribute('href')`;
    const viaEq = `await h.signIn('eq','/eq/fleet');`
      + `await h.go(path1+'&panel=spare-parts');await h.ready();await h.waitFor("[...document.querySelectorAll('a')].some(a=>a.textContent.trim()==='Open in Jobs')");const histPath1=await b.eval("${u1Read}");`
      + `await h.go(path2+'&panel=spare-parts');await h.ready();await h.waitFor("[...document.querySelectorAll('a')].some(a=>a.textContent.trim()==='Open in Jobs')");const histPath2=await b.eval("${u1Read}");`
      + `await h.signIn('mgmt','/eq/fleet');`;
    s = s.replace(first, '').replace(second, viaEq);
  }
  const dst = path.join(probes, file); fs.writeFileSync(dst, s);
  provenance.push({ source: path.relative(root, src).replaceAll('\\', '/'), sha256: sha(src), copy: path.relative(root, dst).replaceAll('\\', '/'), copySha256: sha(dst), changes: 'Disposable DB/store prefixes, LocalDB instance, host/CLI paths, webroot and U1 asset codes' + (file === 'history-race.mjs' ? '; Repair-U2 U1-C78 adaptation: per-QC Open in Jobs links read as EQ Team on the Spare part status tab (Management has none, D-357).' : '.') });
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
  const env = { ...process.env, ...(process.env.EQ_WEBROOT ? { ASPNETCORE_STATICWEBASSETS: path.join(process.env.EQ_WEBROOT, 'no-static-web-assets.json') } : {}) };
  const r = spawnSync('node', [script, dir], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env });
  fs.writeFileSync(path.join(outDir, `${name}${suffix}.log`), (r.stdout ?? '') + (r.stderr ? '\n[stderr]\n' + r.stderr : ''));
  let counts = null; try { const res = JSON.parse(fs.readFileSync(path.join(dir, 'result.json'), 'utf8')); const rs = res.results ?? []; counts = { pass: rs.filter((x) => x.result === 'PASS').length, total: rs.length, dropped: res.summary?.dropped ?? null }; } catch { /* no result */ }
  exits.push({ name: name + suffix, command: `node ${script} ${path.relative(root, dir).replaceAll('\\', '/')}`, startedUtc, finishedUtc: new Date().toISOString(), exit: r.status, ...counts });
  console.log(`${name}: exit ${r.status} ${counts ? `${counts.pass}/${counts.total}` : ''}`);
  writeJson(path.join(outDir, `walkthrough-exits${suffix}.json`), exits);
}
process.exit(exits.some((e) => e.exit !== 0) ? 1 : 0);
