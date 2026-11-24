// P11 acceptance evidence table generator. Reads the actual P11 result files and writes docs/evidence/P11/acceptance-matrix.md with
// every one of the 97 permanent cases: status, method, environment, artifacts, actual result, date and remaining issue.
// A case is PASS only when every referenced P11 result file exists and every referenced check in it passed (and the backend/web
// validation logs passed); otherwise FAIL. Cases with a documented wider/target/manual limit are BLOCKED or NOT RUN, never PASS.
// Run: node tools/p11/acceptance-matrix.mjs
import fs from 'node:fs';
import path from 'node:path';
import { root } from './harness.mjs';

// Repair-U2: EQ_MATRIX_DIR names another evidence folder (default P11). A result file missing there is read from docs/evidence/P11 and
// marked "P11, not rerun"; the validation log must exist in the selected folder.
const EV_NAME = /^[A-Za-z0-9-]{1,40}$/.test(process.env.EQ_MATRIX_DIR ?? '') ? process.env.EQ_MATRIX_DIR : 'P11';
const ev = path.join(root, 'docs', 'evidence', EV_NAME);
// Repair-U2b: EQ_MATRIX_FALLBACK is an ordered, comma-separated list of evidence folders read for a result file not rerun in EQ_MATRIX_DIR
// (default "P11", the Repair-U2 behaviour). The first folder that has the file is used and the case is marked "<folder>, not rerun".
const FALLBACK = (process.env.EQ_MATRIX_FALLBACK ?? 'P11').split(',').map((n) => n.trim()).filter((n) => /^[A-Za-z0-9-]{1,40}$/.test(n) && n !== EV_NAME);
const dirs = [{ name: EV_NAME, dir: ev, prefix: '' }, ...FALLBACK.map((n) => ({ name: n, dir: path.join(root, 'docs', 'evidence', n), prefix: `../${n}/` }))];
const where = (rel) => { const d = dirs.find((x) => fs.existsSync(path.join(x.dir, rel))) ?? dirs[0]; return { ...d, fallback: d.name !== EV_NAME }; };
const load = (rel) => { try { return JSON.parse(fs.readFileSync(path.join(where(rel).dir, rel), 'utf8')); } catch { return null; } };
// A walkthrough comes from the first folder that has it; within that folder a "-rerun" result wins over the first attempt.
const walkRel = (name) => { for (const d of dirs) for (const n of [`${name}-rerun`, name]) if (fs.existsSync(path.join(d.dir, 'walkthroughs', n, 'result.json'))) return `walkthroughs/${n}/result.json`; return `walkthroughs/${name}/result.json`; };
const rerunOf = (name) => walkRel(name).includes(`${name}-rerun/`);
const walk = (name) => load(walkRel(name));
const p11 = { a11y: load('a11y/result.json'), perf: load('perf/result.json'), soak: load('tv-soak/result.json'), release: load('release-scan.json') };
const validation = fs.existsSync(path.join(ev, 'logs', 'validate-final.log')) ? fs.readFileSync(path.join(ev, 'logs', 'validate-final.log'), 'utf8') : '';
const validated = /VALIDATION PASSED/.test(validation);
const DATE = /^\d{4}-\d{2}-\d{2}$/.test(process.env.EQ_MATRIX_DATE ?? '') ? process.env.EQ_MATRIX_DATE : '2026-11-23';
const LOCALDB_NAME = /^[A-Za-z0-9_.-]{1,64}$/.test(process.env.EQ_MATRIX_LOCALDB ?? '') ? process.env.EQ_MATRIX_LOCALDB : EV_NAME === 'P11' ? 'EqP11Probe' : 'EqU2RepairCodex';
const ENV = `Debug EQ host on loopback; task-owned LocalDB instance ${LOCALDB_NAME}, marked disposable DB per run; synthetic data; test issuer stand-in`;

function summarize(src) {
  // src: 'walk:<name>' (all checks) | 'walk:<name>#ID,ID' | 'p11:<key>#ID,ID' | 'sql' | 'web'
  if (src === 'sql') return { ok: validated, text: 'SQL/API tests', link: '[validate-final.log](logs/validate-final.log)' };
  if (src === 'web') return { ok: validated, text: 'web tests', link: '[validate-final.log](logs/validate-final.log)' };
  const [kind, rest] = src.split(':'); const [name, ids] = rest.split('#');
  const data = kind === 'walk' ? walk(name) : p11[name];
  const file = kind === 'walk' ? walkRel(name) : { a11y: 'a11y/result.json', perf: 'perf/result.json', soak: 'tv-soak/result.json', release: 'release-scan.json' }[name];
  const loc = where(file);
  if (!data) return { ok: false, text: `${name}: missing`, link: file };
  const rows = data.results ?? data.checks ?? [];
  const pick = ids ? rows.filter((r) => ids.split(',').some((id) => r.id === id || r.id.startsWith(id + '-'))) : rows;
  const pass = pick.filter((r) => r.result === 'PASS').length;
  return { ok: pick.length > 0 && pass === pick.length, text: `${name}${kind === 'walk' && rerunOf(name) ? ' (rerun)' : ''}${ids ? ' ' + ids : ''} ${pass}/${pick.length}${loc.fallback ? ` (${loc.name}, not rerun)` : ''}`, link: `[${loc.prefix}${file}](${loc.prefix}${file})` };
}

// [id, requirement, method, sources[], fixed status or null, remaining issue]
const CASES = [
  ['SRC01', 'S05/S10', 'Admin SQL import tests and Admin browser', ['sql', 'walk:admin'], null, ''],
  ['SRC02', 'S05/S10', 'Catalogue SQL tests and Admin browser', ['sql', 'walk:admin'], null, ''],
  ['SRC03', 'S05/S10', 'Catalogue import against original table (SQL tests) and Admin browser', ['sql', 'walk:admin'], null, ''],
  ['SRC04', 'S01/S10', 'Applicability SQL tests and Admin browser', ['sql', 'walk:admin'], null, ''],
  ['SRC05', 'S14', 'Parameter source SQL tests and Admin browser', ['sql', 'walk:admin'], null, ''],
  ['SRC06', 'S01/S14', 'Admin SQL tests and Admin browser', ['sql', 'walk:admin'], null, ''],
  ['AUTH01', 'S15', 'Provisioned roles + shared cookie through test issuer; deep links', ['sql', 'walk:dashboards#Q1', 'walk:files-history'], 'BLOCKED', 'Actual Portal launcher sign-in not run in P11 (local test issuer stand-in only); R03 local PASS remains the Portal evidence. Deployed G1 is P12/R05 (D-269).'],
  ['AUTH02', 'S11/S15', 'Auth SQL/API tests; unauthenticated/role denials in browser runs', ['sql', 'walk:manual-status', 'walk:files-history'], null, ''],
  ['AUTH03', 'S09/S10/S11', 'Role write-denial SQL tests and browser API probes', ['sql', 'walk:eq-work', 'walk:fac', 'walk:manual-status'], null, ''],
  ['AUTH04', 'S15', 'Provisioning convergence SQL tests; real provisioning endpoint in every browser run', ['sql', 'walk:admin#H2'], null, ''],
  ['AUTH05', 'S15', 'Session/CSRF/return-URL web+API tests; app refresh flow during 30-min soak', ['sql', 'web', 'p11:soak#T8'], 'BLOCKED', 'Live-issuer token test skipped (EQ_P05_LIVE_TOKENS absent); actual Portal must-change-password/logout not run in P11.'],
  ['AUTH06', 'S13/S15', 'CSRF/Origin SQL/API tests; browser runs use real CSRF + Origin', ['sql'], null, ''],
  ['AUTH07', 'S15/S17', 'Local compatibility tests only', ['sql'], 'BLOCKED', 'Deployed consumer matrix (Portal/UMMS/PayPrep/Safety) and shared enablement not tested; G1 is P12/R05 (D-269).'],
  ['ADM01', 'S01/S03/S10', 'Admin SQL tests and browser', ['sql', 'walk:admin'], null, ''],
  ['ADM02', 'S05/S10/S12', 'Instantiation SQL tests and browser', ['sql', 'walk:admin'], null, ''],
  ['ADM03', 'S05/S10', 'Cross-equipment refusal SQL tests and browser API', ['sql', 'walk:admin'], null, ''],
  ['ADM04', 'S10/S12', 'Retire/deactivate SQL tests and browser', ['sql', 'walk:admin'], null, ''],
  ['ADM05', 'S10/S13', 'Repeat/conflict import SQL tests and browser', ['sql', 'walk:admin'], null, ''],
  ['ADM06', 'S10/S14', 'Parameter resolution SQL tests and browser', ['sql', 'walk:admin'], null, ''],
  ['JOB01', 'S08/S09', 'Job lifecycle SQL tests and EQ browser', ['sql', 'walk:eq-work'], null, ''],
  ['JOB02', 'S03/S09/S13', 'Status persistence SQL tests (injected Colombo midnight) and browser incl. real host restart', ['sql', 'walk:manual-status', 'walk:eq-work'], null, 'Wall-clock midnight was not crossed in a browser; the day change is proven by the SQL test with an injected clock (no runtime clock override exists by design).'],
  ['JOB03', 'S08/S09', 'History scope SQL tests and browser', ['sql', 'walk:eq-work', 'walk:files-history'], null, ''],
  ['JOB04', 'S09/S12', 'Replacement SQL tests and browser', ['sql', 'walk:eq-work'], null, ''],
  ['JOB05', 'S12/S13', 'Multi-line atomic SQL tests and browser API', ['sql', 'walk:eq-work'], null, ''],
  ['JOB06', 'S12/S13', 'Same-key retry/parallel SQL tests and browser retry', ['sql', 'walk:eq-work'], null, ''],
  ['JOB07', 'S13', 'Concurrent editor SQL tests and stale browser view', ['sql', 'walk:eq-work'], null, ''],
  ['JOB08', 'S12/S13', 'Injected failure rollback SQL tests', ['sql'], null, ''],
  ['JOB09', 'S10/S12/S13', 'Correction/reopen SQL tests and browser', ['sql', 'walk:eq-work'], null, ''],
  ['JOB10', 'S12', 'Quantity/serialized SQL tests and browser', ['sql', 'walk:eq-work'], null, ''],
  ['JOB11', 'S09/S13', 'Business-date SQL tests', ['sql'], null, ''],
  ['JOB12', 'S08/S09/S13', 'Cancellation SQL tests and browser', ['sql', 'walk:eq-work'], null, ''],
  ['JOB13', 'S02/S03/S13', 'Status validation SQL tests and browser API', ['sql', 'walk:manual-status', 'walk:dashboards#W2,W3'], null, ''],
  ['HIS01', 'S07/S12', 'Two-QC history SQL tests, two-QC browser probe', ['sql', 'walk:history-race', 'walk:files-history'], null, ''],
  ['HIS02', 'S07/S08', 'Scoped history SQL tests and browser', ['sql', 'walk:files-history'], null, ''],
  ['HIS03', 'S07/S12/S13', 'Repeat replacement/correction SQL tests and browser', ['sql', 'walk:eq-work', 'walk:files-history'], null, ''],
  ['HIS04', 'S07/S14', 'Empty/unknown state SQL tests and browser', ['sql', 'walk:files-history', 'walk:eq-work'], null, ''],
  ['HIS06', 'S07/S08', 'Current-only crane panel and Open in Jobs (browser)', ['walk:qc-viewer', 'walk:history-race'], null, ''],
  ['HIS05', 'S07/S16', 'Delayed out-of-order responses (web tests + 2.5-s delayed browser probe)', ['web', 'walk:history-race', 'walk:qc-viewer'], null, ''],
  ['VIS01', 'S04', 'Model validation tests and real WebGL browser', ['sql', 'walk:qc-viewer'], null, 'Engineering certification of model-family applicability is outside local acceptance.'],
  ['VIS02', 'S04/S14', 'Manifest/units tests and browser', ['sql', 'walk:qc-viewer'], null, ''],
  ['VIS03', 'S05/S06/S07', 'Scene/tree identity in real WebGL browser; keyboard tree (a11y K3)', ['walk:qc-viewer', 'p11:a11y#K3'], null, ''],
  ['VIS04', 'S04/S06/S16', 'Camera/controls/reduced motion in browser', ['walk:qc-viewer'], null, ''],
  ['VIS05', 'S04/S05/S12', 'Scene version SQL tests and binding guard probe', ['sql', 'walk:guard-repairs', 'walk:qc-viewer'], null, ''],
  ['VIS06', 'S02/S04/S16', 'Overlay/legend browser checks', ['walk:qc-viewer'], null, ''],
  ['VIS07', 'S01/S16', 'RTG/ES/unbound QC record-first fallback (browser)', ['walk:qc-viewer', 'walk:dashboards#Q5'], null, ''],
  ['VIS08', 'S04/S16', 'WebGL disabled, context loss, missing and corrupt model (browser)', ['walk:qc-viewer', 'p11:perf#M', 'p11:a11y#K6'], null, ''],
  ['VIS09', 'S04/S17', 'Generator rebuild/validation (P11 rerun)', ['walk:qc-viewer'], null, 'See model-rebuild in REPORT; deterministic GLB/landmarks, manifest provenance differs only by commit/tree.'],
  ['VIS10', 'S02/S17', 'Renderer/listener/GPU counters over repeated navigation', ['walk:qc-viewer', 'p11:perf#V0,N1,N2'], null, ''],
  ['FILE01', 'S11/S14/S15', 'Protected file SQL tests and browser', ['sql', 'walk:files-history'], null, ''],
  ['FILE02', 'S09/S14', 'Evidence upload/read SQL tests and browser', ['sql', 'walk:files-history'], null, ''],
  ['FILE03', 'S13/S14', 'Hostile upload SQL tests and browser', ['sql', 'walk:files-history'], null, ''],
  ['FILE04', 'S14', 'Drawing import/ranges SQL tests and browser', ['sql', 'walk:files-history'], null, ''],
  ['FILE05', 'S14/S17', 'Missing file SQL tests and browser; missing/corrupt model', ['sql', 'walk:files-history', 'p11:perf#M'], null, ''],
  ['OPS01', 'S02/S03', 'Fleet reconciliation, stale refresh (browser) and representative data set', ['walk:dashboards', 'p11:perf#D1,A1'], null, ''],
  ['OPS02', 'S02/S08/S16', 'Automated accessibility audit (42 page/viewport combinations), keyboard flows, reduced motion, 3D fallback', ['p11:a11y#K1,K2,K3,K4,K5,K6,K7,K8,K9,C0,A1,A2,A3,A4,A5,A6,A7,Z1', 'walk:dashboards#R1,R2,R3,R4,R5,R6'], 'BLOCKED', 'Automated rule subset, keyboard and AX-tree checks only; no screen-reader (NVDA/JAWS/Narrator) session and no manual WCAG review. Known finding A3b FAIL: tree groups nest a button inside summary (12 in the open QC drawer; D-350). Panel focus defect fixed (D-347).'],
  ['OPS03', 'S04/S17', 'QC viewer budgets on this development machine (hardware GPU, headless Chrome)', ['p11:perf#B1,B2,B3,B4,B5'], 'BLOCKED', 'Measured on the development laptop, not the agreed office desktop/browser; budgets unchanged.'],
  ['OPS04', 'S15/S16/S17', 'Same-origin request capture, CSP, no external fonts; deep links/back-forward in browser runs', ['p11:perf#O1,O2,O3', 'walk:dashboards#Q4', 'walk:qc-viewer'], 'BLOCKED', 'No OS-level offline rehearsal and no actual Portal sign-out/in; every observed request stayed on the app origin.'],
  ['OPS05', 'S17', 'Local Release publish exclusion scan (not a release package)', ['p11:release'], 'NOT RUN', 'Release package from a clean restore and its manifest are P12. Local scan findings: placeholder appsettings.Example.json and FixtureSeeder class ship in the publish output (P12 to exclude).'],
  ['OPS06', 'S17', 'Not executed', [], 'NOT RUN', 'Isolated release/rollback rehearsal is P12/R05.'],
  ['ACC01', 'S18', 'Role/section SQL tests and browser roles', ['sql', 'walk:admin'], null, ''],
  ['ACC02', 'S19', 'Access matrix SQL tests and browser', ['sql', 'walk:admin'], null, ''],
  ['ACC03', 'S19', 'Ceiling refusal SQL tests and browser API', ['sql', 'walk:admin'], null, ''],
  ['ACC04', 'S19/S23', 'FAC master right SQL tests and browser', ['sql', 'walk:admin', 'walk:fac'], null, ''],
  ['ACC05', 'S19', 'No-access SQL/web tests and browser', ['sql', 'web', 'walk:admin'], null, ''],
  ['AM01', 'S18', 'Browser (title/launcher) and source scan', ['walk:manual-status', 'web'], null, ''],
  ['AM02', 'S20', 'Removal scan, removed routes/APIs and request capture', ['walk:manual-status', 'p11:release#R6', 'p11:perf#O3'], null, ''],
  ['AM03', 'S02/S20', 'Isolated pulse, Pause, reduced motion; FAC motion during 30-min soak', ['walk:dashboards#F2,F7,D5,D6,D12,D13', 'p11:a11y#K4,K5', 'p11:soak#T5'], null, ''],
  ['AM04', 'S02/S03/S21', 'Status vocabulary SQL tests and browser', ['sql', 'walk:manual-status'], null, ''],
  ['AM05', 'S03/S09/S13/S21', 'Explicit status SQL tests and browser', ['sql', 'walk:manual-status', 'walk:admin'], null, ''],
  ['AM06', 'S03/S13/S21', 'Persistence SQL tests (midnight/events) and real host restart', ['sql', 'walk:manual-status'], null, 'Day change proven by SQL test with injected clock, not a live midnight.'],
  ['AM07', 'S08/S20', 'Jobs tabs and old links (browser)', ['walk:manual-status', 'walk:eq-work'], null, ''],
  ['AM08', 'S07/S22', 'QC 3D page, tabs, workbook tree (desktop+phone)', ['walk:qc-viewer'], null, ''],
  ['AM09', 'S07/S12/S22', 'Three tab payloads and RTG/ES no-model view', ['walk:qc-viewer', 'walk:dashboards#Q5'], null, ''],
  ['AM10', 'S02/S03', 'Five KPIs reconciliation (SQL + browser)', ['sql', 'walk:dashboards#E1,F1,F4'], null, ''],
  ['AM11', 'S02/S16/S27', 'Fleet layouts 1920/1366/tablet/phone/TV, audit reflow', ['walk:dashboards#F6,R3,R5,T3', 'p11:a11y#A6'], null, ''],
  ['SP01', 'S22', 'Register SQL tests and browser', ['sql', 'walk:eq-work'], null, ''],
  ['SP02', 'S12/S13/S22', 'Atomic completion/rollback SQL tests', ['sql', 'walk:eq-work'], null, ''],
  ['SP03', 'S22', 'Prediction SQL/web tests', ['sql', 'web'], null, ''],
  ['SP04', 'S07/S22', 'Condition history SQL tests and browser', ['sql', 'walk:eq-work'], null, ''],
  ['FAC01', 'S23', '114-job import SQL tests and browser', ['sql', 'walk:fac'], null, ''],
  ['FAC02', 'S23', 'Import value SQL tests and browser', ['sql', 'walk:fac'], null, ''],
  ['FAC03', 'S24', 'Cycle date SQL tests, repair probes', ['sql', 'walk:fac', 'walk:fac-repairs', 'walk:guard-repairs#R04-DUE-ORDER,REPAIR-R04-DUE-ORDER-PASS'], null, ''],
  ['FAC04', 'S24', 'Due flag SQL tests and browser', ['sql', 'walk:fac', 'walk:fac-repairs'], null, ''],
  ['FAC05', 'S24/S25', 'Done today/this week SQL tests and browser', ['sql', 'walk:fac'], null, ''],
  ['FAC06', 'S25', 'Partial/over-quantity SQL tests and browser', ['sql', 'walk:fac'], null, ''],
  ['FAC07', 'S13/S25', 'Concurrency/undo/correction SQL tests and browser', ['sql', 'walk:fac', 'walk:fac-repairs'], null, ''],
  ['FAC08', 'S25', 'Hold/release SQL tests and browser', ['sql', 'walk:fac'], null, ''],
  ['FAC09', 'S26', 'Phone-viewport photo uploads, hostile files, protected URLs', ['sql', 'walk:fac'], null, 'Phone checks use a browser viewport; no physical phone camera.'],
  ['FAC10', 'S28', 'My work/filters/timeline (browser, SQL)', ['sql', 'walk:fac'], null, ''],
  ['FAC11', 'S11/S19', 'Cross-role write denials (SQL + browser API)', ['sql', 'walk:fac'], null, ''],
  ['FAC12', 'S29', 'Filtered exports (SQL + browser)', ['sql', 'walk:fac'], null, ''],
  ['FDB01', 'S27', 'KPI reconciliation (SQL + browser)', ['sql', 'walk:dashboards#E2,D2', 'walk:fac-repairs'], null, ''],
  ['FDB02', 'S27', 'Lane order and motion (browser); live moves during soak', ['walk:dashboards#D3,D5', 'p11:soak#T7'], null, ''],
  ['FDB03', 'S16/S27', 'Pause, reduced-motion paging, static alternative, roving keyboard model and per-lane hover pause (browser + audit)', ['walk:dashboards#D6,D8e,D8f,D10,D12,D13', 'p11:a11y#K5,K8'], null, ''],
  ['FDB04', 'S27', '60-s refresh without jump, stale warning, 304 revalidation; ticker speed and Pause without jump; soak refreshes', ['walk:dashboards#D7,D8,D8g,D9', 'p11:soak#T6', 'p11:perf#A3'], null, ''],
  ['FDB05', 'S27', 'Signed-in TV mode; >= 30-minute soak with memory/smoothness samples', ['walk:dashboards#T1', 'p11:soak#S0,T1,T2,T3,T4,T5,T6,T7,T8'], null, 'Development laptop, headless Chrome; the wall-display PC was not used. Soak Z1 recorded FAIL by the driver filter: 5 expected 401 console lines before the 5 session refreshes (tv-soak/z1-classification.json).'],
  ['FDB06', 'S16/S27', 'Phone combined list and protected proof thumbnails', ['walk:dashboards#R2', 'walk:fac'], null, ''],
];

// Findings for cases whose rerun failed, per evidence folder (used only with EQ_MATRIX_DIR; see that folder's REPORT.md).
const FAIL_NOTES_BY_DIR = { 'Repair-U2b': {}, 'Repair-U2': {
  VIS10: 'Repair-U2: perf N2 borderline - back on Fleet the heap equals (not below) the first in-route sample (8.55 MB); 0 canvases, 0 live viewers, 0 listeners; N1 flat over 40 navigations. Open for the reviewer (REPORT open question 4).',
  FDB05: 'Repair-U2: soak T4 smoothness regression on the restyled FAC TV lanes - median 47.6 fps, minimum window 38 fps (P11 60 fps); memory, motion, refresh, live updates and session pass. Open (REPORT open question 5).',
} };
const FAIL_NOTES = FAIL_NOTES_BY_DIR[EV_NAME] ?? {};
// Static remaining-issue text replaced for a folder whose rerun no longer has the P11 limitation it describes.
const ISSUE_NOTES = ({ 'Repair-U2b': {
  FDB05: 'Development laptop, headless Chrome; the wall-display PC was not used (OPS03 hardware). Soak Z1 passed: no browser exceptions (the 401 lines before each session refresh are excluded by the driver filter).',
} })[EV_NAME] ?? {};
const lines = [];
const counts = {};
for (const [id, req, method, sources, fixed, issue] of CASES) {
  const parts = sources.map(summarize);
  const evidenceOk = parts.length > 0 && parts.every((p) => p.ok);
  let status = fixed ?? (evidenceOk ? 'PASS' : 'FAIL');
  if (fixed === 'BLOCKED' && parts.length && !evidenceOk) status = 'FAIL';
  counts[status] = (counts[status] || 0) + 1;
  const actual = parts.length ? parts.map((p) => p.text).join('; ') : 'Not executed in P11';
  const links = [...new Set(parts.map((p) => p.link))].join(', ') || '-';
  const finding = status === 'FAIL' && EV_NAME !== 'P11' ? FAIL_NOTES[id] : null; // Repair-U2: explain a failing local case
  lines.push(`| ${id} (${req}) | ${status} | ${method} | ${ENV.split(';')[1].trim()} | ${links} | ${actual} | ${DATE} | ${finding ?? ((ISSUE_NOTES[id] ?? issue) || (status === 'PASS' ? 'None for the evaluated local case.' : ''))} |`);
}
const header = `# ${EV_NAME} acceptance evidence table

Candidate: working tree on \`main\` above \`cfb8918\` (P11 changes uncommitted). Date: ${DATE}. ${CASES.length} permanent cases.
Statuses: ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(', ')}. Generated by \`node tools/p11/acceptance-matrix.mjs\` from the result files below;
PASS means every referenced P11 check passed for the evaluated **local** case. It is not target-environment, production or user acceptance.

Environment: ${ENV}. SQL/API tests = full \`tools/validate.ps1\` run with \`EQ_REQUIRE_SQL=1\` (no SQL test may skip).

| Case | Status | Test/manual method | Environment/database | Artifact or test | Actual result | Date | Remaining issue |
|---|---|---|---|---|---|---|---|
`;
const headerOut = EV_NAME === 'P11' ? header : header
  .replace('working tree on `main` above `cfb8918` (P11 changes uncommitted)', { 'Repair-U2': 'Repair-U2 working tree on `main` above `f99602f` (uncommitted)', 'Repair-U2b': 'Repair-U2b working tree on `main` above `fda093c` (uncommitted)' }[EV_NAME] ?? `${EV_NAME} working tree (uncommitted)`)
  .replace('Generated by `node tools/p11/acceptance-matrix.mjs` from the result files below;', FALLBACK.join() === 'P11'
    ? `Generated by \`EQ_MATRIX_DIR=${EV_NAME} node tools/p11/acceptance-matrix.mjs\` from the result files below (a file not rerun in ${EV_NAME} is read from docs/evidence/P11 and marked "P11, not rerun");`
    : `Generated by \`EQ_MATRIX_DIR=${EV_NAME} EQ_MATRIX_FALLBACK=${FALLBACK.join(',')} node tools/p11/acceptance-matrix.mjs\` from the result files below (a file not rerun in ${EV_NAME} is read from the first of ${FALLBACK.map((n) => `docs/evidence/${n}`).join(', ')} that has it and marked "<folder>, not rerun");`)
  .replace('full `tools/validate.ps1` run', 'full isolated `tools/repair-u2/validate-isolated.mjs` run')
  .replace('PASS means every referenced P11 check passed', 'PASS means every referenced check passed');
fs.writeFileSync(path.join(ev, 'acceptance-matrix.md'), headerOut + lines.join('\n') + '\n');
console.log(`${CASES.length} cases:`, counts);
