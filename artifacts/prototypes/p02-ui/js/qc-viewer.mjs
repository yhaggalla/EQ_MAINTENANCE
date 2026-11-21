// Interactive 3D crane view with Overall and Technical display modes.
// Prototype bindings only. Existing position IDs and work records are never remapped.
import * as THREE from 'three';
import { QcViewer, webglAvailable } from '../qc/js/viewer.mjs';
const EQ = window.EQ, h = EQ.h;
const BASE = 'models/cict-j526a-sts-scene/1/';
const modelPartKey = key => EQ.qcTree?.modelPartKey(key) || key;
let manifest, loading, failure, session = null;
const eligible = eq => ['eq-qc-demo-01', 'eq-qc-demo-02'].includes(eq.id) && EQ.verified(eq);
const descendants = (n, key) => {
  while (n?.parentKey) { if (n.parentKey === key) return true; n = manifest.nodes.find(x => x.key === n.parentKey); }
  return false;
};

function prepare(eq) {
  if (!eligible(eq)) return;
  if (!manifest) {
    if (!loading && !failure) loading = fetch(BASE + 'manifest.json').then(r => {
      if (!r.ok) throw new Error('manifest'); return r.json();
    }).then(m => { manifest = m; }).catch(() => { failure = 'The model could not be loaded.'; })
      .finally(() => { loading = null; EQ.rerender(); });
    return;
  }
  // Append only absent exact keys. Preserve old fixture IDs even where a placeholder key has no model node.
  const existing = new Set(EQ.positionsOf(eq.id).flatMap(p => [p.key, modelPartKey(p.key)]));
  for (const n of manifest.nodes.filter(n => n.kind === 'position')) {
    if (existing.has(n.key)) continue;
    const sub = eq.subs.find(s => s.code === n.classification.sub);
    if (!sub) continue;
    EQ.state.D.positions.push({ id: 'mp-' + eq.key + '-' + n.key.replaceAll('.', '_'), equipmentId: eq.id,
      mainId: sub.mainId, subId: sub.id, key: n.key, name: EQ.qcTree ? EQ.qcTree.nameFor(n.key, n.label) : n.label, kind: n.positionKind, uom: n.uom,
      nominal: null, category: n.category, state: eq.positionState === 'draft' ? 'draft' : 'active',
      prov: n.provenance.kind, src: (n.provenance.sources || []).map(x => x.drawing + ' p' + x.pdfPage + (x.note ? ': ' + x.note : '')).join('; ') || n.provenance.kind });
  }
  // Old model-page links use semantic keys, never another equipment's position ID.
  const q = EQ.route.query;
  if (q.pkey) {
    const key = q.pkey.replaceAll('_', '.');
    const positions = EQ.positionsOf(eq.id);
    const p = positions.find(p => p.key === key) || positions.find(p => modelPartKey(p.key) === key);
    if (p) { q.part = p.id; q.sub = p.subId; q.main = p.mainId; }
    else q.part = 'unmapped-legacy-part';
    delete q.pkey;
    history.replaceState(null, '', location.pathname + location.search + '#/eq/equipment/' + eq.id + '?' + new URLSearchParams(q));
  }
}
function dispose() {
  if (!session) return;
  session.abort.abort(); session.viewer?.dispose(); session = null;
}
function message(s, text) { s.notice.textContent = text; s.notice.hidden = !text; }
function pick(s, key) {
  const n = manifest.nodes.find(n => n.key === key), eq = s.eq;
  if (n?.kind === 'container') {
    EQ.eqv.select(eq, {}, { container: key.slice('container.'.length), area: key.slice('container.'.length), mode: 'technical' }); return;
  }
  const p = EQ.positionsOf(eq.id).find(p => modelPartKey(p.key) === key && p.state === 'active');
  if (p) { EQ.eqv.select(eq, { part: p.id }); return; }
  if (n?.kind === 'hotspot') {
    const sub = eq.subs.find(x => x.code === n.classification.sub);
    if (sub) { EQ.eqv.select(eq, { main: sub.mainId, sub: sub.id }); return; }
  }
  message(s, 'This shape has no active part binding. Use the mechanism tree.');
}
// U1-C70 / C80: QC labels follow the component list (mechanisms > major assemblies > sub assemblies > parts, list names; 'Excel items
// only' honoured). A list row without its own model part is shown at its unit (T.nodeKey); it gets no separate label.
function workbookCandidates(s, nodes, work) {
  const { eq, sel, q } = s, T = EQ.qcTree, m = T.model(eq);
  const byKey = new Map(nodes.map(n => [n.key, n])), xl = EQ.eqUI.excelOnly;
  const keep = p => byKey.has(modelPartKey(p.key)) && (!xl || T.isExcel(p));
  const shown = ps => [...new Set(ps.filter(p => !xl || T.isExcel(p)).map(p => T.nodeKey(p.key)).filter(k => byKey.has(k)))];
  const part = EQ.pos(sel.part);
  const partLabel = (p, selected) => { const n = byKey.get(modelPartKey(p.key)); return { id: n.key, text: T.shortName(p), keys: [n.key], next: { key: n.key }, tier: 3, allowHidden: true, priority: selected ? 100 : 50, selected,
    work: EQ.eqUI.showWork ? work.get(n.key) || 0 : 0, badge: n.kind === 'hotspot' || n.provenance.kind === 'approximate-location' ? 'Approx.' : null }; };
  // The house mechanism includes ropes spanning the crane; anchor its label on the enclosure rather than a representative rope.
  const groupLabel = (id, text, ps, tier, selected) => ({ id, text, keys: id === 'm-mhouse' ? ['container.machinery-house'] : shown(ps), next: { grp: id }, tier, allowHidden: true, priority: selected ? 100 : 50, selected,
    work: EQ.eqUI.showWork ? EQ.openCount(eq.id, { level: 'group', id }) : 0 });
  const subOf = part ? T.pathOf(eq, part.id)[2] : T.kindOf(sel.grp) === 'subgroup' ? sel.grp : null;
  if (subOf) {
    const sg = m.groups.flatMap(g => g.subs).find(x => x.id === subOf);
    // larger units first (landmarks); small sub-components get the remaining label room (placement keeps this order)
    const vol = p => { const b = byKey.get(modelPartKey(p.key)).bounds; return [0, 1, 2].reduce((a, i) => a * Math.max(0.05, b.max[i] - b.min[i]), 1); };
    const ls = (sg ? sg.positions : []).filter(keep).sort((a, b) => vol(b) - vol(a)).map(p => partLabel(p, p.id === part?.id));
    // U1-C80: a selected list row without its own model part is labelled at its unit
    if (part && !byKey.has(modelPartKey(part.key)) && byKey.has(T.nodeKey(part.key)))
      ls.unshift({ id: 'at:' + part.key, text: T.shortName(part), keys: [T.nodeKey(part.key)], next: { key: T.nodeKey(part.key) }, tier: 3, allowHidden: true, priority: 100, selected: true, work: 0, badge: 'At unit' });
    if (ls.length) return ls;
  }
  if (sel.grp && T.kindOf(sel.grp) === 'group') {
    const g = m.groups.find(x => x.id === sel.grp);
    const ls = (g ? g.subs : []).map(sg => groupLabel(sg.id, sg.name, sg.positions, 2, false)).filter(x => x.keys.length);
    if (ls.length) return ls;
  }
  if (sel.grp && T.kindOf(sel.grp) === 'mech') {
    const mc = m.mechs.find(x => x.id === sel.grp);
    const ls = (mc ? mc.groups : []).map(g => groupLabel(g.id, (g.mainCode ? g.mainCode + ' ' : '') + g.name, g.subs.flatMap(x => x.positions), 2, false)).filter(x => x.keys.length);
    if (ls.length) return ls;
  }
  const mechOf = part ? T.pathOf(eq, part.id)[0] : sel.grp ? T.chain(sel.grp)[0] : null;
  return m.mechs.filter(mc => s.mode !== 'overall' || mc.excel).map(mc => groupLabel(mc.id, mc.name, mc.groups.flatMap(g => g.subs.flatMap(x => x.positions)), 1, mc.id === mechOf)).filter(x => x.keys.length);
}
function candidates(s, nodes, work) {
  const { eq, sel, q } = s;
  if (!q.container && EQ.qcTree?.applies(eq)) return workbookCandidates(s, nodes, work);
  const main = eq.mains.find(m => m.id === sel.main), sub = eq.subs.find(x => x.id === sel.sub);
  const part = EQ.pos(sel.part);
  const label = (id, text, ns, next, tier, selected = false) => ({ id, text, keys: ns.map(n => n.key), next,
    tier, allowHidden: true, priority: selected ? 100 : 50, selected,
    work: EQ.eqUI.showWork ? next.sub ? EQ.openCount(eq.id, { level: 'sub', id: next.sub }) : next.main ? EQ.openCount(eq.id, { level: 'main', id: next.main }) : ns.reduce((sum, n) => sum + (work.get(n.key) || 0), 0) : 0 });
  if (q.container || sub) {
    const ns = nodes.filter(n => q.container ? descendants(n, 'container.' + q.container) : n.classification.sub === sub.code);
    if (ns.length) return ns.map(n => ({ ...label(n.key, n.label, [n], { key: n.key }, 3, n.key === modelPartKey(part?.key)),
      badge: n.kind === 'hotspot' || n.provenance.kind === 'approximate-location' ? 'Approx.' : null }));
  }
  if (main) {
    const ls = eq.subs.filter(x => x.mainId === main.id).map(x => label(x.id, x.code + ' ' + EQ.defLabel(x.code),
      nodes.filter(n => n.classification.sub === x.code), { main: main.id, sub: x.id }, 2, x.id === sel.sub)).filter(x => x.keys.length);
    if (ls.length) return ls;
  }
  // Overall starts with key external assemblies; every mechanism remains in the tree and Technical mode.
  return eq.mains.filter(m => s.mode !== 'overall' || ['01', '02', '03', '04', '06', '14'].includes(m.code)).map(m => label(m.id, m.code + ' ' + EQ.defLabel(m.code), nodes.filter(n => n.classification.main === m.code),
    { main: m.id }, 1, m.id === sel.main)).filter(x => x.keys.length);
}
// U1-C66 label modes. Key parts: the overview labels (key assemblies, or the parts of an isolated area) plus the selected part.
// Selection: the selected part with its related labels. Selected only: just the selected part or mechanism. Never all hidden.
function labelCandidates(s, nodes, work) {
  const mode = EQ.eqUI.labelMode || 'key'; const { eq, sel } = s;
  if (mode === 'selection') return candidates(s, nodes, work);
  const part = EQ.pos(sel.part), sub = eq.subs.find(x => x.id === sel.sub), main = eq.mains.find(m => m.id === sel.main);
  let own = null;
  if (part) {
    const nk = EQ.qcTree ? EQ.qcTree.nodeKey(part.key) : part.key, n = nodes.find(x => x.key === nk);
    if (n) own = { id: n.key, text: EQ.qcTree?.applies(eq) ? EQ.qcTree.shortName(part) : n.label, keys: [n.key], next: { key: n.key }, tier: 3, allowHidden: true, priority: 100, selected: true,
      work: EQ.eqUI.showWork ? work.get(n.key) || 0 : 0, badge: n.kind === 'hotspot' || n.provenance.kind === 'approximate-location' ? 'Approx.' : null };
  } else if (sel.grp && EQ.qcTree?.applies(eq)) {
    const ids = new Set(EQ.qcTree.positionIds(eq, sel.grp, EQ.eqUI.excelOnly));
    const ks = [...new Set(EQ.positionsOf(eq.id).filter(p => ids.has(p.id)).map(p => EQ.qcTree.nodeKey(p.key)))].filter(k => nodes.some(n => n.key === k));
    if (ks.length) own = { id: sel.grp, text: EQ.qcTree.label(sel.grp), keys: ks, next: { grp: sel.grp }, tier: EQ.qcTree.kindOf(sel.grp) === 'subgroup' ? 2 : 1, allowHidden: true, priority: 100, selected: true, work: 0 };
  } else if (sub || main) {
    const ns = nodes.filter(n => sub ? n.classification.sub === sub.code : n.classification.main === main.code);
    if (ns.length) own = { id: (sub || main).id, text: sub ? sub.code + ' ' + EQ.defLabel(sub.code) : main.code + ' ' + EQ.defLabel(main.code), keys: ns.map(n => n.key),
      next: sub ? { main: sub.mainId, sub: sub.id } : { main: main.id }, tier: sub ? 2 : 1, allowHidden: true, priority: 100, selected: true, work: 0 };
  }
  if (mode === 'selected') return own ? [own] : [];
  const overview = candidates({ ...s, sel: {} }, nodes, work).filter(c => !own || c.id !== own.id);
  return own ? [own, ...overview] : overview;
}
function update(s) {
  if (!s.ready) return;
  const v = s.viewer, { eq, sel, q, mode } = s;
  const area = q.area || (q.iso === '1' ? 'machinery-house' : '');
  const iso = manifest.nodes.some(n => n.kind === 'container' && n.key === 'container.' + area) ? 'container.' + area : null;
  s.context && (s.context.visible = !iso);
  if (v.mode !== mode) v.setMode(mode);
  if (v.isolate !== iso) v.setIsolate(iso);
  v.objByKey.get('gantry.quay.reference').visible = false;
  const ps = EQ.positionsOf(eq.id).filter(p => p.state === 'active');
  const byKey = new Map(ps.flatMap(p => [[p.key, p], [modelPartKey(p.key), p]]));
  const nodes = manifest.nodes.filter(n => (n.kind === 'position' && byKey.has(n.key)) ||
    (n.kind === 'hotspot' && eq.subs.some(x => x.code === n.classification.sub)));
  const main = eq.mains.find(m => m.id === sel.main), sub = eq.subs.find(x => x.id === sel.sub), part = EQ.pos(sel.part);
  const container = q.container ? 'container.' + q.container : null;
  // U1-C80: a list row without its own model part selects its unit (nodeKey)
  const nk = k => EQ.qcTree ? EQ.qcTree.nodeKey(k) : k;
  const grpIds = !part && sel.grp && EQ.qcTree ? new Set(EQ.qcTree.positionIds(eq, sel.grp).map(id => EQ.pos(id)?.key).filter(Boolean).map(nk)) : null;
  const keys = part ? (byKey.has(nk(part.key)) && nodes.some(n => n.key === nk(part.key)) ? [nk(part.key)] : []) : grpIds ? nodes.filter(n => grpIds.has(n.key)).map(n => n.key)
    : nodes.filter(n => sub ? n.classification.sub === sub.code : main ? n.classification.main === main.code : false).map(n => n.key);
  const sig = JSON.stringify([eq.id, keys, container, mode, iso]);
  v.setSelection(keys, { container, focus: false });
  message(s, '');
  if (sig !== s.signature) {
    s.signature = sig;
    if (container || keys.length) {
      if (!v.fitKeys(container ? [container] : keys)) message(s, 'This selection has no visible representation in this mode. Use Technical mode or the tree.');
    } else if (sel.part || sel.sub || sel.main || sel.grp) message(s, 'This selection has no visible representation. Its records remain available.');
    else if (!iso) v.resetView();
  }
  if ((sel.part || sel.sub || sel.main || sel.grp || container) && !v.boundsOf(container ? [container] : keys)) {
    const node = part && manifest.nodes.find(n => n.key === nk(part.key));
    message(s, node?.modes.length === 0 ? node.qualifier || 'This part is not fitted in the displayed arrangement. Its records remain available.'
      : 'This selection has no visible representation in this mode. Its records remain available; use Technical mode or the tree.');
  }
  const work = new Map();
  ps.forEach(p => { const count = EQ.openCount(eq.id, { level: 'part', id: p.id }); if (count) work.set(modelPartKey(p.key), count); });
  v.setWorkMarkers(EQ.eqUI.showWork ? work : new Map());
  v.setLabels(true); v.setLabelCandidates(labelCandidates(s, iso ? nodes.filter(n => descendants(n, iso)) : nodes, work));
}
function render(eq, sel, q, mode) {
  if (!eligible(eq)) return h('div', { class: 'panel panel-pad' }, 'No reviewed model binding is available for this equipment. Use the mechanism tree and records.');
  if (!manifest || failure) return h('div', { class: 'panel panel-pad', role: 'status' }, failure || 'Loading the crane model. The tree and records remain available.',
    failure ? h('button', { type: 'button', onClick: () => { failure = null; prepare(eq); EQ.rerender(); } }, 'Retry') : null);
  if (session?.eq.id !== eq.id) dispose();
  if (!session) {
    const notice = h('p', { class: 'qc-notice', role: 'status' }, 'Loading the crane model…');
    session = { eq, host: h('div', { class: 'unified-qc-stage' }, notice), notice, abort: new AbortController() };
  }
  const s = session; Object.assign(s, { eq, sel, q, mode });
  const nav = extra => EQ.nav('/eq/equipment/' + eq.id, { ...EQ.route.query, ...extra });
  const btn = (key, text, action, pressed, label) => h('button', { type: 'button', 'data-fk': key, 'aria-label': label, title: label,
    'aria-pressed': pressed == null ? null : String(pressed), onClick: action }, text);
  const box = h('section', { class: 'panel unified-qc' + (EQ.eqUI.viewerFull ? ' is-full' : ''), 'aria-label': 'Crane viewer' },
    h('div', { class: 'vp-bar' },
      h('div', { class: 'seg', role: 'group', 'aria-label': 'Display mode' },
        btn('mode-overall', 'Overall', () => nav({ mode: 'overall', iso: '', area: '', container: '' }), mode === 'overall'),
        btn('mode-technical', 'Technical', () => nav({ mode: 'technical' }), mode === 'technical')),
      h('label', { class: 'qc-area' }, h('span', null, 'Area'), h('select', { 'aria-label': 'Isolate area', 'data-fk': 'isolate-area',
        onChange: e => nav({ area: e.target.value, container: e.target.value, main: '', sub: '', part: '', grp: '', iso: '', ...(e.target.value ? { mode: 'technical' } : {}) }) },
        h('option', { value: '', selected: !q.area && q.iso !== '1' }, 'Whole crane'),
        manifest.nodes.filter(n => n.kind === 'container').map(n => h('option', { value: n.key.slice(10), selected: (q.area || (q.iso === '1' ? 'machinery-house' : '')) === n.key.slice(10) }, n.label))))),
    s.host,
    h('div', { class: 'vp-tools' },
      h('div', { class: 'vp-display-tools' },
        h('label', { class: 'check', title: 'Show open-work markers' }, h('input', { type: 'checkbox', 'aria-label': 'Open-work markers', checked: EQ.eqUI.showWork || null, 'data-fk': 'work', onChange: e => { EQ.eqUI.showWork = e.target.checked; EQ.rerender(); } }), 'Open work'),
        h('div', { class: 'seg label-seg', role: 'group', 'aria-label': 'Labels' }, h('span', { class: 'label-seg-title', 'aria-hidden': 'true' }, 'Labels'),
          [['key', 'Key parts', 'Key assemblies (Overall) or the parts of an area, plus the selected part'], ['selection', 'Selection', 'The selected part with its related parts'], ['selected', 'Selected only', 'Only the selected part']]
            .map(([m, t, tip]) => btn('labels-' + m, t, () => { EQ.eqUI.labelMode = m; EQ.rerender(); }, (EQ.eqUI.labelMode || 'key') === m, tip)))),
      h('div', { class: 'vp-camera-tools', role: 'group', 'aria-label': 'Camera controls' },
        btn('fit', 'Fit', () => { if (s.ready) { const v = s.viewer; if (!v.selected.size && !v.selContainer) v.resetView(); else v.fitKeys(v.selContainer ? [v.selContainer] : [...v.selected]); } }, null, 'Fit selection'),
        btn('zoom-out', '−', () => zoom(s, 0.8), null, 'Zoom out'),
        btn('zoom-in', '+', () => zoom(s, 1.25), null, 'Zoom in'),
        btn('reset', 'Reset', () => { s.signature = null; EQ.fullReset(eq, q); }, null, 'Reset view'),
        btn('fullscreen', EQ.eqUI.viewerFull ? 'Exit full screen' : 'Full screen', () => setFull(!EQ.eqUI.viewerFull), EQ.eqUI.viewerFull,
          EQ.eqUI.viewerFull ? 'Return the 3D model to the normal view (Esc)' : 'Show the 3D model in full screen'))),
    h('div', { class: 'vp-bottom' },
      h('details', { class: 'vp-legend' }, h('summary', null, 'Legend and model information'),
        h('p', { class: 'panel-pad small' }, 'Red: crane paint, independent of status. Blue: selected part. Purple number: open work. Approx.: representative part or approximate location. Overall shows key assemblies; choose Technical or a mechanism to see more labels. Drawing-derived model (draft revision ' + manifest.revision + ') with synthetic equipment bindings. Yard/rail level: 0 m; sea level: -5 m (user-specified display context).' )),
      h('span', { class: 'vp-camera-hint' }, 'Drag to rotate · right-drag to pan · scroll to zoom')),
    );
  requestAnimationFrame(() => { if (session === s && s.host.isConnected) start(s); });
  return box;
}
async function start(s) {
  if (s.started) { update(s); return; }
  s.started = true;
  if (!webglAvailable()) { message(s, 'WebGL is unavailable. Use the mechanism tree and information tabs.'); return; }
  try {
    s.viewer = new QcViewer(s.host, {
      homeDirection: [0.55, 0.22, 0.8], // U1-C34: supplied waterside three-quarter reference, boom to the right.
      onPick: hit => pick(s, hit.key),
      onResize: () => {
        if (!s.ready) return;
        const v = s.viewer, keys = v.selContainer ? [v.selContainer] : v.selected.size ? [...v.selected] : v.isolate ? [v.isolate] : [];
        if (keys.length) v.fitKeys(keys); else if (!s.sel.main && !s.sel.sub && !s.sel.part) v.resetView();
      },
      onLabel: c => {
        // A hidden technical label must reveal the internals when selected.
        if (s.mode === 'overall' && !s.viewer.boundsOf(c.keys)) s.q.mode = 'technical';
        if (c.next.key) pick(s, c.next.key); else EQ.eqv.select(s.eq, c.next);
      },
      onContextLost: () => { if (session === s) { s.ready = false; retry(s, 'Graphics context lost. Records remain available.'); } },
    });
    await s.viewer.load(BASE + 'scene.glb?v=' + manifest.asset.sha256, manifest, { signal: s.abort.signal });
    if (session !== s) { s.viewer.dispose(); return; }
    s.viewer.setCraneNumber?.((String(s.eq.code || '').match(/(\d{1,2})$/) || [])[1]?.padStart(2, '0') || ''); // U1-C76: portal marking shows the selected crane's number
    addContext(s); s.ready = true; update(s);
  } catch (e) { if (session === s && e.name !== 'AbortError') retry(s, 'The model could not be loaded. Records remain available.'); }
}
// Display context only: the user's 5 m level difference is independent of the reviewed crane asset.
function addContext(s) {
  const v = s.viewer;
  v.objByKey.get('gantry.quay.reference').visible = false;
  const group = s.context = new THREE.Group(); v.scene.add(group);
  const box = (name, size, xyz, material) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), typeof material === 'string' ? new THREE.MeshStandardMaterial({ color: material, roughness: 0.9 }) : material);
    mesh.name = name; mesh.position.set(...xyz); group.add(mesh);
  };
  // Quay edge at +5.3 m from the waterside rail (existing drawing context); rail top y=0, sea y=-5.
  box('Yard', [1005.3, 1000, 2000], [-497.35, -500, 0], '#c3c5c0');
  box('Quay coping', [0.65, 0.16, 2000], [4.975, -0.08, 0], '#8b9497');
  // Static world-space ripples: no texture downloads, tiled bitmap seams or continuous animation.
  const water = new THREE.ShaderMaterial({
    uniforms: { deep: { value: new THREE.Color('#397e98') }, light: { value: new THREE.Color('#6aa1b3') }, foam: { value: new THREE.Color('#bdd1cf') } },
    vertexShader: `varying vec2 waterXZ;
      void main() { vec4 world = modelMatrix * vec4(position, 1.0); waterXZ = world.xz;
        gl_Position = projectionMatrix * viewMatrix * world; }`,
    fragmentShader: `uniform vec3 deep; uniform vec3 light; uniform vec3 foam; varying vec2 waterXZ;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y); }
      void main() {
        vec2 p = waterXZ;
        float swell = noise(p * 0.13);
        float ripple = pow(0.5 + 0.5 * sin(p.x * 2.6 + p.y * 1.1 + noise(p * 0.4) * 6.0), 14.0);
        float shimmer = ripple * noise(p * vec2(0.8, 0.25));
        float edge = exp(-max(0.0, p.x - 5.3) * 1.3) * noise(vec2(p.y * 1.7, 0.0));
        vec3 color = mix(deep, light, 0.15 + swell * 0.12 + shimmer * 0.12);
        gl_FragColor = vec4(mix(color, foam, edge * 0.4), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const depth = new THREE.MeshStandardMaterial({ color: '#39748b', roughness: 1 });
  box('Sea', [1000, 1000, 2000], [505.3, -505, 0], [depth, depth, water, depth, depth, depth]);
  v.craneBox = new THREE.Box3();
  for (const n of manifest.nodes.filter(n => n.kind !== 'decorative'))
    v.craneBox.union(new THREE.Box3(new THREE.Vector3(...n.bounds.min), new THREE.Vector3(...n.bounds.max)));
}
function retry(s, text) {
  message(s, text);
  s.notice.appendChild(h('button', { type: 'button', onClick: () => { dispose(); EQ.rerender(); } }, 'Retry viewer'));
}
// Full-screen 3D model: the viewer panel fills the window (CSS) and the browser goes full screen where allowed.
// The state survives re-renders (selection, labels, mode); Esc, the button or leaving the page restores the normal view.
function setFull(on, quiet) {
  if (!!EQ.eqUI.viewerFull === on) return;
  EQ.eqUI.viewerFull = on;
  try {
    if (on) document.documentElement.requestFullscreen?.().catch(() => {});
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  } catch (e) { /* the browser full-screen part is optional */ }
  document.body.classList.toggle('qc-full', on);
  if (!quiet) EQ.rerender();
  if (!on) requestAnimationFrame(() => document.querySelector('.unified-qc [data-fk="fullscreen"]')?.focus());
}
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && EQ.eqUI?.viewerFull) setFull(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && EQ.eqUI?.viewerFull && !document.querySelector('dialog[open]')) setFull(false);
});
function zoom(s, scale) {
  if (!s.ready) return;
  const v = s.viewer; v.cancelTransition();
  v.camera.position.sub(v.controls.target).multiplyScalar(1 / scale).add(v.controls.target);
  v.controls.update(); v.requestRender();
}
EQ.qc = { prepare, render,
  selectionArea(eq, sel) {
    const area = EQ.route.query.area;
    if (!area || !manifest) return '';
    const ps = EQ.positionsOf(eq.id).filter(p => sel.part ? p.id === sel.part : sel.sub ? p.subId === sel.sub : sel.main ? p.mainId === sel.main : false);
    const nk = k => EQ.qcTree ? EQ.qcTree.nodeKey(k) : k; // U1-C80: list rows without their own part keep the area of their unit
    return ps.some(p => descendants(manifest.nodes.find(n => n.key === nk(p.key)), 'container.' + area)) ? area : '';
  },
  containerName(key) { return manifest?.nodes.find(n => n.key === 'container.' + key)?.label; },
  containerPositions(eq, key) { return manifest && EQ.positionsOf(eq.id).filter(p => p.state === 'active' && descendants(manifest.nodes.find(n => n.key === modelPartKey(p.key)), 'container.' + key)); },
  afterRender() {
    if (session && !session.host.isConnected) dispose();
    if (EQ.eqUI?.viewerFull && !document.querySelector('.unified-qc.is-full')) setFull(false, true); // left the model page
  },
  // Local prototype test access; no data or identity is kept by the viewer core.
  get session() { return session; }, get manifest() { return manifest; } };
EQ.rerender();
