// U1-T01 REMOVE / TD07: static removal proof and reconciliation of the cleaned runtime with the
// initial baseline 8303f8b plus the accepted EQ/FAC U1 change register. Read-only (git + file reads).
// Usage: node tools/u1/check_u1_t01_remove_td07.mjs [output JSON]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '../..');
const out = process.argv[2] || 'docs/evidence/U1/temp-management-walkthrough/td07-reconciliation.json';
const BASE = '8303f8b8a55f41983bdcc77363ddbf13d2892383';
const ev = 'docs/evidence/U1/temp-management-walkthrough';
const git = (...a) => execFileSync('git', a, { cwd: repo, encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const sha256 = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(repo, f))).digest('hex');
const results = [];
const check = (id, name, pass, detail) => { results.push({ id, name, pass: !!pass, ...(detail === undefined ? {} : { detail }) }); console.log((pass ? 'PASS ' : 'FAIL ') + id + ' ' + name); };

const baseline = JSON.parse(fs.readFileSync(path.join(repo, ev, 'BASELINE.json'), 'utf8'));
const head = git('rev-parse', 'HEAD');

// 1. Manifest-listed temporary files and hunks
const serve = baseline.runtimeFiles.find((f) => f.action === 'modify');
const temps = baseline.runtimeFiles.filter((f) => f.temporary).map((f) => f.path);
const tools = baseline.supportingTemporaryFiles.map((f) => f.path);
check('TD07-01', 'every manifest-listed wrapper addition is absent from disk', temps.every((p) => !fs.existsSync(path.join(repo, p))), temps);
check('TD07-02', 'temp-management directory is absent', !fs.existsSync(path.join(repo, 'artifacts/prototypes/p02-ui/temp-management')));
check('TD07-03', 'temporary BUILD helper tool is removed', tools.every((p) => !fs.existsSync(path.join(repo, p))), tools);
const serveBlob = git('hash-object', serve.path), serveSha = sha256(serve.path);
check('TD07-04', 'serve.mjs equals the initial baseline (both temporary hunks undone)', serveBlob === serve.baselineGitBlob && serveSha === serve.baselineSha256, { gitBlob: serveBlob, sha256: serveSha, baselineGitBlob: serve.baselineGitBlob, baselineSha256: serve.baselineSha256 });
check('TD07-05', 'serve.mjs maps / to /index.html and has no JPEG MIME added for the wrapper', (() => { const s = fs.readFileSync(path.join(repo, serve.path), 'utf8'); return s.includes("if (rel === '/') rel = '/index.html';") && !s.includes('temp-management') && !s.includes("'.jpg'"); })());

// 2. No wrapper-owned file copies or references anywhere in runtime/launch paths
const wrapperHashes = new Map(baseline.runtimeFiles.filter((f) => f.temporary).map((f) => [f.postBuildSha256, f.path]));
const runtimeRoots = ['artifacts/prototypes/p02-ui', 'artifacts/prototypes/p03-qc-model', 'artifacts/models'];
const walk = (d) => fs.readdirSync(path.join(repo, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(d + '/' + e.name) : [d + '/' + e.name]);
const runtimeFiles = runtimeRoots.flatMap(walk);
const inBase = (f) => { try { git('cat-file', '-e', BASE + ':' + f); return true; } catch { return false; } };
const same = runtimeFiles.filter((f) => wrapperHashes.has(sha256(f))).map((f) => ({ file: f, sameBytesAs: wrapperHashes.get(sha256(f)), inInitialBaseline: inBase(f), baselineBlobUnchanged: inBase(f) && git('rev-parse', BASE + ':' + f) === git('hash-object', f) }));
const copies = same.filter((c) => !c.baselineBlobUnchanged);
check('TD07-06', 'no wrapper-owned file/asset copy remains under the runtime roots (pre-existing shared app assets that the wrapper had copied are retained unchanged)', copies.length === 0, { scannedFiles: runtimeFiles.length, retainedSharedAssets: same.filter((c) => c.baselineBlobUnchanged), copies });
const tokens = ['temp-management', 'walkthrough.js', 'walkthrough.css', 'portal-source', 'cict-umms-background', 'U1-T01', 'data-enter-eq', 'data-placeholder', 'login-submit', 'app-tile', 'tile-grid', 'placeholder-status', "'.jpg': 'image/jpeg'"];
const launchPaths = ['tools/start-demo.ps1', 'start-demo.cmd', '.claude/launch.json', '.github/workflows/deploy-demo.yml', 'artifacts/prototypes/p03-qc-model/serve.mjs'];
const scan = [...runtimeFiles.filter((f) => !/\.(glb|png|jpe?g|webp|bin)$/i.test(f) && !/\/vendor\//.test(f) && !/README\.md$/.test(f)), ...launchPaths];
const hits = [];
// Lines that only record this removal (comments saying the temporary entry was removed) are not hooks.
for (const f of scan) { const s = fs.readFileSync(path.join(repo, f), 'utf8').split(/\r?\n/).filter((l) => !/U1-T01 REMOVE|temporary U1-T01 Portal|was removed/.test(l)).join('\n'); for (const t of tokens) if (s.includes(t)) hits.push({ file: f, token: t }); }
check('TD07-07', 'no temporary route, import, hook, control or flag token in runtime code or launch/server/workflow paths', hits.length === 0, { scannedFiles: scan.length, tokens, hits });
const ps = fs.readFileSync(path.join(repo, 'tools/start-demo.ps1'), 'utf8');
check('TD07-08', 'start-demo helper no longer describes a Portal login/launcher step', !/Portal login|launcher ->/i.test(ps.replace(/temporary U1-T01 Portal\s+login\/launcher was removed/, '')));
const wf = fs.readFileSync(path.join(repo, '.github/workflows/deploy-demo.yml'), 'utf8');
check('TD07-09', 'Pages packaging no longer reproduces the Portal entry (site root = app index.html)', !wf.includes('temp-management') && !wf.includes('app.html') && wf.includes("shutil.copyfile(app / 'index.html', out / 'index.html')"));
const launch = JSON.parse(fs.readFileSync(path.join(repo, '.claude/launch.json'), 'utf8'));
const baseLaunch = JSON.parse(git('show', BASE + ':.claude/launch.json'));
const p02 = (c) => JSON.stringify((c.configurations || []).find((x) => x.name === 'p02-ui'));
check('TD07-10', '.claude/launch.json p02-ui entry identical to the initial baseline (no launch hook)', p02(launch) === p02(baseLaunch), { current: p02(launch) });

// 3. Storage keys / flags
const storageRe = /(localStorage|sessionStorage)\.(setItem|getItem|removeItem)\(([^)]{0,80})/g;
const keysAt = (rev) => {
  const files = git('ls-tree', '-r', '--name-only', rev, '--', 'artifacts/prototypes/p02-ui', 'artifacts/prototypes/p03-qc-model').split('\n').filter((f) => /\.(m?js|html)$/.test(f) && !/vendor\//.test(f));
  const set = new Set();
  for (const f of files) { const s = rev === 'WORKTREE' ? (fs.existsSync(path.join(repo, f)) ? fs.readFileSync(path.join(repo, f), 'utf8') : '') : git('show', rev + ':' + f); for (const m of s.matchAll(storageRe)) set.add(f.split('/').pop() + ': ' + m[3].split(',')[0].trim()); }
  return [...set].sort();
};
const baseKeys = keysAt(BASE), nowKeys = keysAt('HEAD');
const added = nowKeys.filter((k) => !baseKeys.includes(k));
check('TD07-11', 'storage-key accessors added since the baseline belong only to accepted app changes (C63 manual-status store; C79 jobs-default wrapper of the existing last-route keys)', added.every((k) => k.startsWith('manual-status.js') || /jobsDefault|lastKey/.test(k)), { baseline: baseKeys, current: nowKeys, added });
check('TD07-12', 'BUILD manifest declared no storage keys, cookies or bypass flags; none were introduced by wrapper files (all deleted)', baseline.state.storageKeys.length === 0 && baseline.state.cookies.length === 0 && baseline.state.bypassFlags.length === 0);

// 4. Reconciliation: every remaining runtime difference from the baseline, by file and commit
const REGISTER = {
  'f7493e3': { ids: ['U1-T01 BUILD (temporary)'], record: 'D-205; BASELINE.json', temporary: true },
  '89a08b6': { ids: ['U1-C60', 'U1-C61'], record: 'D-206, D-207; evidence cmms-name-c60, equipment-codes-c61; HANDOVER C59 checkpoint names C60/C61 before 8682da0' },
  '3aa11f3': { ids: ['U1-C59'], record: 'D-208; evidence fleet-summary-c59' },
  '4092076': { ids: ['U1-C59'], record: 'D-209; evidence fleet-equipment-icons-c59' },
  'e62ce78': { ids: ['U1-C62'], record: 'D-210; evidence compact-demo-banner-c62' },
  'e3f8445': { ids: ['U1-C63'], record: 'D-211 and the 2026-10-28 confirmation/repair entries; evidence asset-management-c63' },
  '9038b68': { ids: ['U1-C64'], record: 'D-212; evidence fleet-isolated-c64 (commit message is generic; content is the C64 pulse)' },
  '83548c5': { ids: ['U1-T01 wrapper (launcher card order)'], record: 'temporary wrapper only', temporary: true },
  '9e455f4': { ids: [], record: 'UNREGISTERED: commit "Show spare-part overdue count on EQ fleet cards" (28 Oct); no U1-C ID or DECISIONS entry', unregistered: true },
  '7fdf70d': { ids: [], record: 'UNREGISTERED: commit "Add fleet spare-parts overdue KPI and rename RTG group" (28 Oct); fifth Fleet KPI conflicts with the documented four-KPI rule; no U1-C ID or DECISIONS entry', unregistered: true },
  '4218b3d': { ids: [], record: 'UNREGISTERED: commit "Remove Completed KPI card from FAC dashboard" (28 Oct); no U1-C ID or DECISIONS entry', unregistered: true },
  '0c47727': { ids: ['U1-C65', 'U1-C66', 'U1-C67'], record: 'D-213..D-216; evidence qc-technical-c65, label-modes-c66, rope-paths-c66, access-c67' },
  'b328635': { ids: ['U1-C68'], record: 'D-217 (added in this commit); evidence parameter-model-c68 (commit message "5112026")' },
  '1e449f2': { ids: ['U1-C69'], record: 'D-218; evidence spare-history-c69' },
  '5b891c1': { ids: ['U1-C69'], record: 'D-219; evidence spare-history-c69' },
  '8c792d1': { ids: ['U1-C70'], record: 'D-220; evidence qc-workbook-c70' },
  'cb0fc59': { ids: [], record: 'UNREGISTERED: commit "Simplify QC equipment view and spare part history" (11 Nov; QC 3D only, Mechanisms collapsed, Excel tick default, Specs/History cards); documented in p02-ui README and tools/p02b/REGRESSION_README only, no U1-C ID or DECISIONS entry', unregistered: true },
  '7608d7a': { ids: ['U1-C71', 'U1-C72', 'U1-C73', 'U1-C74', 'U1-C75'], record: 'D-221..D-225 (added in this commit, message "claude edits"); evidence backreach-c71, floating-parts-c72, busbar-c73, cabin-c74, cabin-c75' },
  '18573dc': { ids: ['U1-C76', 'U1-C77'], record: 'D-226, D-227; evidence qc-reference-review' },
  'c459c63': { ids: ['U1-C78', 'U1-C79'], record: 'C79: D-229, UX_SPEC 16.1. C78: commit message and tools/p02b/check_u1_c78.mjs only; DECISIONS has no C78 / D-228 entry (record gap)', recordGap: 'U1-C78' },
  '65a7e09': { ids: ['U1-C80'], record: 'D-230; evidence qc-list-c80' },
  '211712b': { ids: ['U1-C81'], record: 'D-231; evidence qc-list-c81' },
  '16cd8d2': { ids: ['U1-C82'], record: 'D-232; evidence qc-list-c82' },
  'e2b07f0': { ids: ['U1-C83', 'U1-C84', 'U1-C85'], record: 'D-233..D-235; evidence catenary-c83, fullscreen-c84, qc-placement-c85' },
};
const diff = git('diff', '--name-status', '-M', BASE, '--', ...runtimeRoots).split('\n').filter(Boolean)
  .map((l) => { const p = l.split('\t'); return { status: p[0], path: p[p.length - 1], from: p.length > 2 ? p[1] : undefined }; })
  .filter((d) => !/README\.md$|provenance\.md$/.test(d.path));
const files = diff.map((d) => {
  const commits = git('log', '--format=%h', BASE + '..HEAD', '--', d.path, ...(d.from ? [d.from] : [])).split('\n').filter(Boolean);
  const unknown = commits.filter((c) => !REGISTER[c]);
  const acc = commits.filter((c) => REGISTER[c] && !REGISTER[c].temporary);
  const ids = [...new Set(acc.flatMap((c) => REGISTER[c].ids))];
  const unregistered = acc.filter((c) => REGISTER[c].unregistered);
  const wt = git('status', '--porcelain', '--', d.path);
  return { ...d, worktree: wt || 'clean vs HEAD', commits, changeIds: ids, unregisteredCommits: unregistered, unknownCommits: unknown, onlyTemporary: commits.length > 0 && commits.every((c) => REGISTER[c]?.temporary) };
});
const unknownAll = [...new Set(files.flatMap((f) => f.unknownCommits))];
check('TD07-13', 'every commit behind a remaining runtime difference is in the reconciliation register', unknownAll.length === 0, { unknownAll });
check('TD07-14', 'no remaining runtime difference is owned only by the temporary wrapper', files.every((f) => !f.onlyTemporary), files.filter((f) => f.onlyTemporary).map((f) => f.path));
const unreg = files.filter((f) => f.unregisteredCommits.length);
check('TD07-15', 'every remaining runtime difference traces to a recorded accepted U1-C change (D-206..D-235)', unreg.length === 0, unreg.map((f) => ({ path: f.path, commits: f.unregisteredCommits })));
const noIds = files.filter((f) => f.changeIds.length === 0);
check('TD07-16', 'every remaining runtime difference carries at least one U1-C change ID', noIds.length === 0, noIds.map((f) => f.path));

// 5. Accepted refinements in the mixed / shared files survive (markers from each accepted change)
const has = (f, s) => fs.readFileSync(path.join(repo, f), 'utf8').includes(s);
const P = 'artifacts/prototypes/p02-ui/';
const markers = [
  ['U1-C59', P + 'js/views-fleet.js', 'k-types'],
  ['U1-C61', P + 'js/fixtures.js', 'QC01'],
  ['U1-C63', P + 'js/manual-status.js', 'cict.eq.asset-management.manual-status.v1'],
  ['U1-C63', P + 'index.html', 'EQ &amp; FAC Asset Management'],
  ['U1-C64', P + 'css/eq-fleet.css', 'fleet-isolated-pulse'],
  ['U1-C69', P + 'js/panel-tabs.js', 'History'],
  ['U1-C70/C80', P + 'js/qc-tree.js', 'nodeKey'],
  ['U1-C79', P + 'css/jobs.css', 'eqjobs-page'],
  ['U1-C80..C83', P + 'js/qc-hierarchy.js', 'modelManifest'],
  ['U1-C84', P + 'css/qc-viewer.css', 'body.qc-full'],
];
const indexHtml = fs.readFileSync(path.join(repo, P + 'index.html'), 'utf8');
const c60c63 = { id: 'U1-C60 rename then U1-C63 CMMS removal', file: P + 'index.html', marker: 'no js/zmms.js or js/cmms.js file or script tag', present: !fs.existsSync(path.join(repo, P + 'js/zmms.js')) && !fs.existsSync(path.join(repo, P + 'js/cmms.js')) && !/zmms\.js|cmms\.js/.test(indexHtml) };
const markerRes = [c60c63, ...markers.map(([id, f, s]) => ({ id, file: f, marker: s, present: fs.existsSync(path.join(repo, f)) && has(f, s) }))];
check('TD07-17', 'accepted-change markers survive in their (mixed) files', markerRes.every((m) => m.present), markerRes);
const manifest = JSON.parse(fs.readFileSync(path.join(repo, 'artifacts/models/cict-j526a-sts-scene/1/manifest.json'), 'utf8'));
check('TD07-18', 'served QC model is the C85 revision 20 (not rolled back)', manifest.revision === 20, { revision: manifest.revision, revisionNote: manifest.revisionNote });

const report = {
  phase: 'U1-T01 REMOVE', case: 'TD07', dateUtc: new Date().toISOString(), method: 'Static git/file comparison (node tools/u1/check_u1_t01_remove_td07.mjs)',
  initialBaseline: BASE, head, cleanedTree: 'working tree on top of ' + head,
  worktreeStatus: git('status', '--porcelain'),
  results, passed: results.filter((r) => r.pass).length, total: results.length,
  register: REGISTER, runtimeDifferences: files,
};
fs.mkdirSync(path.dirname(path.join(repo, out)), { recursive: true });
fs.writeFileSync(path.join(repo, out), JSON.stringify(report, null, 2));
console.log(`${report.passed}/${report.total} -> ${out}`);
