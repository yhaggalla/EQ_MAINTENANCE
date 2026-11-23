// P11 read-only cleanup verification. Lists remaining EqMaintenanceDisposable_* databases on the task-owned LocalDB instance, task
// listeners, temp stores and probe browser profiles, port 5312 and protected-source status. Deletes nothing.
// Usage: node tools/p11/cleanup-check.mjs docs/evidence/P11/cleanup.json
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { root } from './harness.mjs';

const out = path.resolve(process.argv[2] ?? path.join(root, 'docs', 'evidence', 'P11', 'cleanup.json'));
const instance = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') ? process.env.EQ_LOCALDB_INSTANCE : 'EqP11Probe';
const sh = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8' });
const dbs = sh('sqlcmd', ['-S', `(localdb)\\${instance}`, '-E', '-h', '-1', '-W', '-Q', "SET NOCOUNT ON; SELECT name FROM sys.databases WHERE name LIKE 'EqMaintenanceDisposable[_]%'"]);
const taskPorts = [5386, 5387, 5396, 5397, 5406, 5407, 5416, 5417, 5418, 5419, 5420, 5421, 5422, 5423, 5426, 5427, 5428, 5429, 5430, 5431, 5436, 5437, 9346, 9366, 9376, 9377, 9378, 9386, 9390, 9400, 9401, 9402, 9403, 9404, 9405, 9406];
const net = sh('netstat', ['-ano']).stdout ?? '';
const listening = (p) => net.split(/\r?\n/).some((l) => /LISTENING/.test(l) && new RegExp(`127\\.0\\.0\\.1:${p}\\s|0\\.0\\.0\\.0:${p}\\s`).test(l));
const tmp = os.tmpdir();
const stores = fs.readdirSync(tmp).filter((n) => /^eq-p11-|^eq-p0\d.*-walk-storage-|^eq-p11-r04-/.test(n));
const repoStores = fs.existsSync(path.join(root, 'tmp')) ? fs.readdirSync(path.join(root, 'tmp')).filter((n) => /-walk-storage-/.test(n)) : [];
const today = new Date(Date.now() - 12 * 3600 * 1000);
const profiles = fs.readdirSync(tmp).filter((n) => n.startsWith('eq-p03-chrome-')).filter((n) => fs.statSync(path.join(tmp, n)).mtime > today);
const gitProtected = sh('git', ['-C', root, 'status', '--short', '--', 'documents', 'Drawings and manuals']).stdout.trim();
const result = {
  generatedUtc: new Date().toISOString(), localdbInstance: instance,
  sqlcmdExit: dbs.status, disposableDatabases: (dbs.stdout ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean),
  taskPortsListening: taskPorts.filter(listening), port5312Listening: listening(5312),
  tempStores: stores, repoTmpStores: repoStores, probeProfilesFromLast12h: profiles, protectedSourceChanges: gitProtected || 'none',
};
fs.writeFileSync(out, JSON.stringify(result, null, 2));
console.log(JSON.stringify(result, null, 2));
