// Repair-U2k (U2-C14, D-415): real host and Chrome against a task-owned, marked disposable database (tools/p11/harness.mjs).
//   node tools/repair-u2k/verify-components.mjs <out> before|after
// "before" runs against the HEAD web build and reproduces the D-413 drill-down (a Component positions click narrows the right card to the
// part and leaves the Technical tab); "after" runs against the repaired build and checks, for QC01 at 1440 and 390 px: a Component positions
// line click frames its part close up and keeps the group list, tab, search and scroll; the line opens in place, is marked and shows the
// part's own technical record (installed item, specifications, source documents with their actions, exact Jobs history); another line moves
// the selection; Back/Forward follow; a records-only (No visual) part does not move the camera; Reset returns to the whole equipment; the
// mechanism tree still narrows; without WebGL a line only opens; RTG01 has no Component positions (no workbook); no console errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv, writeJson } from '../p11/harness.mjs';

const [out, stage] = process.argv.slice(2);
assert(out && ['before', 'after'].includes(stage) && process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT
  && /^EqU2k[\w.-]*$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated outputs and a task-owned EqU2k LocalDB instance.');
process.env.EQ_CHROME_LOCAL_ONLY = '1';
const after = stage === 'after';
const result = { stage, checks: [], states: {}, console: [] };
const check = (name, pass, detail) => {
  result.checks.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} ${name}`);
};
const probe = (expression) => `(()=>{const p=globalThis.__EQ_QC_DIAG__?.probe;return p?(${expression}):null})()`;
const ready = "document.querySelector('.unified-qc')?.dataset.qcPhase === 'ready'";
const settled = `${ready}&&${probe('!p.transitioning()')}`;
const near = (first, second, limit = 0.05) => !!first && !!second && Math.hypot(...first.map((value, index) => value - second[index])) < limit;
const readManifest = (model) => JSON.parse(fs.readFileSync(path.join(root, 'artifacts', 'models', model, '1', 'manifest.json'), 'utf8'));
const diagonal = (bounds) => (bounds ? Math.hypot(...bounds.max.map((value, axis) => value - bounds.min[axis])) : Infinity);
const COMPACT = 12; // m: a part small enough for the "close up" camera check
const matches = (term, ...fields) => { const value = fields.join(' ').toLowerCase(); return term.toLowerCase().trim().split(/\s+/).every((word) => value.includes(word)); };
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
let env;
try {
  env = await startEnv({ tag: 'U2kComp', portalPort: 5981, hostPort: 5982, displaySuffix: '' });
  env.cli('seed-fixtures');
  const seed = env.cli('seed-demo');
  check('Demo seed binds 14 QC and 46 RTG', seed.outcome === 'applied' && seed.sceneBindings?.QC === 14 && seed.sceneBindings?.RTG === 46, seed.sceneBindings);
  const fleet = await env.need('eq', 'GET', '/fleet');
  const assetOf = (code) => fleet.groups.flatMap((group) => group.items).find((item) => item.code === code);

  // ---- QC01: a workbook group with several bound, compact component positions (the trolley wheels when they qualify)
  const qc = assetOf('QC01');
  const url = `/equipment/${qc.id}`;
  const binding = await env.need('eq', 'GET', `${url}/scene`);
  const hierarchy = await env.need('eq', 'GET', `${url}/hierarchy`);
  assert(hierarchy.workbook?.length, 'QC01 needs its component workbook');
  const nodeOf = new Map(binding.entries.filter((entry) => entry.partPositionId).map((entry) => [entry.partPositionId, entry.nodeKey]));
  const manifest = readManifest(binding.modelCode);
  const size = (id) => diagonal(manifest.nodes.find((node) => node.key === nodeOf.get(id))?.bounds);
  const branches = (groups) => groups.flatMap((group) => [group, ...branches(group.groups)]);
  const descendants = (group) => [...group.items, ...group.groups.flatMap(descendants)];
  const candidates = branches(hierarchy.workbook).map((group) => ({ group, items: descendants(group).filter((item) => item.positionId) }))
    .filter(({ items }) => items.length >= 3 && items.length <= 40)
    .map((entry) => ({ ...entry, compact: entry.items.filter((item) => nodeOf.has(item.positionId) && size(item.positionId) < COMPACT) }))
    .filter(({ compact }) => compact.length >= 2);
  const chosen = candidates.find(({ group }) => group.id === 's-trolley-trolley-trolley-wheel') ?? candidates.sort((a, b) => b.compact.length - a.compact.length)[0];
  assert(chosen, 'QC01 needs a workbook group with two bound compact parts');
  const group = chosen.group.id;
  const groupRead = await env.need('eq', 'GET', `${url}/current-state/technical?scope=group&targetId=${encodeURIComponent(group)}`);
  const positions = groupRead.componentPositions;
  const ids = positions.map((p) => p.id);
  const nameOf = (id) => positions.find((p) => p.id === id).name;
  const compactIds = ids.filter((id) => nodeOf.has(id) && size(id) < COMPACT);
  const A = compactIds.find((id) => id !== ids[0]) ?? compactIds[0];
  const B = compactIds.find((id) => id !== A && id !== ids[0]) ?? compactIds.find((id) => id !== A);
  // A records-only part (no node binding, no workbook unit anchor) in some workbook group, for the No visual check.
  const unanchored = branches(hierarchy.workbook).flatMap((g) => g.items.filter((item) => item.positionId && !nodeOf.has(item.positionId) && !item.anchorKey).map((item) => ({ group: g, item })))[0] ?? null;
  const record = async (id) => env.need('eq', 'GET', `${url}/current-state/technical?scope=part&targetId=${id}`);
  const expected = async (id) => {
    const r = await record(id);
    const docs = r.sourceReferences?.available ? (r.sourceReferences.position.length ? r.sourceReferences.position : r.sourceReferences.family) : null;
    return { installed: r.currentInstallations?.length ? r.currentInstallations.map((i) => i.itemDescription) : ['Installed item unknown'], parameters: r.parameters.length, documents: docs?.length ?? null };
  };
  const recA = await expected(A), recB = await expected(B);
  const rtg = assetOf('RTG01');
  const rtgHierarchy = await env.need('eq', 'GET', `/equipment/${rtg.id}/hierarchy`);
  result.states.QC01 = { group, groupName: chosen.group.name, components: positions.length, compact: compactIds.map((id) => `${nameOf(id)} (${size(id).toFixed(2)} m)`), A: nameOf(A), B: nameOf(B), recA, recB,
    unanchored: unanchored ? { group: unanchored.group.id, name: unanchored.item.name } : null, rtgWorkbook: !!rtgHierarchy.workbook };

  const b = await env.browser({ port: 9581, gpu: 'swiftshader', width: 1440, height: 960 });
  result.browser = b.browser;
  const h = env.helpers(b);
  const screenshot = async (name, browser = b) => { await browser.wait(250); await browser.screenshot(path.join(out, 'screens', `${stage}-${name}.png`)); };
  const mouse = (x, y, type, buttons = 1) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  const clickAt = async ({ x, y }) => { await mouse(x, y, 'mousePressed'); await mouse(x, y, 'mouseReleased', 0); await b.wait(150); };
  async function clickVisible(selector, browser = b) {
    const shown = await browser.eval(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)return false;
      element.scrollIntoView({block:'center'});const rect=element.getBoundingClientRect();return rect.width>0&&rect.height>0;})()`);
    assert(shown, `Missing or hidden ${selector}`);
    await browser.click(selector);
  }
  const camera = () => b.eval(probe('p.camera()'));
  const phone = () => b.eval('innerWidth < 1280');
  const details = async (open) => {
    if (!await phone()) return;
    if (await b.eval(`document.querySelector('#equipment-details').classList.contains('open')===${open}`)) return;
    await clickVisible(open ? 'button[aria-controls="equipment-details"]' : 'button[aria-label="Close details"]');
    assert(await h.waitFor(`document.querySelector('#equipment-details').classList.contains('open')===${open}`, 5000));
    await b.wait(350); // the drawer's 0.2 s slide
  };
  const go = async (route) => {
    await h.go(route);
    if (await h.waitFor(settled, 45000)) return;
    const state = await b.eval(`({phase:document.querySelector('.unified-qc')?.dataset.qcPhase??null,probe:!!globalThis.__EQ_QC_DIAG__?.probe,text:document.querySelector('main')?.innerText.slice(0,600)??document.body.innerText.slice(0,600)})`);
    await screenshot(`not-ready-${result.checks.length}`);
    assert.fail(`${route} viewer did not become ready: ${JSON.stringify(state)} ${JSON.stringify(b.errors())}`);
  };
  const params = () => b.eval('Object.fromEntries(new URLSearchParams(location.search))');
  const line = (id) => `#equipment-details .component-line[data-component-id="${id}"] button.sp-line`;
  const lines = (browser = b) => browser.eval("[...document.querySelectorAll('#equipment-details .component-line')].map(li=>li.dataset.componentId)");
  const oldLines = () => b.eval("[...document.querySelectorAll('#equipment-details .technical-components li')].map(li=>li.textContent.trim())");
  const lineState = (id, browser = b) => browser.eval(`(()=>{const l=document.querySelector(${JSON.stringify(line(id))});return l?{open:l.getAttribute('aria-expanded'),current:l.getAttribute('aria-current'),marked:l.closest('.component-line').classList.contains('is-selected')}:null})()`);
  const cardState = () => b.eval("(()=>{const a=document.querySelector('#equipment-details');return {scope:a.dataset.cardScope,target:a.dataset.cardTargetId,held:a.dataset.cardHeld??null,head:a.querySelector('.scope-context h2')?.textContent??null,tab:a.querySelector('[role=tab][aria-selected=true]')?.textContent.trim()??null}})()");
  // What the opened line shows: installed item text, the folded Specifications / Source documents disclosures with their counts, drawing
  // rows with their View / Download actions and the Jobs link (textContent: the folded rows are in the line, closed).
  const detailOf = (id, browser = b) => browser.eval(`(()=>{const d=document.querySelector('#equipment-details .component-line[data-component-id="${id}"] .component-detail');if(!d||d.hidden)return null;
    return {text:d.textContent,headings:[...d.querySelectorAll('h4')].map(e=>e.textContent.trim()),
      folds:Object.fromEntries([...d.querySelectorAll('details[data-fold]')].map(f=>[f.dataset.fold,{summary:f.querySelector('summary').textContent.trim(),open:f.open}])),
      specRows:d.querySelectorAll('details[data-fold=specifications] dl.specifications dt').length,drawingRows:d.querySelectorAll('[data-testid=drawing-list] tbody tr').length,
      views:d.querySelectorAll('a[href*="/eq/files/"]').length,downloads:[...d.querySelectorAll('a')].filter(a=>a.textContent.trim()==='Download').length,
      jobs:[...d.querySelectorAll('a')].filter(a=>a.textContent.trim()==='Open in Jobs').map(a=>a.getAttribute('href')),loading:/Loading the technical record/.test(d.textContent)}})()`);
  const showsRecord = (detail, rec) => !!detail && !detail.loading && detail.headings.includes('Installed item') && rec.installed.every((text) => detail.text.includes(text))
    && detail.folds.specifications?.summary.includes(`${rec.parameters} item`) && detail.specRows === rec.parameters && detail.folds.documents
    && (rec.documents === null ? detail.text.includes('Source family is not verified') : rec.documents === 0 ? detail.text.includes('No source documents linked.') : detail.drawingRows === rec.documents && detail.views === rec.documents && detail.downloads === rec.documents);
  const framed = async (id, home, name) => {
    const key = nodeOf.get(id);
    const fit = await h.waitFor(`${settled}&&${probe(`p.selected().includes(${JSON.stringify(key)})`)}&&new URLSearchParams(location.search).get('part')===${JSON.stringify(id)}`, 20000);
    const bounds = await b.eval(probe(`p.bounds(${JSON.stringify(key)})`));
    const close = await camera();
    const centre = bounds?.min.map((value, axis) => (value + bounds.max[axis]) / 2);
    check(name, fit && near(close?.target, centre) && close.distance < home.distance * 0.55, { key, size: size(id), home, close, centre, search: await b.eval('location.search') });
    return close;
  };
  const reset = async () => {
    await details(false);
    await clickVisible('button[title="Reset view"]');
    return h.waitFor(`['main','sub','grp','part','container','area','focus','card'].every(key=>!new URLSearchParams(location.search).has(key))&&${settled}&&${probe('p.selected().length===0')}`);
  };
  const groupRoute = `/eq${url}?grp=${encodeURIComponent(group)}&panel=technical`;

  await h.signIn('eq', `/eq${url}`);
  for (const width of [1440, 390]) {
    const height = width === 390 ? 844 : 960;
    await b.viewport(width, height, width === 390);
    b.clearEvents();
    const key = `qc01-${width}`;
    await go(`/eq${url}`);
    const home = await camera();
    await go(groupRoute);
    await details(true);
    if (!after) {
      // Reproduction on the HEAD build (D-413): the click selects the part and the card narrows to it on the Spare part status tab.
      assert(await h.waitFor(`document.querySelectorAll('#equipment-details .technical-components li').length===${ids.length}`, 15000), `${key} component positions`);
      await screenshot(`${key}-technical-group`);
      await b.eval(`[...document.querySelectorAll('#equipment-details .technical-components li')].find(li=>li.textContent.includes(${JSON.stringify(nameOf(A))}))?.querySelector('button')?.click()`);
      await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(A)}&&document.querySelector('#equipment-details').dataset.cardScope==='part'`, 15000);
      await b.wait(600);
      const narrowed = { search: await params(), card: await cardState(), components: (await oldLines()).length };
      result.states[`${key}-before`] = narrowed;
      await details(true);
      await screenshot(`${key}-narrowed`);
      check(`${key}: reproduced, a Component positions click narrows the card to the part (${ids.length} lines to ${narrowed.components}) and leaves the Technical tab`,
        narrowed.card.scope === 'part' && !narrowed.search.card && !narrowed.search.panel && narrowed.card.tab === 'Spare part status' && narrowed.components === 0, narrowed);
      continue;
    }

    // ---- A line click (U2-C14): the group list stays; the part is framed; its line opens in place with the part's technical record
    assert(await h.waitFor(`document.querySelectorAll('#equipment-details .component-line').length===${ids.length}`, 15000), `${key} component lines`);
    check(`${key}: the ${chosen.group.name} Technical card lists all ${ids.length} component positions`, same(await lines(), ids), await lines());
    const headBefore = await cardState();
    await screenshot(`${key}-technical-group`);
    await clickVisible(line(A));
    await framed(A, home, `${key}: a Component positions click frames its part close up`);
    const stA = await lineState(A), cardA = await cardState(), searchA = await params();
    check(`${key}: the card keeps all ${ids.length} lines, its Technical tab and head; the clicked line opens and is marked in place`,
      same(await lines(), ids) && stA?.open === 'true' && stA.current === 'true' && stA.marked && cardA.scope === 'group' && cardA.target === group && cardA.held === 'true'
        && cardA.head === headBefore.head && cardA.tab === 'Technical' && searchA.card === `group:${group}` && searchA.focus === 'part' && searchA.panel === 'technical' && !searchA.grp, { stA, cardA, searchA });
    const recordA = await h.waitFor(`(()=>{const d=document.querySelector('#equipment-details .component-line[data-component-id="${A}"] .component-detail');return d&&!d.hidden&&d.querySelector('h4')&&!/Loading the technical record/.test(d.innerText)})()`, 15000);
    const detailA = await detailOf(A);
    check(`${key}: the opened line shows the part's own technical record (installed item, ${recA.parameters} specifications, ${recA.documents ?? 'no'} source documents with View/Download)`, recordA && showsRecord(detailA, recA), { detailA: detailA && { ...detailA, text: detailA.text.slice(0, 400) }, recA });
    // The folded specifications open in place (the line stays open and marked; the URL does not change).
    const searchBefore = await b.eval('location.search');
    await clickVisible(`#equipment-details .component-line[data-component-id="${A}"] details[data-fold=specifications] > summary`);
    const unfolded = await b.eval(`(()=>{const f=document.querySelector('#equipment-details .component-line[data-component-id="${A}"] details[data-fold=specifications]');const r=f.querySelector('dl.specifications')?.getBoundingClientRect();return {open:f.open,visibleRows:r?r.height>0:false}})()`);
    await screenshot(`${key}-line-specifications`);
    check(`${key}: the part's ${recA.parameters} specifications open in place from the folded disclosure; the line and URL stay`, unfolded.open && unfolded.visibleRows
      && (await lineState(A)).open === 'true' && (await b.eval('location.search')) === searchBefore, unfolded);
    await clickVisible(`#equipment-details .component-line[data-component-id="${A}"] details[data-fold=specifications] > summary`);
    check(`${key}: the opened line offers the part's exact Jobs history (EQ Team)`, detailA?.jobs.length === 1 && detailA.jobs[0].includes(`scope=part&target=${A}`), detailA?.jobs);
    const crumb = await b.eval("[...document.querySelectorAll('nav[aria-label=\"Selection breadcrumb\"] [aria-current=page]')].map(e=>e.textContent.trim())");
    check(`${key}: the breadcrumb follows the selected part`, crumb.includes(nameOf(A)), crumb);
    await screenshot(`${key}-line-kept`);
    if (width === 390) { await details(false); await screenshot(`${key}-line-3d`); await details(true); }

    await clickVisible(line(B));
    await framed(B, home, `${key}: another line moves the 3D selection`);
    const stB = await lineState(B), stA2 = await lineState(A);
    await h.waitFor(`(()=>{const d=document.querySelector('#equipment-details .component-line[data-component-id="${B}"] .component-detail');return d&&!d.hidden&&d.querySelector('h4')})()`, 15000);
    check(`${key}: the list stays; the new line is open, marked and shows its own record; the earlier one is folded`,
      same(await lines(), ids) && stB.open === 'true' && stB.current === 'true' && stA2.open === 'false' && stA2.current === null && showsRecord(await detailOf(B), recB), { stA2, stB });
    await b.eval('history.back()');
    const back = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(A)}&&${probe(`p.selected().includes(${JSON.stringify(nodeOf.get(A))})`)}`);
    const stBack = await lineState(A);
    check(`${key}: Back returns the 3D selection and the open, marked line to the earlier part; the list is unchanged`, back && stBack.open === 'true' && stBack.current === 'true' && same(await lines(), ids), stBack);
    await b.eval('history.forward()');
    check(`${key}: Forward restores the later part`, await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(B)}&&document.querySelector(${JSON.stringify(line(B))})?.getAttribute('aria-current')==='true'`));
    check(`${key}: Reset after a line click clears the selection and returns the card to the whole equipment, Technical tab kept`, await reset()
      && await b.eval("!document.querySelector('#equipment-details .component-line')&&document.querySelector('#equipment-details').dataset.cardScope==='equipment'&&!document.querySelector('nav[aria-label=\"Selection breadcrumb\"]')")
      && (await params()).panel === 'technical');

    // ---- The search is kept
    await go(groupRoute);
    await details(true);
    await h.waitFor(`document.querySelectorAll('#equipment-details .component-line').length===${ids.length}`);
    const words = [...new Set(nameOf(A).split(/\s+/).filter((word) => word.length > 2))];
    const term = words.find((word) => { const n = positions.filter((p) => matches(word, p.name, p.semanticKey, p.workbookRow)).length; return n > 1 && n < ids.length; }) ?? nameOf(A);
    await b.setValue('#panel-search', term);
    await b.wait(250);
    const filtered = await lines();
    const target = filtered.find((id) => compactIds.includes(id)) ?? filtered[0];
    await clickVisible(line(target));
    const searched = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(target)}&&${nodeOf.has(target) ? probe(`p.selected().includes(${JSON.stringify(nodeOf.get(target))})`) : 'true'}`, 20000);
    check(`${key}: with the search "${term}" a line click keeps the ${filtered.length} matching lines and the search term`,
      searched && filtered.length >= 1 && same(await lines(), filtered) && (await b.eval("document.querySelector('#panel-search').value")) === term, { filtered, after: await lines() });
    await screenshot(`${key}-search-kept`);
    await b.setValue('#panel-search', '');

    // ---- A records-only part (No visual): the record opens, the camera does not move, the list stays
    if (unanchored) {
      const uRoute = `/eq${url}?grp=${encodeURIComponent(unanchored.group.id)}&panel=technical`;
      await go(uRoute);
      await details(true);
      const uId = unanchored.item.positionId;
      await h.waitFor(`document.querySelector(${JSON.stringify(line(uId))})`, 15000);
      const uLines = await lines();
      await b.wait(400);
      const before = await camera();
      await clickVisible(line(uId));
      const opened = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(uId)}&&document.querySelector(${JSON.stringify(line(uId))})?.getAttribute('aria-expanded')==='true'`, 15000);
      await b.wait(900);
      const stay = await camera();
      const notice = await b.eval("document.querySelector('.qc-notice')?.textContent ?? ''");
      check(`${key}: a records-only part (${unanchored.item.name}) opens its line without moving the camera; the list stays`, opened && near(stay?.target, before?.target, 0.01) && Math.abs(stay.distance - before.distance) < 0.01
        && same(await lines(), uLines) && /no visual binding/.test(notice), { before, stay, notice });
    } else result.states[`${key}-unanchored`] = 'no records-only workbook part in QC01';

    // ---- The mechanism tree still narrows the card (user decision)
    await go(groupRoute);
    await details(false);
    await clickVisible('.mechanism-toggle');
    await b.setValue('#tf', nameOf(A));
    const treePart = `#equipment-mechanisms [data-position-id="${A}"]`;
    for (let i = 0; i < 8 && !await b.eval(`!!document.querySelector(${JSON.stringify(treePart)})`); i++) {
      await b.eval("document.querySelector('#equipment-mechanisms [role=treeitem][aria-expanded=false] > .ti > .twist')?.click()");
    }
    await b.click(`${treePart} > .ti`);
    await b.click('[aria-label="Collapse mechanisms"]');
    const narrowed = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(A)}&&!new URLSearchParams(location.search).has('card')&&document.querySelector('#equipment-details').dataset.cardScope==='part'`, 15000);
    check(`${key}: a mechanism-tree selection still narrows the card to the part`, narrowed, await cardState());
    await details(true);
    await screenshot(`${key}-tree-narrowed`);
    await reset();

    // ---- Scroll position: a shorter window makes the card scroll; a line low in the list keeps its place when clicked
    await b.viewport(width, 640, width === 390);
    await go(groupRoute);
    await details(true);
    await h.waitFor(`document.querySelectorAll('#equipment-details .component-line').length===${ids.length}`);
    await b.eval('scrollTo(0,0)');
    // Scroll the card so its third component line sits just below the card head (the group's long specification list follows the lines).
    const scroll = await b.eval(`(()=>{const a=document.querySelector('#equipment-details');const head=a.querySelector('.sp-head').getBoundingClientRect();const third=a.querySelectorAll('.component-line')[2].getBoundingClientRect();
      const max=a.scrollHeight-a.clientHeight;a.scrollTop=Math.max(0,Math.min(max,a.scrollTop+Math.round(third.top-Math.max(head.bottom,0)-4)));return {top:a.scrollTop,max,scrollable:max>1}})()`);
    await b.wait(200);
    const low = await b.eval(`(()=>{const a=document.querySelector('#equipment-details').getBoundingClientRect();const head=document.querySelector('#equipment-details .sp-head').getBoundingClientRect();
      const bound=${JSON.stringify(ids.filter((id) => nodeOf.has(id)))};const fits=[...document.querySelectorAll('#equipment-details .component-line')].filter(li=>{const r=li.querySelector('.sp-line').getBoundingClientRect();
      return r.top>=Math.max(head.bottom,0)+2&&r.bottom<=Math.min(a.bottom,innerHeight)-2;}).reverse();return (fits.find(li=>bound.includes(li.dataset.componentId))??fits[0])?.dataset.componentId??null})()`);
    assert(low, `${key}: no component line visible in the scrolled card`);
    const lineRect = async (id) => b.eval(`(()=>{const r=document.querySelector(${JSON.stringify(line(id))}).getBoundingClientRect();const a=document.querySelector('#equipment-details');
      return {x:r.left+r.width/2,y:r.top+r.height/2,top:r.top,inCard:r.top-a.getBoundingClientRect().top,scrollTop:a.scrollTop}})()`);
    const before = await lineRect(low);
    await clickAt(before); // a real mouse click; the test does not scroll anything
    await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(low)}&&${nodeOf.has(low) ? probe(`p.selected().includes(${JSON.stringify(nodeOf.get(low))})`) : 'true'}`, 20000);
    await b.wait(600);
    const afterClick = await lineRect(low);
    result.states[`${key}-scroll`] = { scroll, before, afterClick };
    await screenshot(`${key}-scroll-kept`);
    // The clicked line's place inside the card (the breadcrumb row above the workspace may wrap differently for the longer part path).
    check(`${key}: the card keeps its scroll position (${scroll.scrollable ? `scrolled ${Math.round(scroll.top)} px` : 'not scrollable at 640 px'}) and the clicked line keeps its place in the card`,
      Math.abs(afterClick.scrollTop - scroll.top) <= 1 && Math.abs(afterClick.inCard - before.inCard) <= 2 && same(await lines(), ids), result.states[`${key}-scroll`]);
    await b.viewport(width, height, width === 390);

    // ---- RTG01: no workbook, so its Technical tab has no Component positions list (U2-C14 does not apply)
    await go(`/eq/equipment/${rtg.id}?panel=technical`);
    await details(true);
    await h.waitFor("document.querySelector('#equipment-details .technical-tab')", 15000);
    check(`rtg01-${width}: RTG01 has no workbook, so its Technical card has no Component positions list`, !rtgHierarchy.workbook && await b.eval("!document.querySelector('#equipment-details .technical-components')"));

    const errors = b.errors();
    result.console.push({ width, errors });
    check(`${width}px: no browser console errors`, errors.length === 0, errors);
  }

  // ---- Without WebGL a line only opens its record: no URL change, nothing marked (D-412 no-3D rule)
  if (after) {
    await b.close();
    const noGl = await env.browser({ port: 9583, gpu: 'none', width: 1440, height: 960 });
    const hn = env.helpers(noGl);
    await hn.signIn('eq', groupRoute);
    await hn.waitFor(`document.querySelectorAll('#equipment-details .component-line').length===${ids.length}`, 30000);
    const webglText = await noGl.eval("document.body.innerText.includes('WebGL is unavailable')");
    const beforeSearch = await noGl.eval('location.search');
    await clickVisible(line(A), noGl);
    const opened = await hn.waitFor(`document.querySelector(${JSON.stringify(line(A))})?.getAttribute('aria-expanded')==='true'&&!/Loading the technical record/.test(document.querySelector('#equipment-details .component-line[data-component-id="${A}"] .component-detail')?.innerText??'Loading the technical record')`, 15000);
    const st = await lineState(A, noGl);
    const detail = await detailOf(A, noGl);
    await screenshot('qc01-nowebgl-line', noGl);
    check('qc01-nowebgl: without WebGL a line only opens with the part record; the URL and the list do not change', webglText && opened && st.current === null
      && (await noGl.eval('location.search')) === beforeSearch && same(await lines(noGl), ids) && showsRecord(detail, recA), { st, beforeSearch, after: await noGl.eval('location.search') });
    const errors = noGl.errors();
    result.console.push({ noWebgl: true, errors });
    check('qc01-nowebgl: no browser console errors', errors.length === 0, errors);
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
