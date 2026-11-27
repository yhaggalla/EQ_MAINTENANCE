// R04 AM08/AM09 coverage running in the authenticated P10 host and marked disposable database.
export async function checkWorkbook({ b, h, check, qc1, qc2, hierarchy, map1 }) {
  const group = 's-trolley-trolley-trolley-wheel';
  const groupPath = `/eq/equipment/${qc1}?grp=${group}`;
  const drawer = '.mechanism-drawer';
  const scopeSelector = `[data-workbook-group="${group}"]`;
  const allItems = groups => groups.flatMap(g => [...g.items, ...allItems(g.groups)]);
  const workbook = allItems(hierarchy.workbook);
  const a = workbook.find(item => item.key === 'trolley.wheel.ls-b.1');
  const c = workbook.find(item => item.key === 'trolley.wheel.ws-b.1');
  if (!a?.positionId || !c?.positionId) throw new Error('Expected persisted synthetic trolley wheel positions.');
  const panel = tab => `/equipment/${qc1}/current-state/${tab}?scope=group&targetId=${group}`;

  await h.signIn('admin', `/eq/equipment/${qc1}`);
  const spareType = await h.need('POST', '/admin/spare-part-types', {
    code: 'r04-wheel', name: 'Synthetic R04 wheels', defaultExpectedLifeMonths: 48,
  }, 201);
  const initial = await h.need('GET', panel('spare-parts'));
  for (const [item, serial] of [[a, 'R04-WHEEL-ALPHA'], [c, 'R04-WHEEL-BETA']]) {
    const row = initial.rows.find(r => r.position.id === item.positionId);
    const body = { itemDescription: 'Synthetic trolley wheel', brand: 'Synthetic', serialNumber: serial };
    if (row) await h.need('POST', `/equipment/${qc1}/positions/${item.positionId}/spare-part/record-original`, { ...body, version: row.version });
    else await h.need('POST', `/equipment/${qc1}/spare-parts`, { ...body, positionId: item.positionId, sparePartTypeId: spareType.id, condition: 'original' }, 201);
  }
  const qc2Scene = await h.need('GET', `/equipment/${qc2}/scene`);
  const other = qc2Scene.entries.find(entry => entry.nodeKey === a.key)?.partPositionId;
  for (const [equipmentId, positionId, title] of [
    [qc1, a.positionId, 'Synthetic R04 alpha wheel survey'],
    [qc1, c.positionId, 'Synthetic R04 beta wheel survey'],
    [qc1, map1['hoist.drive.motor.a'], 'Synthetic R04 outside-group survey'],
    [qc2, other, 'Synthetic R04 other-crane survey'],
  ]) {
    await h.need('POST', '/jobs', { equipmentId, target: { level: 'part', partPositionId: positionId }, kind: 'replacement', title, initialStatus: 'pending' }, 201);
  }

  // Repair-U2 (D-360, D-357): the U1 Mechanisms rail (div#equipment-mechanisms toggled by the Mechanisms button) holds a role=tree whose
  // groups fold until opened, the filter is ".tree-excel-only", and Management has no crane-panel Jobs links, so the link checks run as
  // EQ Team. Every assertion of the R04 module is kept.
  const checked = () => b.eval("document.querySelector('.tree-excel-only input').checked");
  const click = selector => b.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const expandAll = async () => { for (let i = 0; i < 40; i++) { const n = await b.eval(`(() => { const t = [...document.querySelectorAll('${drawer} [role=treeitem][aria-expanded=false] > .ti > .twist')]; t.forEach(x => x.click()); return t.length; })()`); if (!n) return; await b.wait(60); } };
  const counts = async () => { await expandAll(); return b.eval(`({
    leafCount: document.querySelectorAll('${drawer} [data-workbook-item]').length,
    top: [...document.querySelectorAll('${drawer} .mech-tree > li > ul > [data-workbook-group]')].map(e => e.dataset.workbookGroup),
    unlisted: document.querySelectorAll('${drawer} [data-excel=false]').length,
    refs: document.querySelectorAll('${drawer} [role=treeitem][aria-disabled=true]').length,
    tabs: [...document.querySelectorAll('.current-tabs button')].map(t => t.textContent.trim()),
    active: document.querySelector('.current-tabs button[aria-selected=true]').textContent.trim(),
    collapsed: !!document.querySelector('${drawer}').hidden,
  })`); };
  const search = term => b.eval(`(() => {
    const input = document.querySelector('#current-state input[type=search], .current-panel input[type=search]');
    if (!input) throw new Error('No search on the current tab');
    input.scrollIntoView({block:'center'});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input, ${JSON.stringify(term)});
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  const jobsLinks = () => b.eval("[...document.querySelectorAll('.current-panel a')].filter(a=>/^(Open( equipment)?|View) in Jobs$/.test(a.textContent.trim())).map(a=>a.getAttribute('href'))");
  const panelText = () => b.eval("document.querySelector('#current-state').innerText");
  const showTree = () => b.eval(`(() => { if (document.querySelector('${drawer}').hidden) document.querySelector('.mechanism-toggle').click(); })()`);

  for (const [device, width, height] of [['desktop', 1920, 1080], ['phone', 390, 844]]) {
    await b.viewport(width, height, device === 'phone');
    await h.signIn('mgmt', `/eq/equipment/${qc1}?view=flat&panel=maintenance`);
    if (!await h.ready() || !await h.waitFor("document.querySelector('.tree-excel-only input') && document.querySelector('.current-panel input[type=search]')"))
      throw new Error(`Workbook controls did not load at ${device} width`);
    const initialTree = await counts();
    check(`AM08-DEFAULT-${device}`, 'Saved Flat and removed tabs open in 3D with a collapsed workbook tree and spare search', initialTree.collapsed
      && initialTree.active === 'Spare part status' && initialTree.tabs.join('|') === 'Spare part status|Projects/Special|Technical'
      && await checked() && (await h.diag()).canvases === 1, initialTree);
    await showTree();
    await click('.tree-excel-only input');
    await h.waitFor("document.querySelector('[data-workbook-group=m-systems]')");
    const all = await counts();
    await click('.tree-excel-only input');
    await h.waitFor("!document.querySelector('[data-workbook-group=m-systems]')");
    const filtered = await counts();
    check(`AM08-TREE-${device}`, 'Workbook mechanism order and filter expose all 400 Excel rows and retain other recorded items', all.top.at(-1) === 'm-systems'
      && all.unlisted > 0 && filtered.leafCount === 400 && filtered.refs > 0 && filtered.unlisted === 0
      && filtered.top.join() === 'm-trolley,m-mhouse,m-gantry,m-boom-apex', { all, filtered });

    await b.eval(`document.querySelector(${JSON.stringify(drawer + ' ' + scopeSelector)}).focus()`);
    await b.key('Enter');
    await h.waitFor(`location.search.includes('grp=${group}') && document.querySelector('#current-state .current-spare')`);
    const highlighted = await h.waitFor(`(() => {
      const selected = globalThis.__EQ_QC_DIAG__?.probe?.selected() ?? [];
      return selected.includes(${JSON.stringify(a.key)}) && selected.includes(${JSON.stringify(c.key)});
    })()`);
    const selectedKeys = await h.probe('p.selected()');
    const crumbs = await b.eval("[...document.querySelectorAll('.breadcrumb button, .breadcrumb [aria-current=page]')].map(e=>e.textContent.trim())");
    const mgmtLinks = await jobsLinks();
    const groupUrl = new URLSearchParams(await h.search()).get('grp');
    const fits = await h.fits();
    const hasWriterAction = (await h.text()).includes('Add special job');
    check(`AM09-GROUP-${device}`, 'Selecting a workbook subassembly updates the URL, breadcrumb and bound highlights; Management has no Jobs link or writer action (D-357)',
      groupUrl === group && crumbs.join('|') === 'QC01|Trolley|Trolley|Trolley wheel'
      && highlighted && mgmtLinks.length === 0
      && !hasWriterAction && fits, { selectedKeys, crumbs, mgmtLinks, groupUrl, hasWriterAction, fits });
    await b.eval("document.querySelector('.mechanism-drawer .mech-tree')?.scrollTo?.(0,0); window.scrollTo(0,0)");
    await h.shot(`r04-${device}-group`);
    // On a phone the Mechanisms overlay covers the page; close it (Collapse mechanisms) before working in the panel, as a user would.
    if (device === 'phone') await b.eval("document.querySelector('.mechanism-drawer:not([hidden]) button[aria-label=\"Collapse mechanisms\"]')?.click()");
    // Below 1280 px the crane panel is the U1 "Details" drawer: open it before working in the panel.
    if (device === 'phone') { await b.eval("document.querySelector('button.drawer-btns[aria-controls=equipment-details]')?.click()"); await h.waitFor("document.querySelector('.side-panel.open')"); }

    await search('R04-WHEEL-ALPHA');
    const spare = await b.eval("[...document.querySelectorAll('#current-state .current-spare')].map(r=>r.textContent)");
    check(`AM08-SPARE-${device}`, 'Spare-parts search matches the recorded serial inside the selected group',
      spare.length === 1 && spare[0].includes('R04-WHEEL-ALPHA') && !spare[0].includes('R04-WHEEL-BETA'), { count: spare.length });
    // U2-C10 (D-409, Repair-U2i) and U2-C13 (D-412, Repair-U2j): with a 3D view, opening a spare line selects that part (as the tree does),
    // frames it and opens its record in place, while the card keeps the group list and its search (client-only card=group:<id>); Back
    // returns to the group selection, where the remaining group checks continue unchanged.
    await b.eval("(()=>{const l=document.querySelector('.current-spare .sp-line');if(l&&l.getAttribute('aria-expanded')!=='true')l.click();})()");
    const spareOpened = await h.waitFor(`new URL(location.href).searchParams.get('part') === ${JSON.stringify(a.positionId)} && new URL(location.href).searchParams.get('focus') === 'part'
      && new URL(location.href).searchParams.get('card') === ${JSON.stringify(`group:${group}`)}
      && document.querySelector('#current-state .current-spare .sp-line')?.getAttribute('aria-expanded') === 'true'
      && document.querySelector('#current-state .current-spare .sp-line')?.getAttribute('aria-current') === 'true'
      && (globalThis.__EQ_QC_DIAG__?.probe?.selected() ?? []).join() === ${JSON.stringify(a.key)}`);
    const keptList = await b.eval(`({ scope: document.querySelector('#equipment-details').dataset.cardScope, target: document.querySelector('#equipment-details').dataset.cardTargetId,
      lines: [...document.querySelectorAll('#current-state .current-spare')].map(r => r.textContent.includes('R04-WHEEL-ALPHA')), term: document.querySelector('#panel-search')?.value })`);
    await h.shot(`r04-${device}-spare-search`);
    check(`AM08-SPARE-OPEN-${device}`, 'Opening the matching spare line selects and frames that part and opens its record in place; the card keeps the group list and search (U2-C10, U2-C13)',
      spareOpened && keptList.scope === 'group' && keptList.target === group && keptList.lines.length === 1 && keptList.lines[0] && keptList.term === 'R04-WHEEL-ALPHA',
      { search: await h.search(), selected: await h.probe('p.selected()'), keptList });
    await b.eval('history.back()');
    await h.waitFor(`new URL(location.href).searchParams.get('grp') === ${JSON.stringify(group)} && document.querySelector('#current-state .current-spare')`);
    await search('R04 missing serial');
    const noSpare = (await panelText()).includes('No matches in this selection.');

    await b.clickText('button[role=tab]', 'Projects/Special');
    await h.waitFor("document.querySelector('#current-state').innerText.includes('beta wheel survey')");
    const beforeJobs = await panelText();
    await search('alpha wheel');
    const jobs = await panelText();
    check(`AM08-SPECIAL-${device}`, 'Special search matches one in-group job and never exposes work from another group or crane',
      beforeJobs.includes('beta wheel survey') && jobs.includes('alpha wheel survey') && !/beta wheel|outside-group|other-crane/.test(jobs), { jobs, beforeJobs: beforeJobs.slice(0, 300), panelHtml: await b.eval("document.querySelector('#current-state')?.outerHTML.length ?? null") });
    await h.shot(`r04-${device}-special-search`);
    await search('outside-group survey');
    const noSpecial = (await panelText()).includes('No matches in this selection.');

    await b.clickText('button[role=tab]', 'Technical');
    await h.waitFor("document.querySelector('#current-state .technical-components')");
    await search(a.name);
    const technical = await panelText();
    check(`AM08-TECHNICAL-${device}`, 'Technical search filters the visible group records to the matching recorded position',
      technical.includes(a.name) && !technical.includes(c.name) && !technical.includes('Installed item'), { technical });
    await h.shot(`r04-${device}-technical-search`);
    await search('R04 missing technical record');
    const noTechnical = (await panelText()).includes('No matches in this selection.');
    check(`AM08-NO-MATCH-${device}`, 'Each tab reports a scoped empty result and excludes results from other scopes',
      noSpare && noSpecial && noTechnical, { noSpare, noSpecial, noTechnical });
    await search(a.name);

    // U2-C14 (D-415, supersedes the D-413 drill-down): the Component positions line selects the installed position in 3D (as the tree
    // does) and opens its own technical record in place, while the card keeps the group list and the Technical tab (client-only
    // card=group:<id>). Every R04 assertion is kept: the persisted position is selected (URL, 3D highlight), its recorded installation is
    // shown, and the exact Jobs history of the part is reachable.
    await b.clickText('.technical-components button', a.name);
    const line = `#current-state .component-line[data-component-id="${a.positionId}"]`;
    const partRoute = `new URL(location.href).searchParams.get('part') === ${JSON.stringify(a.positionId)}`;
    const keptTechnical = await h.waitFor(`${partRoute} && new URL(location.href).searchParams.get('card') === ${JSON.stringify(`group:${group}`)}
      && document.querySelector('.current-tabs [aria-selected=true]')?.textContent.trim() === 'Technical'
      && document.querySelector('#equipment-details')?.dataset.cardScope === 'group' && document.querySelector('#equipment-details')?.dataset.cardTargetId === ${JSON.stringify(group)}
      && document.querySelector('${line} button.sp-line')?.getAttribute('aria-expanded') === 'true' && document.querySelector('${line} button.sp-line')?.getAttribute('aria-current') === 'true'`);
    const partPath = new URLSearchParams(await h.search());
    const partPanelOpen = device !== 'phone' || await h.waitFor("document.querySelector('.side-panel.open')");
    const partDataReady = await h.waitFor(`globalThis.__EQ_QC_DIAG__?.probe?.selected()?.join() === ${JSON.stringify(a.key)} &&
      document.querySelector('${line} .component-detail')?.textContent.includes('R04-WHEEL-ALPHA')`);
    const partSelected = partPanelOpen && partPath.get('part') === a.positionId && !partPath.has('grp') && partDataReady;
    await h.shot(`r04-${device}-component-line`);
    // The exact-history link for the part as EQ Team (Management has none, D-357): in the opened line, and on the part's own
    // Spare part status tab when the part is opened by a link.
    await h.signIn('eq', `${groupPath}&panel=technical`); await h.ready();
    if (device === 'phone') { await b.eval("document.querySelector('button.drawer-btns[aria-controls=equipment-details]')?.click()"); await h.waitFor("document.querySelector('.side-panel.open')"); }
    await h.waitFor(`document.querySelector('${line} button.sp-line')`);
    await b.click(`${line} button.sp-line`);
    await h.waitFor(`[...document.querySelectorAll('${line} .component-detail a')].some(a=>a.textContent.trim()==='Open in Jobs')`);
    const lineLink = await b.eval(`[...document.querySelectorAll('${line} .component-detail a')].find(a=>a.textContent.trim()==='Open in Jobs')?.getAttribute('href') ?? ''`);
    await h.signIn('eq', `/eq/equipment/${qc1}?part=${a.positionId}&panel=spare-parts`); await h.ready();
    await h.waitFor("[...document.querySelectorAll('.current-panel a')].some(a=>a.textContent.trim()==='Open in Jobs')");
    const partLink = (await jobsLinks())[0] ?? '';
    check(`AM09-PART-${device}`, 'A group Component positions line selects the installed position in 3D, keeps the group list and Technical tab, shows its record in place and routes to exact Jobs history (U2-C14)',
      partSelected && keptTechnical && lineLink.includes(`scope=part&target=${a.positionId}`) && partLink.includes(`scope=part&target=${a.positionId}`),
      { url: partPath.toString(), lineLink, partLink, keptTechnical, partPanelOpen, partDataReady });
    await h.signIn('mgmt', groupPath);
    // Repair-U2j: the saved `grp` is in the URL before the hierarchy arrives, so also wait for the loaded workbook filter (a timing race).
    await h.waitFor(`document.querySelector('.equipment-record-view')?.dataset.targetId===${JSON.stringify(group)} && document.querySelector('.tree-excel-only input')`);
    await showTree();
    const saved = await counts();
    check(`AM09-RELOAD-${device}`, 'A saved workbook-group link reloads to the same group with Excel items only checked',
      await checked() && saved.leafCount === 400 && new URLSearchParams(await h.search()).get('grp') === group);
    // Group history link as EQ Team (Management has none): "Open equipment in Jobs" opens the selected equipment's history.
    await h.signIn('eq', groupPath); await h.ready();
    await h.waitFor("[...document.querySelectorAll('.current-panel a')].some(a=>a.textContent.trim()==='Open equipment in Jobs')");
    const groupHref = (await jobsLinks())[0] ?? '';
    await b.eval("[...document.querySelectorAll('.current-panel a')].find(a=>a.textContent.trim()==='Open equipment in Jobs').click()");
    const landed = await h.waitFor("location.pathname.endsWith('/eq/jobs/special/history') && document.querySelector('h1')?.textContent==='Scoped history'");
    const historyParams = new URLSearchParams(await h.search());
    check(`HIS06-GROUP-${device}`, 'Open in Jobs from the workbook group opens the selected equipment history',
      landed && groupHref.endsWith(`equipment=${qc1}`) && historyParams.get('equipment') === qc1 && !historyParams.has('scope') && !historyParams.has('target'),
      { historyParams: historyParams.toString(), groupHref });
  }
  await b.viewport(1920, 1080);
}
