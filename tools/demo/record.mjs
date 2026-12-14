// Demo-U2 recorder (D-578..D-582): records a read-only snapshot of the current app for the static management demo (GitHub Pages).
// It starts the real EQ host on a task-owned disposable LocalDB database (tools/p11/harness.mjs: create, migrate, reference imports),
// seeds it like the user's preview (promote-scene-assets, seed-fixtures, seed-demo) or, with EQ_DEMO_SOURCE_BACKUP, restores a copy of the
// preview database instead (D-594), refreshes the embedded QC and RTG workbooks
// through the Admin API (preview, then confirm with the preview's SHA-256, as the Admin page does), adds three sample approval requests,
// walks every read endpoint the screens use and writes gzip JSON bundles plus a manifest. People's names become role names and photo /
// file references are dropped (tools/demo/privacy.mjs); the run fails if the privacy check finds anything. The database is dropped and
// the temp store deleted at the end. Nothing here changes the API, schema, imports or permissions.
// Usage (repository root): EQ_LOCALDB_INSTANCE=EqDemo* EQ_ARTIFACTS=<isolated dotnet build> node tools/demo/record.mjs [outDir] [parityFile]
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv } from '../p11/harness.mjs';
import { Bundle, canonicalKey, gzip } from './pack.mjs';
import { createPrivacy } from './privacy.mjs';

assert(/^EqDemo[\w.-]*$/.test(process.env.EQ_LOCALDB_INSTANCE ?? '') && process.env.EQ_ARTIFACTS, 'Use a task-owned EqDemo* LocalDB instance (EQ_LOCALDB_INSTANCE) and an isolated build (EQ_ARTIFACTS).');
const outDir = path.resolve(process.argv[2] ?? path.join(root, 'tmp', 'demo-u2', 'snapshot'));
const parityFile = path.resolve(process.argv[3] ?? path.join(root, 'tmp', 'demo-u2', 'parity.json.gz'));
const PORTAL = Number(process.env.EQ_DEMO_PORTAL_PORT ?? 5455);
const HOST = Number(process.env.EQ_DEMO_HOST_PORT ?? 5456);
const CONCURRENCY = Number(process.env.EQ_DEMO_CONCURRENCY ?? 8);
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(0)}s]`, ...a);
const privacy = createPrivacy(root);
// D-594 (U2-C89): EQ_DEMO_SOURCE_BACKUP = a COPY_ONLY backup of the user's preview database (tools/demo/refresh.ps1 -FromDatabase).
// The task-owned database is replaced by that copy before migrate, so the demo shows the same data as the preview: no seeding, no
// workbook refresh and no sample approval requests. The copy keeps the disposable marker under its new name and is dropped at the end.
const SOURCE_BACKUP = process.env.EQ_DEMO_SOURCE_BACKUP ? path.resolve(process.env.EQ_DEMO_SOURCE_BACKUP) : null;
if (SOURCE_BACKUP) assert(fs.existsSync(SOURCE_BACKUP), `source backup ${SOURCE_BACKUP} missing`);
function sql(query, database = 'master') {
  const r = spawnSync('sqlcmd', ['-S', `(localdb)\\${process.env.EQ_LOCALDB_INSTANCE}`, '-E', '-b', '-d', database, '-h', '-1', '-W', '-s', '|', '-Q', `SET NOCOUNT ON; ${query}`], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`sqlcmd failed (${r.status}): ${(r.stdout + r.stderr).slice(0, 400)}`);
  return r.stdout.trim().split(/\r?\n/).filter(Boolean).map((line) => line.split('|'));
}
async function restoreSourceCopy({ connection }) {
  const db = /Database=([^;]+)/.exec(connection)[1];
  assert(/^EqMaintenanceDisposable_P11DemoU2_\d+$/.test(db), `unexpected target database ${db}`);
  const target = sql(`SELECT type_desc, physical_name FROM sys.master_files WHERE database_id = DB_ID(N'${db}')`);
  const dataFile = target.find((f) => f[0] === 'ROWS')?.[1];
  const logFile = target.find((f) => f[0] === 'LOG')?.[1];
  assert(dataFile && logFile, 'target database files not found');
  const files = sql(`RESTORE FILELISTONLY FROM DISK = N'${SOURCE_BACKUP}'`);
  const move = files.map((f) => `MOVE N'${f[0]}' TO N'${f[2] === 'L' ? logFile : dataFile}'`).join(', ');
  sql(`ALTER DATABASE [${db}] SET SINGLE_USER WITH ROLLBACK IMMEDIATE; RESTORE DATABASE [${db}] FROM DISK = N'${SOURCE_BACKUP}' WITH REPLACE, ${move}; ALTER DATABASE [${db}] SET MULTI_USER;`);
  sql(`UPDATE eq.__DisposableMarker SET DatabaseName = N'${db}'; EXEC sp_updatestats;`, db);
}
const env = await startEnv({ tag: 'DemoU2', portalPort: PORTAL, hostPort: HOST, displaySuffix: ' Demo-Recorder-User', beforeMigrate: SOURCE_BACKUP ? restoreSourceCopy : undefined });

const bundles = {};
const bundle = (name) => (bundles[name] ??= new Bundle(name));
const parity = [];
const stats = { requests: 0, errors: {}, slowest: 0 };

async function get(user, p) {
  stats.requests++;
  const r = await env.api(user, 'GET', p);
  if (r.ms > stats.slowest) stats.slowest = Math.round(r.ms);
  if (r.status !== 200) stats.errors[r.status] = (stats.errors[r.status] ?? 0) + 1;
  return r;
}
/** Records one read into a bundle (cleaned); returns the cleaned body. */
async function rec(name, p, user = 'admin') {
  const r = await get(user, p);
  const body = privacy.clean(r.body);
  bundle(name).put(p, body, r.status);
  return r.status === 200 ? body : null;
}
async function pool(items, fn, limit = CONCURRENCY) {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } }));
}
async function all(user, p) {
  // Every page of a cursor list (items + nextCursor).
  const items = []; let cursor = null; let first = null;
  do {
    const r = await get(user, p + (cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''));
    assert.equal(r.status, 200, `${p} answered ${r.status}`);
    first ??= r.body; items.push(...r.body.items); cursor = r.body.nextCursor;
  } while (cursor);
  return { ...first, items, nextCursor: null };
}
const sample = async (endpoint, query, user = 'admin') => {
  const entries = Object.entries(query ?? {}).filter(([, v]) => v !== '' && v != null);
  const p = `${endpoint}${entries.length ? `?${new URLSearchParams(entries)}` : ''}`;
  const r = await get(user, p);
  // The browser is asked with the cleaned values (role names, role tokens), so the sample is keyed the same way.
  const shown = `${endpoint}${entries.length ? `?${new URLSearchParams(entries.map(([k, v]) => [k, privacy.value(v)]))}` : ''}`;
  parity.push({ user, path: canonicalKey(shown), status: r.status, body: privacy.clean(r.body) });
};

const problems = [];
let total = 0;
/** Serializes one bundle, runs the privacy check on its text, writes it gzip-compressed and frees it. */
function flush(name) {
  const b = bundles[name];
  if (!b) return;
  const text = b.serialize();
  problems.push(...privacy.check(text).map((p) => `${b.name}: ${p}`));
  const gz = gzip(text);
  const file = `${b.name}.json.gz`;
  fs.mkdirSync(path.dirname(path.join(outDir, file)), { recursive: true });
  fs.writeFileSync(path.join(outDir, file), gz);
  total += gz.length;
  manifest.files.push({ file, responses: b.count, pooled: b.pool.length, jsonBytes: Buffer.byteLength(text), gzipBytes: gz.length });
  delete bundles[name];
}

const manifest = { schema: 1, recordedUtc: null, businessDate: null, mainCommit: null, source: {}, counts: {}, files: [], scene: [], roles: {}, privacy: null, approvalsAdded: [] };
try {
  // ------------------------------------------------------------------ seed like the user's preview
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  if (SOURCE_BACKUP) {
    manifest.source.previewCopy = { database: process.env.EQ_DEMO_SOURCE_NAME ?? null, backupBytes: fs.statSync(SOURCE_BACKUP).size };
    log('recording a copy of the preview database', JSON.stringify(manifest.source.previewCopy));
    // A freshly restored copy starts with a cold cache: warm the heaviest read until it answers (each try logged with its time).
    for (let i = 1; ; i++) {
      const t0 = Date.now();
      const r = await env.api('admin', 'GET', '/fleet?lifecycle=all');
      log(`warm-up ${i}: /fleet ${r.status} in ${Date.now() - t0} ms`);
      if (r.status === 200) break;
      if (i === 4) throw new Error('the restored copy does not answer /fleet');
    }
  } else {
    log('seeding');
    env.cli('promote-scene-assets');
    env.cli('seed-fixtures');
    manifest.source.seedDemo = env.cli('seed-demo');
  }
  // The current app's refresh path for the embedded 06_12 workbooks: Admin preview, then confirm with the preview's SHA-256.
  for (const kind of SOURCE_BACKUP ? [] : ['qc', 'rtg']) {
    const preview = await env.need('admin', 'GET', `/admin/${kind}-parts/import-preview`);
    const confirm = await env.need('admin', 'POST', `/admin/${kind}-parts/import`, { sourceSha256: preview.sourceSha256 });
    manifest.source[`${kind}Workbook`] = { sha256: preview.sourceSha256, fileName: preview.fileName ?? preview.sourceFileName ?? null, outcome: confirm.outcome ?? null };
  }

  // ------------------------------------------------------------------ demo users for the role views and sample approval requests
  const profiles = await env.need('admin', 'GET', '/admin/user-profiles');
  const seeded = { demoeq: ['demo-eq-user', '5b249283-960f-4d56-8408-91ca5a93bbe4', 'eq-maintenance:eq-team'], demofac: ['demo-fac-user', '5b249283-960f-4d56-8408-91ca5a93bbe5', 'eq-maintenance:fac-team'] };
  for (const [key, [userName, subject, role]] of Object.entries(seeded)) {
    const profile = profiles.find((p) => p.userName === userName);
    assert(profile, `seeded profile ${userName} missing`);
    env.users[key] = { subject, binding: profile.profileId, roles: [role], userName, displayName: profile.displayName };
  }
  // Sample requests that wait for approval (202) and so change no current data: two Change next replacement requests and one
  // job due-date edit by the seeded EQ user. Anything the server applies directly is reported and fails the run.
  const fleet0 = await env.need('admin', 'GET', '/fleet?lifecycle=all');
  const items0 = fleet0.groups.flatMap((g) => g.items);
  const later = (days) => { const d = new Date(Date.now() + 330 * 60000); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
  for (const [code, reason] of SOURCE_BACKUP ? [] : [['QC02', 'Replacement part ordered; delivery confirmed for next quarter'], ['RTG03', 'Tyre wear measured within limits; replacement moved to the next planned stop']]) {
    const e = items0.find((x) => x.code === code);
    const rows = (await env.need('admin', 'GET', `/spare-parts?equipmentId=${e.id}`)).rows;
    const row = rows.find((r) => r.flag === 'overdue' && r.version) ?? rows.find((r) => r.flag === 'dueSoon' && r.version);
    if (!row) continue;
    const r = await env.api('demoeq', 'POST', `/equipment/${e.id}/positions/${row.position.id}/spare-part/change-next-replacement`,
      { version: row.version, nextReplacementOn: later(90), expectedLifeMonths: null, reason });
    manifest.approvalsAdded.push({ operation: 'sparepart.changeNextReplacement', equipment: code, part: row.position.displayName, was: row.nextPredictedReplacement, status: r.status });
  }
  const pendingJob = SOURCE_BACKUP ? null : (await env.need('admin', 'GET', '/jobs?status=pending&limit=200')).items.find((j) => j.plannedOn && j.equipment);
  if (pendingJob) {
    const d = await env.need('admin', 'GET', `/jobs/${pendingJob.id}`);
    const body = { version: d.version, target: { level: d.target.level, mainInstanceId: d.target.mainInstanceId, subInstanceId: d.target.subInstanceId, partPositionId: d.target.partPositionId },
      kind: d.kind, title: d.title, description: d.description, priority: d.priority, plannedOn: later(14), responsiblePerson: d.responsiblePerson };
    const r = await env.api('demoeq', 'PUT', `/jobs/${pendingJob.id}`, body, { headers: { 'X-Eq-Approval-Reason': encodeURIComponent('Crane not released by operations this week') } });
    manifest.approvalsAdded.push({ operation: 'job.edit', job: d.number, status: r.status });
  }
  const applied = manifest.approvalsAdded.filter((a) => a.status !== 202);
  if (applied.length) throw new Error(`A sample approval request did not wait for approval: ${JSON.stringify(applied)}`);
  log('approvals added', JSON.stringify(manifest.approvalsAdded));

  // ------------------------------------------------------------------ role reads
  const ROLE_USERS = { admin: 'admin', management: 'mgmt', 'eq-team': 'demoeq', 'fac-team': 'demofac' };
  for (const [role, user] of Object.entries(ROLE_USERS)) {
    for (const p of ['/session', '/approvals', '/approvals/pending-targets']) await rec(`role-${role}`, p, user);
    manifest.roles[role] = { profile: privacy.clean((await env.need(user, 'GET', '/session')).profile.displayName) };
  }
  const session = await env.need('admin', 'GET', '/session');
  manifest.businessDate = session.businessDate;
  manifest.recordedUtc = session.serverTimeUtc;

  // ------------------------------------------------------------------ shared EQ reads (core)
  log('core');
  const fleet = await rec('core', '/fleet?lifecycle=all');
  const equipment = fleet.groups.flatMap((g) => g.items.map((i) => ({ ...i, type: g.type.code }))).sort((a, b) => (a.code.toUpperCase() < b.code.toUpperCase() ? -1 : 1));
  await rec('core', '/equipment?lifecycle=all');
  await rec('core', '/spare-part-types');
  const tech = await rec('core', '/eq/technical-data');
  for (const m of tech.models) await rec('core', `/eq/technical-data?model=${m.id}`);
  await rec('core', '/status-board');
  bundle('core').put('/status-changes?$all=1', privacy.clean(await all('admin', '/status-changes?limit=200')));
  const jobs = await all('admin', '/jobs?includeCancelled=true&limit=200');
  bundle('core').put('/jobs?$all=1', privacy.clean(jobs));
  await pool(jobs.items, (j) => rec('core', `/jobs/${j.id}`));

  // ------------------------------------------------------------------ spare-part registers (EQ Jobs > Spare parts condition)
  log('spare-part registers');
  const registers = {};
  await pool(equipment, async (e) => { registers[e.id] = await rec('spares', `/spare-parts?equipmentId=${e.id}`); });

  // ------------------------------------------------------------------ per equipment (Fleet equipment page, history, selectable)
  let done = 0;
  // EQ_DEMO_ONLY=QC01,RTG01 limits the per-equipment walk (development runs only; a published snapshot records every equipment).
  const only = process.env.EQ_DEMO_ONLY ? new Set(process.env.EQ_DEMO_ONLY.split(',')) : null;
  manifest.partial = only ? [...only] : null;
  for (const e of equipment.filter((x) => !only || only.has(x.code))) {
    const name = `eq/${e.id}`;
    await rec(name, `/equipment/${e.id}`);
    const tree = await rec(name, `/equipment/${e.id}/hierarchy`);
    await rec(name, `/equipment/${e.id}/scene`);
    await rec(name, `/catalog/selectable?equipmentId=${e.id}`);
    await rec(name, `/equipment/${e.id}/documents`); // the EQ Jobs history drawing list: reduced to a placeholder by the privacy rules
    const mains = tree?.mains ?? [];
    const subs = mains.flatMap((m) => m.subs);
    const positions = subs.flatMap((s) => s.positions);
    const groups = [];
    const walk = (gs) => { for (const g of gs ?? []) { groups.push(g.id); walk(g.groups); } };
    walk(tree?.workbook);
    const scopes = [['equipment', null], ...mains.map((m) => ['main', m.instanceId]), ...subs.map((s) => ['sub', s.instanceId]), ...positions.map((p) => ['part', p.id]), ...groups.map((g) => ['group', g])];
    const tasks = [];
    for (const [scope, target] of scopes) for (const tab of ['spare-parts', 'special', 'technical']) tasks.push(`/equipment/${e.id}/current-state/${tab}?scope=${scope}${target ? `&targetId=${target}` : ''}`);
    tasks.push(`/equipment/${e.id}/history?limit=20&scope=equipment`, `/equipment/${e.id}/history?includeCancelled=true&limit=20&scope=equipment`);
    for (const [scope, target] of scopes.filter(([s]) => s === 'main' || s === 'sub' || s === 'part')) tasks.push(`/equipment/${e.id}/history?limit=20&scope=${scope}&targetId=${target}`);
    for (const row of registers[e.id]?.rows ?? []) tasks.push(`/equipment/${e.id}/positions/${row.position.id}/spare-part/history`);
    await pool(tasks, (p) => rec(name, p));
    flush(name);
    done++;
    log(`equipment ${e.code} (${done}/${equipment.length}): ${tasks.length + 4} reads`);
  }

  // ------------------------------------------------------------------ scene files (model bytes from the registered model folders)
  const shaOf = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  const modelFiles = [];
  const modelsRoot = path.join(root, 'artifacts', 'models');
  for (const family of fs.readdirSync(modelsRoot)) for (const version of fs.readdirSync(path.join(modelsRoot, family))) {
    for (const f of ['scene.glb', 'manifest.json']) { const file = path.join(modelsRoot, family, version, f); if (fs.existsSync(file)) modelFiles.push({ file, sha: shaOf(file) }); }
  }
  const versions = new Map();
  for (const e of equipment) {
    const raw = (await get('admin', `/equipment/${e.id}/scene`)).body;
    if (raw?.available) versions.set(raw.sceneModelVersionId, raw);
  }
  for (const [id, s] of versions) {
    const asset = modelFiles.find((m) => m.sha === s.assetSha256);
    const man = modelFiles.find((m) => m.sha === s.manifestSha256);
    assert(asset && man, `model files for scene version ${id} (${s.modelCode} v${s.version}) not found under artifacts/models`);
    fs.mkdirSync(path.join(outDir, 'scene', id), { recursive: true });
    fs.copyFileSync(asset.file, path.join(outDir, 'scene', id, 'asset.glb'));
    fs.copyFileSync(man.file, path.join(outDir, 'scene', id, 'manifest.json'));
    manifest.scene.push({ versionId: id, modelCode: s.modelCode, version: s.version, revision: s.revision, assetBytes: fs.statSync(asset.file).size, source: path.relative(root, path.dirname(asset.file)).replace(/\\/g, '/') });
  }

  // ------------------------------------------------------------------ FAC
  log('FAC');
  await rec('fac', '/fac/lists');
  await rec('fac', '/fac/dashboard'); // lanes, settings and data version for the in-browser dashboard
  const facAll = await all('admin', '/fac/jobs?state=all&limit=200');
  bundle('fac').put('/fac/jobs?$all=1', privacy.clean(facAll));
  const cycles = {};
  await pool(facAll.items, async (j) => {
    await rec('fac', `/fac/jobs/${j.id}`);
    cycles[j.id] = await all('admin', `/fac/jobs/${j.id}/cycles?limit=200`);
    bundle('fac').put(`/fac/jobs/${j.id}/cycles?$all=1`, privacy.clean(cycles[j.id]));
  });

  // ------------------------------------------------------------------ Admin read pages
  log('Admin');
  const types = await rec('admin', '/equipment-types');
  for (const t of types) await rec('admin', `/admin/equipment-types/${t.id}/component-groups`);
  const models = await rec('admin', '/equipment-models');
  for (const m of models) {
    for (const p of [`/equipment-models/${m.id}`, `/equipment-models/${m.id}/applicability`, `/equipment-models/${m.id}/parameters`, `/admin/equipment-models/${m.id}/position-templates`]) await rec('admin', p);
  }
  bundle('admin').put('/admin/equipment?$all=1', privacy.clean(await env.need('admin', 'GET', '/admin/equipment')));
  for (const lc of ['retired']) bundle('admin').put(`/admin/equipment?$all=1&lifecycle=${lc}`, privacy.clean(await env.need('admin', 'GET', `/admin/equipment?lifecycle=${lc}`)));
  await pool(equipment, async (e) => { for (const p of [`/admin/equipment/${e.id}`, `/admin/equipment/${e.id}/structure`, `/admin/equipment/${e.id}/scene-binding`]) await rec('admin', p); });
  for (const p of ['/admin/qc-parts/import-preview', '/admin/rtg-parts/import-preview', '/catalog/mechanisms?includeInactive=true', '/admin/catalog/import-report', '/admin/spare-part-types',
    '/admin/settings/eq', '/admin/access', '/admin/access/changes?limit=20', '/admin/access/hierarchy', '/admin/fac/frequencies', '/admin/fac/settings', '/admin/fac/import/batches', '/admin/scene-models', '/admin/user-profiles']) await rec('admin', p);
  bundle('admin').put('/admin/audit?$all=1', privacy.clean(await all('admin', '/admin/audit?limit=200')));

  // ------------------------------------------------------------------ parity samples (server answers for the in-browser filters)
  log('parity samples');
  const byCode = Object.fromEntries(equipment.map((e) => [e.code, e]));
  const qc01 = byCode.QC01; const rtg01 = byCode.RTG01;
  const tree01 = (await get('admin', `/equipment/${qc01.id}/hierarchy`)).body;
  const treeR = (await get('admin', `/equipment/${rtg01.id}/hierarchy`)).body;
  const day = (offset) => { const d = new Date(Date.parse(`${manifest.businessDate}T00:00:00Z`) + offset * 86400000); return d.toISOString().slice(0, 10); };
  for (const q of [{}, { type: 'QC' }, { status: 'isolated' }, { q: 'rtg1' }, { flag: 'overdue' }, { lifecycle: 'all', type: 'ES' }, { type: 'RTG', status: 'readyForOps', q: '0' }]) await sample('/fleet', q);
  for (const q of [{}, { equipmentId: qc01.id }, { type: 'RTG', q: 'tyre' }, { equipmentId: qc01.id, due: '3m' }, { due: '6m', dueOverdue: '1' }, { due: 'range', dueFrom: day(30), dueTo: day(200) },
    { type: 'QC', visibility: 'hidden' }, { type: 'QC', visibility: 'shown', q: 'motor' }, { equipmentId: qc01.id, groupId: tree01.workbook?.[0]?.id }, { equipmentId: qc01.id, groupId: tree01.workbook?.[1]?.groups?.[0]?.id },
    { equipmentId: qc01.id, mainId: tree01.mains[1]?.instanceId }, { equipmentId: rtg01.id, subId: treeR.mains[0]?.subs[0]?.instanceId }, { equipmentId: rtg01.id, positionId: treeR.mains[0]?.subs[0]?.positions[0]?.id },
    { q: 'Stromag' }, { q: 'hoist', due: '12m' }, { type: 'ES' }]) await sample('/spare-parts', q);
  for (const q of [{ includeCancelled: 'true', limit: '200' }, { equipmentId: qc01.id, includeCancelled: 'true', limit: '200' }, { type: 'RTG', includeCancelled: 'true', limit: '200' }, { kind: 'repair', includeCancelled: 'true', limit: '200' },
    { mainCode: '01', includeCancelled: 'true', limit: '200' }, { q: 'trolley', includeCancelled: 'true', limit: '200' }, { limit: '5' }, { equipmentId: rtg01.id, limit: '200' }]) await sample('/jobs', q);
  for (const q of [{}, { type: 'QC' }, { q: 'rtg0' }]) await sample('/status-board', q);
  for (const q of [{ limit: '200' }, { type: 'RTG', limit: '200' }, { equipmentId: qc01.id, limit: '200' }, { from: day(-10), to: day(0), limit: '200' }, { limit: '10' }]) await sample('/status-changes', q);
  for (const q of [{}, { type: 'QC' }, { lifecycle: 'all' }, { q: 'rtg2' }]) await sample('/equipment', q);
  const lists = (await get('admin', '/fac/lists')).body;
  const picToken = lists.picNames?.[0]?.token; const picUser = lists.picUsers?.[0]?.profileId;
  for (const q of [{ view: 'mywork', limit: '200' }, { view: 'all', limit: '200' }, { view: 'all', status: 'pending', limit: '200' }, { view: 'all', discipline: 'civil', limit: '200' }, { view: 'all', due: '1m', limit: '200' },
    { view: 'all', due: '3m', dueOverdue: '1', limit: '200' }, { view: 'all', q: 'panel', limit: '200' }, { view: 'all', pic: picToken, limit: '200' }, { view: 'all', pic: 'none', limit: '200' }, { view: 'all', sort: 'due', limit: '200' },
    { view: 'all', sort: 'name', limit: '200' }, { view: 'all', sort: 'number', limit: '200' }, { view: 'all', state: 'all', limit: '200' }, { view: 'all', state: 'deactivated', limit: '200' }, { view: 'all', flag: 'overdue', limit: '200' },
    { view: 'all', limit: '20' }, { view: 'all', mode: 'none', type: 'service', limit: '200' }, { view: 'all', frequency: 'daily', limit: '200' }, { view: 'all', kind: 'oneTime', limit: '200' }, { view: 'all', display: 'hidden', limit: '200' },
    { view: 'mywork', pic: picUser, limit: '200' }]) await sample('/fac/jobs', q);
  for (const q of [{}, { discipline: 'mechanical' }, { focus: 'overdue' }, { focus: 'completed' }, { q: 'fire' }, { type: 'inspection', mode: 'inHouse' }, { pic: picToken }, { mode: 'none' }]) await sample('/fac/dashboard', q);
  for (const q of [{}, { type: 'RTG' }, { q: 'qc1' }, { lifecycle: 'retired' }]) await sample('/admin/equipment', q);
  for (const q of [{ limit: '100' }, { limit: '100', action: 'import' }, { limit: '100', action: 'fac.' }]) await sample('/admin/audit', q);
  for (const q of [{ limit: '20', scope: 'equipment' }]) await sample(`/equipment/${qc01.id}/history`, q);

  // ------------------------------------------------------------------ write, privacy check, manifest
  log('writing');
  for (const name of Object.keys(bundles)) flush(name);
  const parityText = JSON.stringify({ businessDate: manifest.businessDate, samples: parity });
  problems.push(...privacy.check(parityText).map((p) => `parity: ${p}`));
  fs.mkdirSync(path.dirname(parityFile), { recursive: true });
  fs.writeFileSync(parityFile, gzip(parityText));
  manifest.privacy = { checked: manifest.files.length + 1, problems, ...privacy.stats, sourcePeople: privacy.people.length, roleNamesKept: privacy.roleOnly.map((r) => r.role) };
  manifest.mainCommit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  // Uncommitted changes under src/ and tools/ at recording time (0 = the snapshot and site match mainCommit exactly).
  manifest.uncommittedSourceFiles = spawnSync('git', ['status', '--porcelain', '--', 'src', 'tools'], { cwd: root, encoding: 'utf8' }).stdout.split(/\r?\n/).filter(Boolean).length;
  manifest.counts = {
    equipment: equipment.length, qc: equipment.filter((e) => e.type === 'QC').length, rtg: equipment.filter((e) => e.type === 'RTG').length, es: equipment.filter((e) => e.type === 'ES').length,
    spareParts: Object.values(registers).reduce((n, r) => n + (r?.rows?.length ?? 0), 0), eqJobs: jobs.items.length, facJobs: facAll.items.length,
    responses: manifest.files.reduce((n, f) => n + f.responses, 0), apiReads: stats.requests, nonOkReads: stats.errors, slowestReadMs: stats.slowest, paritySamples: parity.length,
    snapshotGzipBytes: total, sceneBytes: manifest.scene.reduce((n, s) => n + s.assetBytes, 0),
  };
  manifest.durationSeconds = Math.round((Date.now() - started) / 1000);
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  if (problems.length) throw new Error(`Privacy check failed:\n${problems.join('\n')}`);
  log('privacy check passed', JSON.stringify(manifest.privacy));
  log('done', JSON.stringify(manifest.counts));
} finally {
  const cleanup = await env.stop();
  console.log('cleanup', JSON.stringify(cleanup));
}
