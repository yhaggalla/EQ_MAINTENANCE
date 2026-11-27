// Repair-U2l (U2-C15, D-417): real host and Chrome against a task-owned, marked disposable database (tools/p11/harness.mjs).
//   node tools/repair-u2l/verify-loading.mjs <out> before|after
// The local issuer proxy delays the scene/binding read and the manifest and model downloads (real HTTP delay, no app code), and a
// sampler installed before the page loads records the model area on every animation frame and every 50 ms.
// "before" runs against the HEAD web build and reproduces the Fleet type illustration shown while the 3D view loads; "after" runs against
// the repaired build and checks, for QC01 and RTG01 at 1440 and 390 px: from the first equipment render until the viewer is ready the
// model area always shows the small centred "Loading 3D model…" indicator (role=status, aria-live) over the stage, never the illustration
// and never an empty area; the 3D view then renders (canvas, frames) and the indicator goes; motion=off and reduced motion keep the
// spinner still; the unavailable states (verified RTG without an active binding: "3D unavailable"; RTG and QC without a verified model:
// "No verified model association"; ES: stage-1 type icon) show the compact icon, no illustration; no console errors.
import assert from 'node:assert/strict';
import path from 'node:path';
import { startEnv, writeJson } from '../p11/harness.mjs';

const [out, stage] = process.argv.slice(2);
assert(out && ['before', 'after'].includes(stage) && process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT
  && /^EqU2l[\w.-]*$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated outputs and a task-owned EqU2l LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const after = stage === 'after';
const result = { stage, checks: [], states: {}, console: [] };
const check = (name, pass, detail) => {
  result.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
};
const DELAY = 3000; // ms per delayed request: scene read, manifest, model file
const DELAYED = /\/api\/v1\/(equipment\/[0-9a-f-]+\/scene|scene-model-versions\/[0-9a-f-]+\/(manifest|asset))$/;
// Installed on every new document before any page script: what the model area shows, sampled on every frame and every 50 ms.
const SAMPLER = `(() => {
  if (window.__u2l) return;
  const s = window.__u2l = { samples: [] };
  const t0 = performance.now();
  const take = () => {
    const page = document.querySelector('.equipment-page');
    if (!page || s.samples.length > 4000) return;
    const viewer = page.querySelector('.unified-qc');
    const indicator = page.querySelector('[data-testid="model-loading"]');
    const area = viewer ? 'viewer' : page.querySelector('.model-area-pending') ? 'pending' : page.querySelector('section[aria-label="Model area"]') ? 'message'
      : page.querySelector('.equipment-record-view .equipment-record-view') ? 'old-placeholder' : page.querySelector('.equipment-record-view > div > p[role=status]') ? 'old-fallback' : 'none';
    s.samples.push({ t: Math.round(performance.now() - t0), area, phase: viewer ? viewer.dataset.qcPhase : null, indicator: !!indicator, text: indicator ? indicator.textContent : null,
      illustration: !!page.querySelector('.equipment-record-view .type-thumbnail, .equipment-record-view svg.eq-art, .equipment-record-view [title*="illustration, not a model"]'),
      illustrationAnywhere: !!page.querySelector('.type-thumbnail, svg.eq-art, [title*="illustration, not a model"]'), canvas: !!page.querySelector('.qc-canvas'),
      oldText: /Loading the (QC|RTG) view|Loading the crane model/.test(page.querySelector('.equipment-record-view')?.textContent ?? '') });
  };
  const loop = () => { take(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop); setInterval(take, 50);
})();`;

let env;
try {
  env = await startEnv({ tag: 'U2lLoad', portalPort: 5991, hostPort: 5992, displaySuffix: '' });
  env.cli('seed-fixtures');
  const seed = env.cli('seed-demo');
  check('Demo seed binds 14 QC and 46 RTG', seed.outcome === 'applied' && seed.sceneBindings?.QC === 14 && seed.sceneBindings?.RTG === 46, seed.sceneBindings);
  const fleet = await env.need('eq', 'GET', '/fleet');
  const items = fleet.groups.flatMap((group) => group.items);
  const assetOf = (code) => items.find((item) => item.code === code);
  const es = items.find((item) => /^ES/.test(item.code));
  const types = await env.need('admin', 'GET', '/equipment-types');
  const typeId = (code) => types.find((type) => type.code === code).id;
  // Unavailable cases (Admin, real API): an RTG with a verified model but no active binding, and an RTG and a QC without a verified model.
  const rtgDetail = await env.need('eq', 'GET', `/equipment/${assetOf('RTG01').id}`);
  const unboundRtg = await env.need('admin', 'POST', '/admin/equipment', { code: 'RTG-U2L-UNBOUND', name: 'RTG-U2L-UNBOUND', equipmentTypeId: typeId('RTG'), initialStatus: 'readyForOps' }, 201);
  await env.need('admin', 'POST', `/admin/equipment/${unboundRtg.id}/model-association`, { equipmentModelId: rtgDetail.model.id, version: unboundRtg.version, note: 'Verified association without an active binding (U2-C15 check)' });
  const noModelRtg = await env.need('admin', 'POST', '/admin/equipment', { code: 'RTG-U2L-NOMODEL', name: 'RTG-U2L-NOMODEL', equipmentTypeId: typeId('RTG'), initialStatus: 'readyForOps' }, 201);
  const noModelQc = await env.need('admin', 'POST', '/admin/equipment', { code: 'QC-U2L-NOMODEL', name: 'QC-U2L-NOMODEL', equipmentTypeId: typeId('QC'), initialStatus: 'readyForOps' }, 201);

  const b = await env.browser({ port: 9591, gpu: 'swiftshader', width: 1440, height: 960 });
  result.browser = b.browser;
  await b.send('Page.enable');
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: SAMPLER });
  const h = env.helpers(b);
  const screenshot = async (name) => { await b.screenshot(path.join(out, 'screens', `${stage}-${name}.png`)); };
  const samples = () => b.eval('window.__u2l ? window.__u2l.samples : []');
  const indicatorGeometry = () => b.eval(`(()=>{const i=document.querySelector('[data-testid="model-loading"]');const box=i?.querySelector('.model-loading-box');const stage=i?.closest('.unified-qc-stage');
    if(!box||!stage)return null;const r=box.getBoundingClientRect(),s=stage.getBoundingClientRect(),sp=box.querySelector('.spinner');
    return {box:{w:Math.round(r.width),h:Math.round(r.height),cx:Math.round(r.left+r.width/2),cy:Math.round(r.top+r.height/2)},stage:{w:Math.round(s.width),h:Math.round(s.height),cx:Math.round(s.left+s.width/2),cy:Math.round(s.top+s.height/2)},
      role:i.getAttribute('role'),live:i.getAttribute('aria-live'),busy:i.getAttribute('aria-busy'),text:i.textContent,spin:sp?getComputedStyle(sp).animationName:null,static:i.classList.contains('is-static')}})()`);
  const centred = (g) => !!g && Math.abs(g.box.cx - g.stage.cx) <= 4 && Math.abs(g.box.cy - g.stage.cy) <= 4 && g.box.h <= 64 && g.box.w <= Math.min(320, g.stage.w * 0.9);
  const ready = "document.querySelector('.unified-qc')?.dataset.qcPhase==='ready'";

  await h.signIn('eq', '/eq/fleet');
  env.control.delayPath = DELAYED; env.control.delayMs = DELAY;

  // ---- QC01 and RTG01 while the 3D view loads (scene read, manifest and model file each delayed)
  for (const width of [1440, 390]) {
    const height = width === 390 ? 844 : 960;
    await b.viewport(width, height, width === 390);
    for (const code of ['QC01', 'RTG01']) {
      if (!after && width === 390) continue; // the reproduction needs one width
      const key = `${code.toLowerCase()}-${width}`;
      b.clearEvents();
      await b.goto(`${env.ORIGIN}/eq-maintenance/eq/equipment/${assetOf(code).id}`);
      let pending = null, model = null;
      if (after) {
        // Stage 1: viewer code and scene/binding read (the pending model area); stage 2: manifest and model download (viewer section).
        if (await h.waitFor("document.querySelector('.model-area-pending [data-testid=\"model-loading\"]')", DELAY)) { pending = await indicatorGeometry(); await screenshot(`${key}-loading-binding`); }
        if (await h.waitFor("document.querySelector('.unified-qc[data-qc-phase=loading] [data-testid=\"model-loading\"]')", DELAY * 2)) { model = await indicatorGeometry(); await screenshot(`${key}-loading-model`); }
      } else {
        await h.waitFor("document.querySelector('.equipment-page .equipment-record-view')", DELAY);
        await b.wait(300);
        await screenshot(`${key}-loading`);
      }
      const isReady = await h.waitFor(`${ready}&&(globalThis.__EQ_QC_DIAG__?.frames??0)>0`, DELAY * 4 + 30000);
      await b.wait(400);
      const done = await b.eval(`({phase:document.querySelector('.unified-qc')?.dataset.qcPhase??null,canvas:!!document.querySelector('.qc-canvas'),frames:globalThis.__EQ_QC_DIAG__?.frames??0,indicator:!!document.querySelector('[data-testid="model-loading"]'),illustration:!!document.querySelector('.equipment-record-view .type-thumbnail, .equipment-record-view svg.eq-art')})`);
      await screenshot(`${key}-ready`);
      const all = await samples();
      const loading = all.filter((s) => s.phase !== 'ready');
      const summary = {
        samples: all.length, loadingSamples: loading.length, first: all[0], readyAt: all.find((s) => s.phase === 'ready')?.t ?? null,
        areas: [...new Set(all.map((s) => s.area))], illustration: all.filter((s) => s.illustration).length, illustrationAnywhere: all.filter((s) => s.illustrationAnywhere).length,
        empty: loading.filter((s) => !s.indicator && s.phase !== 'error' && s.area !== 'message').length, oldText: all.filter((s) => s.oldText).length,
        texts: [...new Set(all.map((s) => s.text).filter(Boolean))], pending, model, done,
      };
      result.states[key] = summary;
      if (!after) {
        check(`${key}: reproduced, the Fleet type illustration fills the model area while the 3D view loads`, summary.illustration > 0 && summary.oldText > 0, summary);
        check(`${key}: the 3D view then renders`, isReady && done.canvas, done);
        continue;
      }
      check(`${key}: the binding read shows the small centred indicator in the pending model area (role=status, aria-live, spinner turning)`,
        centred(pending) && pending.role === 'status' && pending.live === 'polite' && pending.text === 'Loading 3D model…' && pending.spin === 'spin' && !pending.static, pending);
      check(`${key}: the manifest and model download show the same indicator centred over the viewer stage`,
        centred(model) && model.role === 'status' && model.text === 'Loading 3D model…' && model.spin === 'spin', model);
      check(`${key}: from the first equipment render to ready, every sample shows the indicator; never the illustration, an empty area or the old placeholder text`,
        summary.loadingSamples > 20 && summary.empty === 0 && summary.illustration === 0 && summary.illustrationAnywhere === 0 && summary.oldText === 0
          && summary.texts.length === 1 && summary.texts[0] === 'Loading 3D model…' && summary.first.indicator, { ...summary, pending: undefined, model: undefined });
      check(`${key}: the 3D view then renders (canvas, frames) and the indicator goes`, isReady && done.canvas && done.frames > 0 && !done.indicator && !done.illustration, done);
      const errors = b.errors();
      result.console.push({ key, errors });
      check(`${key}: no browser console errors`, errors.length === 0, errors);
    }
  }

  if (after) {
    // ---- motion=off and reduced motion: the same indicator without rotation
    await b.viewport(1440, 960);
    b.clearEvents();
    await b.goto(`${env.ORIGIN}/eq-maintenance/eq/equipment/${assetOf('QC01').id}?motion=off`);
    await h.waitFor("document.querySelector('[data-testid=\"model-loading\"]')", DELAY);
    const off = await indicatorGeometry();
    await screenshot('qc01-1440-motion-off');
    check('motion=off: the indicator is shown still (no spinner animation)', centred(off) && off.static && off.spin === 'none' && off.text === 'Loading 3D model…', off);
    await h.waitFor(ready, DELAY * 4 + 30000);
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await b.goto(`${env.ORIGIN}/eq-maintenance/eq/equipment/${assetOf('RTG01').id}`);
    await h.waitFor("document.querySelector('[data-testid=\"model-loading\"]')", DELAY);
    const reduced = await indicatorGeometry();
    check('Reduced motion: the indicator is shown still (no spinner animation)', centred(reduced) && reduced.static && reduced.spin === 'none', reduced);
    await h.waitFor(ready, DELAY * 4 + 30000);
    await b.send('Emulation.setEmulatedMedia', { features: [] });
    const errors = b.errors();
    result.console.push({ key: 'motion', errors });
    check('motion=off / reduced motion: no browser console errors', errors.length === 0, errors);
  }

  // ---- unavailable model-area states: compact icon and message, never the illustration
  env.control.delayPath = null;
  const cases = [
    ['rtg-unbound', unboundRtg.id, '3D unavailable'],
    ['rtg-nomodel', noModelRtg.id, 'No verified model association'],
    ['qc-nomodel', noModelQc.id, 'No verified model association'],
    ['es', es.id, '3D view not available in stage 1'],
  ];
  for (const width of [1440, 390]) {
    await b.viewport(width, width === 390 ? 844 : 960, width === 390);
    for (const [name, id, heading] of cases) {
      if (!after && (width === 390 || name === 'qc-nomodel' || name === 'es')) continue;
      b.clearEvents();
      await b.goto(`${env.ORIGIN}/eq-maintenance/eq/equipment/${id}`);
      const shown = await h.waitFor(`[...document.querySelectorAll('section[aria-label="Model area"] h2')].some(e=>e.textContent===${JSON.stringify(heading)})`, 15000);
      await b.wait(300);
      const state = await b.eval(`(()=>{const a=document.querySelector('section[aria-label="Model area"]');return a?{heading:a.querySelector('h2')?.textContent??null,icon:!!a.querySelector('svg.icon.big'),
        illustration:!!document.querySelector('.equipment-page .type-thumbnail, .equipment-page svg.eq-art, .equipment-page [title*="illustration, not a model"]'),text:a.innerText.slice(0,300),
        actions:[...a.querySelectorAll('a,button')].map(e=>e.textContent.trim()),canvas:!!document.querySelector('.qc-canvas')}:null})()`);
      await screenshot(`${name}-${width}`);
      result.states[`${name}-${width}`] = state;
      if (!after) { check(`${name}-${width}: reproduced, the unavailable state shows the type illustration`, shown && state?.illustration, state); continue; }
      check(`${name}-${width}: "${heading}" shows the compact icon and its message, no illustration, no canvas`, shown && state.icon && !state.illustration && !state.canvas, state);
      const errors = b.errors();
      result.console.push({ key: `${name}-${width}`, errors });
      check(`${name}-${width}: no browser console errors`, errors.length === 0, errors);
    }
  }
  // The Fleet page cards keep their illustrations (U2-C15 item 3).
  await b.viewport(1440, 960);
  await b.goto(`${env.ORIGIN}/eq-maintenance/eq/fleet`);
  await h.waitFor("document.querySelectorAll('.eq-card svg.eq-art, a svg.eq-art').length > 0", 15000);
  const fleetArt = await b.eval("document.querySelectorAll('svg.eq-art').length");
  await screenshot('fleet-1440');
  check('Fleet cards keep their type illustrations', fleetArt > 10, { fleetArt });
} catch (error) {
  check('run completed', false, String(error?.stack ?? error).slice(0, 1500));
} finally {
  if (env) {
    try { env.control.delayPath = null; } catch { /* ignore */ }
    result.cleanup = await env.stop();
  }
  const passed = result.checks.filter((c) => c.pass).length;
  result.summary = { passed, total: result.checks.length };
  writeJson(path.join(out, `${stage}.json`), result);
  console.log(`${stage}: ${passed}/${result.checks.length}`);
  process.exit(passed === result.checks.length ? 0 : 1);
}
