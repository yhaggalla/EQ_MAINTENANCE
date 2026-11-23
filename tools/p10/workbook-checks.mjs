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

  const checked = () => b.eval("document.querySelector('.workbook-filter input').checked");
  const click = selector => b.eval(`document.querySelector(${JSON.stringify(selector)}).click()`);
  const counts = () => b.eval(`({
    leafCount: document.querySelectorAll('[data-workbook-item]').length,
    top: [...document.querySelectorAll('${drawer} nav > [data-workbook-group]')].map(e => e.dataset.workbookGroup),
    unlisted: document.querySelectorAll('[data-excel=false]').length,
    refs: document.querySelectorAll('.tree-workbook-reference').length,
    tabs: [...document.querySelectorAll('.current-tabs button')].map(t => t.textContent),
    active: document.querySelector('.current-tabs button[aria-selected=true]').textContent,
    collapsed: !document.querySelector('${drawer}').open,
  })`);
  const search = term => b.eval(`(() => {
    const input = document.querySelector('#current-state input[type=search]');
    if (!input) throw new Error('No search on the current tab');
    input.scrollIntoView({block:'center'});
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input, ${JSON.stringify(term)});
    input.dispatchEvent(new Event('input',{bubbles:true}));
  })()`);
  const link = () => b.eval("[...document.querySelectorAll('.current-panel a')].find(a=>a.textContent==='Open in Jobs')?.getAttribute('href')");
  const panelText = () => b.eval("document.querySelector('#current-state').innerText");
  const showTree = () => b.eval(`document.querySelector('${drawer}').open=true`);

  for (const [device, width, height] of [['desktop', 1920, 1080], ['phone', 390, 844]]) {
    await b.viewport(width, height, device === 'phone');
    await h.signIn('mgmt', `/eq/equipment/${qc1}?view=flat&panel=maintenance`);
    if (!await h.ready() || !await h.waitFor("document.querySelector('.workbook-filter input') && document.querySelector('#current-state input')"))
      throw new Error(`Workbook controls did not load at ${device} width`);
    const initialTree = await counts();
    check(`AM08-DEFAULT-${device}`, 'Saved Flat and removed tabs open in 3D with a collapsed workbook tree and spare search', initialTree.collapsed
      && initialTree.active === 'Spare part status' && initialTree.tabs.join('|') === 'Spare part status|Projects/Special|Technical'
      && await checked() && (await h.diag()).canvases === 1, initialTree);
    await showTree();
    await click('.workbook-filter input');
    await h.waitFor("document.querySelector('[data-workbook-group=m-systems]')");
    const all = await counts();
    await click('.workbook-filter input');
    await h.waitFor("!document.querySelector('[data-workbook-group=m-systems]')");
    const filtered = await counts();
    check(`AM08-TREE-${device}`, 'Workbook mechanism order and filter expose all 400 Excel rows and retain other recorded items', all.top.at(-1) === 'm-systems'
      && all.unlisted > 0 && filtered.leafCount === 400 && filtered.refs > 0 && filtered.unlisted === 0
      && filtered.top.join() === 'm-trolley,m-mhouse,m-gantry,m-boom-apex', { all, filtered });

    await b.eval(`(() => {
      const branch = document.querySelector(${JSON.stringify(scopeSelector)});
      for(let d=branch?.parentElement.closest('details');d;d=d.parentElement.closest('details')) d.open=true;
      branch.querySelector(':scope > summary > button').focus();
    })()`);
    await b.key('Enter');
    await h.waitFor(`location.search.includes('grp=${group}') && document.querySelector('#current-state .current-spare')`);
    const highlighted = await h.waitFor(`(() => {
      const selected = globalThis.__EQ_QC_DIAG__?.probe?.selected() ?? [];
      return selected.includes(${JSON.stringify(a.key)}) && selected.includes(${JSON.stringify(c.key)});
    })()`);
    const selectedKeys = await h.probe('p.selected()');
    const crumbs = await b.eval("[...document.querySelectorAll('.breadcrumb button, .breadcrumb [aria-current=location]')].map(e=>e.textContent.trim())");
    const groupHref = await link();
    const groupUrl = new URLSearchParams(await h.search()).get('grp');
    const fits = await h.fits();
    const hasWriterAction = (await h.text()).includes('Add special job');
    check(`AM09-GROUP-${device}`, 'Selecting a workbook subassembly updates the URL, breadcrumb, bound highlights and equipment history link',
      groupUrl === group && crumbs.join('|') === 'SYN-QC01|Trolley|Trolley|Trolley wheel'
      && highlighted && groupHref.endsWith(`equipment=${qc1}`)
      && !hasWriterAction && fits, { selectedKeys, crumbs, href: groupHref, groupUrl, hasWriterAction, fits });
    await b.eval("document.querySelector('.mechanism-drawer nav').scrollTop=0; window.scrollTo(0,0)");
    await h.shot(`r04-${device}-group`);

    await search('R04-WHEEL-ALPHA');
    const spare = await b.eval("[...document.querySelectorAll('#current-state .current-spare')].map(r=>r.textContent)");
    check(`AM08-SPARE-${device}`, 'Spare-parts search matches the recorded serial inside the selected group',
      spare.length === 1 && spare[0].includes('R04-WHEEL-ALPHA') && !spare[0].includes('R04-WHEEL-BETA'), { count: spare.length });
    await b.eval("document.querySelector('.current-spare').open=true");
    await h.shot(`r04-${device}-spare-search`);
    await search('R04 missing serial');
    const noSpare = (await panelText()).includes('No matches in this selection.');

    await b.clickText('button[role=tab]', 'Projects/Special');
    await h.waitFor("document.querySelector('#current-state article')");
    const beforeJobs = await panelText();
    await search('alpha wheel');
    const jobs = await panelText();
    check(`AM08-SPECIAL-${device}`, 'Special search matches one in-group job and never exposes work from another group or crane',
      beforeJobs.includes('beta wheel survey') && jobs.includes('alpha wheel survey') && !/beta wheel|outside-group|other-crane/.test(jobs), { jobs });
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

    await b.clickText('.technical-components button', a.name);
    await h.waitFor(`new URL(location.href).searchParams.get('part') === ${JSON.stringify(a.positionId)} && document.querySelector('#current-state input')`);
    const partPath = new URLSearchParams(await h.search());
    const partLink = await link();
    const returnedToSpare = (await counts()).active === 'Spare part status';
    await b.clickText('button[role=tab]', 'Technical');
    await h.waitFor("document.querySelector('#current-state').innerText.includes('R04-WHEEL-ALPHA')");
    check(`AM09-PART-${device}`, 'Group drill-down selects the installed position and routes to exact Jobs history',
      partPath.get('part') === a.positionId && !partPath.has('grp') && (await h.probe('p.selected()')).join() === a.key
      && partLink.includes(`scope=part&target=${a.positionId}`) && returnedToSpare && (await panelText()).includes('R04-WHEEL-ALPHA'),
      { url: partPath.toString(), partLink, returnedToSpare });
    await h.go(groupPath);
    await h.waitFor(`document.querySelector('.equipment-record-view')?.dataset.targetId===${JSON.stringify(group)}`);
    await showTree();
    const saved = await counts();
    check(`AM09-RELOAD-${device}`, 'A saved workbook-group link reloads to the same group with Excel items only checked',
      await checked() && saved.leafCount === 400 && new URLSearchParams(await h.search()).get('grp') === group);
    await b.clickText('.current-panel a', 'Open in Jobs');
    const landed = await h.waitFor("location.pathname.endsWith('/eq/jobs/special/history') && document.querySelector('h1')?.textContent==='Scoped history'");
    const historyParams = new URLSearchParams(await h.search());
    check(`HIS06-GROUP-${device}`, 'Open in Jobs from the workbook group opens the selected equipment history',
      landed && historyParams.get('equipment') === qc1 && !historyParams.has('scope') && !historyParams.has('target'),
      { historyParams: historyParams.toString() });
  }
  await b.viewport(1920, 1080);
}
