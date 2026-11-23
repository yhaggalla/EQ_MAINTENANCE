// Repair-U2 (D-352): the same validation as tools/validate.ps1, but every output goes to isolated folders so a run never rebuilds
// src/Cict.EqMaintenance.Api/bin or overwrites its wwwroot (a local Portal preview may run from them).
// Backend: `dotnet build --artifacts-path <out>/backend` (warnings as errors from Directory.Build.props, local NuGet cache only), then
// each test assembly executable with EQ_REQUIRE_SQL=1 (no SQL test may skip) on the LocalDB instance named by EQ_LOCALDB_INSTANCE.
// Web: typecheck, lint, all unit tests, `vite build --outDir <out>/webroot` and the bundle guard on that folder.
// Prints "VALIDATION PASSED" only when every step exits 0.
// Usage: EQ_LOCALDB_INSTANCE=<task instance> node tools/repair-u2/validate-isolated.mjs <outDir> <logFile>
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root } from '../p11/harness.mjs';

const [outArg, logArg] = process.argv.slice(2);
if (!outArg || !logArg) throw new Error('Usage: node tools/repair-u2/validate-isolated.mjs <outDir> <logFile>');
const out = path.resolve(outArg);
const repoOut = path.join(root, 'src', 'Cict.EqMaintenance.Api');
if (out.toLowerCase().startsWith(repoOut.toLowerCase())) throw new Error('Refusing to build into the API project folder.');
if (!/^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') || process.env.EQ_LOCALDB_INSTANCE === 'MSSQLLocalDB') throw new Error('Name a task-owned EQ_LOCALDB_INSTANCE.');
fs.mkdirSync(out, { recursive: true });
const log = [];
const steps = [];
const say = (line) => { log.push(line); console.log(line); };
function step(name, cmd, args, opts = {}) {
  const started = Date.now();
  const r = spawnSync(cmd, args, { cwd: opts.cwd ?? root, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, shell: process.platform === 'win32' && !cmd.endsWith('.exe'),
    env: { ...process.env, EQ_REPO_ROOT: root, EQ_REQUIRE_SQL: '1', ...(opts.env ?? {}) } });
  const text = (r.stdout ?? '') + (r.stderr ? '\n' + r.stderr : '');
  fs.writeFileSync(path.join(out, name.replace(/[^A-Za-z0-9.-]+/g, '_') + '.log'), text);
  // Summary lines only (ANSI colour codes removed); stack/diagnostic lines logged by passing concurrency tests stay in the step log.
  const summary = text.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/).map((l) => l.trim())
    .filter((l) => /^(Cict\.EqMaintenance\.\S+\s+Total:|Test Files|Tests\s+\d|\d+ Warning\(s\)|\d+ Error\(s\)|check-bundle:)/.test(l)).slice(-4).map((l) => '    ' + l);
  const ok = r.status === 0;
  steps.push({ name, ok, seconds: Math.round((Date.now() - started) / 100) / 10 });
  say(`${ok ? 'PASS' : 'FAIL'} ${name} (exit ${r.status}, ${steps.at(-1).seconds} s)`);
  summary.forEach(say);
  return ok;
}

say(`Repair-U2 isolated validation ${new Date().toISOString()} | LocalDB instance ${process.env.EQ_LOCALDB_INSTANCE} | outputs ${out}`);
const backend = path.join(out, 'backend');
if (step('dotnet build (isolated artifacts, warnings as errors)', 'dotnet', ['build', 'Cict.EqMaintenance.sln', '--nologo', '-v', 'q', '--artifacts-path', backend, '-p:NuGetAudit=false', '--source', path.join(process.env.USERPROFILE ?? '', '.nuget', 'packages')])) {
  for (const name of ['Domain.Tests', 'Application.Tests', 'SharedAuthCompatibility.Tests', 'Architecture.Tests', 'Api.IntegrationTests']) {
    const project = `Cict.EqMaintenance.${name}`;
    step(`test ${name}`, path.join(backend, 'bin', project, 'debug', `${project}.exe`), ['-nocolor']);
  }
}
const web = path.join(root, 'src', 'eq-web');
step('web typecheck', 'npm', ['run', 'typecheck', '--silent'], { cwd: web });
step('web lint', 'npm', ['run', 'lint', '--silent'], { cwd: web });
step('web unit tests', 'npx', ['vitest', 'run'], { cwd: web });
const webroot = path.join(out, 'webroot');
if (step('web build (isolated outDir)', 'npx', ['vite', 'build', '--outDir', webroot, '--emptyOutDir'], { cwd: web })) step('bundle guard', 'node', ['scripts/check-bundle.mjs', webroot], { cwd: web });
const failed = steps.filter((s) => !s.ok);
say(failed.length ? `VALIDATION FAILED: ${failed.map((s) => s.name).join(', ')}` : 'VALIDATION PASSED');
fs.mkdirSync(path.dirname(path.resolve(logArg)), { recursive: true });
fs.writeFileSync(path.resolve(logArg), log.join('\n') + '\n');
process.exitCode = failed.length ? 1 : 0;
