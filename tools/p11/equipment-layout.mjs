import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { startEnv } from './harness.mjs';
import { reconcileQc } from './qc-register-reconcile.mjs';

assert(process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT && /^EqU2(?:p[RTUV]|[wxz]U|y2U|aaU|ae)[\w.-]+$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated build outputs and a task-owned layout LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const output = process.argv[2];
if (output) fs.mkdirSync(output, { recursive: true });
let cleanup;
const env = await startEnv({ tag: 'U2rLayout', portalPort: Number(process.env.EQ_PORTAL_PORT ?? 5981), hostPort: Number(process.env.EQ_HOST_PORT ?? 5982), displaySuffix: '' });
try {
  env.cli('seed-fixtures');
  env.cli('seed-demo');
  const fleet = await env.need('eq', 'GET', '/fleet');
  const equipment = fleet.groups.flatMap(group => group.items);
  const qc = equipment.find(item => item.code === 'QC01');
  const route = `/eq/equipment/${qc.id}`;
  await reconcileQc(env, equipment);
  const repeated = env.cli('import-qc-parts');
  assert.equal(repeated.outcome, 'unchanged');
  assert(repeated.equipment.every(item => item.existing === 341 && item.new === 0 && item.retired === 0 && item.refreshed === 0 && item.remapped === 0));
  const browser = await env.browser({ port: Number(process.env.EQ_CHROME_PORT ?? 9581), gpu: 'swiftshader', width: 1440, height: 960 });
  const { signIn, go, waitFor } = env.helpers(browser);
  const ready = "document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'";
  const leaf = `Array.from(document.querySelectorAll('#equipment-mechanisms .ti')).find(node => node.textContent.includes('Trolley wheel 01'))`;
  const click = selector => browser.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const evidence = new Set(['jobs-card-visibility-1440', 'qc01-tree-current-1440', 'qc01-part-technical-1440', 'jobs-add-spare-1440', 'admin-hierarchy-1440', 'qc01-history-1440', 'qc01-spare-colours-1440', 'rtg01-spare-colours-1440', 'admin-preview-qc-1440']);
  const screenshot = async name => { if (output && evidence.has(name)) await browser.screenshot(path.join(output, `${name}.png`)); };
  const buttonText = label => `[...document.querySelectorAll('button')].find(button => button.textContent.trim() === ${JSON.stringify(label)})`;
  if (process.env.EQ_U2W_SCREEN_DIR) {
    const capture = name => browser.screenshot(path.join(process.env.EQ_U2W_SCREEN_DIR, `${name}-1440.png`));
    const pressed = text => `${buttonText(text)}?.getAttribute('aria-pressed') === 'true'`;
    const probe = 'window.__EQ_QC_DIAG__?.probe';
    const checkTags = async (item, expectHidden) => {
      const scene = await env.need('eq', 'GET', `/equipment/${item.id}/scene`);
      const rows = (await env.need('eq', 'GET', `/equipment/${item.id}/current-state/spare-parts?scope=equipment`)).rows;
      const flags = rows.filter(row => row.flag === 'overdue' || row.flag === 'dueSoon');
      const boundFlags = flags.filter(row => scene.entries.some(entry => entry.partPositionId === row.position.id));
      const flagLabels = "[...document.querySelectorAll('.qc-label[data-flag]')]";
      assert(boundFlags.length > 0);
      assert(await waitFor(`${ready} && ${flagLabels}.length >= ${boundFlags.length}`, 45000));
      assert.equal(await browser.eval(`${probe}.mode()`), 'overall');
      const anchored = await browser.eval(`${flagLabels}.filter(node => node.classList.contains('hidden-in-mode')).map(node => node.dataset.id)`);
      if (expectHidden) assert(anchored.length > 0);
      await browser.eval(`${buttonText('Selection')}.click()`);
      assert(await waitFor(`${pressed('Selection')} && ${flagLabels}.length >= ${boundFlags.length}`));
      if (expectHidden) {
        await browser.eval(`${buttonText('Key parts')}.click()`);
        assert(await waitFor(pressed('Key parts')));
        assert(await browser.eval(`getComputedStyle(${buttonText('Key parts')}).color === 'rgb(255, 255, 255)'`));
        await capture('qc-label-bar');
        await capture('qc-overall-hidden-spare-tags');
        const point = await browser.eval(`(() => { const rect = document.querySelector('.qc-label.hidden-in-mode[data-flag]').getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()`);
        await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
        await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
        assert(await waitFor(`${pressed('Selected only')} && ${probe}?.mode() === 'technical' && !${probe}?.transitioning() && document.querySelectorAll('.qc-label.sel').length === 1 && ${flagLabels}.length === 0`));
        await capture('qc-selected-only');
        await browser.eval(`${buttonText('Reset')}.click()`);
        assert(await waitFor(pressed('Key parts')));
      }
      console.log(`U2w ${item.code}: ${boundFlags.length} bound flags, ${anchored.length} hidden anchors in Overall; Key parts and Selection checked.`);
    };
    await signIn('eq', route);
    await checkTags(qc, true);
    await go(`${route}?container=machinery-house`);
    assert(await waitFor(`${ready} && document.querySelector('.unified-qc').dataset.modelVersion === '3' && ${probe}?.container() === 'container.machinery-house' && !${probe}?.transitioning()`, 45000));
    await browser.eval(`${buttonText('Selected only')}.click()`);
    const camera = await browser.eval(`${probe}.camera()`);
    assert(camera.position[2] > camera.target[2], 'Expected a view of the SAGT (+Z) end wall');
    await capture('qc-sagt-logo');
    const rtg = equipment.find(item => item.code === 'RTG01');
    await go(`/eq/equipment/${rtg.id}`);
    await checkTags(rtg, false);
    console.log('PASS: U2w labels, hidden tag click, reset and QC version 3 SAGT-side evidence.');
  }
  if (process.env.EQ_U2AA_SCREEN_DIR) {
    // Repair-U2aa (U2-C60, D-511; D-513): hidden-part labels in Overall carry no "Technical" word. Repair-U2ae (D-544): a freshly seeded QC
    // ends on scene version 4 (bound on version 3, moved after the workbook import).
    const probe = 'window.__EQ_QC_DIAG__?.probe';
    const hiddenLabels = "[...document.querySelectorAll('.qc-label.hidden-in-mode')]";
    await signIn('eq', route);
    assert(await waitFor(`${ready} && document.querySelector('.unified-qc').dataset.modelVersion === '4' && ${probe}?.mode() === 'overall' && ${hiddenLabels}.length > 0 && !${probe}?.transitioning()`, 45000), 'Expected QC01 on scene version 4 with hidden-part labels in Overall');
    const labels = await browser.eval(`${hiddenLabels}.map(node => ({ text: node.textContent, badges: [...node.querySelectorAll('.qc-badge')].map(b => b.textContent), title: node.title, edge: node.classList.contains('edge'), dashed: getComputedStyle(node).borderStyle }))`);
    assert(labels.every(label => !label.text.includes('Technical') && !label.badges.includes('Technical')), 'Hidden-part labels must not carry the word Technical');
    // off-screen (edge) labels keep their dotted border; every other hidden-part label stays dashed
    assert(labels.some(label => !label.edge) && labels.every(label => label.edge || label.dashed.includes('dashed')), `Hidden-part labels keep the dashed border: ${JSON.stringify(labels.slice(0, 5))}`);
    await browser.screenshot(path.join(process.env.EQ_U2AA_SCREEN_DIR, 'qc-overall-hidden-label-no-technical-1440.png'));
    const point = await browser.eval(`(() => { const rect = document.querySelector('.qc-label.hidden-in-mode').getBoundingClientRect(); return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }; })()`);
    await browser.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...point, button: 'left', clickCount: 1 });
    await browser.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...point, button: 'left', clickCount: 1 });
    assert(await waitFor(`${probe}?.mode() === 'technical' && !${probe}?.transitioning() && document.querySelectorAll('.qc-label.sel').length === 1`), 'Clicking a hidden-part label opens Technical and selects the part');
    await browser.eval(`${buttonText('Reset')}.click()`);
    await browser.eval(`${buttonText('Overall')}?.click()`);
    console.log(`PASS: U2aa ${labels.length} hidden-part labels in Overall without "Technical" (dashed; example "${labels[0].text}"), click opens Technical; QC01 on scene version 4.`);
  }
  const pickGroup = async (label, group) => {
    const control = `[...document.querySelectorAll('#add-major-component label')].find(field => field.firstElementChild.textContent === ${JSON.stringify(label)})?.querySelector('select,[role=combobox]')`;
    assert(await waitFor(`${control} && !(${control}).disabled`), `${label} should be available`);
    const selector = `[aria-labelledby=${JSON.stringify(await browser.eval(`(${control}).getAttribute('aria-labelledby')`))}]`;
    if (await browser.eval(`(${control}).tagName === 'SELECT'`)) {
      assert(await waitFor(`[...(${control}).options].some(option => option.value === ${JSON.stringify(group.id)})`));
      await browser.setValue(selector, group.id);
      assert(await waitFor(`(${control}).value === ${JSON.stringify(group.id)}`));
    } else {
      await click(selector);
      const option = `[...document.querySelectorAll('[role=listbox] [role=option]')].find(item => item.textContent.trim() === ${JSON.stringify(group.name)})`;
      assert(await waitFor(option));
      await browser.eval(`${option}.click()`);
      assert(await waitFor(`(${control}).value === ${JSON.stringify(group.name)}`));
    }
  };
  await signIn('eq', `/eq/jobs/spare-parts?equipment=${qc.id}`);
  assert(await waitFor(buttonText('Add major component'), 45000), await browser.eval("location.pathname + ' | ' + document.body.innerText.slice(0, 400)"));
  await browser.eval(`${buttonText('Add major component')}.click()`);
  assert(await waitFor("document.querySelector('dialog[open] #add-major-component')?.textContent.includes('Major Component')"));
  const hierarchy = (await env.need('eq', 'GET', `/equipment/${qc.id}/component-groups`)).groups;
  const mechanism = hierarchy.find(group => group.level === 1 && group.available && /trolley/i.test(group.name));
  const assembly = hierarchy.find(group => group.parentId === mechanism?.id && group.available);
  const subAssembly = hierarchy.find(group => group.parentId === assembly?.id && group.available);
  assert(mechanism && assembly && subAssembly);
  for (const [label, group] of [['Mechanism', mechanism], ['Major Assembly', assembly], ['Sub Assembly', subAssembly]]) await pickGroup(label, group);
  await screenshot('jobs-add-spare-1440');
  await signIn('admin', '/admin/eq/component-hierarchy');
  assert(await waitFor("document.querySelector('h1')?.textContent === 'Component hierarchy' && document.querySelector('tbody')?.textContent.includes('Trolley')"), await browser.eval("document.body.innerText.slice(-850)"));
  await screenshot('admin-hierarchy-1440');
  await browser.eval(`${buttonText('Preview QC workbook')}.click()`);
  assert(await waitFor("document.querySelectorAll('dialog[open] tbody tr').length === 14"));
  assert(await browser.eval("[...document.querySelectorAll('dialog[open] tbody tr')].every(row => [...row.cells].slice(1).map(cell => cell.textContent).join() === '341,341,0,0,0,0,0')"));
  assert(await browser.eval("document.querySelector('dialog[open]').textContent.includes('5302 workbook history events') && document.querySelector('dialog[open]').textContent.includes('0 to add')"));
  await screenshot('admin-preview-qc-1440');
  await browser.eval(`${buttonText('Confirm import')}.click()`);
  assert(await waitFor("[...document.querySelectorAll('[role=status]')].some(status => status.textContent.includes('QC import unchanged'))", 90000),
    await browser.eval("[...document.querySelectorAll('dialog[open] [role=alert], [role=status]')].map(node => node.textContent).join(' | ')"));
  console.log('PASS: Jobs Add spare hierarchy selections and Admin preview/confirm for 14 registered cranes.');
  const qc03 = equipment.find(item => item.code === 'QC03');
  await signIn('eq', `/eq/equipment/${qc03.id}`);
  const sheave = "[...document.querySelectorAll('#equipment-details .sp-row')].find(row => row.querySelector('.sp-line')?.textContent.includes('Trolley sheave 3'))";
  assert(await waitFor(`${ready} && ${sheave}`, 45000));
  await browser.eval(`${sheave}.querySelector('.sp-line').click()`);
  await browser.eval(`${sheave}.querySelector('button[aria-label^="Replacement history"]').click()`);
  const sheaveRows = "document.querySelectorAll('#equipment-history tbody tr')";
  // 03_12 list (D-505): the commissioning Original (D-487) joins the two replacements.
  assert(await waitFor(`${sheaveRows}.length === 3`), await browser.eval(`[...${sheaveRows}].map(row => row.textContent).join(' | ')`));
  assert.deepEqual(await browser.eval(`[...${sheaveRows}].map(row => [row.cells[4].textContent, row.cells[9].textContent].join(' '))`),
    ['Replaced 19 Mar 2025', 'Replaced 04 Jan 2019', 'Original 01 Feb 2013']);
  if (output) await browser.screenshot(path.join(output, 'qc03-trolley-sheave-3-history-1440.png'));
  const geometry = () => browser.eval(`(()=>{
    const box = selector => { const node = document.querySelector(selector); const rect = node.getBoundingClientRect();
      return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,width:rect.width,height:rect.height,client:node.clientWidth,scroll:node.scrollWidth,inline:node.style.width}; };
    return {column:box('.equipment-record-view'), viewer:box('.unified-qc'), stage:box('.unified-qc-stage'), canvas:box('.qc-canvas'), details:box('#equipment-details'), width:innerWidth,height:innerHeight};
  })()`);
  const verifyFit = async (label, desktop) => {
    const sizes = await geometry();
    console.log(label, JSON.stringify(sizes));
    assert(sizes.stage.right <= sizes.column.right + 1 && Math.abs(sizes.canvas.width - sizes.stage.client) <= 1, `${label}: viewer must fit its column`);
    assert(desktop ? sizes.stage.right <= sizes.details.left + 1 : sizes.stage.right <= sizes.width + 1, `${label}: stage must not overlap the next column or viewport edge`);
    if (desktop) assert(Math.abs(sizes.viewer.bottom - sizes.height) <= 2 && Math.abs(sizes.details.bottom - sizes.height) <= 2, `${label}: both cards must reach the viewport bottom`);
  };
  const probeTints = 'window.__EQ_QC_DIAG__?.probe?.spareTints()';
  const verifyTints = async (item, rows, requireBoth, overdueTyreKey) => {
    const scene = await env.need('eq', 'GET', `/equipment/${item.id}/scene`);
    const bound = new Map(scene.entries.map(entry => [entry.partPositionId, entry.nodeKey]));
    const flags = { overdue: '#F4A3A8', dueSoon: '#F6D27A' };
    const expected = Object.fromEntries(rows.filter(row => flags[row.flag] && bound.has(row.position.id)).map(row => [bound.get(row.position.id), flags[row.flag]]));
    if (overdueTyreKey) {
      const tyre = rows.find(row => row.position.displayName === 'Gantry tyre 01');
      assert.equal(tyre?.flag, 'overdue');
      assert.equal(bound.get(tyre.position.id), overdueTyreKey);
    } else if (!requireBoth && Object.keys(expected).length === 0) {
      console.log(`SKIP: ${item.code} has no fixture spare flags with bound geometry.`);
      return;
    }
    const coloursReady = requireBoth ? "['#F4A3A8','#F6D27A'].every(colour => Object.values(tints).includes(colour))" : 'Object.keys(tints).length > 0';
    assert(await waitFor(`${ready} && Object.keys(${probeTints} ?? {}).length > 0 && document.querySelector('.spare-model-legend')`, 45000));
    const overall = await browser.eval(probeTints);
    if (overdueTyreKey) assert.equal(overall[overdueTyreKey], flags.overdue);
    assert(Object.entries(overall).every(([key, tint]) => expected[key] === tint));
    await click('[aria-label="Display mode"] button:nth-child(2)');
    assert(await waitFor(`(()=>{ const tints = ${probeTints} ?? {}; return window.__EQ_QC_DIAG__?.probe?.mode() === 'technical' && (${coloursReady}); })()`), `${item.code}: expected visible mapped spare colours in Technical`);
    const technical = await browser.eval(probeTints);
    if (overdueTyreKey) assert.equal(technical[overdueTyreKey], flags.overdue);
    assert(Object.entries(technical).every(([key, tint]) => expected[key] === tint));
    if (output && overdueTyreKey) {
      await go(`/eq/equipment/${item.id}?mode=technical&area=gantry&container=gantry`);
      assert(await waitFor(`${probeTints}?.[${JSON.stringify(overdueTyreKey)}] === '${flags.overdue}'
        && !window.__EQ_QC_DIAG__?.probe?.transitioning()`, 45000), `${item.code}: overdue tyre in the Gantry area`);
    }
    await screenshot(`${item.code.toLowerCase()}-spare-colours-1440`);
    console.log(`PASS: ${item.code} spare colours match bound rows; ${Object.keys(overall).length} Overall, ${Object.keys(technical).length} Technical.`);
  };
  for (const width of [1440, 390]) {
    await browser.viewport(width, 960, width === 390);
    await signIn('eq', route);
    assert(await waitFor(ready, 45000),
      await browser.eval("location.pathname + ' | ' + document.querySelector('.equipment-model-slot')?.innerText.slice(0, 550)")
      + ' | ' + browser.errors().slice(-3).join(' | '));
    await click('[aria-controls="equipment-mechanisms"]');
    assert(await waitFor("document.querySelector('.tree-count')?.textContent.includes('341')"));
    if (width === 1440) await screenshot('qc01-tree-current-1440');
    await browser.setValue('#tf', 'Trolley wheel 01');
    assert(await waitFor(leaf));
    assert(await browser.eval("document.querySelector('.tree-count').textContent.includes('341')"));
    await browser.eval(`${leaf}.click()`);
    assert(await waitFor("document.querySelector('.equipment-record-view')?.dataset.scope === 'part' && document.querySelectorAll('#current-state .sp-row').length === 1"));
    await browser.wait(600);
    if (width === 390) await click('[aria-label="Collapse mechanisms"]');
    await screenshot(`mechanism-pick-${width}`);
    await verifyFit(`picked ${width}`, width === 1440);
    if (width === 1440) {
      await click('#tab-technical');
      assert(await waitFor("document.querySelector('#current-state')?.textContent.includes('Type / Spec')"));
      await screenshot('qc01-part-technical-1440');
    }
    await click('[title="Reset view"]');
    assert(await waitFor("document.querySelector('.equipment-record-view')?.dataset.scope === 'equipment'"));
    await browser.wait(350);
    await verifyFit(`reset ${width}`, width === 1440);
    if (width === 390) await click('[aria-controls="equipment-details"]');
    await click('#tab-technical');
    assert(await waitFor("document.querySelector('#current-state .specifications dd')"));
    await browser.wait(350);
    const technical = await geometry();
    assert(technical.details.scroll <= technical.details.client + 1, `Technical overflow at ${width}`);
    assert(await browser.eval(`(()=>{
      const value = document.querySelector('#current-state .specifications dd');
      const source = document.createElement('div');
      source.className = 'small';
      source.textContent = 'UnbrokenSourceReference'.repeat(12);
      value.append(source);
      const fits = source.clientWidth > 0 && source.scrollWidth <= source.clientWidth + 1 && source.getBoundingClientRect().right <= document.querySelector('#equipment-details').getBoundingClientRect().right;
      source.remove();
      return fits;
    })()`), `Long source lines overflow at ${width}`);
    await screenshot(`technical-${width}`);
  }
  console.log('PASS: viewer fits after tree pick and Reset; Technical wraps at both widths.');
  await browser.viewport(1440, 960);
  for (const code of ['RTG01', 'ES01']) {
    const item = equipment.find(entry => entry.code === code);
    assert(item, `${code} must be in the demo fleet`);
    await signIn('eq', `/eq/equipment/${item.id}`);
    assert(await waitFor(`!!document.querySelector('.equipment-model-slot > :is(.unified-qc, .viewport)') && !!document.querySelector('#equipment-details .sp-body')`, 45000));
    // U2-C33 / D-447: every asset page has the QC layout: no "Records for" summary; model and Details reach the viewport bottom.
    const layout = await browser.eval(`(()=>{
      const bounds = selector => document.querySelector(selector).getBoundingClientRect();
      return {width:innerWidth, height:innerHeight, records:!!document.querySelector('.records-summary'),
        modelBottom:bounds('.equipment-model-slot').bottom, detailsBottom:bounds('#equipment-details').bottom};
    })()`);
    assert.equal(layout.width, 1440, JSON.stringify(layout));
    assert(!layout.records && Math.abs(layout.modelBottom - layout.height) <= 2 && Math.abs(layout.detailsBottom - layout.height) <= 2, `${code}: ${JSON.stringify(layout)}`);
    if (output && code === 'RTG01' && await waitFor(ready, 45000)) await browser.screenshot(path.join(output, 'rtg01-layout-1440.png'));
    console.log(`PASS: ${code} has the QC layout (no Records summary); model and Details reach the 1440×960 viewport bottom.`);
    if (code === 'RTG01') {
      const rtgRows = (await env.need('eq', 'GET', `/equipment/${item.id}/current-state/spare-parts?scope=equipment`)).rows;
      await verifyTints(item, rtgRows, false, 'gantry.tyre.left.rear.outer');
    }
  }
  await signIn('eq', route);
  assert(await waitFor(ready, 45000));
  assert(await browser.eval("!document.querySelector('.vp-legend') && !!document.querySelector('.vp-camera-hint')"));
  const spare = "#equipment-details .sp-row";
  const flag = '#spare-flag';
  assert(await waitFor(`document.querySelector('${spare}')`, 45000), await browser.eval("location.pathname + location.search + ' | ' + document.querySelector('#equipment-details')?.innerText.slice(0, 500)"));
  assert(await browser.eval(`!document.querySelector('${flag}')`));
  const rows = (await env.need('eq', 'GET', `/equipment/${qc.id}/current-state/spare-parts?scope=equipment`)).rows;
  const management = await env.need('mgmt', 'GET', '/session');
  const publicRows = (await env.need('mgmt', 'GET', `/equipment/${qc.id}/current-state/spare-parts?scope=equipment`)).rows;
  assert(publicRows.every(row => ('hasHistory' in row) === management.access.features.includes('eq.jobs.view') && !('revision' in row) && !('updatedBy' in row)));
  await verifyTints(qc, rows, rows.some(row => row.flag === 'dueSoon'));
  const rank = row => row.flag === 'overdue' ? 0 : row.flag === 'dueSoon' ? 1 : 2;
  // U2-C50 (D-472): the right card lists only parts shown in it (Not recorded parts start hidden); the count chips stay over all parts.
  assert(rows.every(row => typeof row.shownInRightCard === 'boolean' && row.shownInRightCard === (row.condition !== null || row.flag !== null)), 'demo rows follow the default');
  const ordered = [...rows].filter(row => row.shownInRightCard).sort((first, second) => rank(first) - rank(second));
  const ids = selector => browser.eval(`[...document.querySelectorAll('${selector}')].map(row => row.dataset.pos)`);
  assert.deepEqual(await ids(spare), ordered.map(row => row.position.id));
  const hiddenInCard = rows.length - ordered.length;
  assert.equal(await browser.eval("document.querySelector('#equipment-details .spare-hidden-note')?.textContent.split(' ')[0] ?? '0'"), String(hiddenInCard));
  assert.deepEqual(await browser.eval("[...document.querySelectorAll('#equipment-details .spare-flags .spare-flag')].map(chip => chip.textContent)"), [
    `${rows.length} registered`, `${rows.filter(row => row.flag === 'overdue').length} overdue`, `${rows.filter(row => row.flag === 'dueSoon').length} due soon`,
  ]);
  const pulse = () => browser.eval(`(()=>{ const overdue = getComputedStyle(document.querySelector('${spare}[data-flag="overdue"] > .sp-line'));
    const due = document.querySelector('${spare}[data-flag="dueSoon"] > .sp-line');
    return [overdue.animationName, overdue.animationDuration, overdue.animationPlayState, due ? getComputedStyle(due).animationName : null]; })()`);
  assert.deepEqual(await pulse(), ['fleet-isolated-pulse', '2.5s', 'running', rows.some(row => row.flag === 'dueSoon') ? 'none' : null]);
  assert.equal(await browser.eval("document.querySelector('.spare-motion')"), null); // U2-C28 / D-441: no card Pause button
  await screenshot('spare-status-1440');
  await signIn('eq', `${route}?motion=off`);
  assert(await waitFor(`document.querySelector('${spare}[data-flag="overdue"] > .sp-line')`));
  assert.equal((await pulse())[2], 'paused');
  await browser.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await signIn('eq', route);
  assert(await waitFor(`document.querySelector('${spare}[data-flag="overdue"] > .sp-line')`));
  assert.equal((await pulse())[0], 'none');
  await browser.send('Emulation.setEmulatedMedia', { features: [] });
  await signIn('eq', route);
  const overdueLine = `${spare}[data-flag="overdue"] > .sp-line`;
  assert(await waitFor(`document.querySelector(${JSON.stringify(overdueLine)})`));
  await click(overdueLine);
  assert(await waitFor(`document.querySelector(${JSON.stringify(`${overdueLine}[aria-current="true"]`)})?.closest('.sp-row').classList.contains('is-selected')`));
  assert.equal((await pulse())[0], 'none');
  console.log('PASS: count chips, order, selected marking, motion=off and reduced motion.');

  const register = await env.need('eq', 'GET', `/spare-parts?equipmentId=${qc.id}`);
  const revisions = new Map(register.rows.map(row => [row.position.id, row.revision]));
  const recorded = ordered.filter(row => (revisions.get(row.position.id) ?? 0) > 0);
  const none = ordered.find(row => revisions.get(row.position.id) === 0);
  const rowSelector = row => `${spare}[data-pos="${row.position.id}"]`;
  await signIn('eq', `${route}?mode=technical`);
  assert(await waitFor(`${ready} && Object.values(${probeTints} ?? {}).includes('#F4A3A8')`, 45000));
  const visibleTints = await browser.eval(probeTints);
  const entries = (await env.need('eq', 'GET', `/equipment/${qc.id}/scene`)).entries;
  const boundOverdue = entries.find(entry => visibleTints[entry.nodeKey] === '#F4A3A8');
  assert(boundOverdue?.partPositionId, 'QC01 needs an overdue fixture row with visible geometry');
  const after = recorded.find(row => row.position.id !== boundOverdue.partPositionId);
  const next = recorded.find(row => row !== after && row.condition === 'original') ?? recorded.find(row => row !== after);
  assert(after && next, `QC01 demo must have two parts with history; found ${recorded.length}`);
  const overdueKey = JSON.stringify(boundOverdue.nodeKey);
  await click(`${spare}[data-pos="${boundOverdue.partPositionId}"] > .sp-line`);
  assert(await waitFor(`${probeTints} && window.__EQ_QC_DIAG__.probe.selected().includes(${overdueKey}) && !(${overdueKey} in ${probeTints})`));
  await click(`${rowSelector(after)} > .sp-line`);
  assert(await waitFor(`document.querySelector('${rowSelector(after)} > .sp-line')?.getAttribute('aria-expanded') === 'true'`));
  assert(await waitFor(`${probeTints}?.[${overdueKey}] === '#F4A3A8'`));
  console.log('PASS: QC01 blue selection takes precedence, then the coral tint returns.');
  const opener = `${rowSelector(after)} button[aria-label^="Replacement history"]`;
  const closed = await geometry();
  await click(opener);
  const historyPanel = '.equipment-history';
  const table = '[data-testid="spare-history"]';
  const historyReady = `${historyPanel} ${table} tbody td`;
  assert(await waitFor(`document.querySelector('${historyReady}')`));
  const headers = () => browser.eval(`[...document.querySelectorAll('${table} th')].map(cell => cell.textContent)`);
  const historyHeaders = ['Rev', 'When (Colombo)', 'Who', 'Source', 'Condition', 'Item', 'Brand', 'Model / part no.', 'Serial', 'Replaced date', 'Reason / job'];
  assert.deepEqual(await headers(), historyHeaders);
  assert(await browser.eval(`[...document.querySelectorAll('${table} tbody tr')].every(row => row.cells.length === ${historyHeaders.length})`));
  const opened = await geometry();
  await verifyFit('history open', false);
  assert(opened.stage.height < closed.stage.height && opened.stage.right <= opened.details.left + 1);
  // The canvas follows the shrunk stage on its next resize frame; wait for it instead of reading it once (a one-row history opens fast).
  assert(await waitFor(`(()=>{
    const history = document.querySelector('${historyPanel}'); const model = history.previousElementSibling;
    const stage = model.querySelector('.unified-qc-stage'); const canvas = stage.querySelector('canvas');
    const table = history.querySelector('.spare-history-table');
    return history.getBoundingClientRect().top >= model.getBoundingClientRect().bottom - 1
      && table.getBoundingClientRect().bottom <= innerHeight + 1 && history.getBoundingClientRect().bottom <= innerHeight + 1
      && document.documentElement.scrollHeight <= innerHeight + 1 && getComputedStyle(table).overflowY === 'auto'
      && Math.abs(canvas.width / canvas.height - stage.clientWidth / stage.clientHeight) < 0.02;
  })()`));
  await screenshot('qc01-history-1440');
  await browser.eval(`document.querySelector('${historyPanel} h2').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
  assert(await waitFor(`!document.querySelector('${historyPanel}') && document.activeElement === document.querySelector('${opener}')`));
  await verifyFit('history closed', true);
  assert(Math.abs((await geometry()).stage.height - closed.stage.height) <= 1);
  await click(opener);
  assert(await waitFor(`document.querySelector('${historyReady}')`));
  await click(`${rowSelector(next)} > .sp-line`);
  assert(await waitFor(`document.querySelector('${historyPanel} h2')?.textContent === ${JSON.stringify(`History of ${next.position.displayName} (QC01)`)} && document.querySelector('${historyReady}')`));
  if (none) {
    await click(`${rowSelector(none)} > .sp-line`);
  } else {
    if (await browser.eval("document.querySelector('#equipment-mechanisms').hidden")) await click('[aria-controls="equipment-mechanisms"]');
    await browser.setValue('#tf', 'Trolley wheel 01');
    assert(await waitFor(leaf));
    await browser.eval(`${leaf}.click()`);
    assert(await waitFor("document.querySelector('.equipment-record-view')?.dataset.scope === 'part' && document.querySelectorAll('#current-state .sp-row').length === 1"));
    // 03_12 list (D-505): every listed QC01 part has workbook history now, so the open history follows the selected part; Escape closes it.
    assert(await waitFor(`document.querySelector('${historyPanel} h2')?.textContent.startsWith('History of Trolley wheel 01') && document.querySelector('${historyReady}')`));
    await browser.eval(`document.querySelector('${historyPanel} h2').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))`);
  }
  assert(await waitFor(`!document.querySelector('${historyPanel}')`));
  for (const width of [390, 900]) {
    await browser.viewport(width, 960, width === 390);
    await signIn('eq', route);
    assert(await waitFor(ready, 45000));
    await click('[aria-controls="equipment-details"]');
    const line = `${rowSelector(after)} > .sp-line`;
    assert(await waitFor(`document.querySelector('${line}')`), `Updated spare row is missing at ${width}px`);
    await click(line);
    assert(await waitFor(`document.querySelector('${line}')?.getAttribute('aria-expanded') === 'true'`));
    await click(opener);
    assert(await waitFor(`document.querySelector('${historyReady}')`));
    assert(await browser.eval(`(()=>{
      const panel = document.querySelector('${historyPanel}');
      return panel.getBoundingClientRect().top >= panel.previousElementSibling.getBoundingClientRect().bottom - 1
        && panel.getBoundingClientRect().right <= innerWidth + 1 && !document.querySelector('#equipment-details').classList.contains('open');
    })()`), `History is not stacked under the model at ${width}px`);
    await click(`${historyPanel} button`);
    assert(await waitFor(`!document.querySelector('${historyPanel}') && document.activeElement === document.querySelector('${opener}')`));
  }
  await browser.viewport(1440, 960);
  await signIn('eq', `/eq/jobs/spare-parts?equipment=${qc.id}`);
  const jobRow = `tr[data-pos="${after.position.id}"]`;
  assert(await waitFor(`document.querySelector('${jobRow}')`));
  const jobsRows = (await env.need('eq', 'GET', `/spare-parts?equipmentId=${qc.id}`)).rows.sort((first, second) => rank(first) - rank(second));
  const flagOf = row => row.condition ? row.flag ?? 'ok' : 'notRecorded';
  for (const [value, label] of Object.entries({ overdue: 'Overdue', dueSoon: 'Due soon', ok: 'OK', notRecorded: 'Not recorded', '': 'All' })) {
    const matching = jobsRows.filter(row => !value || flagOf(row) === value).map(row => row.position.id);
    await browser.setValue(flag, value);
    assert(await waitFor(`JSON.stringify([...document.querySelectorAll('tr[data-pos]')].map(row => row.dataset.pos)) === ${JSON.stringify(JSON.stringify(matching))}`));
    assert.deepEqual(await ids('tr[data-pos]'), matching);
    assert.equal(await browser.eval(`document.querySelector('${flag}').selectedOptions[0].textContent`), `${label} (${matching.length})`);
  }
  console.log('PASS: Jobs flag filter choices, counts and stable order.');
  // U2-C50 (D-472): the right-card tick in Jobs. An EQ user unticks an OK part; it leaves the right card list and appears under the
  // Hidden filter with its tag; a flagged part cannot be unticked by EQ (disabled, 403 on the server).
  const tickOf = id => `tr[data-pos="${id}"] .card-col input[type=checkbox]`;
  const card = jobsRows.find(row => row.condition && !row.flag && row.shownInRightCard && ![after, next, none].some(other => other?.position.id === row.position.id));
  const flagged = jobsRows.find(row => row.flag);
  assert(card && flagged, 'QC01 needs an OK part and a flagged part');
  assert(await browser.eval(`document.querySelector('${tickOf(flagged.position.id)}').disabled && document.querySelector('${tickOf(flagged.position.id)}').closest('label').title.includes('Only an Admin can hide them')`));
  await env.need('eq', 'PUT', `/equipment/${qc.id}/positions/${flagged.position.id}/spare-part/visibility`, { shown: false }, 403);
  await browser.click(tickOf(card.position.id));
  assert(await waitFor(`document.querySelector('${tickOf(card.position.id)}')?.checked === false && document.querySelector('tr[data-pos="${card.position.id}"] .card-hidden')`));
  const hiddenRows = (await env.need('eq', 'GET', `/spare-parts?equipmentId=${qc.id}&visibility=hidden`));
  assert(hiddenRows.rows.some(row => row.position.id === card.position.id));
  await browser.setValue('#spare-vis', 'hidden');
  assert(await waitFor(`JSON.stringify([...document.querySelectorAll('tr[data-pos]')].map(row => row.dataset.pos)) === ${JSON.stringify(JSON.stringify(hiddenRows.rows.map(row => row.position.id)))}`, 30000));
  assert.equal(await browser.eval("document.querySelector('#spare-vis').selectedOptions[0].textContent"), `Hidden (${hiddenRows.visibilityCounts.hidden})`);
  assert.equal(hiddenRows.counts.total, hiddenRows.visibilityCounts.hidden);
  await browser.eval('window.scrollTo(0, 0); document.activeElement?.blur()'); // filter bar, tiles, Card column and the first hidden rows
  await screenshot('jobs-card-visibility-1440');
  await browser.setValue('#spare-vis', '');
  assert(await waitFor(`document.querySelector('${jobRow}')`));
  await signIn('eq', route);
  assert(await waitFor(`${ready} && document.querySelector('${spare}')`, 45000));
  assert(await browser.eval(`!document.querySelector('${spare}[data-pos="${card.position.id}"]')`));
  assert.equal(await browser.eval("document.querySelector('#equipment-details .spare-hidden-note')?.textContent.split(' ')[0]"), String(hiddenInCard + 1));
  await env.need('eq', 'PUT', `/equipment/${qc.id}/positions/${card.position.id}/spare-part/visibility`, { shown: true });
  await signIn('eq', `/eq/jobs/spare-parts?equipment=${qc.id}`);
  assert(await waitFor(`document.querySelector('${jobRow}')`));
  console.log('PASS: Jobs right-card tick, Hidden tag and filter; the right card list follows it.');
  assert(await browser.eval(`!document.querySelector('${jobRow} th a')`));
  await browser.click(`${jobRow} button[title="Show change history"]`);
  assert(await waitFor(`document.querySelector('${table} tbody td')`));
  assert.deepEqual(await headers(), historyHeaders);
  await browser.eval(`document.querySelector('${table}').scrollIntoView({block:'center'})`);
  await screenshot('jobs-part-history-1440');
  const allRows = (await env.need('eq', 'GET', '/spare-parts')).rows;
  const allCodes = [...new Set(allRows.map(row => row.equipment.code))];
  const overdueCodes = allCodes.filter(code => allRows.some(row => row.equipment.code === code && flagOf(row) === 'overdue'));
  await signIn('eq', '/eq/jobs/spare-parts?flag=overdue');
  assert(await waitFor("document.querySelector('.grp-row') && document.querySelector('#spare-flag').value === 'overdue'", 45000));
  assert.deepEqual(await browser.eval("[...document.querySelectorAll('.grp-row .grp-code')].map(link => link.textContent)"), overdueCodes);
  assert.equal((await ids('tr[data-pos]')).length, allRows.filter(row => flagOf(row) === 'overdue').length);
  assert.equal(await browser.eval("new URL(document.querySelector('a[download]').href).searchParams.get('flag')"), 'overdue');
  await screenshot('jobs-spare-flags-1440');
  console.log(`PASS: all-equipment overdue view/export: ${overdueCodes.length} equipment groups.`);
  await signIn('admin', route);
  assert(await waitFor(`${ready} && document.querySelector('.vp-legend')`, 45000));
  await screenshot('admin-model-legend-1440');
  console.log('PASS: shared history table, desktop shrink and canvas restore, panel follows or closes, phone/tablet stacking and focus return, Jobs part plain text, and model information Admin-only.');
} finally {
  cleanup = await env.stop();
  console.log('Cleanup:', JSON.stringify(cleanup));
}
assert(cleanup.dropped && cleanup.storageRemoved);
