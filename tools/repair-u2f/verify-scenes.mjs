// U2-C07. Real authenticated host and Chrome against a task-owned, marked disposable database.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { startEnv, root, writeJson } from '../p11/harness.mjs';
import { associateLegacyQc03, legacyMode, seedLegacyBeforeMigrate } from './legacy-fixtures.mjs';

const out = process.argv[2];
assert(out && process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT && process.env.EQ_LOCALDB_INSTANCE
  && process.env.EQ_LOCALDB_INSTANCE !== 'MSSQLLocalDB', 'Use isolated outputs and a task-owned LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const results = { checks: [], performance: {}, bindingCounts: {}, console: {} };
function check(name, ok, details) {
  results.checks.push({ name, ok: Boolean(ok), details });
  console.log(ok ? 'PASS' : 'FAIL', name);
}
const ready = "document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'";
const viewerError = "document.querySelector('.unified-qc')?.dataset.qcPhase === 'error'";
const probe = expression => `(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe; return p ? (${expression}) : null})()`;
let env;
try {
  env = await startEnv({ tag: 'U2f3Scenes', portalPort: 5471, hostPort: 5472, displaySuffix: '',
    beforeMigrate: legacyMode ? seedLegacyBeforeMigrate : undefined });
  env.cli('seed-fixtures');
  const legacyQc03 = legacyMode ? await associateLegacyQc03(env) : null;
  let previous;
  if (process.env.EQ_PREVIOUS_DEMO_ARTIFACTS) {
    const oldCli = path.resolve(process.env.EQ_PREVIOUS_DEMO_ARTIFACTS, 'bin/Cict.EqMaintenance.AdminCli/debug/Cict.EqMaintenance.AdminCli.dll');
    const run = spawnSync('dotnet', [oldCli, 'seed-demo', '--root', root], {
      env: { ...process.env, ConnectionStrings__EqMaintenance: `Server=(localdb)\\${env.LOCALDB};Database=${env.DB};Integrated Security=true;TrustServerCertificate=true;Connect Timeout=30`, EqStorage__RootPath: env.storage },
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, 'Previous seed-demo must succeed on the marked task database.');
    const fleet = await env.need('eq', 'GET', '/fleet');
    const byCode = Object.fromEntries(fleet.groups.flatMap(g => g.items).map(e => [e.code, e]));
    const rtg = await env.need('eq', 'GET', `/equipment/${byCode.RTG01.id}/hierarchy`);
    const positions = rtg.mains.flatMap(m => m.subs.flatMap(s => s.positions));
    previous = { report: JSON.parse(run.stdout), rtgId: rtg.equipmentId, positions: positions.map(p => p.id) };
  }
  const first = env.cli('seed-demo');
  const second = env.cli('seed-demo');
  results.seed = { first, second, previous };
  check('Demo binds 14 QC and 46 RTG and repeats with noChange', first.outcome === 'applied'
    && first.sceneBindings.QC === 14 && first.sceneBindings.RTG === 46 && second.outcome === 'noChange'
    && JSON.stringify(first) === JSON.stringify({ ...second, outcome: 'applied' }));

  const fleet = await env.need('eq', 'GET', '/fleet');
  const byCode = Object.fromEntries(fleet.groups.flatMap(g => g.items).map(e => [e.code, e]));
  const sceneFor = e => env.need('eq', 'GET', `/equipment/${e.id}/scene`);
  const collected = new Map();
  for (const [type, units, positions, hotspots] of [['QC', 14, 388, 19], ['RTG', 46, 291, 9], ['ES', 7, 0, 0]]) {
    const equipment = fleet.groups.find(group => group.type.code === type).items;
    const allPositions = new Set(), allSubIds = new Map();
    const scenes = [];
    let valid = equipment.length === units;
    for (const e of equipment) {
      const scene = await sceneFor(e);
      collected.set(e.code, scene);
      if (type === 'ES') { valid &&= !e.has3dView && !scene.available && scene.reason === 'notAvailableStage1'; continue; }
      const owned = scene.entries.filter(entry => entry.partPositionId);
      const markers = scene.entries.filter(entry => entry.subInstanceId);
      valid &&= e.has3dView && scene.available && scene.issues.assetsPromoted
        && scene.issues.unboundActivePositionIds.length === 0 && owned.length === positions && markers.length === hotspots;
      for (const entry of owned) allPositions.add(entry.partPositionId);
      for (const entry of markers) {
        if (allSubIds.has(entry.subInstanceId) && allSubIds.get(entry.subInstanceId) !== e.id) valid = false;
        allSubIds.set(entry.subInstanceId, e.id);
      }
      scenes.push(scene);
    }
    results.bindingCounts[type] = { units, versions: [...new Set(scenes.map(s => s.modelCode))], positionIds: allPositions.size, hotspots };
    check(`${type} fleet and scene API agree for every unit; equipment positions and sub-instance IDs stay distinct`,
      valid && allPositions.size === units * positions && new Set(scenes.map(s => s.sceneModelVersionId)).size === (positions ? 1 : 0));
  }
  const rtg = byCode.RTG01, qc = byCode.QC14;
  const rtgScene = collected.get(rtg.code), qcScene = collected.get(qc.code);
  const rtg2Scene = collected.get('RTG02');
  const tyreKey = 'gantry.tyre.left.front.outer';
  const tyre = rtgScene.entries.find(e => e.nodeKey === tyreKey).partPositionId;
  const tyre2 = rtg2Scene.entries.find(e => e.nodeKey === tyreKey).partPositionId;
  const tech = await env.need('eq', 'GET', `/equipment/${rtg.id}/current-state/technical?scope=equipment`);
  check('RTG Technical API retains 89 sourced workbench values and has no QC gauge or outreach',
    tech.parameters.length === 89 && tech.parameters.some(p => p.label === 'Rated load under spreader' && p.value === '40.5 t'
      && p.observations[0]?.drawingNumber === 'M14' && p.observations[0]?.pdfPage === 15)
    && !tech.parameters.some(p => ['outreach', 'rail-gauge'].includes(p.code)));
  const tree = await env.need('eq', 'GET', `/equipment/${rtg.id}/hierarchy`);
  const treePositions = tree.mains.flatMap(m => m.subs.flatMap(s => s.positions));
  const tyreName = treePositions.find(p => p.id === tyre).displayName;
  check('RTG01 keeps its two original records-only positions', rtgScene.noVisualPositionIds.length === 2
    && (previous?.positions ?? []).every(id => rtgScene.noVisualPositionIds.includes(id)) && (!previous || previous.rtgId === rtg.id));
  const legacyTyres = treePositions.find(p => p.semanticKey === 'gantry.tyre.set.a');
  const legacyHistory = await env.need('eq', 'GET', `/equipment/${rtg.id}/positions/${legacyTyres.id}/installations`);
  const wrongHistory = await env.api('eq', 'GET', `/equipment/${rtg.id}/positions/${tyre2}/installations`);
  check('RTG recorded installation stays on its original position and foreign history is denied',
    legacyHistory.newestOpenInstallationId && tyre !== tyre2 && [404, 422].includes(wrongHistory.status));
  // FAC Team has EQ Fleet view by default (toggle). Admin turns it off through Admin > Access for the denial check and restores it.
  const fleetCell = async isOn => {
    const access = await env.need('admin', 'GET', '/admin/access');
    return env.api('admin', 'PUT', '/admin/access', { version: access.version,
      changes: [{ roleCode: 'eq-maintenance:fac-team', featureKey: 'eq.fleet.view', isOn }], reason: isOn ? 'U2f-3 restore' : 'U2f-3 protected model check' });
  };
  const off = await fleetCell(false);
  for (const scene of [qcScene, rtgScene]) {
    for (const role of ['asset', 'manifest']) {
      const assetPath = `/scene-model-versions/${scene.sceneModelVersionId}/${role}`;
      const auth = await env.api('mgmt', 'GET', assetPath, undefined, { raw: true });
      const denied = await env.api('fac', 'GET', assetPath, undefined, { raw: true });
      const anonymous = await fetch(`${env.ORIGIN}/eq-maintenance/api/v1${assetPath}`);
      await anonymous.arrayBuffer();
      const details = { management: auth.status, bytes: auth.bytes, etag: auth.headers.etag, facWithoutFleetView: denied.status, anonymous: anonymous.status, accessOff: off.status };
      check(`${scene.modelCode} ${role} enforces protected access and checksum ETag`, off.status === 200 && auth.status === 200
        && (role !== 'asset' || auth.bytes === scene.assetBytes)
        && auth.headers.etag?.includes(role === 'asset' ? scene.assetSha256 : scene.manifestSha256)
        && denied.status === 403 && anonymous.status === 401, details);
    }
  }
  const on = await fleetCell(true);
  const restored = await env.api('fac', 'GET', `/scene-model-versions/${rtgScene.sceneModelVersionId}/manifest`, undefined, { raw: true });
  check('Restoring the FAC Fleet view cell restores model access', on.status === 200 && restored.status === 200, { accessOn: on.status, fac: restored.status });

  const b = await env.browser({ port: 9471, gpu: 'swiftshader', width: 1440, height: 900 });
  results.browser = b.browser;
  const h = env.helpers(b);
  const rtgRoute = `/eq/equipment/${rtg.id}`;
  const qcRoute = `/eq/equipment/${qc.id}`;
  const fits = () => b.eval('document.documentElement.scrollWidth <= innerWidth + 1');
  async function screen(name) {
    await b.eval('scrollTo(0, 0)');
    await b.wait(300);
    await b.screenshot(path.join(out, 'screens', name + '.png'));
  }
  const start = performance.now();
  await h.signIn('eq', rtgRoute);
  check('RTG01 desktop loads one bound 3D canvas, draft label and no page overflow',
    await h.waitFor(ready, 30000) && await fits() && await b.eval("document.querySelectorAll('.qc-canvas').length === 1 && document.querySelector('.rtg-mode-bar').innerText.includes('Draft model')"));
  results.performance.coldUsableMs = Math.round(performance.now() - start);
  await screen('rtg-overall-desktop');

  await b.click('.mechanism-toggle');
  await b.setValue('#tf', tyreName);
  const treePart = `[data-position-id="${tyre}"]`;
  for (let i = 0; i < 5 && !await b.eval(`!!document.querySelector(${JSON.stringify(treePart)})`); i++) {
    await b.eval("document.querySelector('#equipment-mechanisms [role=treeitem][aria-expanded=false] > .ti > .twist')?.click()");
  }
  await b.click(treePart + ' > .ti');
  check('Mechanism tree selects the exact RTG part and highlights its bound node', await h.waitFor(
    `location.search.includes('part=${tyre}') && ${probe(`p.selected().includes('${tyreKey}')`)}`));
  await b.click('[aria-label="Collapse mechanisms"]');
  await b.clickText('.rtg-representation button', 'Flat');
  check('Flat retains the selected RTG part and uses the fixed elevation camera', await h.waitFor(
    `location.search.includes('part=${tyre}') && !!document.querySelector('.unified-qc[data-view=flat] canvas') && ${probe(`p.selected().includes('${tyreKey}') && p.camera().orthographic && Math.abs(p.camera().position[0] - p.camera().target[0]) < 1e-6 && Math.abs(p.camera().position[1] - p.camera().target[1]) < 1e-6 && p.camera().position[2] > p.camera().target[2]`)}`),
    await b.eval(probe('p.camera()')));
  await screen('rtg-flat-desktop');
  await b.clickText('.rtg-representation button', '3D');
  check('Switching back to 3D restores selection', await h.waitFor(ready) && await h.waitFor(probe(`p.selected().includes('${tyreKey}') && !p.camera().orthographic`))
    && await b.eval("document.querySelector('.unified-qc').dataset.view === '3d' && !location.search.includes('view=flat')"));
  await b.setValue('[aria-label="Isolate area"]', 'bogie.left.front');
  check('Isolation keeps the nested left bogie visible and switches to Technical', await h.waitFor(
    probe(`p.mode() === 'technical' && p.isolate() === 'container.bogie.left.front' && !!p.project('${tyreKey}') && !p.project('gantry.tyre.right.front.outer')`)));
  await screen('rtg-isolated-desktop');
  await h.go(rtgRoute + '?panel=technical');
  check('RTG specifications and source provenance are visible', await h.waitFor(
    "document.querySelector('#current-state').innerText.includes('Rated load under spreader') && document.querySelector('#current-state').innerText.includes('M14 p15')") && await h.waitFor(ready));
  await screen('rtg-technical-desktop');
  results.performance.renderer = await b.eval(probe('p.info()'));
  results.performance.orbit = await b.eval(probe('p.orbit(5)'));
  results.performance.requests = b.events.filter(event => event.method === 'Network.responseReceived'
    && /\/scene-model-versions\/[^/]+\/(asset|manifest)$/.test(event.params.response.url))
    .map(event => ({ role: event.params.response.url.split('/').at(-1), status: event.params.response.status }));
  check('RTG performance spot check renders frames and reports geometry', results.performance.orbit?.frames > 0
    && results.performance.renderer?.triangles > 0, results.performance);
  results.console.rtGDesktop = b.errors();
  check('RTG desktop operated without console errors', results.console.rtGDesktop.length === 0, results.console.rtGDesktop);

  b.clearEvents();
  await b.viewport(390, 844, true);
  await h.go(rtgRoute + '?panel=technical');
  check('RTG phone shows the scene and draft label without page overflow', await h.waitFor(ready)
    && await fits() && await b.eval("document.querySelector('.rtg-mode-bar .tag').getBoundingClientRect().right <= innerWidth"));
  await screen('rtg-phone');
  await b.click('[aria-controls="equipment-details"]');
  check('RTG phone opens its Technical drawer', await h.waitFor("document.querySelector('#equipment-details.open #current-state').innerText.includes('Rated load under spreader')") && await fits());
  await screen('rtg-technical-phone');
  results.console.rtgPhone = b.errors();
  check('RTG phone operated without console errors', results.console.rtgPhone.length === 0, results.console.rtgPhone);

  await b.viewport(1440, 900);
  b.clearEvents();
  await h.go(qcRoute);
  check('QC14 uses the bound J526A viewer without an RTG label', await h.waitFor(ready) && await fits()
    && await b.eval("!document.querySelector('.rtg-representation') && !document.querySelector('.vp-bar').innerText.includes('Draft model')"));
  await screen('qc14-desktop');
  results.console.qcDesktop = b.errors();
  check('QC14 operated without console errors', results.console.qcDesktop.length === 0, results.console.qcDesktop);
  if (legacyQc03) {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      await b.viewport(width, height, width === 390);
      b.clearEvents();
      await h.go(`/eq/equipment/${legacyQc03}`);
      const usable = await h.waitFor(ready, 30000) && await fits();
      await screen(`qc03-upgraded-${width}`);
      check(`Upgraded QC03 renders at ${width}px without overflow or console errors`, usable && b.errors().length === 0, b.errors());
    }
    await b.viewport(1440, 900);
  }

  const types = await env.need('admin', 'GET', '/equipment-types');
  const rtgType = types.find(type => type.code === 'RTG');
  const unbound = await env.need('admin', 'POST', '/admin/equipment', {
    code: 'RTG-LOCAL-UNBOUND', name: 'RTG-LOCAL-UNBOUND', equipmentTypeId: rtgType.id, initialStatus: 'readyForOps',
  }, 201);
  const detail = await env.need('eq', 'GET', `/equipment/${rtg.id}`);
  await env.need('admin', 'POST', `/admin/equipment/${unbound.id}/model-association`, {
    equipmentModelId: detail.model.id, version: unbound.version, note: 'Verify an association before checking the missing binding fallback',
  });
  const route = `/eq/equipment/${unbound.id}`;
  await h.go(route);
  check('Verified RTG without an active binding keeps the records fallback', (await sceneFor(unbound)).reason === 'noActiveBinding'
    && await h.waitFor("document.body.innerText.includes('3D unavailable') && document.querySelector('#current-state') && !document.querySelector('.qc-canvas')"));
  for (const [code, equipmentRoute] of [['QC14', qcRoute], ['RTG01', rtgRoute]]) {
    for (const [fault, phrase] of [['unauthenticated', 'Your session has ended'], ['forbidden', 'Your access does not include'],
      ['missing', 'model file could not be loaded'], ['corrupt', 'checksum differs'], ['schema', 'unsupported schema']]) {
      env.control.modelMode = fault;
      await h.go(equipmentRoute + '?panel=technical');
      check(`${code} ${fault} keeps its records usable`, await h.waitFor(`${viewerError} && document.querySelector('.qc-error').innerText.includes(${JSON.stringify(phrase)}) && document.querySelector('#current-state h3')`));
      if (code === 'RTG01' && fault === 'missing') await screen('rtg-404-records');
    }
    env.control.modelMode = null;
    await h.go(equipmentRoute + '?panel=technical');
    await h.waitFor(ready);
    await b.eval("document.querySelector('.qc-canvas').getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()");
    const lost = await h.waitFor(`${viewerError} && document.querySelector('.qc-error').innerText.includes('graphics context was lost') && document.querySelector('#current-state h3')`);
    await b.clickText('.qc-error button', 'Retry viewer');
    check(`${code} context loss keeps the Technical sheet and retry restores the viewer`, lost && await h.waitFor(ready));
  }
  // VIS08 for RTG: a browser without WebGL shows the reason and keeps the tree and Technical sheet; no canvas is created.
  const noGl = await env.browser({ port: 9473, gpu: 'none', width: 1440, height: 900 });
  const n = env.helpers(noGl);
  await n.signIn('eq', rtgRoute + '?panel=technical');
  check('RTG01 without WebGL keeps the records and Technical sheet and offers no Flat/3D control', await n.waitFor(`${viewerError} && /WebGL is unavailable/.test(document.querySelector('.qc-error')?.innerText ?? '') && document.querySelector('#current-state').innerText.includes('Rated load under spreader')`)
    && await noGl.eval("document.querySelectorAll('canvas').length === 0 && !document.querySelector('.rtg-representation')"));
  await noGl.screenshot(path.join(out, 'screens', 'rtg-no-webgl.png'));
  try { await noGl.close(); } catch { /* closed again by stop() */ }

  // Performance spot check with the local hardware GPU (recorded as found; the office-PC budget stays an open OPS03 item).
  const rendererName = "(()=>{const c=document.createElement('canvas').getContext('webgl2');const e=c?.getExtension('WEBGL_debug_renderer_info');return e?c.getParameter(e.UNMASKED_RENDERER_WEBGL):c?.getParameter(c.RENDERER)})()";
  const heap = 'performance.memory ? Math.round(performance.memory.usedJSHeapSize / 104857.6) / 10 : null';
  try {
    const gpu = await env.browser({ port: 9474, gpu: 'hardware', width: 1920, height: 1080 });
    const g = env.helpers(gpu);
    let t = Date.now();
    await g.signIn('mgmt', rtgRoute);
    if (await g.waitFor(ready, 60000)) {
      const rtgPerf = { loadMs: Date.now() - t, renderer: await gpu.eval(rendererName), info: await gpu.eval(probe('p.info()')), orbit: await gpu.eval(probe('p.orbit(10)')), memory: await gpu.eval(probe('p.memory()')), heapMB: await gpu.eval(heap) };
      t = Date.now();
      await g.go(qcRoute);
      const qcReady = await g.waitFor(ready, 60000);
      const qcPerf = qcReady ? { loadMs: Date.now() - t, info: await gpu.eval(probe('p.info()')), orbit: await gpu.eval(probe('p.orbit(10)')), memory: await gpu.eval(probe('p.memory()')), heapMB: await gpu.eval(heap) } : { error: 'QC model did not become ready' };
      results.performance.hardware = { rtg: rtgPerf, qc: qcPerf };
      try { await gpu.close(); } catch { /* closed again by stop() */ }
    } else results.performance.hardware = { error: 'RTG model did not become ready' };
  } catch (e) { results.performance.hardware = { error: String(e.message).slice(0, 200) }; }
  check('Hardware-GPU RTG01 and QC14 load, renderer counts and ten-second orbit recorded as found', !!results.performance.hardware, results.performance.hardware);

  await h.go(`/eq/equipment/${byCode.ES01.id}`);
  check('ES keeps the 3D unavailable type icon and records', await h.waitFor("document.body.innerText.includes('3D view not available in stage 1') && document.querySelector('.records-summary') && !document.querySelector('.qc-canvas')"));
} finally {
  if (env) {
    results.cleanup = await env.stop();
    check('Task database and protected store removed', results.cleanup.dropped && results.cleanup.storageRemoved);
  }
  writeJson(path.join(out, 'scene-walkthrough.json'), results);
}
assert(results.checks.every(item => item.ok), 'See scene-walkthrough.json for failed checks.');
