// U1-C80 / D-230: QC tree from the user's component list of 20 Nov 2026 (Mechanism > Major Assembly > Sub Assembly > Major
// Component), "Excel items only" = the 400 list rows, Major badge on the 118 yellow rows, oil changes tagged and filed at their unit,
// list rows without their own model part shown at their unit, numbering of the location tabs (No. 1 at the gate house end, -Z).
// Usage: node tools/p02b/check_u1_c80.mjs [base] [output folder]
import fs from 'node:fs';
import { launch } from '../p03/cdp.mjs';
const base = process.argv[2] || 'http://127.0.0.1:5312/index.html';
const out = process.argv[3] || 'docs/evidence/U1/qc-list-c80';
fs.mkdirSync(out, { recursive: true });
const b = await launch({ port: 9398 }), results = [];
const ev = (x) => b.eval(x);
const assert = (ok, message) => { if (!ok) throw Error(message); };
const step = async (name, fn) => { try { await fn(); results.push({ name, pass: true }); console.log('PASS ' + name); } catch (e) { results.push({ name, pass: false, error: e.message }); console.log('FAIL ' + name + ': ' + e.message); } };
const shot = async (name) => { await b.screenshot(out + '/' + name + '.png'); };
const Q1 = 'eq-qc-demo-01';
const open = async (hash, role = 'eqTeam') => {
  await b.goto(base + '?role=' + role + '#' + hash);
  for (let n = 0; n < 60; n++) { if (await ev('!!window.EQ?.state?.D')) break; await b.wait(150); }
  await ev(`window.__errs=window.__errs||[];addEventListener('error',e=>__errs.push(String(e.message)))`);
};
const ready = async () => { for (let n = 0; n < 120; n++) { if (await ev('!!window.EQ?.qc?.session?.ready')) break; await b.wait(150); } await b.wait(600); };
const item = (name, sub) => `EQ.qcHierarchy.items.find(i=>i.excel&&i.name.trim()===${JSON.stringify(name)}${sub ? `&&i.path[2]===${JSON.stringify(sub)}` : ''})`;
const c = (name, sub) => `((k)=>{const b=EQ.qc.manifest.nodes.find(n=>n.key===k).bounds;return [(b.min[0]+b.max[0])/2,(b.min[2]+b.max[2])/2]})(${item(name, sub)}.key)`;

try {
  await b.viewport(1500, 950);
  await open('/eq/equipment/' + Q1); await ready();

  await step('L1 List data: 400 rows are the Excel items, 118 Major, 11 Oil change, all present as QC01 parts', async () => {
    const r = await ev(`(()=>{const H=EQ.qcHierarchy,eq=EQ.eq('${Q1}');const ex=H.items.filter(i=>i.excel);const ps=EQ.positionsOf(eq.id);
      const missing=ex.filter(i=>!ps.some(p=>p.key===i.key)).map(i=>i.key);const cnt=EQ.qcTree.counts(eq);
      return {change:H.change,n:ex.length,major:ex.filter(i=>i.major).length,oil:ex.filter(i=>i.tag==='Oil change').length,rows:new Set(ex.map(i=>i.origRow)).size,
        missing,cnt,keep:H.items.filter(i=>!i.excel).length,mechs:H.mechanisms.map(m=>m.name)}})()`);
    assert(r.change === 'U1-C80' && r.n === 400 && r.rows === 400 && r.major === 118 && r.oil === 11 && !r.missing.length && r.cnt.excel === 400 && r.cnt.all > 400 && r.keep > 50, JSON.stringify(r).slice(0, 500));
    assert(r.mechs.slice(0, 4).join('|') === 'Trolley|M House (Machinery House)|Gantry|Boom & Apex', JSON.stringify(r.mechs));
  });

  await step('L2 Tree: mechanisms first; Excel items only hides parts not in the list; Major and Oil change badges', async () => {
    await ev(`document.querySelector('[data-fk="open-tree"]').click()`); await b.wait(400);
    const tops = await ev(`[...document.querySelectorAll('[role=tree] > li > ul > li')].map(li=>li.dataset.nid)`);
    assert(tops.join() === 'm-trolley,m-mhouse,m-gantry,m-boom-apex', 'tops ' + tops);
    await open('/eq/equipment/' + Q1 + '?grp=s-trolley-trolley-trolley-wheel&mode=technical'); await ready();
    await ev(`document.querySelector('[data-fk="open-tree"]').click()`); await b.wait(400);
    const r = await ev(`(()=>{const rows=[...document.querySelectorAll('[role=treeitem][aria-level="5"] .ti')].map(x=>x.textContent.trim());
      const crumb=[...document.querySelectorAll('.breadcrumb li')].map(x=>x.textContent).join(' / ');return {rows,crumb,
      count:document.querySelector('.tree-excel-only .tree-count').textContent}})()`);
    assert(r.crumb === 'Whole equipment / Trolley / Trolley / Trolley wheel' && r.rows[0] === 'Trolley wheel 01Major' && r.rows.includes('Wheel & axle assembly') && /^400 of /.test(r.count), JSON.stringify(r));
    await shot('01-tree-trolley-wheel');
    await ev(`document.querySelector('[data-fk="excel-only"]').click()`); await b.wait(400);
    const all = await ev(`[...document.querySelectorAll('[role=tree] > li > ul > li')].map(li=>li.dataset.nid)`);
    assert(all.includes('m-systems'), 'ticking off should show the not-in-list systems ' + all);
    await ev(`document.querySelector('[data-fk="excel-only"]').click()`); await b.wait(300);
  });

  await step('L3 Oil changes sit at their unit with the tag (Hoist reducer oil -> M House > Hoist Drive > Gearbox)', async () => {
    const r = await ev(`(()=>{const i=${item('Hoist reducer oil change')};const p=EQ.positionsOf('${Q1}').find(p=>p.key===i.key);return {path:EQ.qcTree.pathOf(EQ.eq('${Q1}'),p.id).map(EQ.qcTree.label).join(' > '),tag:i.tag,key:i.key,
      all:EQ.qcHierarchy.items.filter(i=>i.tag).map(i=>i.path[0]+' > '+i.path[1])}})()`);
    assert(r.path === 'M House (Machinery House) > Hoist Drive > Gearbox' && r.tag === 'Oil change' && r.key === 'hoist.oil-point.reducer' && !r.all.some(x => /Other/.test(x)), JSON.stringify(r));
  });

  await step('L4 A list row without its own model part selects and labels its unit in 3D', async () => {
    const id = await ev(`EQ.positionsOf('${Q1}').find(p=>p.key===${item('Seals & end covers', 'Hoist sheave')}.key).id`);
    await open('/eq/equipment/' + Q1 + '?part=' + id + '&mode=technical'); await ready();
    const r = await ev(`(()=>{const v=EQ.qc.session.viewer;return {sel:[...(v.selection||v._selection||[])],labels:[...document.querySelectorAll('.qc-label')].map(x=>x.textContent),
      notice:document.querySelector('.qc-notice')?.hidden===false?document.querySelector('.qc-notice').textContent:'',title:document.querySelector('[data-fk="scope-title"]').textContent}})()`);
    assert(r.labels.some(t => t.startsWith('Seals & end covers')) && !r.notice && r.title === 'Seals & end covers (Trolley > Hoist sheave)', JSON.stringify(r));
    await shot('02-anchored-row');
  });

  await step('L5 Numbering of the location tabs: No. 1 at the gate house end (-Z); round the trolley 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT (U1-C81)', async () => {
    const r = await ev(`(()=>{const it=(n,sub)=>EQ.qcHierarchy.items.find(i=>i.excel&&i.name.trim()===n&&(!sub||i.path[2]===sub));
      const point=key=>{const b=EQ.qc.manifest.nodes.find(x=>x.key===key).bounds;return [(b.min[0]+b.max[0])/2,(b.min[2]+b.max[2])/2]};
      const C=(n,sub)=>point(it(n,sub).key);
      const row=r=>point(EQ.qcHierarchy.items.find(i=>i.origRow===r).key);
      const xc=point('trolley.frame')[0];const q=(p)=>(p[0]<xc?'L':'S')+(p[1]<0?'G':'A');
      const four=(f)=>[1,2,3,4].map(f).join(',');
      // C83 added corner suffixes. The original row numbers identify the same parts in both workbook formats.
      const o=row(368);return {
      cat:[368,376].every(w0=>[0,1,2,3].every(i=>{const w=row(w0+i),b=row(w0+i+4);return Math.abs(w[0]-b[0])<0.01&&Math.sign(w[1])===Math.sign(b[1])})),
      sheaves:[360,362,364,366].every(r=>row(r)[1]<0&&row(r+1)[1]>0),
      wheel:four(n=>q(C('Trolley wheel 0'+n))),bearing:four(n=>q(C('Trolley Wheel Bearing 0'+n))),sheave:four(n=>q(C('Trolley sheave '+n))),
      hb:four(n=>q(C('Sheave 0'+n,'Headblock'))),hs:four(n=>q(C('Hoist sheave 0'+n+'(i)'))),hs2:four(n=>q(C('Hoist sheave 0'+n+'(ii)'))),
      hsOrder:[1,2,3,4].every(n=>C('Hoist sheave 0'+n+'(i)')[1]<C('Hoist sheave 0'+n+'(ii)')[1]),
      front:four(n=>{const p=row(367+n);return (p[0]<=o[0]+0.01?'L':'S')+(p[1]<0?'G':'A')}),
      brake1:C('Wheel Brake No 01','Wheel brake')[1]<0, br:[1,2,3,4].map(n=>C('Back-reach sheave 0'+n)[1])}})()`);
    // U1-C81: the user's adjusted tabs run round the trolley (1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT); hoist sheave pairs follow the
    // same corners with (i) on the gate house side of its pair
    assert(r.wheel === 'LG,SG,SA,LA' && r.bearing === r.wheel && r.sheave === r.wheel && r.front === r.wheel, JSON.stringify(r));
    assert(r.hs === r.wheel && r.hs2 === r.wheel && r.hsOrder, JSON.stringify(r));
    assert(r.cat && r.sheaves, 'catenary bearings on their wheels, sheave 1 gate house side (U1-C83) ' + JSON.stringify(r));
    assert(r.hb === r.wheel && r.brake1 && r.br.every((z, i, a) => !i || z > a[i - 1]), JSON.stringify(r));
  });

  await step('L6 Mechanism scope: 3D labels start at the mechanisms and drill down; panels read through the mechanism', async () => {
    await open('/eq/equipment/' + Q1); await ready();
    const lab = await ev(`[...document.querySelectorAll('.qc-label')].map(x=>x.textContent.replace(/\\d+$/,''))`);
    assert(['Trolley', 'M House (Machinery House)', 'Gantry', 'Boom & Apex'].every(t => lab.includes(t)), 'overview ' + lab);
    await open('/eq/equipment/' + Q1 + '?grp=m-mhouse'); await ready();
    await ev(`document.querySelector('[data-fk="labels-selection"]').click()`); await b.wait(700);
    const r = await ev(`(()=>{const ids=EQ.qcTree.positionIds(EQ.eq('${Q1}'),'m-mhouse');return {n:ids.length,eyebrow:document.querySelector('.scope-context .eyebrow').textContent,
      labels:[...document.querySelectorAll('.qc-label')].map(x=>x.textContent.replace(/\\d+$/,''))}})()`);
    assert(r.n > 100 && r.eyebrow === 'Mechanism' && r.labels.includes('Hoist Drive') && r.labels.includes('Boom Drive'), JSON.stringify(r));
    await shot('03-mechanism-m-house');
  });

  await step('L7 Technical tab of a major assembly lists list rows with List row, badges and approved codes', async () => {
    await open('/eq/equipment/' + Q1 + '?grp=g-mhouse-hoist-drive&tab=technical'); await ready();
    await ev(`document.querySelector('[data-fk="tab-technical"]')?.click()`); await b.wait(500);
    const t = await ev(`document.querySelector('#tabpanel').textContent`);
    assert(/Gearbox/.test(t) && /List row \d+/.test(t) && /Oil change/.test(t) && /Major/.test(t) && /011/.test(t), t.slice(0, 300));
  });

  await step('L10 Revised placement: original workbook rows select the actual rail, twist lock, manifold or load cell', async () => {
    await open('/eq/equipment/' + Q1 + '?mode=technical'); await ready();
    const targets = [
      [67, 'trolley.rail.long-rail'], [68, 'trolley.rail.long-rail.right'],
      [70, 'trolley.rail.short-rail.left'], [71, 'trolley.rail.short-rail.right'],
      [98, 'headblock.twistlocks'], [99, 'headblock.twistlocks.2'], [100, 'headblock.twistlocks.3'], [101, 'headblock.twistlocks.4'],
      [328, 'reeving.tls-cylinder.snag-manifold'], [329, 'reeving.tls-cylinder.check-valve-manifold'],
      ...[1,2,3,4].map(i => [341+i, 'hoist.loadcell.'+i])
    ];
    const shots = new Map([[68,'05-right-long-rail'],[101,'06-headblock-lock-4'],[328,'07-tls-snag-manifolds'],[344,'08-boom-tip-load-cell-3']]);
    for (const [row, key] of targets) {
      const selection = async (fromMesh) => ev(`(async()=> {
        const eq=EQ.eq('${Q1}'), item=EQ.qcHierarchy.items.find(i=>i.origRow===${row});
        const positions=EQ.positionsOf(eq.id), part=positions.find(p=>p.key===item.key);
        const viewer=EQ.qc.session.viewer;
        if (${fromMesh}) viewer.opts.onPick({key:${JSON.stringify(key)}});
        else EQ.eqv.select(eq,{part:part.id});
        for (let attempt=0; attempt<60; attempt++) {
          if (EQ.route.query.part===part.id && viewer.selected.has(${JSON.stringify(key)})) break;
          await new Promise(resolve=>setTimeout(resolve,30));
        }
        return {selected:[...viewer.selected], part:EQ.route.query.part===part.id,
          duplication:keyOwnedByOther(), visible:!!viewer.boundsOf([${JSON.stringify(key)}])};
        function keyOwnedByOther(){ return positions.some(p=>p.key===${JSON.stringify(key)} && p.id!==part.id); }
      })()`);
      const forward = await selection(false);
      assert(forward.part && forward.visible && !forward.duplication && forward.selected.join() === key, 'row ' + row + ' ' + JSON.stringify(forward));
      if (shots.has(row)) { await b.wait(550); await shot(shots.get(row)); }
      // Clear selection before invoking the same callback as a scene pick.
      await ev(`EQ.eqv.select(EQ.eq('${Q1}'), {})`);
      const reverse = await selection(true);
      assert(reverse.part && reverse.selected.join() === key, 'pick ' + key + ' ' + JSON.stringify(reverse));
    }
  });

  await step('L8 Phone: tree fits, no horizontal scroll', async () => {
    await b.viewport(390, 844, true, 2);
    await open('/eq/equipment/' + Q1 + '?grp=s-mhouse-hoist-drive-motor'); await ready();
    await ev(`document.querySelector('[data-fk="open-tree"]').click()`); await b.wait(400);
    const r = await ev(`({sw:document.documentElement.scrollWidth<=innerWidth,rows:document.querySelectorAll('[role=treeitem][aria-level="5"]').length})`);
    assert(r.sw && r.rows >= 10, JSON.stringify(r));
    await shot('04-phone-tree');
    await b.viewport(1500, 950);
  });
  await step('L9 No script errors', async () => { const e = await ev('window.__errs||[]'); assert(!e.length, JSON.stringify(e)); });
} finally {
  fs.writeFileSync(out + '/checks.json', JSON.stringify({ date: new Date().toISOString(), base, passed: results.filter((r) => r.pass).length, total: results.length, results }, null, 2));
  console.log(results.filter((r) => r.pass).length + '/' + results.length + ' passed');
  await b.close();
}
