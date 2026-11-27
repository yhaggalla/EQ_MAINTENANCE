// Repair-U2j (U2-C13): real host and Chrome against a task-owned, marked disposable database (tools/p11/harness.mjs).
//   node tools/repair-u2j/verify-card.mjs <out> before|after
// "before" runs against the HEAD web build and reproduces the defect (a spare-line click narrows the right card; a job card has no 3D
// selection); "after" runs against the repaired build and checks, for QC01 and RTG01 at 1440 and 390 px: a spare-line click frames the part
// and keeps every registered line, the search and the flag filter (open and marked in place, Back/Forward consistent), a project/special
// card frames its target and keeps the tab, status filter and list, the card's scroll position is kept, the mechanism tree still narrows,
// Reset returns to the whole equipment, RTG Flat behaves the same, and no browser console errors.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { root, startEnv, writeJson } from '../p11/harness.mjs';

const [out, stage] = process.argv.slice(2);
assert(out && ['before', 'after'].includes(stage) && process.env.EQ_ARTIFACTS && process.env.EQ_WEBROOT
  && /^EqU2j[\w.-]*$/.test(process.env.EQ_LOCALDB_INSTANCE ?? ''), 'Use isolated outputs and a task-owned EqU2j LocalDB instance.');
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
const RANK = { overdue: 0, dueSoon: 1 };
const readManifest = (model) => JSON.parse(fs.readFileSync(path.join(root, 'artifacts', 'models', model, '1', 'manifest.json'), 'utf8'));
const diagonal = (bounds) => (bounds ? Math.hypot(...bounds.max.map((value, axis) => value - bounds.min[axis])) : Infinity);
const COMPACT = 12; // m: a part small enough for the "close up" camera check (motors, brakes, tyres); long ropes are framed whole
let env;
try {
  env = await startEnv({ tag: 'U2jCard', portalPort: 5961, hostPort: 5962, displaySuffix: '' });
  env.cli('seed-fixtures');
  const seed = env.cli('seed-demo');
  check('Demo seed binds 14 QC and 46 RTG', seed.outcome === 'applied' && seed.sceneBindings?.QC === 14 && seed.sceneBindings?.RTG === 46, seed.sceneBindings);
  const fleet = await env.need('eq', 'GET', '/fleet');
  const equipment = [];
  for (const code of ['QC01', 'RTG01']) {
    const asset = fleet.groups.flatMap((group) => group.items).find((item) => item.code === code);
    const url = `/equipment/${asset.id}`;
    const binding = await env.need('eq', 'GET', `${url}/scene`);
    const hierarchy = await env.need('eq', 'GET', `${url}/hierarchy`);
    const positions = hierarchy.mains.flatMap((main) => main.subs.flatMap((sub) => sub.positions.map((position) => ({ ...position, main: main.instanceId, sub: sub.instanceId }))));
    const nodeOf = new Map(binding.entries.filter((entry) => entry.partPositionId).map((entry) => [entry.partPositionId, entry.nodeKey]));
    const manifest = readManifest(binding.modelCode);
    const size = (id) => diagonal(manifest.nodes.find((node) => node.key === nodeOf.get(id))?.bounds);
    if (code === 'RTG01') {
      // The RTG01 demo spares and jobs are records-only (tyre set A has no visual): register the bound left front outer tyre as a spare and
      // add one open job on it in this task database, so the RTG card clicks can be checked against a visible part.
      const tyre = binding.entries.find((entry) => entry.nodeKey === 'gantry.tyre.left.front.outer').partPositionId;
      const register = await env.need('eq', 'GET', `${url}/current-state/spare-parts?scope=equipment`);
      if (!register.rows.some((row) => row.position.id === tyre)) {
        const types = await env.need('eq', 'GET', '/spare-part-types');
        const type = types.find((row) => row.active && row.code === 'tyre-set') ?? types.find((row) => row.active);
        await env.need('admin', 'POST', `${url}/spare-parts`, { positionId: tyre, sparePartTypeId: type.id, condition: 'original', itemDescription: `${code} U2j bound tyre` }, 201);
      }
      await env.need('eq', 'POST', '/jobs', { equipmentId: asset.id, target: { level: 'part', partPositionId: tyre }, kind: 'repair', title: 'U2j left front tyre survey', initialStatus: 'pending' }, 201);
    }
    const spareRows = (await env.need('eq', 'GET', `${url}/current-state/spare-parts?scope=equipment`)).rows
      .map((row, index) => [row, index]).sort((a, b) => (RANK[a[0].flag] ?? 2) - (RANK[b[0].flag] ?? 2) || a[1] - b[1]).map(([row]) => row);
    const jobs = (await env.need('eq', 'GET', `${url}/current-state/special?scope=equipment`)).jobs;
    const bound = spareRows.filter((row) => nodeOf.has(row.position.id));
    const compact = bound.filter((row) => size(row.position.id) < COMPACT);
    assert(bound.length >= 1, `${code} needs a bound spare line`);
    const workbookItems = (groups) => groups.flatMap((group) => [...group.items, ...workbookItems(group.groups)]);
    const treeName = (id) => workbookItems(hierarchy.workbook ?? []).find((item) => item.positionId === id)?.name ?? positions.find((position) => position.id === id).displayName;
    const openJobs = (level) => jobs.filter((job) => job.workStatus !== 'completed' && job.target?.level === level && !job.equipmentTypeCode
      && (level !== 'part' || nodeOf.has(job.target.partPositionId)));
    const openJob = (level) => openJobs(level).find((job) => level !== 'part' || size(job.target.partPositionId) < COMPACT) ?? openJobs(level)[0];
    // A: a bound line that is not the first one; B: another bound line (to move the selection), when the equipment has one.
    const pool = compact.length ? compact : bound;
    const first = pool.find((row) => row !== spareRows[0]) ?? pool[0];
    const second = pool.find((row) => row !== spareRows[0] && row !== first) ?? null;
    equipment.push({ code, id: asset.id, url, nodeOf, size, positions, spareRows, jobs, treeName, a: first, b: second, bound: bound.map((row) => row.position.id), partJob: openJob('part'), subJob: openJob('sub') });
    result.states[code] = { registered: spareRows.length, bound: bound.map((row) => `${row.position.displayName} (${size(row.position.id).toFixed(1)} m)`), a: first?.position.displayName, b: second?.position.displayName, jobs: jobs.map((job) => `${job.workStatus} ${job.target?.level ?? 'fleet'} ${job.title}`) };
  }

  const b = await env.browser({ port: 9561, gpu: 'swiftshader', width: 1440, height: 960 });
  result.browser = b.browser;
  const h = env.helpers(b);
  const screenshot = async (name) => { await b.wait(250); await b.screenshot(path.join(out, 'screens', `${stage}-${name}.png`)); };
  const mouse = (x, y, type, buttons = 1) => b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 });
  const clickAt = async ({ x, y }) => { await mouse(x, y, 'mousePressed'); await mouse(x, y, 'mouseReleased', 0); await b.wait(150); };
  async function clickVisible(selector) {
    const shown = await b.eval(`(()=>{const element=document.querySelector(${JSON.stringify(selector)});if(!element)return false;
      element.scrollIntoView({block:'center'});const rect=element.getBoundingClientRect();return rect.width>0&&rect.height>0;})()`);
    assert(shown, `Missing or hidden ${selector}`);
    await b.click(selector);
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
  const go = async (route) => { await h.go(route); assert(await h.waitFor(settled, 45000), `${route} viewer did not become ready`); };
  const params = () => b.eval('Object.fromEntries(new URLSearchParams(location.search))');
  const row = (id) => `.sp-row[data-pos="${id}"] button.sp-line`;
  const lines = () => b.eval("[...document.querySelectorAll('#equipment-details .sp-row')].map(li=>li.dataset.pos)");
  const cards = () => b.eval("[...document.querySelectorAll('#equipment-details .eq-current-card')].map(li=>li.dataset.jobId??li.getAttribute('aria-label'))");
  const lineState = (id) => b.eval(`(()=>{const l=document.querySelector(${JSON.stringify(row(id))});return l?{open:l.getAttribute('aria-expanded'),current:l.getAttribute('aria-current'),marked:l.closest('.sp-row').classList.contains('is-selected')}:null})()`);
  const cardState = () => b.eval("(()=>{const a=document.querySelector('#equipment-details');return {scope:a.dataset.cardScope,target:a.dataset.cardTargetId,held:a.dataset.cardHeld??null,head:a.querySelector('.scope-context h2')?.textContent??null}})()");
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const framed = async (item, id, home, name) => {
    const key = item.nodeOf.get(id);
    const fit = await h.waitFor(`${settled}&&${probe(`p.selected().includes(${JSON.stringify(key)})`)}&&new URLSearchParams(location.search).get('part')===${JSON.stringify(id)}`, 20000);
    const bounds = await b.eval(probe(`p.bounds(${JSON.stringify(key)})`));
    const close = await camera();
    const centre = bounds?.min.map((value, axis) => (value + bounds.max[axis]) / 2);
    const large = item.size(id) >= COMPACT;
    const detail = { key, size: item.size(id), home, close, centre, search: await b.eval('location.search') };
    // A compact part is framed close up; a long part (a rope set) is framed whole around its centre, as the tree does.
    check(name + (large ? ' (long part framed whole)' : ''), fit && near(close?.target, centre) && (large || close.distance < home.distance * 0.55), detail);
    return close;
  };
  const selectInTree = async (item, id) => {
    await clickVisible('.mechanism-toggle');
    await b.setValue('#tf', item.treeName(id));
    const treePart = `#equipment-mechanisms [data-position-id="${id}"]`;
    for (let i = 0; i < 6 && !await b.eval(`!!document.querySelector(${JSON.stringify(treePart)})`); i++) {
      await b.eval("document.querySelector('#equipment-mechanisms [role=treeitem][aria-expanded=false] > .ti > .twist')?.click()");
    }
    await b.click(`${treePart} > .ti`);
    await b.click('[aria-label="Collapse mechanisms"]');
  };
  const reset = async () => {
    await details(false);
    await clickVisible('button[title="Reset view"]');
    return h.waitFor(`['main','sub','grp','part','container','area','focus','card'].every(key=>!new URLSearchParams(location.search).has(key))&&${settled}&&${probe('p.selected().length===0')}`);
  };

  await h.signIn('eq', `/eq${equipment[0].url}`);
  for (const width of [1440, 390]) {
    const height = width === 390 ? 844 : 960;
    await b.viewport(width, height, width === 390);
    b.clearEvents();
    for (const item of equipment) {
      const route = `/eq${item.url}`;
      const key = `${item.code.toLowerCase()}-${width}`;
      const all = item.spareRows.map((r) => r.position.id);

      // ---- Spare line click (U2-C13): the whole list stays; the part is framed and its line opens and is marked in place
      await go(route);
      const home = await camera();
      await details(true);
      assert(await h.waitFor(`document.querySelectorAll('#equipment-details .sp-row').length===${all.length}`, 15000), `${key} spare lines`);
      check(`${key}: the whole-equipment card lists all ${all.length} registered spare lines`, same(await lines(), all), await lines());
      await screenshot(`${key}-spare-initial`);
      await clickVisible(row(item.a.position.id));
      if (!after) {
        // Reproduction on the HEAD build: the click selects the part and the card narrows to that part's own line.
        await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(item.a.position.id)}&&document.querySelectorAll('#equipment-details .sp-row').length===1`, 15000);
        const narrowed = await lines();
        result.states[`${key}-before-spare`] = { before: all.length, after: narrowed.length, search: await params(), card: await cardState() };
        await screenshot(`${key}-spare-narrowed`);
        check(`${key}: reproduced, a spare-line click narrows the card from ${all.length} lines to ${narrowed.length}`, narrowed.length === 1 && all.length > 1, result.states[`${key}-before-spare`]);
        // Projects/Special on the HEAD build: a job card has no 3D selection (only its title opens the job).
        await go(`${route}?panel=special`);
        await details(true);
        assert(await h.waitFor("document.querySelectorAll('#equipment-details .eq-current-card').length>0", 15000), `${key} job cards`);
        const jobId = item.partJob?.id;
        const beforeSearch = await b.eval('location.search');
        if (jobId) await b.eval(`[...document.querySelectorAll('#equipment-details .eq-current-card')].find(li=>li.querySelector('a')?.getAttribute('href')?.endsWith(${JSON.stringify(jobId)}))?.querySelector('.current-job-date')?.click()`);
        await b.wait(600);
        const noPick = await b.eval("!document.querySelector('#equipment-details .current-job-pick')");
        result.states[`${key}-before-special`] = { search: await b.eval('location.search'), selected: await b.eval(probe('p.selected()')), noPick };
        await screenshot(`${key}-special`);
        check(`${key}: reproduced, a project/special card click selects nothing in 3D`, noPick && (await b.eval('location.search')) === beforeSearch, result.states[`${key}-before-special`]);
        continue;
      }
      await framed(item, item.a.position.id, home, `${key}: a spare-line click frames its part close up`);
      const afterA = await lines();
      const stateA = await lineState(item.a.position.id);
      const cardA = await cardState();
      const searchA = await params();
      await screenshot(`${key}-spare-card-kept`);
      check(`${key}: the card keeps all ${all.length} lines, opens and marks the clicked line in place`, same(afterA, all) && stateA?.open === 'true' && stateA.current === 'true' && stateA.marked
        && cardA.scope === 'equipment' && cardA.held === 'true' && searchA.card === 'equipment' && searchA.focus === 'part', { afterA, stateA, cardA, searchA });
      const crumb = await b.eval("[...document.querySelectorAll('nav[aria-label=\"Selection breadcrumb\"] [aria-current=page]')].map(e=>e.textContent.trim())");
      check(`${key}: the breadcrumb follows the selected part`, crumb.includes(item.treeName(item.a.position.id)) || crumb.includes(item.a.position.displayName), crumb);
      if (width === 390) { await details(false); await screenshot(`${key}-spare-3d`); await details(true); }
      if (item.b) {
        await clickVisible(row(item.b.position.id));
        await framed(item, item.b.position.id, home, `${key}: another line moves the 3D selection`);
        const stB = await lineState(item.b.position.id), stA = await lineState(item.a.position.id);
        check(`${key}: the list stays; the new line is open and marked, the earlier one folded`, same(await lines(), all) && stB.open === 'true' && stB.current === 'true' && stA.open === 'false' && stA.current === null, { stA, stB });
        await b.eval('history.back()');
        const back = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(item.a.position.id)}&&${probe(`p.selected().includes(${JSON.stringify(item.nodeOf.get(item.a.position.id))})`)}`);
        const stBack = await lineState(item.a.position.id);
        check(`${key}: Back returns the 3D selection and the open, marked line to the earlier part; the list is unchanged`, back && stBack.open === 'true' && stBack.current === 'true' && same(await lines(), all), stBack);
        await b.eval('history.forward()');
        check(`${key}: Forward restores the later part`, await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(item.b.position.id)}&&document.querySelector(${JSON.stringify(row(item.b.position.id))})?.getAttribute('aria-current')==='true'`));
      }
      check(`${key}: Reset after a card click clears the selection and returns the card to the whole equipment (folded, nothing marked)`, await reset()
        && await b.eval(`document.querySelectorAll('#equipment-details .sp-row').length===${all.length}&&!document.querySelector('#equipment-details .sp-line[aria-expanded=true],#equipment-details .sp-line[aria-current]')&&!document.querySelector('nav[aria-label="Selection breadcrumb"]')`));

      // ---- Search and flag filter are kept
      await details(true);
      const term = item.code === 'QC01' ? 'motor' : 'tyre';
      await b.setValue('#panel-search', term);
      await b.wait(200);
      const filtered = await lines();
      const target = item.spareRows.find((r) => filtered.includes(r.position.id) && item.nodeOf.has(r.position.id));
      if (target && filtered.length > 1) {
        await clickVisible(row(target.position.id));
        const ok = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(target.position.id)}&&${probe(`p.selected().includes(${JSON.stringify(item.nodeOf.get(target.position.id))})`)}`);
        check(`${key}: with the search "${term}" a line click keeps the ${filtered.length} matching lines and the search term`, ok && same(await lines(), filtered) && (await b.eval("document.querySelector('#panel-search').value")) === term, { filtered, after: await lines() });
      } else check(`${key}: search "${term}" leaves more than one bound line to test`, false, { filtered });
      await b.setValue('#panel-search', '');
      const overdue = item.spareRows.filter((r) => r.flag === 'overdue');
      if (overdue.length) {
        await clickVisible('#equipment-details button.spare-flag[data-flag="overdue"]');
        await h.waitFor(`document.querySelectorAll('#equipment-details .sp-row').length===${overdue.length}`);
        const pick = overdue.find((r) => item.nodeOf.has(r.position.id)) ?? overdue[0];
        await clickVisible(row(pick.position.id));
        await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(pick.position.id)}`);
        await b.wait(400);
        const kept = await lines();
        check(`${key}: the overdue filter stays on and its ${overdue.length} lines stay after a line click`, same(kept, overdue.map((r) => r.position.id))
          && await b.eval("document.querySelector('#equipment-details button.spare-flag[data-flag=\"overdue\"]').getAttribute('aria-pressed')==='true'"), { kept });
        await screenshot(`${key}-flag-kept`);
        await clickVisible('#equipment-details button.spare-flag[data-flag="all"]');
      } else result.states[`${key}-flag`] = 'no overdue lines on this equipment';
      await reset();

      // ---- Projects/Special: a job card frames its target; the tab, status filter and list stay
      await details(true);
      await clickVisible('#tab-special');
      assert(await h.waitFor("document.querySelectorAll('#equipment-details .eq-current-card').length>0", 15000), `${key} job cards`);
      await clickVisible('#equipment-details .special-filters button:nth-child(2)'); // Open
      await b.wait(200);
      const openCards = await cards();
      if (item.partJob) {
        const cardSel = `#equipment-details .eq-current-card[data-job-id="${item.partJob.id}"]`;
        await clickVisible(`${cardSel} .current-job-date`); // anywhere on the card except its title link
        const partId = item.partJob.target.partPositionId;
        await framed(item, partId, home, `${key}: a project/special card frames its part close up`);
        const kept = await cards();
        const marked = await b.eval(`document.querySelector(${JSON.stringify(cardSel)}).classList.contains('is-selected')&&document.querySelector(${JSON.stringify(cardSel + ' .current-job-pick')}).getAttribute('aria-current')==='true'`);
        const p = await params();
        check(`${key}: the Projects/Special tab, its Open filter and its ${openCards.length} cards stay; the card is marked`, same(kept, openCards) && marked && p.panel === 'special' && p.card === 'equipment'
          && await b.eval("document.querySelector('#tab-special').getAttribute('aria-selected')==='true'&&document.querySelector('#equipment-details .special-filters button:nth-child(2)').getAttribute('aria-pressed')==='true'"), { openCards, kept, marked, p });
        await screenshot(`${key}-special-card-kept`);
        if (width === 390) { await details(false); await screenshot(`${key}-special-3d`); await details(true); }
      } else check(`${key}: an open part job exists for the card check`, false, result.states[item.code]);
      if (item.subJob) {
        await clickVisible(`#equipment-details .eq-current-card[data-job-id="${item.subJob.id}"] .current-job-pick`); // keyboard control
        const ok = await h.waitFor(`new URLSearchParams(location.search).get('sub')===${JSON.stringify(item.subJob.target.subInstanceId)}&&${settled}&&${probe('p.selected().length>0')}`, 20000);
        const moved = await camera();
        // The tree's fit of a submechanism targets the centre of the union of its selected nodes.
        const union = await b.eval(probe("(()=>{const bs=p.selected().map(k=>p.bounds(k)).filter(Boolean);if(!bs.length)return null;return [0,1,2].map(i=>(Math.min(...bs.map(x=>x.min[i]))+Math.max(...bs.map(x=>x.max[i])))/2)})()"));
        check(`${key}: a sub-level job card selects and frames its submechanism in 3D and keeps the list`, ok && same(await cards(), openCards) && near(moved.target, union, 0.5),
          { selected: await b.eval(probe('p.selected().length')), moved, union });
      }
      const noPickForWhole = await b.eval(`[...document.querySelectorAll('#equipment-details .eq-current-card')].filter(li=>/Whole (equipment|fleet)/.test(li.querySelector('.current-job-meta').textContent)).every(li=>!li.querySelector('.current-job-pick'))`);
      check(`${key}: whole-equipment and fleet job cards offer no 3D selection`, noPickForWhole);
      check(`${key}: Reset keeps the Projects/Special tab`, await reset() && (await params()).panel === 'special');

      // ---- The mechanism tree still narrows the card (user decision)
      await details(false);
      await b.eval("document.querySelector('#tab-spareParts')?.click()");
      await selectInTree(item, item.a.position.id);
      const narrowed = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(item.a.position.id)}&&!new URLSearchParams(location.search).has('card')&&document.querySelector('#equipment-details').dataset.cardScope==='part'&&document.querySelectorAll('#equipment-details .sp-row').length===1`, 15000);
      await details(true);
      await screenshot(`${key}-tree-narrowed`);
      check(`${key}: a mechanism-tree selection still narrows the card to the part`, narrowed, { lines: await lines(), card: await cardState() });
      await reset();

      // ---- Scroll position: a shorter window makes the card scroll; a line low in the list keeps its place when clicked
      await b.viewport(width, 640, width === 390);
      await go(route);
      await details(true);
      await h.waitFor(`document.querySelectorAll('#equipment-details .sp-row').length===${all.length}`);
      await b.eval('scrollTo(0,0)');
      const scroll = await b.eval(`(()=>{const a=document.querySelector('#equipment-details');const max=a.scrollHeight-a.clientHeight;a.scrollTop=Math.max(0,Math.round(max/2));return {top:a.scrollTop,max,scrollable:max>1}})()`);
      await b.wait(200);
      // The lowest bound line fully visible below the card's sticky head and inside the window (else the lowest visible line).
      const low = await b.eval(`(()=>{const a=document.querySelector('#equipment-details').getBoundingClientRect();const head=document.querySelector('#equipment-details .sp-head').getBoundingClientRect();
        const bound=${JSON.stringify(item.bound)};const fits=[...document.querySelectorAll('#equipment-details .sp-row')].filter(li=>{const r=li.querySelector('.sp-line').getBoundingClientRect();
        return r.top>=Math.max(head.bottom,0)+2&&r.bottom<=Math.min(a.bottom,innerHeight)-2;}).reverse();return (fits.find(li=>bound.includes(li.dataset.pos))??fits[0])?.dataset.pos??null})()`);
      assert(low, `${key}: no spare line visible in the scrolled card`);
      // Position of a line on screen and inside the card (the card itself moves down once when the first selection adds the U1 breadcrumb row).
      const lineRect = async (id) => b.eval(`(()=>{const r=document.querySelector(${JSON.stringify(row(id))}).getBoundingClientRect();const a=document.querySelector('#equipment-details');
        return {x:r.left+r.width/2,y:r.top+r.height/2,top:r.top,inCard:r.top-a.getBoundingClientRect().top,scrollTop:a.scrollTop}})()`);
      const waitPart = (id) => h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(id)}&&${item.nodeOf.has(id) ? probe(`p.selected().includes(${JSON.stringify(item.nodeOf.get(id))})`) : 'true'}`, 20000);
      const before = await lineRect(low);
      await clickAt(before); // a real mouse click; the test does not scroll anything
      await waitPart(low);
      await b.wait(500);
      const afterFirst = await lineRect(low);
      // A second, higher line clicked once the breadcrumb is shown: nothing above the card changes, so that line keeps its screen position too.
      const other = await b.eval(`(()=>{const a=document.querySelector('#equipment-details').getBoundingClientRect();const head=document.querySelector('#equipment-details .sp-head').getBoundingClientRect();
        const lowTop=document.querySelector(${JSON.stringify(row(low))}).getBoundingClientRect().top;
        const fits=[...document.querySelectorAll('#equipment-details .sp-row')].filter(li=>li.dataset.pos!==${JSON.stringify(low)}).filter(li=>{const r=li.querySelector('.sp-line').getBoundingClientRect();
        return r.top<lowTop&&r.top>=Math.max(head.bottom,0)+2&&r.bottom<=Math.min(a.bottom,innerHeight)-2;});return fits.at(-1)?.dataset.pos??null})()`);
      let second = null;
      if (other) {
        const beforeOther = await lineRect(other);
        await clickAt(beforeOther);
        await waitPart(other);
        await b.wait(500);
        second = { other, beforeOther, afterOther: await lineRect(other) };
      }
      result.states[`${key}-scroll`] = { scroll, before, afterFirst, second, breadcrumbRow: Math.round(afterFirst.top - before.top) };
      await screenshot(`${key}-scroll-kept`);
      check(`${key}: the card keeps its scroll position (${scroll.scrollable ? `scrolled ${Math.round(scroll.top)} px` : 'not scrollable at 640 px'}); the clicked line keeps its place in the card${second ? ' and, for a second click, on screen' : ''}`,
        Math.abs(afterFirst.scrollTop - scroll.top) <= 1 && Math.abs(afterFirst.inCard - before.inCard) <= 2 && same(await lines(), all)
          && (!second || (Math.abs(second.afterOther.scrollTop - scroll.top) <= 1 && Math.abs(second.afterOther.top - second.beforeOther.top) <= 2)), result.states[`${key}-scroll`]);
      await b.viewport(width, height, width === 390);

      // ---- RTG Flat: the same card behaviour
      if (item.code === 'RTG01') {
        await go(`${route}?view=flat`);
        await details(true);
        await h.waitFor(`document.querySelector(${JSON.stringify(row(item.a.position.id))})`);
        await clickVisible(row(item.a.position.id));
        const ok = await h.waitFor(`new URLSearchParams(location.search).get('part')===${JSON.stringify(item.a.position.id)}&&${settled}&&${probe(`p.selected().includes(${JSON.stringify(item.nodeOf.get(item.a.position.id))})&&p.camera().orthographic`)}`, 20000);
        await details(false);
        await screenshot(`${key}-flat-spare`);
        check(`${key} Flat: a spare-line click selects the part in Flat and keeps all lines`, ok && same(await lines(), all) && (await params()).view === 'flat' && (await params()).card === 'equipment');
      }
    }
    const errors = b.errors();
    result.console.push({ width, errors });
    check(`${width}px: no browser console errors`, errors.length === 0, errors);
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
