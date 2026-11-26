// Seed and compare the authenticated app with the read-only U1 prototype on task-owned loopback ports.
// Usage: node tools/repair-u2f/verify-demo.mjs <evidence-directory>
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { root, sleep, startEnv, writeJson } from '../p11/harness.mjs';
import { associateLegacyQc03, legacyMode, seedLegacyBeforeMigrate } from './legacy-fixtures.mjs';

const out = process.argv[2];
assert(out && process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT && process.env.EQ_LOCALDB_INSTANCE &&
  process.env.EQ_LOCALDB_INSTANCE !== 'MSSQLLocalDB', 'Use task-owned outputs and LocalDB.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const PORTAL = 5461, HOST = 5462, PROTO = 5463, CHROME = 9461;
for (const port of [PORTAL, HOST, PROTO, CHROME]) {
  const listener = net.createServer();
  await new Promise((resolve, reject) => listener.once('error', reject).listen(port, '127.0.0.1', resolve));
  await new Promise((resolve) => listener.close(resolve));
}

const prototype = spawn(process.execPath, [path.join(root, 'artifacts/prototypes/p02-ui/serve.mjs'), String(PROTO)],
  { cwd: root, stdio: 'ignore' });
let env;
const results = { checks: [], screens: [], cleanup: null };
function check(name, ok, details) {
  results.checks.push({ name, ok, ...(details === undefined ? {} : { details }) });
  console.log(ok ? 'PASS' : 'FAIL', name);
}

try {
  for (let attempt = 0; attempt < 30; attempt++) {
    try { if ((await fetch(`http://127.0.0.1:${PROTO}/`)).ok) break; } catch { /* starting */ }
    await sleep(200);
  }
  env = await startEnv({ tag: 'U2F1Demo', portalPort: PORTAL, hostPort: HOST, displaySuffix: '',
    beforeMigrate: legacyMode ? seedLegacyBeforeMigrate : undefined });
  const fixture = env.cli('seed-fixtures');
  check('67 fixtures in QC, RTG and ES numeric order', fixture.outcome === 'applied' &&
    fixture.equipment.join(',') === [['QC', 14], ['RTG', 46], ['ES', 7]].flatMap(([type, n]) =>
      Array.from({ length: n }, (_, i) => type + String(i + 1).padStart(2, '0'))).join(','));
  check('Only QC01/QC02 have distinct model positions', Object.entries(fixture.positionsPerEquipment)
    .filter(([, n]) => n > 0).map(([code]) => code).join(',') === 'QC01,QC02' && !fixture.sharedPositionIds);
  if (legacyMode) await associateLegacyQc03(env);

  env.cli('promote-scene-assets');
  const first = env.cli('seed-demo');
  const second = env.cli('seed-demo');
  writeJson(path.join(out, 'seed-reports.json'), { fixture, first, second });
  check('Second seed reports noChange and identical counts', first.outcome === 'applied' &&
    second.outcome === 'noChange' && JSON.stringify(first) === JSON.stringify({ ...second, outcome: 'applied' }));
  check('Demo hierarchy and each decision example are seeded exactly once', first.demoHierarchyProfiles === 5 &&
    ['pending', 'approved', 'rejected'].every((state) => first.demoApprovals?.[state] === 1));
  check('U2-C07: the demo binds the J526A scene to 14 QCs and the draft RTG scene to 46 RTGs', first.sceneBindings?.QC === 14 && first.sceneBindings?.RTG === 46, first.sceneBindings);
  check('All required demo populations', first.equipment === 67 && first.facJobs === 114 && first.technicalValues === 3 &&
    ['pending', 'current', 'completed', 'cancelled'].every((state) => first.jobsByState[state] > 0) &&
    first.sparesByDueState.overdue > 0 && first.sparesByDueState.dueSoon > 0 &&
    first.sparesByCondition.original > 0 && first.sparesByCondition.replaced > 0 && first.statusEvents > 67 &&
    first.facCompletedCycles > 0 && first.facHolds > 0 && first.facProofPhotos > 0 && first.facJobPictures > 0 &&
    first.eqEvidence > 0, first);

  const fleet = await env.need('eq', 'GET', '/fleet');
  const byCode = Object.fromEntries(fleet.groups.flatMap((g) => g.items).map((e) => [e.code, e]));
  check('Fleet API has 61 ready and six isolated with clean names and provenance',
    fleet.totals.readyForOps === 61 && fleet.totals.isolated === 6 && Object.values(byCode).every((e) =>
      e.code === e.name && e.dataOrigin === 'developmentFixture' && !/synthetic|SYN-/.test(e.status.reason ?? '')));
  const dash = await env.need('mgmt', 'GET', '/fac/dashboard');
  check('Dashboard returns proof photos in the authenticated API', dash.latestProof.length > 0);
  const job = (await env.need('eq', 'GET', '/jobs?q=' + encodeURIComponent('Replace main hoist motor A (second time)'))).items[0];
  const attachment = (await env.need('eq', 'GET', `/jobs/${job.id}/attachments`)).items[0];
  const contentPath = `/documents/${attachment.documentId}/content`;
  const file = await env.api('eq', 'GET', contentPath, undefined, { raw: true });
  const anonymous = await fetch(env.ORIGIN + '/eq-maintenance/api/v1' + contentPath);
  check('Seeded EQ attachment reads through protected content with the seeded size', attachment.fileName === 'demo-nameplate.png' &&
    file.status === 200 && file.bytes === attachment.byteLength && anonymous.status === 401);

  const b = await env.browser({ port: CHROME, gpu: 'swiftshader' });
  results.browser = b.browser;
  const { waitFor, signIn } = env.helpers(b);
  const shots = [
    ['fleet', 'eq', 'eqTeam', '/eq/fleet', '/eq/fleet', "document.querySelectorAll('.equipment-card').length === 67"],
    ['qc01', 'eq', 'eqTeam', `/eq/equipment/${byCode.QC01.id}`, '/eq/equipment/eq-qc-demo-01', "document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'"],
    ['rtg01', 'eq', 'eqTeam', `/eq/equipment/${byCode.RTG01.id}`, '/eq/equipment/eq-rtg-demo-01', "document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'"],
    ['eq-jobs', 'eq', 'eqTeam', '/eq/jobs/special', '/eq/jobs/special', "document.body.innerText.includes('Fleet-wide LED floodlight upgrade')"],
    ['spares', 'eq', 'eqTeam', '/eq/jobs/spare-parts', '/eq/jobs/spare-parts', "document.body.innerText.includes('Gantry tyre set A')"],
    ['fac-jobs', 'fac', 'facTeam', '/fac/jobs', '/fac/jobs', "document.querySelector('main .fac-card')"],
    ['fac-dashboard', 'mgmt', 'management', '/fac/dashboard?motion=off', '/fac/dashboard?motion=off', "document.querySelector('.proof-img')?.naturalWidth > 0"],
  ];
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await b.viewport(width, height, width === 390);
    for (const [name, who, persona, route, prototypeRoute, isLoaded] of shots) {
      b.clearEvents();
      await signIn(who, route);
      const contentReady = await waitFor(`(${isLoaded}) && document.querySelector('main h1') &&
        !document.querySelector('main .state-loading')`, 25000);
      const state = await b.eval(`({
        ready: !!document.querySelector('main h1') && !document.querySelector('main .state-loading'),
        fits: document.documentElement.scrollWidth <= innerWidth + 1,
        cleanNames: !/synthetic|\\bSYN-(QC|RTG|ES)/i.test(document.querySelector('main')?.innerText ?? ''),
      })`);
      const errors = b.errors();
      const app = path.join('screens', 'app', `${name}-${width}.png`);
      await b.screenshot(path.join(out, app));
      check(`${name} ${width}px shows demo data with no page overflow or console errors`,
        contentReady && state.ready && state.fits && state.cleanNames && errors.length === 0, { contentReady, ...state, errors });

      b.clearEvents();
      await b.goto(`http://127.0.0.1:${PROTO}/index.html?role=${persona}#${prototypeRoute}`);
      await sleep(name === 'qc01' ? 4500 : 700);
      if (name === 'fleet' && width === 1440) {
        results.u1 = await b.eval('({ equipment: EQ.state.D.equipment.length, jobs: EQ.state.D.jobs.length, fac: EQ.state.D.fac.jobs.length })');
        check('U1 comparison uses all 67 assets and 114 FAC jobs', results.u1.equipment === 67 && results.u1.fac === 114, results.u1);
      }
      const prototypeFile = path.join('screens', 'u1', `${name}-${width}.png`);
      await b.screenshot(path.join(out, prototypeFile));
      results.screens.push({ name, width, app, prototype: prototypeFile, prototypeErrors: b.errors() });
    }
  }
} finally {
  prototype.kill();
  if (env) {
    results.cleanup = await env.stop();
    check('Disposable database and protected store removed', results.cleanup.dropped && results.cleanup.storageRemoved);
  }
  fs.mkdirSync(out, { recursive: true });
  writeJson(path.join(out, 'browser-checks.json'), results);
}
assert(results.checks.every((result) => result.ok), 'See browser-checks.json for failed checks.');
