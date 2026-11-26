// Repair-U2i (U2-C09..C12): real host and Chrome against a task-owned, marked disposable database (tools/p11/harness.mjs).
//   node tools/repair-u2i/verify-viewer.mjs <out> before|after
// "before" runs against the HEAD web build (reproduction screenshots and label placement only); "after" against the repaired build and
// checks: area labels on their own areas (M House on the machinery house by screen position, RTG 04 Gantry on a bogie), spare-part
// framing (equipment panel, spare register, job line; same fit as the tree; No visual keeps the camera), Reset clearing selection after a
// label, a spare or an isolation (QC and RTG, 3D and Flat), and the RTG tyres standing on the yard (3D, low orbit and Flat).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv, writeJson } from '../p11/harness.mjs';

const [out, stage] = process.argv.slice(2);
assert(out && ['before', 'after'].includes(stage) && process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT
  && /^EqU2i[\w.-]*$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated outputs and a task-owned EqU2i LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const after = stage === 'after';
const result = { stage, checks: [], overviews: {}, camera: {}, ground: {}, console: [] };
const check = (name, pass, detail) => {
  result.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
};
const probe = (expression) => `(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;return p?(${expression}):null})()`;
const readManifest = (model) => JSON.parse(fs.readFileSync(path.join(root, 'artifacts', 'models', model, '1', 'manifest.json'), 'utf8'));
const ready = "document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'";
const settled = `${ready}&&${probe('!p.transitioning()')}`;
const clear = "['main','sub','grp','part','container','area','focus'].every(key=>!new URLSearchParams(location.search).has(key))";
const near = (first, second, limit = 0.05) => !!first && !!second && Math.hypot(...first.map((value, index) => value - second[index])) < limit;
const within = (xyz, bounds, tolerance = 0.3) => !!bounds && xyz.every((value, axis) => value >= bounds.min[axis] - tolerance && value <= bounds.max[axis] + tolerance);
const inRect = (point, rect, pad = 2) => !!rect && point.x >= rect.x0 - pad && point.x <= rect.x1 + pad && point.y >= rect.y0 - pad && point.y <= rect.y1 + pad;
const rectDistance = (box, point) => Math.hypot(Math.max(box.x - point.x, 0, point.x - (box.x + box.w)), Math.max(box.y - point.y, 0, point.y - (box.y + box.h)));
let env;
try {
  env = await startEnv({ tag: 'U2iViewer', portalPort: 5951, hostPort: 5952, displaySuffix: '' });
  env.cli('seed-fixtures');
  const seed = env.cli('seed-demo');
  check('Demo seed binds 14 QC and 46 RTG', seed.outcome === 'applied' && seed.sceneBindings?.QC === 14 && seed.sceneBindings?.RTG === 46, seed.sceneBindings);
  const fleet = await env.need('eq', 'GET', '/fleet');
  const equipment = [];
  for (const [code, partKey, unboundKey] of [['QC01', 'hoist.drive.motor.a', 'hoist.drive.gearbox.a'], ['RTG01', 'gantry.tyre.left.front.outer', 'gantry.tyre.set.a']]) {
    const asset = fleet.groups.flatMap((group) => group.items).find((item) => item.code === code);
    const url = `/equipment/${asset.id}`;
    const binding = await env.need('eq', 'GET', `${url}/scene`);
    const manifest = readManifest(binding.modelCode);
    const hierarchy = await env.need('eq', 'GET', `${url}/hierarchy`);
    const positions = hierarchy.mains.flatMap((main) => main.subs.flatMap((sub) => sub.positions));
    const part = binding.entries.find((entry) => entry.nodeKey === partKey).partPositionId;
    const unbound = positions.find((position) => position.semanticKey === unboundKey).id;
    assert(binding.noVisualPositionIds.includes(unbound), `${code} ${unboundKey} must be a No visual position`);
    const workbookItems = (groups) => groups.flatMap((group) => [...group.items, ...workbookItems(group.groups)]);
    const treeName = workbookItems(hierarchy.workbook ?? []).find((item) => item.positionId === part)?.name ?? positions.find((position) => position.id === part).displayName;
    equipment.push({ code, id: asset.id, url, part, partKey, unbound, manifest, treeName });
    if (after) {
      // The demo registers QC01 motor A; the RTG01 demo spares are records-only, so the bound tyre is registered here (Admin, task DB).
      const register = await env.need('eq', 'GET', `${url}/current-state/spare-parts?scope=equipment`);
      if (!register.rows.some((row) => row.position.id === part)) {
        const types = await env.need('eq', 'GET', '/spare-part-types');
        const type = types.find((row) => row.active && row.code === 'tyre-set') ?? types.find((row) => row.active);
        await env.need('admin', 'POST', `${url}/spare-parts`, { positionId: part, sparePartTypeId: type.id, condition: 'original', itemDescription: `${code} U2i bound tyre` }, 201);
      }
    }
  }
  const [qc, rtg] = equipment;

  const b = await env.browser({ port: 9551, gpu: 'swiftshader', width: 1440, height: 960 });
  result.browser = b.browser;
  const h = env.helpers(b);
  const screenshot = async (name) => {
    await b.eval('scrollTo(0,0)');
    await b.wait(250);
    await b.screenshot(path.join(out, 'screens', `${stage}-${name}.png`));
  };
  const mouse = (x, y, type, buttons = 1) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  const clickAt = async ({ x, y }) => { await mouse(x, y, 'mousePressed'); await mouse(x, y, 'mouseReleased', 0); };
  const drag = async (from, to) => {
    await mouse(from.x, from.y, 'mousePressed');
    for (let i = 1; i <= 12; i++) await mouse(from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12, 'mouseMoved');
    await mouse(to.x, to.y, 'mouseReleased', 0);
  };
  // Page controls (panel lines, tabs, links, toolbar buttons) are clicked as DOM elements once rendered with a size: a coordinate click
  // can land beside them while the phone drawer slides or the page settles. The canvas (labels, picks, orbit) gets real mouse events.
  async function clickVisible(selector) {
    const shown = await b.eval(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)return false;
      element.scrollIntoView({block:'center'});const rect=element.getBoundingClientRect();return rect.width>0&&rect.height>0;})()`);
    assert(shown, `Missing or hidden ${selector}`);
    await b.click(selector);
  }
  const canvasCentre = () => b.eval("(()=>{const c=document.querySelector('.qc-canvas');c.scrollIntoView({block:'center'});const r=c.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,h:r.height};})()");
  const camera = () => b.eval(probe('p.camera()'));
  const phone = () => b.eval('innerWidth < 1280');
  const details = async (open) => {
    if (!await phone()) return;
    await clickVisible(open ? 'button[aria-controls="equipment-details"]' : 'button[aria-label="Close details"]');
    assert(await h.waitFor(`document.querySelector('#equipment-details').classList.contains('open')===${open}`, 5000));
    await b.wait(350); // the drawer's 0.2 s slide
  };
  const technicalTab = async () => {
    await details(true); await clickVisible('#tab-technical');
    assert(await h.waitFor("document.querySelector('#tab-technical')?.getAttribute('aria-selected')==='true'&&new URLSearchParams(location.search).get('panel')==='technical'", 5000));
    await details(false);
  };
  const go = async (route) => { await h.go(route); assert(await h.waitFor(settled, 45000), `${route} viewer did not become ready`); };
  const clickLabel = async (prefix) => {
    await b.eval("document.querySelector('.qc-canvas').scrollIntoView({block:'center'})");
    // Labels are laid out on the next rendered frame after the selection/label state settles.
    await h.waitFor(probe(`p.labels().some(label=>label.text.startsWith(${JSON.stringify(prefix ?? '')}))`), 5000);
    const placed = await b.eval(probe(`p.labels().find(label=>label.text.startsWith(${JSON.stringify(prefix ?? '')}))`));
    if (!placed) result.missingLabel = { prefix, labels: await b.eval(probe('p.labels().map(label=>label.text)')), search: await b.eval('location.search') };
    assert(placed, `Expected a placed label ${prefix ?? ''}`);
    await clickAt({ x: placed.x + placed.w / 2, y: placed.y + placed.h / 2 });
    return placed.text;
  };
  const reset = () => clickVisible('button[title="Reset view"]');
  const verifyReset = async (name, home, preserved = 'true') => {
    await reset();
    const restored = await h.waitFor(`${clear}&&${settled}&&${probe('p.selected().length===0&&!p.container()&&!p.isolate()')}&&!document.querySelector('nav[aria-label="Selection breadcrumb"]')`);
    const state = await camera();
    const keyParts = await b.eval("[...document.querySelectorAll('.label-seg button')].find(x=>x.textContent==='Key parts')?.getAttribute('aria-pressed')==='true'");
    check(name, restored && keyParts && near(state.target, home.target) && near(state.position, home.position) && await b.eval(preserved), { state, home, search: await b.eval('location.search') });
  };
  const framed = async (item, home, name) => {
    const fit = await h.waitFor(`${settled}&&${probe(`p.selected().includes(${JSON.stringify(item.partKey)})`)}&&new URLSearchParams(location.search).get('part')===${JSON.stringify(item.part)}`, 20000);
    const bounds = await b.eval(probe(`p.bounds(${JSON.stringify(item.partKey)})`));
    const close = await camera();
    const centre = bounds?.min.map((value, axis) => (value + bounds.max[axis]) / 2);
    result.camera[name] = { home, close, centre, bounds, search: await b.eval('location.search') };
    check(name, fit && near(close?.target, centre) && close.distance < home.distance * 0.55, result.camera[name]);
    return close;
  };
  const row = (id) => `.sp-row[data-pos="${id}"] button.sp-line`;
  const selectInTree = async (item) => {
    await clickVisible('.mechanism-toggle');
    await b.setValue('#tf', item.treeName);
    const treePart = `#equipment-mechanisms [data-position-id="${item.part}"]`;
    for (let i = 0; i < 6 && !await b.eval(`!!document.querySelector(${JSON.stringify(treePart)})`); i++) {
      await b.eval("document.querySelector('#equipment-mechanisms [role=treeitem][aria-expanded=false] > .ti > .twist')?.click()");
    }
    await b.click(`${treePart} > .ti`);
    await b.click('[aria-label="Collapse mechanisms"]');
  };

  await h.signIn('eq', `/eq${qc.url}`);
  for (const width of [1440, 390]) {
    await b.viewport(width, width === 390 ? 844 : 960, width === 390);
    b.clearEvents();
    for (const item of equipment) {
      const route = `/eq${item.url}`;
      const key = `${item.code.toLowerCase()}-${width}`;
      // ---- U2-C09: overview labels in Overall and Technical
      for (const mode of ['overall', 'technical']) {
        await go(`${route}?mode=${mode}`);
        await screenshot(`${key}-${mode}`);
        const labels = await b.eval(probe('p.labels()'));
        const areaKey = item.code === 'QC01' ? 'container.machinery-house' : 'container.bogie.right.front';
        const labelText = item.code === 'QC01' ? 'M House' : '04 Gantry';
        const areaCentre = await b.eval(probe(`p.project(${JSON.stringify(areaKey)})`));
        const areaLabel = labels.find((label) => label.text.startsWith(labelText));
        const record = { labels, areaKey, areaCentre, areaLabel };
        result.overviews[`${key}-${mode}`] = record;
        check(`${key} ${mode}: overview labels render without page overflow`, labels.length > 0 && await b.eval('document.documentElement.scrollWidth <= innerWidth + 1'));
        if (!after) {
          // Reproduction (HEAD build): distance from the label's attachment edge to the projected centre of its area.
          if (areaLabel && areaCentre) record.labelToAreaPx = Math.round(Math.hypot(areaLabel.x + areaLabel.w / 2 - areaCentre.x, areaLabel.y + areaLabel.h - areaCentre.y));
          if (item.code === 'QC01' && mode === 'overall' && width === 1440) {
            check(`${key} ${mode}: reproduced, the M House label is ${record.labelToAreaPx} px from the machinery house`, record.labelToAreaPx > 80, record);
          }
          continue;
        }
        const anchors = await b.eval(probe('p.labelAnchors()'));
        const areaRect = await b.eval(probe(`p.screenRect(${JSON.stringify(areaKey)})`));
        Object.assign(record, { anchors, areaRect });
        const own = anchors.map((anchor) => ({ id: anchor.id, keys: anchor.keys.slice(0, 3), world: anchor.world,
          valid: anchor.keys.some((nodeKey) => within(anchor.world, item.manifest.nodes.find((node) => node.key === nodeKey)?.bounds)) }));
        check(`${key} ${mode}: every displayed overview label is anchored on its own area geometry`, anchors.length === labels.length && own.every((entry) => entry.valid), own);
        const anchor = anchors.find((entry) => entry.keys.join() === areaKey);
        const labelGap = areaLabel && anchor ? Math.round(rectDistance(areaLabel, anchor)) : null;
        check(`${key} ${mode}: the ${labelText} label sits on ${areaKey} by screen position (anchor inside its projected box, label ${labelGap} px from it)`,
          areaLabel && anchor && inRect(anchor, areaRect) && labelGap < 70, { anchor, areaRect, areaLabel });
        if (item.code === 'QC01') check(`${key} ${mode}: QC keeps its quay/sea context, no RTG yard`, await b.eval(probe('p.yard()===null')));
      }

      // ---- U2-C12: RTG standing on the yard in 3D (also from a low orbit) and Flat
      if (item.code === 'RTG01') {
        const tyreKeys = item.manifest.nodes.filter((node) => node.kind === 'position' && node.key.startsWith('gantry.tyre.')).map((node) => node.key);
        const ground = () => b.eval(probe(`({yard:p.yard(), tyres:${JSON.stringify(tyreKeys)}.map(key=>p.bounds(key))})`));
        const stands = ({ yard, tyres }) => !!yard && tyres.length === 8 && tyres.every((tyre) => tyre && Math.abs(tyre.min[1] - yard.max[1]) < 0.001
          && [0, 2].every((axis) => tyre.min[axis] > yard.min[axis] && tyre.max[axis] < yard.max[axis]));
        if (after) {
          await go(route);
          const direct = await ground();
          // Dragging upwards lowers the orbit camera (OrbitControls); two full-height drags would take it far below the horizon.
          const centre = await canvasCentre();
          await drag({ x: centre.x - 30, y: centre.y + centre.h / 2 - 12 }, { x: centre.x + 30, y: centre.y - centre.h / 2 + 12 });
          await drag({ x: centre.x + 30, y: centre.y + centre.h / 2 - 12 }, { x: centre.x - 30, y: centre.y - centre.h / 2 + 12 });
          await b.wait(300);
          const low = await camera();
          await screenshot(`${key}-low-orbit`);
          const lowGround = await ground();
          result.ground[`${key}-3d`] = { direct, low, lowGround };
          check(`${key} 3D: all eight tyres stand on the yard (contact within 1 mm, inside its extent)`, stands(direct), direct);
          check(`${key} 3D: a downward orbit stops at the horizon (camera not below its target) and the tyres still stand on the yard`,
            low.position[1] >= low.target[1] - 1e-6 && stands(lowGround) && JSON.stringify(lowGround) === JSON.stringify(direct), low);
        }
        await go(`${route}?view=flat`);
        assert(await h.waitFor(probe('p.camera().orthographic'), 15000));
        await screenshot(`${key}-flat`);
        if (after) {
          const flatGround = await ground();
          result.ground[`${key}-flat`] = flatGround;
          check(`${key} Flat: all eight tyres stand on the yard`, stands(flatGround), flatGround);
          await go(`${route}?view=flat&mode=technical&panel=technical`);
          const home = await camera();
          const label = await clickLabel('04 Gantry');
          check(`${key} Flat: clicking the ${label} label selects its mechanism`, await h.waitFor(`${probe('p.selected().length>0')}&&new URLSearchParams(location.search).has('main')`));
          await technicalTab();
          await verifyReset(`${key} Flat: Reset clears the label selection and keeps Flat, Technical and the Technical tab`, home,
            "new URLSearchParams(location.search).get('view')==='flat'&&globalThis.__EQ_QC_DIAG__.probe.mode()==='technical'&&globalThis.__EQ_QC_DIAG__.probe.camera().orthographic&&document.querySelector('#tab-technical')?.getAttribute('aria-selected')==='true'");
        }
      }
      if (!after) continue;

      // ---- U2-C10: a spare line frames its part; U2-C11: Reset clears it
      await go(route);
      const home = await camera();
      await details(true);
      assert(await h.waitFor(`document.querySelector(${JSON.stringify(row(item.part))})`));
      await clickVisible(row(item.part));
      await framed(item, home, `${key}: equipment spare-line click selects and frames the part close up`);
      check(`${key}: the clicked spare line opens its current record`, await h.waitFor(`document.querySelector(${JSON.stringify(row(item.part))})?.getAttribute('aria-expanded')==='true'`));
      await details(false);
      await screenshot(`${key}-spare-close`);
      await b.clickText('.label-seg button', 'Selected only');
      await verifyReset(`${key}: Reset clears the selected spare, restores Key parts and the whole-equipment view`, home);

      if (width === 1440) {
        // Same fit as the mechanism tree: from the same Technical home, the spare click and the tree selection end at the same camera.
        await go(`${route}?mode=technical`);
        const technicalHome = await camera();
        assert(await h.waitFor(`document.querySelector(${JSON.stringify(row(item.part))})`));
        await clickVisible(row(item.part));
        const fromSpare = await framed(item, technicalHome, `${key} Technical: spare-line fit`);
        await verifyReset(`${key} Technical: Reset after the spare keeps Technical`, technicalHome, "globalThis.__EQ_QC_DIAG__.probe.mode()==='technical'");
        await selectInTree(item);
        const fromTree = await framed(item, technicalHome, `${key} Technical: tree fit of the same part`);
        check(`${key}: the spare-line close view equals the mechanism-tree close view`, near(fromSpare.target, fromTree.target, 0.01) && near(fromSpare.position, fromTree.position, 0.01), { fromSpare, fromTree });
        await verifyReset(`${key} Technical: Reset after the tree selection`, technicalHome, "globalThis.__EQ_QC_DIAG__.probe.mode()==='technical'");
      }

      // No visual: records only, the camera stays where the user left it.
      await go(route);
      await clickVisible('button[aria-label="Zoom in"]');
      await b.wait(200);
      const zoomed = await camera();
      await details(true);
      await clickVisible(row(item.unbound));
      const noVisual = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(item.unbound)}&&document.querySelector('.qc-notice')?.textContent.includes('no visual binding')`);
      await b.wait(800);
      const still = await camera();
      const opened = await h.waitFor(`document.querySelector(${JSON.stringify(row(item.unbound))})?.getAttribute('aria-expanded')==='true'`, 5000);
      const state = await b.eval(`({search:location.search,notice:document.querySelector('.qc-notice')?.textContent??null,line:document.querySelector(${JSON.stringify(row(item.unbound))})?.getAttribute('aria-expanded')??null,selected:globalThis.__EQ_QC_DIAG__.probe.selected()})`);
      await screenshot(`${key}-no-visual`);
      check(`${key}: a No visual spare opens its record without moving the camera`, noVisual && opened && near(still.position, zoomed.position) && near(still.target, zoomed.target), { zoomed, still, noVisual, opened, state });
      await details(false);

      // A label click in the 3D view, then Reset.
      await go(route);
      const label = await clickLabel(item.code === 'QC01' ? 'M House' : '04 Gantry');
      check(`${key}: clicking the ${label} label selects its area`, await h.waitFor(`${probe('p.selected().length>0')}&&!(${clear})`));
      await screenshot(`${key}-label-selected`);
      await verifyReset(`${key}: Reset after a label click clears the selection and returns to the whole equipment`, home);

      // A part picked in the 3D canvas, then Reset.
      await go(route);
      const pick = await b.eval(probe(`(()=>{const pt=p.project(${JSON.stringify(item.code === 'QC01' ? 'trolley.frame' : 'gantry.tyre.right.front.outer')});return pt&&p.pick(pt.x,pt.y)?pt:null})()`));
      if (pick) {
        await clickAt(pick);
        check(`${key}: a 3D pick selects a part`, await h.waitFor(`new URLSearchParams(location.search).has('part')||new URLSearchParams(location.search).has('container')`));
        await verifyReset(`${key}: Reset after a 3D pick clears it`, home);
      }

      // An isolated area, then Reset (Technical and the active tab stay).
      const areaName = item.code === 'QC01' ? 'machinery-house' : 'bogie.left.front';
      await go(`${route}?mode=technical&panel=technical`);
      const technicalHome = await camera();
      await b.setValue('select[aria-label="Isolate area"]', areaName);
      check(`${key}: area isolation is active before Reset`, await h.waitFor(`${probe(`p.isolate()==='container.${areaName}'`)}&&${settled}`));
      await technicalTab();
      await verifyReset(`${key}: Reset clears the isolation, keeps Technical and the Technical tab`, technicalHome,
        "document.querySelector('#tab-technical')?.getAttribute('aria-selected')==='true'&&globalThis.__EQ_QC_DIAG__.probe.mode()==='technical'");

      if (width === 1440) {
        await h.go('/eq/jobs/spare-parts');
        const link = `a[href*="part=${item.part}&panel=spareParts&focus=part"]`;
        assert(await h.waitFor(`document.querySelector(${JSON.stringify(link)})`, 20000), 'spare register link');
        await clickVisible(link);
        await framed(item, home, `${key}: spare-register link opens the equipment and frames the same part`);
      }
    }
    const errors = b.errors();
    result.console.push({ width, errors });
    check(`${width}px: no browser console errors`, errors.length === 0, errors);
  }

  if (after) {
    // A replacement line on a job record links to the equipment with the part in focus: QC01 motor A is Technical-only.
    await b.viewport(1440, 960);
    b.clearEvents();
    const jobs = (await env.need('eq', 'GET', '/jobs?q=' + encodeURIComponent('Replace main hoist motor A'))).items;
    const job = jobs.find((entry) => entry.equipment?.code === 'QC01') ?? jobs[0];
    await go(`/eq${qc.url}`);
    const home = await camera();
    await h.go(`/eq/jobs/special/${job.id}`);
    const link = `a[href*="part=${qc.part}&focus=part"]`;
    assert(await h.waitFor(`document.querySelector(${JSON.stringify(link)})`, 20000), 'job line link');
    await clickVisible(link);
    await framed(qc, home, 'QC01: a job replacement-line link reveals the Technical-only part and frames it');
    check('QC01: the job link switched the view to Technical', await b.eval(probe("p.mode()==='technical'")));
    check('Job link: no browser console errors', b.errors().length === 0, b.errors());
  }
} catch (error) {
  check('Walkthrough completed', false, error.stack);
} finally {
  if (env) {
    result.cleanup = await env.stop();
    check('Dedicated database and protected store removed', result.cleanup.dropped && result.cleanup.storageRemoved);
  }
  writeJson(path.join(out, `${stage}.json`), result);
}
assert(result.checks.every((item) => item.pass), `See ${stage}.json for failed checks.`);
