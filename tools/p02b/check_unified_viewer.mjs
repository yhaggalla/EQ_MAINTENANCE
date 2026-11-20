// U1-C32: user-flow checks for the shared model viewer. Synthetic prototype, software WebGL.
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const base = process.argv[2] || 'http://127.0.0.1:5324/';
const out = process.argv[3] || 'docs/evidence/U1/unified-viewer';
fs.mkdirSync(out, { recursive: true });
const b = await launch({ port: 9384 }), results = [];
const ev = x => b.eval(x);
const waitReady = async () => { for (let i = 0; i < 80; i++) { if (await ev('!!window.EQ?.qc?.session?.ready')) return; await b.wait(150); } throw Error('viewer readiness timeout'); };
const go = async (id = '01', q = '') => { await b.goto(base + '?role=management#/eq/equipment/eq-qc-demo-' + id + '?' + q); await waitReady(); await b.wait(800); };
const step = async (id, fn) => { try { await fn(); results.push({ id, pass: true }); console.log('PASS ' + id); } catch (e) { results.push({ id, pass: false, error: e.message }); console.log('FAIL ' + id + ': ' + e.message); } };
const assert = (ok, message) => { if (!ok) throw Error(message); };
// U1-C77 check repair: the panel query and the canvas resize finish at variable times under software WebGL (0.3-1.1 s measured),
// so the steps wait for the condition (up to 5 s) instead of a fixed delay. The assertions are unchanged.
const until = async (expr, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(expr)) return true; await b.wait(100); } return false; };
const panelLoaded = () => until(`!document.querySelector('#tabpanel [aria-busy="true"]') && !/Loading /.test(document.querySelector('#tabpanel')?.textContent || 'Loading ')`);
const click = fk => b.click('[data-fk="' + fk + '"]' + (fk.startsWith('ti-') ? ' > .ti' : ''));
try {
  await b.viewport(1600, 1100);
  await step('01 shared model and single viewport', async () => {
    await go();
    assert(await ev(`(()=>{window.savedViewer=EQ.qc.session.viewer;window.savedRoot=savedViewer.root;return document.querySelectorAll('canvas').length===1&&document.querySelectorAll('[role=tree]').length===1&&document.querySelectorAll('[role=tablist]').length===1&&!document.querySelector('#scene-svg')&&savedViewer.checksumVerified})()`), 'single shared checked model');
    // U1-C85: a list row may keep its own record key and show a model part through modelPartKey (qc-tree.js); the
    // viewer's prepare() treats such a part as present, so the check accepts either an exact key or that mapping.
    const omitted = await ev(`EQ.qc.manifest.nodes.filter(n=>n.kind==='position').filter(n=>!EQ.positionsOf('eq-qc-demo-01').some(p=>p.state!=='deactivated'&&(p.key===n.key||EQ.qcTree.modelPartKey(p.key)===n.key))).map(n=>n.key)`);
    assert(omitted.length === 0, 'model position omitted from shared tree: ' + omitted.join(', '));
    await b.screenshot(out + '/3d-desktop.png', { fullPage: true });
  });
  await step('02 tree selection and all three panels survive display mode changes', async () => {
    await click('open-tree');
    await click('excel-only');
    // U1-C80: the QC tree has the Mechanism level: M House > Hoist Drive > Motor > Motor 2 (hoist.drive.motor.a)
    await click('ti-m-mhouse'); await click('ti-g-mhouse-hoist-drive'); await click('ti-s-mhouse-hoist-drive-motor'); await click('ti-pp-q01-007');
    for (const tab of ['spareParts', 'special', 'technical']) {
      await click('mode-technical');
      await click('tab-' + tab); await panelLoaded(); await b.wait(150);
      const before = await ev(`({part:EQ.route.query.part,text:document.querySelector('#tabpanel').textContent})`);
      await click('mode-overall'); await panelLoaded(); await b.wait(150);
      const same = await ev(`({part:EQ.route.query.part,text:document.querySelector('#tabpanel').textContent,same:EQ.qc.session.viewer===savedViewer&&EQ.qc.session.viewer.root===savedRoot,perspective:EQ.qc.session.viewer.camera.isPerspectiveCamera&&EQ.qc.session.viewer.controls.enableRotate})`);
      assert(before.part === 'pp-q01-007' && before.part === same.part && before.text === same.text && same.same && same.perspective, 'selection/panel/model mismatch: ' + tab);
    }
    await click('close-tree');
  });
  await step('03 3D orbit, pan, zoom and aspect ratio', async () => {
    await click('reset'); await b.wait(700);
    const distance = 'EQ.qc.session.viewer.camera.position.distanceTo(EQ.qc.session.viewer.controls.target)';
    const before = await ev(`(()=>{const v=EQ.qc.session.viewer;return {q:v.camera.quaternion.toArray(),r:v.renderer.domElement.getBoundingClientRect().toJSON()}})()`);
    const { x, y, width, height } = before.r;
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x + width/2, y: y + height/2, button: 'left', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + width/2 + 70, y: y + height/2 + 30, button: 'left', buttons: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + width/2 + 70, y: y + height/2 + 30, button: 'left' });
    assert(JSON.stringify(before.q) !== JSON.stringify(await ev('EQ.qc.session.viewer.camera.quaternion.toArray()')), 'orbit did not rotate');
    const beforeZoom = await ev(distance);
    await click('zoom-in');
    assert(await ev(distance) < beforeZoom, 'zoom control');
    const pos = await ev('EQ.qc.session.viewer.camera.position.toArray()');
    await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x + width/2, y: y + height/2, button: 'right', clickCount: 1 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x + width/2 + 70, y: y + height/2 + 30, button: 'right', buttons: 2 });
    await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x + width/2 + 70, y: y + height/2 + 30, button: 'right' });
    assert(JSON.stringify(pos) !== JSON.stringify(await ev('EQ.qc.session.viewer.camera.position.toArray()')), 'pan control');
    await click('reset');
    await b.viewport(1366, 768); await until(`(()=>{const v=EQ.qc.session.viewer;return Math.abs(v.camera.aspect-v.host.clientWidth/v.host.clientHeight)<0.01})()`);
    assert(await ev(`(()=>{const v=EQ.qc.session.viewer;return Math.abs(v.camera.aspect-v.host.clientWidth/v.host.clientHeight)<0.01})()`), 'distorted view after resize');
  });
  await step('04 scene label clicks drill down through tree and panel', async () => {
    await click('reset'); await b.wait(900);
    for (const wanted of ['m-mhouse', 'g-mhouse-hoist-drive', 's-mhouse-hoist-drive-motor', 'hoist.drive.motor.a']) { // U1-C80: mechanism level first
      let rect;
      // Read placed labels after camera/DOM updates; wall-clock sleeps can sample an intermediate focus frame.
      for (let attempt = 0; attempt < 40; attempt++) {
        rect = await ev(`(()=>{const v=EQ.qc.session.viewer;if(v._tween)return null;const p=v._placedLabels.find(p=>p.c.id===${JSON.stringify(wanted)});if(!p)return null;const r=v.renderer.domElement.getBoundingClientRect();return {x:r.x+p.r.x+p.r.w/2,y:r.y+p.r.y+p.r.h/2}})()`);
        if (rect) break;
        await b.wait(150);
      }
      assert(rect, 'label missing ' + wanted);
      await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...rect, button: 'left', clickCount: 1 });
      await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...rect, button: 'left', clickCount: 1 });
      await b.wait(900);
    }
    assert(await ev(`EQ.route.query.part==='pp-q01-007'&&document.querySelector('[data-fk="ti-pp-q01-007"]').getAttribute('aria-selected')==='true'`), 'scene/tree selection mismatch');
  });
  await step('05 technical isolation, labels, markers and reset retain 3D', async () => {
    await b.setValue('[data-fk="isolate-area"]', 'machinery-house'); await b.wait(500);
    assert(await ev(`EQ.qc.session.viewer.mode==='technical'&&EQ.qc.session.viewer.isolate==='container.machinery-house'`), 'isolation');
    // U1-C66: the on/off label toggle became three label modes; Selected only with nothing selected shows no labels
    await click('labels-selected'); await click('work');
    assert(await ev('EQ.eqUI.labelMode==="selected"&&!document.querySelector(".qc-label")&&EQ.qc.session.viewer.work.size===0'), 'toggle controls');
    await click('open-tree'); await click('close-tree');
    assert(await ev('EQ.eqUI.labelMode==="selected"&&!document.querySelector(".qc-label")&&EQ.qc.session.viewer.isolate!==null'), 'tree toggle changed display settings');
    await click('reset'); await b.wait(300);
    assert(await ev(`EQ.qc.session.viewer.camera.isPerspectiveCamera&&EQ.eqUI.labelMode==="key"&&!!document.querySelector(".qc-label")&&!EQ.route.query.part&&!EQ.qc.session.viewer.isolate`), 'Reset lost 3D');
  });
  await step('06 equipment-specific identity, direct URL and refresh', async () => {
    await go('02', 'view=flat&mode=technical&part=pp-q02-007&panel=technical');
    assert(await ev(`EQ.qc.session.viewer.camera.isPerspectiveCamera&&document.querySelector('#tabpanel').textContent.includes('pp-q02-007')&&!document.querySelector('#tabpanel').textContent.includes('pp-q01-007')`), 'equipment isolation');
    await b.send('Page.reload'); await waitReady();
    assert(await ev(`EQ.route.query.part==='pp-q02-007'&&EQ.qc.session.viewer.camera.isPerspectiveCamera`), 'reload');
    await go('01', 'view=flat&part=pp-q02-007');
    assert(await ev(`document.querySelector('main').textContent.includes('does not belong')&&!EQ.qc.session.viewer.selected.size`), 'cross-equipment part accepted');
  });
  await step('07 legacy P03 route resolves exact semantic key into shared page', async () => {
    await b.goto(new URL('qc/?eq=eq-qc-demo-02&part=pp-q02-049&view=side&panel=technical', base).href); await waitReady(); await b.wait(500);
    assert(await ev(`location.hash.includes('/eq/equipment/eq-qc-demo-02')&&EQ.qc.session.viewer.camera.isPerspectiveCamera&&EQ.pos(EQ.route.query.part).equipmentId==='eq-qc-demo-02'&&!EQ.route.query.pkey`), 'legacy route');
    await click('open-tree');
    await click('ti-m-trolley'); // U1-C80: component-list mechanism in place of mechanism 02 (C70: workbook assembly)
    assert(await ev(`EQ.route.query.grp==='m-trolley'&&!EQ.route.query.part`), 'legacy part stuck');
  });
  await step('08 phone, landscape and keyboard tree disclosure', async () => {
    await b.viewport(390, 844); await go('01');
    assert(await ev('document.scrollingElement.scrollWidth<=innerWidth'), 'phone horizontal overflow');
    await b.screenshot(out + '/3d-phone.png', { fullPage: true });
    await ev(`document.querySelector('[data-fk="open-tree"]').focus()`); await b.key('Enter'); await b.wait(300);
    assert(await ev(`document.querySelector('[data-fk="open-tree"]').getAttribute('aria-expanded')==='true'&&EQ.qc.session.viewer.camera.isPerspectiveCamera`), 'keyboard activation');
    await b.key('Escape');
    await b.viewport(844, 390); await b.wait(300);
    assert(await ev('document.scrollingElement.scrollWidth<=innerWidth'), 'landscape overflow');
  });
  await step('09 context loss recovery and lifecycle disposal', async () => {
    await ev(`EQ.qc.session.viewer.renderer.getContext().getExtension('WEBGL_lose_context').loseContext()`); await b.wait(300);
    assert(await ev(`document.querySelector('.qc-notice').textContent.includes('Graphics context lost')&&!!document.querySelector('[role=tree]')&&!!document.querySelector('#tabpanel')`), 'context fallback');
    await b.click('.qc-notice button'); await waitReady();
    await ev(`window.oldViewer=EQ.qc.session.viewer;EQ.nav('/eq/fleet',{})`); await b.wait(300);
    assert(await ev('oldViewer._disposed&&!EQ.qc.session&&!document.querySelector("canvas")'), 'viewer leak on exit');
  });
  await step('10 actual model load failure preserves records and retry succeeds', async () => {
    await b.send('Network.enable'); await b.send('Network.setBlockedURLs', { urls: ['*scene.glb'] });
    await b.viewport(1600, 1100); await b.goto(base + '#/eq/equipment/eq-qc-demo-01');
    for (let i = 0; i < 80; i++) { if (await ev(`!!document.querySelector('.qc-notice button') || !!window.EQ?.qc?.session?.ready`)) break; await b.wait(150); }
    const notice = await ev(`document.querySelector('.qc-notice')?.textContent`);
    assert(notice?.includes('could not be loaded') && await ev(`!!document.querySelector('[data-fk="open-tree"]') && !!document.querySelector('#tabpanel')`), 'load fallback: ' + notice);
    await b.send('Network.setBlockedURLs', { urls: [] }); await b.click('.qc-notice button'); await waitReady();
    b.clearEvents(); await click('mode-technical'); await b.wait(400);
    assert(!b.errors().length, 'browser error: ' + b.errors().join(';'));
  });
} finally { await b.close(); }
const noGpu = await launch({ port: 9387, gpu: 'none' });
try {
  await noGpu.goto(base + '#/eq/equipment/eq-qc-demo-01?view=flat'); await noGpu.wait(1500);
  const ok = await noGpu.eval(`document.querySelector('.qc-notice')?.textContent.includes('WebGL is unavailable')&&!!document.querySelector('[role=tree]')&&!!document.querySelector('#tabpanel')&&document.querySelectorAll('canvas').length===0`);
  results.push({ id: '11 actual WebGL unavailable keeps tree and information panels', pass: !!ok });
  console.log((ok ? 'PASS' : 'FAIL') + ' 11 actual WebGL unavailable');
} finally { await noGpu.close(); }
fs.writeFileSync(out + '/viewer-checks.json', JSON.stringify({ base, results }, null, 2));
console.log(results.filter(r => r.pass).length + '/' + results.length + ' PASS');
process.exitCode = results.every(r => r.pass) ? 0 : 1;
