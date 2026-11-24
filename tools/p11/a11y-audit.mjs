// P11 accessibility review driver (OPS02, AM08, AM11, FDB03, FDB06, VIS08 support). Authenticated browser against the real EQ host and
// a dedicated disposable LocalDB database (tools/p11/harness.mjs). No external engine is downloaded: the in-page checks below implement
// a documented subset of WCAG 2.2 AA rules (names/labels, images, duplicate ids, headings/landmarks, ARIA references, text contrast,
// keyboard traversal with visible focus, reflow at four viewports, reduced motion, error association). It is not a screen-reader test.
// Run: node tools/p11/a11y-audit.mjs docs/evidence/P11/a11y
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, seedStandard, writeJson, colomboToday } from './harness.mjs';

const outDir = path.resolve(process.argv[2] ?? 'docs/evidence/P11/a11y');
fs.mkdirSync(outDir, { recursive: true });
const results = []; const pages = [];
const check = (id, name, ok, detail = {}) => { results.push({ id, name, result: ok ? 'PASS' : 'FAIL', detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${name}`); };

// ------------------------------------------------------------------ in-page audit (returns plain data only)
const AUDIT = String.raw`(() => {
  const vis = (e) => { if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true })) return false; const s = getComputedStyle(e); const r = e.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && (r.width > 0 || r.height > 0) && !e.closest('[hidden],[aria-hidden=true],[inert]'); };
  const sel = (e) => { let s = e.tagName.toLowerCase(); if (e.id) s += '#' + e.id; const c = [...e.classList].slice(0, 2).join('.'); if (c) s += '.' + c; const t = (e.getAttribute('aria-label') || e.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 40); return t ? s + ' "' + t + '"' : s; };
  const byIds = (v) => (v || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id));
  const name = (e) => {
    if (e.getAttribute('aria-labelledby')) { const t = byIds(e.getAttribute('aria-labelledby')).map((x) => x?.textContent || '').join(' ').trim(); if (t) return t; }
    if (e.getAttribute('aria-label')?.trim()) return e.getAttribute('aria-label').trim();
    if (['INPUT', 'SELECT', 'TEXTAREA', 'METER', 'PROGRESS'].includes(e.tagName)) {
      if (e.id) { const l = document.querySelector('label[for="' + CSS.escape(e.id) + '"]'); if (l?.textContent.trim()) return l.textContent.trim(); }
      const wrap = e.closest('label'); if (wrap?.textContent.trim()) return wrap.textContent.trim();
      if (e.type === 'button' || e.type === 'submit') return e.value;
    }
    const txt = (e.innerText || e.textContent || '').trim(); if (txt) return txt;
    const img = e.querySelector('img[alt]:not([alt=""]),svg[aria-label],[role=img][aria-label]'); if (img) return img.getAttribute('alt') || img.getAttribute('aria-label');
    return (e.getAttribute('title') || e.getAttribute('placeholder') || '').trim();
  };
  const issues = [];
  const add = (rule, e, extra) => issues.push({ rule, el: sel(e), ...(extra || {}) });
  for (const e of document.querySelectorAll('input:not([type=hidden]),select,textarea')) if (vis(e) && !name(e)) add('control-name', e);
  for (const e of document.querySelectorAll('button,a[href],[role=button],[role=tab],[role=link],[role=menuitem],summary')) if (vis(e) && !name(e)) add('interactive-name', e);
  for (const e of document.querySelectorAll('img')) if (vis(e) && !e.hasAttribute('alt')) add('img-alt', e);
  const ids = {}; for (const e of document.querySelectorAll('[id]')) ids[e.id] = (ids[e.id] || 0) + 1;
  for (const [id, n] of Object.entries(ids)) if (n > 1) issues.push({ rule: 'duplicate-id', el: '#' + id, count: n });
  for (const a of ['aria-labelledby', 'aria-describedby', 'aria-controls']) for (const e of document.querySelectorAll('[' + a + ']')) if (byIds(e.getAttribute(a)).some((x) => !x)) add('aria-ref-missing', e, { attr: a });
  for (const e of document.querySelectorAll('[role=tab]')) if (!e.closest('[role=tablist]')) add('tab-outside-tablist', e);
  const h1 = [...document.querySelectorAll('h1')].filter(vis); if (h1.length !== 1) issues.push({ rule: 'h1-count', el: 'document', count: h1.length });
  if (!document.querySelector('main,[role=main]')) issues.push({ rule: 'main-landmark', el: 'document' });
  let last = 0; for (const h of [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(vis)) { const lv = +h.tagName[1]; if (last && lv > last + 1) add('heading-skip', h, { from: last, to: lv }); last = lv; }
  // text contrast (solid backgrounds only; elements over images/gradients/canvas are reported as unchecked)
  const rgb = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const bgOf = (e) => { const stack = []; for (let n = e; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.backgroundImage !== 'none' || n.tagName === 'CANVAS') return null; const c = rgb(s.backgroundColor); if (c && c.a > 0) { stack.push(c); if (c.a >= 1) break; } } let bg = { r: 255, g: 255, b: 255, a: 1 }; for (const c of stack.reverse()) bg = blend(c, bg); return bg; };
  let checked = 0, unchecked = 0; const low = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (walker.nextNode()) {
    const t = walker.currentNode; if (!t.textContent.trim()) continue; const e = t.parentElement; if (!e || seen.has(e) || !vis(e)) continue; seen.add(e);
    const s = getComputedStyle(e); const fg = rgb(s.color); if (!fg || parseFloat(s.opacity) === 0) continue;
    if (e.closest('[aria-disabled=true],:disabled,.lane-duplicate')) continue;
    const bg = bgOf(e); if (!bg) { unchecked++; continue; }
    const f = blend(fg, bg); const L1 = lum(f), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(s.fontSize); const bold = parseInt(s.fontWeight, 10) >= 700; const large = size >= 24 || (bold && size >= 18.66);
    checked++; if (ratio < (large ? 3 : 4.5)) low.push({ el: sel(e), ratio: +ratio.toFixed(2), need: large ? 3 : 4.5, color: s.color });
  }
  for (const l of low.slice(0, 25)) issues.push({ rule: 'contrast', ...l });
  for (const e of document.querySelectorAll('summary button,summary a[href],button button,a[href] button,button a[href]')) if (vis(e)) add('nested-interactive', e);
  const overflow = document.documentElement.scrollWidth > innerWidth + 1;
  if (overflow) issues.push({ rule: 'reflow-horizontal-overflow', el: 'document', scrollWidth: document.documentElement.scrollWidth, innerWidth });
  const statusRegions = document.querySelectorAll('[role=status],[aria-live],[role=alert]').length;
  return { url: location.pathname + location.search, title: document.title, issues, contrast: { checked, unchecked, failures: low.length }, statusRegions, focusables: document.querySelectorAll('a[href],button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"]),summary').length };
})()`;

// Real keyboard Tab traversal: every focused element must be visible with an outline/box-shadow indicator; no premature focus trap.
async function tabWalk(b, maxSteps = 30) {
  await b.eval("document.activeElement?.blur(); window.scrollTo(0,0)");
  await b.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 2, y: 2, button: 'left', clickCount: 1 }); await b.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 2, y: 2, button: 'left', clickCount: 1 });
  const steps = []; let repeats = 0; let prev = null;
  for (let i = 0; i < maxSteps; i++) {
    await b.key('Tab');
    const s = await b.eval(`(()=>{if(!document.hasFocus())return {left:true};const e=document.activeElement;if(!e||e===document.body)return null;if(!e.dataset.p11tab)e.dataset.p11tab=String(window.__p11tab=(window.__p11tab||0)+1);const st=getComputedStyle(e);const r=e.getBoundingClientRect();const ind=(st.outlineStyle!=='none'&&parseFloat(st.outlineWidth)>=1)||(st.boxShadow&&st.boxShadow!=='none');const inView=r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth&&r.width>0&&r.height>0;return {uid:e.dataset.p11tab,el:e.tagName.toLowerCase()+(e.className&&typeof e.className==='string'?'.'+e.className.split(' ').slice(0,2).join('.'):'')+' "'+((e.getAttribute('aria-label')||e.innerText||e.value||'')+'').trim().replace(/\\s+/g,' ').slice(0,36)+'"',indicator:!!ind,inView,fv:e.matches(':focus-visible')}})()`);
    if (!s) { steps.push({ step: i, el: 'body' }); continue; }
    if (s.left) { steps.push({ step: i, el: 'left-document' }); break; }
    if (prev === s.uid) repeats++; else repeats = 0; prev = s.uid; steps.push({ step: i, ...s });
    if (repeats > 3) break;
  }
  const real = steps.filter((s) => s.el !== 'body' && s.el !== 'left-document');
  return { steps: real.length, reachedEnd: steps.some((s) => s.el === 'left-document'), noIndicator: real.filter((s) => !s.indicator).map((s) => s.el), outOfView: real.filter((s) => !s.inView).map((s) => s.el), trapped: repeats > 3, sample: real.slice(0, 8).map((s) => s.el) };
}

const PLANTED = '<input type=text><button></button><img src=data:,><span class=p11-low>low contrast planted</span><details open><summary><button>x</button></summary></details>';
const VIEWPORTS = { desktop: [1920, 1080, false], laptop: [1366, 768, false], tablet: [820, 1180, true], phone: [390, 844, true] };
let env;
const summary = {};
try {
  env = await startEnv({ tag: 'A11y', portalPort: 5440, hostPort: 5441 });
  summary.database = env.DB; summary.localdbInstance = env.LOCALDB;
  const seed = await seedStandard(env);
  const qc = seed.byCode['SYN-QC01'], rtg = seed.byCode['SYN-RTG01'];
  const facJobs = (await env.need('mgmt', 'GET', '/fac/jobs?view=all&state=active&limit=200')).items;
  const facJob = facJobs.find((j) => j.currentCycle?.basis === 'rolling' && j.status !== 'onHold') ?? facJobs[0];
  const eqJob = await env.need('eq', 'POST', '/jobs', { equipmentId: qc.id, target: { level: 'equipment' }, kind: 'repair', title: 'Synthetic P11 accessibility job', initialStatus: 'pending' }, 201);
  check('S0', 'Disposable SQL database seeded with synthetic fleet, FAC import and an EQ job', !!qc && !!rtg && facJobs.length > 100 && !!eqJob.id, { facJobs: facJobs.length });

  const b = await env.browser({ port: 9400, gpu: 'swiftshader' });
  const h = env.helpers(b);
  const audit = async (role, label, route, ready, viewport = 'laptop') => {
    const [w, ht, mobile] = VIEWPORTS[viewport]; await b.viewport(w, ht, mobile);
    await h.go(route); const ok = await h.waitFor(ready, 20000); await b.wait(400);
    const r = await b.eval(AUDIT); const tab = viewport === 'laptop' || viewport === 'phone' ? await tabWalk(b) : null;
    const shot = `${String(pages.length + 1).padStart(2, '0')}-${role}-${label}-${viewport}.png`; await b.screenshot(path.join(outDir, shot));
    pages.push({ role, label, viewport, route, ready: ok, ...r, tab, screenshot: shot });
    console.log(`  ${role} ${label} ${viewport}: ${r.issues.length} issues, contrast ${r.contrast.failures}/${r.contrast.checked}${tab ? `, tab ${tab.steps} steps, no-indicator ${tab.noIndicator.length}` : ''}`);
    return r;
  };

  const plan = [
    ['mgmt', 'fleet', '/eq/fleet', "document.querySelector('.equipment-card')"],
    ['mgmt', 'qc-3d', `/eq/equipment/${qc.id}`, "document.querySelector('.unified-qc')?.dataset.qcPhase==='ready'"],
    ['mgmt', 'rtg-record', `/eq/equipment/${rtg.id}`, "document.querySelector('.equipment-record-view')"],
    ['mgmt', 'jobs-special', '/eq/jobs/special', "document.querySelector('main h1')"],
    ['mgmt', 'jobs-spares', '/eq/jobs/spare-parts', "document.querySelector('main h1')"],
    ['mgmt', 'jobs-status', '/eq/jobs/status', "document.querySelector('main h1')"],
    ['mgmt', 'jobs-technical', '/eq/jobs/technical', "document.querySelector('main h1')"],
    ['mgmt', 'fac-dashboard', '/fac/dashboard', "document.querySelector('.dashboard-job')"],
    ['mgmt', 'fac-jobs', '/fac/jobs?view=all', "document.querySelector('main h1')"],
    ['eq', 'job-detail', `/eq/jobs/special/${eqJob.id}`, "document.querySelector('main h1')"],
    ['fac', 'fac-mywork', '/fac/jobs', "document.querySelector('main h1')"],
    ['fac', 'fac-job', `/fac/jobs/${facJob.id}`, "document.querySelector('.fac-detail-grid')"],
    ['admin', 'admin-home', '/admin', "document.querySelector('main h1')"],
    ['admin', 'admin-access', '/admin/access', "document.querySelector('main h1')"],
    ['admin', 'admin-equipment', '/admin/eq/equipment', "document.querySelector('main h1')"],
    ['admin', 'admin-catalogue', '/admin/eq/catalogue', "document.querySelector('main h1')"],
    ['admin', 'admin-positions', '/admin/eq/positions', "document.querySelector('main h1')"],
    ['admin', 'admin-bindings', '/admin/eq/scene-bindings', "document.querySelector('main h1')"],
    ['admin', 'admin-fac-master', '/admin/fac/master-list', "document.querySelector('main h1')"],
  ];
  let signedAs = null;
  for (const [role, label, route, ready] of plan) {
    if (signedAs !== role) { await h.signIn(role, route); signedAs = role; }
    for (const vp of (['fleet', 'qc-3d', 'fac-dashboard', 'fac-job', 'job-detail'].includes(label) ? ['desktop', 'laptop', 'tablet', 'phone'] : ['laptop', 'phone'])) await audit(role, label, route, ready, vp);
  }

  // ---------------------------------------------- focused behaviour checks
  await b.viewport(1366, 768); await h.signIn('eq', '/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')");
  check('K1', 'Fleet cards expose status as text and icon, not colour alone', await b.eval("[...document.querySelectorAll('.equipment-card')].every(c=>/Ready for OPS|Isolated|Retired/.test(c.innerText))"));
  // The status dialog uses the same manual choice and reason validation from the table.
  await h.go('/eq/jobs/status'); await h.waitFor("document.querySelector('.status-board tbody button')");
  const opener = await b.eval("(()=>{const b=[...document.querySelectorAll('.status-board tbody tr')].find(r=>r.innerText.includes('Ready for OPS')).querySelector('button');b.focus();return b.textContent.trim()})()"); await b.key('Enter');
  await h.waitFor("document.querySelector('dialog[open]')");
  const formProbe = await b.eval(`(()=>{const p=document.querySelector('dialog[open]');const controls=[...p.querySelectorAll('input:not([type=hidden]),select,textarea')];return {controls:controls.length,unlabeled:controls.filter(e=>!e.labels?.length&&!e.getAttribute('aria-label')&&!e.getAttribute('aria-labelledby')).length,focusInPanel:p.contains(document.activeElement),legend:!!p.querySelector('fieldset legend')}})()`);
  await b.click('dialog[open] input[value=isolated]');
  const iso = await b.eval("({label:document.querySelector('dialog[open] textarea')?.labels[0]?.textContent,saveDisabled:[...document.querySelectorAll('dialog[open] button')].find(b=>b.textContent==='Save status')?.disabled})");
  await b.screenshot(path.join(outDir, 'k2-status-panel-focus.png'));
  await b.key('Escape'); await b.wait(300);
  const back = await b.eval("document.activeElement?.textContent.trim() ?? ''");
  check('K2', 'EQ status dialog opened by keyboard receives focus, names every control, requires an Isolated reason and returns focus on Escape', formProbe.controls > 1 && formProbe.unlabeled === 0 && formProbe.focusInPanel && formProbe.legend && /required/.test(iso.label) && iso.saveDisabled === true && back === opener, { formProbe, iso, focusAfterClose: back });
  // Mechanisms tree keyboard alternative: expand the drawer and branches, then select a part with Enter.
  await h.signIn('mgmt', `/eq/equipment/${qc.id}`); await h.waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='ready'", 30000);
  await b.eval("document.querySelector('.mechanism-toggle').focus()"); await b.key('Enter'); await b.wait(300);
  const drawerOpen = await b.eval("!document.querySelector('.mechanism-drawer').hidden");
  await b.eval("document.querySelector('.mechanism-drawer [role=treeitem][tabindex=\"0\"]').focus()");
  await b.key('ArrowRight');
  const groupPath = [];
  for (let depth = 0; depth < 5; depth++) {
    const g = await b.eval("document.activeElement?.getAttribute('aria-expanded')==='false' && document.activeElement.getAttribute('aria-label')");
    if (!g) break;
    groupPath.push(g); await b.key('ArrowRight'); await b.key('ArrowRight');
  }
  const posFocused = await b.eval("document.activeElement?.dataset?.positionId ?? null");
  if (posFocused) { await b.key('Enter'); await h.waitFor("location.search.includes('part=')"); }
  check('K3', 'Mechanisms tree is operable by keyboard (Arrow keys expand and navigate, Enter selects the same record)', drawerOpen && !!posFocused && await b.eval(`location.search.includes(${JSON.stringify('part=' + posFocused)})`), { drawerOpen, groupPath, posFocused });
  await b.screenshot(path.join(outDir, 'k3-keyboard-tree-selection.png'));
  const docN = await b.send('DOM.getDocument', { depth: -1 });
  const qn = await b.send('DOM.querySelector', { nodeId: docN.root.nodeId, selector: '.mechanism-drawer [data-workbook-group]' });
  const axn = qn.nodeId ? (await b.send('Accessibility.getPartialAXTree', { nodeId: qn.nodeId, fetchRelatives: true })).nodes.slice(0, 3).map((x) => ({ role: x.role?.value, name: x.name?.value, ignored: x.ignored })) : [];
  const treeAudit = await b.eval(AUDIT); // the drawer is open here, so the tree itself is audited
  check('K7', 'Tree groups are exposed to assistive technology as named tree items (Chrome AX tree)', axn[0]?.role === 'treeitem' && !axn[0]?.ignored && !!axn[0]?.name, { ax: axn });
  // Repair-U2c F1 (UX_SPEC s18): the generic Tab walk (A7) stops after 30 steps, so the FAC Dashboard keyboard model is checked here with
  // real keys: one Tab stop per lane and one for the ticker (when it has updates) before the proof controls; arrows move inside a lane.
  await h.signIn('mgmt', '/fac/dashboard'); await h.waitFor("document.querySelector('.dashboard-job')");
  const kWho = "(()=>{const a=document.activeElement;return a?.closest('.proof-carousel')?'proof':a?.closest('.ticker')?'ticker':a?.closest('[data-lane]')?.dataset.lane??(a?.tagName?.toLowerCase()??'none')})()";
  await b.eval("document.querySelector('[data-lane] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]').focus()");
  const kSeq = [await b.eval(kWho)];
  for (let i = 0; i < 10 && kSeq.at(-1) !== 'proof'; i++) { await b.key('Tab'); kSeq.push(await b.eval(kWho)); }
  await b.eval("document.querySelector('[data-lane=electrical] .lane-list:not(.lane-duplicate) .row-link[tabindex=\"0\"]').focus()"); await b.key('ArrowDown'); await b.wait(150);
  const kMove = await b.eval("(()=>{const a=document.activeElement,li=a?.closest('[data-job]');if(!li)return {moved:false};const r=a.getBoundingClientRect(),w=a.closest('.lane-viewport').getBoundingClientRect(),st=getComputedStyle(a);return {moved:!!li.previousElementSibling&&a.tabIndex===0,inLane:r.top>=w.top-1&&r.bottom<=w.bottom+1,indicator:(st.outlineStyle!=='none'&&parseFloat(st.outlineWidth)>=1)||(!!st.boxShadow&&st.boxShadow!=='none')}})()");
  check('K8', 'FAC Dashboard keyboard model: one Tab stop per lane and one for the ticker, so Tab reaches the proof controls in a few presses; arrows move inside a lane with a visible, in-view focus', /^electrical,mechanical,civil,(ticker,)?proof$/.test(kSeq.join(',')) && kMove.moved && kMove.inLane && kMove.indicator, { sequence: kSeq, move: kMove });
  await b.eval('document.activeElement?.blur()');
  // Repair-U2c F3 (UX_SPEC s62): below 1280 px the Details drawer takes focus when opened by keyboard and closes on Escape at once.
  await b.viewport(390, 844, true); await h.signIn('eq', `/eq/equipment/${rtg.id}`); await h.waitFor("[...document.querySelectorAll('button')].some(x=>x.textContent.trim()==='Details')");
  await b.eval("[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='Details').focus()"); await b.key('Enter'); await b.wait(300);
  const dOpen = await b.eval("(()=>{const d=document.getElementById('equipment-details');return {open:d.classList.contains('open'),focusIn:d.contains(document.activeElement),focused:document.activeElement?.getAttribute('aria-label')??''}})()");
  await b.key('Escape'); await b.wait(300);
  const dClosed = await b.eval("({open:document.getElementById('equipment-details').classList.contains('open'),focused:document.activeElement?.textContent.trim()??''})");
  check('K9', 'Phone Details drawer: opening by keyboard moves focus into it; Escape closes it at once and returns focus to Details', dOpen.open && dOpen.focusIn && !dClosed.open && dClosed.focused === 'Details', { opened: dOpen, closed: dClosed });
  await b.viewport(1366, 768);
  // Reduced motion: FAC dashboard pages instead of scrolling; isolated pulse stops; viewer jumps instead of animating.
  await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await h.go('/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')");
  check('K4', 'Reduced motion: no animated equipment card', await b.eval("[...document.querySelectorAll('.equipment-card')].every(e=>getComputedStyle(e).animationName==='none')"));
  await h.go('/fac/dashboard'); await h.waitFor("document.querySelector('.dashboard-job')");
  check('K5', 'Reduced motion: FAC dashboard announces 8-second paging and has a static accessible list', await b.eval("document.body.innerText.includes('pages change every 8 seconds')&&[...document.querySelectorAll('button')].some(x=>/Static view/.test(x.textContent))"));
  await b.send('Emulation.setEmulatedMedia', { features: [] });
  // 3D fallback with WebGL disabled (record-first page remains operable).
  const ng = await env.browser({ port: 9401, gpu: 'none' }); const n = env.helpers(ng);
  await n.signIn('mgmt', `/eq/equipment/${qc.id}`); await n.waitFor("document.querySelector('.unified-qc')?.dataset.qcPhase==='error'", 20000);
  const ngAudit = await ng.eval(AUDIT); const ngTab = await tabWalk(ng);
  await ng.screenshot(path.join(outDir, 'k6-webgl-disabled.png'));
  const ngNotice = await ng.eval("(document.querySelector('.qc-notice')?.textContent ?? '') + ' | ' + (document.querySelector('.unified-qc')?.dataset.qcPhase ?? 'no-unified-qc')");
  check('K6', 'WebGL disabled: notice, tree and tabs remain keyboard reachable without accessibility errors', /WebGL is unavailable/.test(ngNotice) && ngTab.steps > 5 && ngTab.noIndicator.length === 0 && ngAudit.issues.filter((i) => i.rule !== 'contrast').length === 0, { notice: ngNotice, issues: ngAudit.issues, tab: ngTab });

  // ---------------------------------------------- positive control: the audit must detect planted defects (then they are removed)
  await h.go('/eq/fleet'); await h.waitFor("document.querySelector('.equipment-card')");
  await b.eval(`(()=>{const d=document.createElement('div');d.id='p11-planted';d.innerHTML=${JSON.stringify(PLANTED)};document.querySelector('main').appendChild(d);const l=d.querySelector('.p11-low');l.style.color='#bbb';l.style.background='#fff'})()`);
  const planted = await b.eval(AUDIT); await b.eval("document.getElementById('p11-planted')?.remove()");
  const rulesSeen = [...new Set(planted.issues.map((i) => i.rule))];
  check('C0', 'Positive control: planted unlabeled input, unnamed button, missing alt, low contrast and nested interactive are all detected', ['control-name', 'interactive-name', 'img-alt', 'contrast', 'nested-interactive'].every((r) => rulesSeen.includes(r)), { rulesSeen });

  // ---------------------------------------------- aggregate rules
  const all = pages.flatMap((p) => p.issues.map((i) => ({ page: `${p.role}/${p.label}/${p.viewport}`, ...i })));
  const byRule = all.reduce((m, i) => { m[i.rule] = (m[i.rule] || 0) + 1; return m; }, {});
  summary.byRule = byRule; summary.pages = pages.length;
  check('A1', 'Every visible form control has an accessible name', !all.some((i) => i.rule === 'control-name'), all.filter((i) => i.rule === 'control-name').slice(0, 10));
  check('A2', 'Every visible button/link/tab has an accessible name', !all.some((i) => i.rule === 'interactive-name'), all.filter((i) => i.rule === 'interactive-name').slice(0, 10));
  check('A3', 'Images have alt text; no duplicate ids; ARIA references resolve; tabs inside tablists', !all.some((i) => ['img-alt', 'duplicate-id', 'aria-ref-missing', 'tab-outside-tablist'].includes(i.rule)), all.filter((i) => ['img-alt', 'duplicate-id', 'aria-ref-missing', 'tab-outside-tablist'].includes(i.rule)).slice(0, 10));
  const nested = [...all, ...treeAudit.issues.map((i) => ({ page: 'mgmt/qc-3d/open-mechanisms-drawer', ...i }))].filter((i) => i.rule === 'nested-interactive');
  summary.openDrawerIssues = treeAudit.issues.reduce((m, i) => { m[i.rule] = (m[i.rule] || 0) + 1; return m; }, {});
  check('A3b', 'No interactive control nested in another', nested.length === 0, { count: nested.length, pages: [...new Set(nested.map((i) => i.page))], sample: nested.slice(0, 4) });
  check('A4', 'One h1 and a main landmark on every page; no skipped heading levels', !all.some((i) => ['h1-count', 'main-landmark', 'heading-skip'].includes(i.rule)), all.filter((i) => ['h1-count', 'main-landmark', 'heading-skip'].includes(i.rule)).slice(0, 10));
  check('A5', 'Text contrast meets 4.5:1 (3:1 large) on solid backgrounds', !all.some((i) => i.rule === 'contrast'), all.filter((i) => i.rule === 'contrast').slice(0, 15));
  check('A6', 'No horizontal page overflow at 1920, 1366, tablet and phone widths', !all.some((i) => i.rule === 'reflow-horizontal-overflow'), all.filter((i) => i.rule === 'reflow-horizontal-overflow'));
  const tabs = pages.filter((p) => p.tab);
  check('A7', 'Keyboard Tab reaches controls with a visible focus indicator, in view and without a trap', tabs.every((p) => p.tab.steps > 0 && p.tab.noIndicator.length === 0 && p.tab.outOfView.length === 0 && !p.tab.trapped), tabs.filter((p) => p.tab.noIndicator.length || p.tab.outOfView.length || p.tab.trapped || !p.tab.steps).map((p) => ({ page: `${p.role}/${p.label}/${p.viewport}`, ...p.tab })));
  const errors = b.errors().filter((e) => !/status of (40[1349]|41[35]|422|503) |net::ERR_ABORTED/.test(e));
  check('Z1', 'No unexpected browser exceptions', errors.length === 0, { errors: errors.slice(0, 5) });
} catch (e) {
  check('X', 'Audit aborted', false, { error: String(e.stack ?? e.message).slice(0, 1500) });
} finally {
  if (env) Object.assign(summary, await env.stop(), { cli: env.cliLog });
  writeJson(path.join(outDir, 'pages.json'), pages);
  writeJson(path.join(outDir, 'result.json'), { generatedUtc: new Date().toISOString(), date: colomboToday(), summary, results });
  const failed = results.filter((r) => r.result === 'FAIL').length;
  console.log(`${results.length - failed}/${results.length} PASS; database dropped: ${summary.dropped}`);
  process.exit(failed ? 1 : 0);
}
