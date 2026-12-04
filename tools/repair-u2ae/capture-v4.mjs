// Repair-U2ae (U2-C64 / U2-C65): 1440 px captures of QC scene v4 (and the v3 back-reach view for comparison).
// Usage: node tools/repair-u2ae/capture-v4.mjs <out-dir> [--v3 artifacts/models/cict-j526a-sts-scene/3] [--v4 artifacts/models/cict-j526a-sts-scene/4]
// Serves only the two model folders and three.js (tools/model-generator/node_modules/three) on 127.0.0.1 and renders each GLB in
// headless Chrome (SwiftShader). The main trolley (container.trolley + container.headblock-spreader) and the catenary trolleys can be
// moved along X for a view; the rope sets stay at the display pose and are hidden in moved views. QC list parts (list.*) can be tinted.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../p03/cdp.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const out = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : 'tmp/u2ae/screens');
const dirs = { v3: opt('--v3', 'artifacts/models/cict-j526a-sts-scene/3'), v4: opt('--v4', 'artifacts/models/cict-j526a-sts-scene/4') };
const only = opt('--only', null);
const port = Number(process.env.EQ_U2AE_CAPTURE_PORT ?? 5995);
process.env.EQ_CHROME_LOCAL_ONLY = '1';

const page = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#e8edf1;font:14px Segoe UI,Arial,sans-serif}#cap{position:fixed;left:16px;top:12px;background:#fffd;padding:8px 12px;border:1px solid #9aa;max-width:1100px}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script></head><body><div id="cap"></div>
<script type="module">
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W = innerWidth, H = innerHeight; const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.localClippingEnabled = true; document.body.appendChild(renderer.domElement);
const REAR = /^(trolley\\.catenary\\.landside|trolley\\.catenary-rear\\.|reeving\\.catenary-sheave\\.[78]|list\\.boom-apex-catenary-system\\.catenary-sheave\\.catenary-roller-rope-support-system)/;
const FRONT = /^(trolley\\.catenary\\.waterside|trolley\\.catenary-front\\.|reeving\\.catenary-sheave\\.[56])/;
const ROPES = /^(hoist\\.rope\\.set\\.main|trolley\\.rope\\.set\\.main|trolley\\.catenary-rope\\.set\\.main|trolley\\.spreader-cable)$/;
window.render = async (dir, view, o, caption) => {
  const manifest = await (await fetch(dir + 'manifest.json')).json();
  const inst = new Map(manifest.instanceMaps.map((m) => [m.gltfNodeName, m.instanceKeys]));
  const gltf = await new GLTFLoader().loadAsync(dir + 'scene.glb'); const scene = new THREE.Scene(); scene.background = new THREE.Color('#e8edf1');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(30, 80, 60); scene.add(sun);
  const tint = new THREE.MeshStandardMaterial({ color: '#f08a00', roughness: 0.45, side: THREE.DoubleSide });
  const moves = [];
  gltf.scene.traverse((o2) => {
    const ud = o2.userData || {}; const key = ud.nodeKey || ud.carrierName || '';
    const modes = ud.modes; if (modes === '' || (o.technical && modes && !modes.split(',').includes('technical')) || (!o.technical && modes && !modes.split(',').includes('overall'))) o2.visible = false;
    if (o.moved && ROPES.test(key)) o2.visible = false;
    if (key === 'container.trolley' || key === 'container.headblock-spreader') moves.push([o2, o.trolleyDx || 0]);
    if (o2.isMesh && !o2.isInstancedMesh && REAR.test(key)) moves.push([o2, o.rearDx || 0]);
    if (o2.isMesh && !o2.isInstancedMesh && FRONT.test(key)) moves.push([o2, o.frontDx || 0]);
    if (o2.isInstancedMesh && inst.has(key)) {
      const keys = inst.get(key); const m = new THREE.Matrix4();
      keys.forEach((k, i) => { const dx = REAR.test(k) ? (o.rearDx || 0) : FRONT.test(k) ? (o.frontDx || 0) : 0; if (dx) { o2.getMatrixAt(i, m); m.premultiply(new THREE.Matrix4().makeTranslation(dx, 0, 0)); o2.setMatrixAt(i, m); } });
      o2.instanceMatrix.needsUpdate = true;
    }
    if (o2.isMesh) for (const m of [o2.material].flat()) m.side = THREE.DoubleSide;
    if (o.tintList && o2.isMesh && key.startsWith('list.')) o2.material = tint;
  });
  for (const [obj, dx] of moves) obj.position.x += dx;
  scene.add(gltf.scene);
  let cam;
  if (view.ortho) { const half = view.width / 2, hh = half * H / W; cam = new THREE.OrthographicCamera(-half, half, hh, -hh, 0.1, 600); }
  else cam = new THREE.PerspectiveCamera(view.fov || 45, W / H, 0.1, 800);
  cam.position.set(...view.position); cam.up.set(...(view.up || [0, 1, 0])); cam.lookAt(...view.target); cam.updateMatrixWorld();
  renderer.clippingPlanes = (view.clip || []).map(([n, c]) => new THREE.Plane(new THREE.Vector3(...n), c));
  renderer.render(scene, cam); document.getElementById('cap').innerHTML = caption; return true;
};
window.ready = true;
</script></body></html>`;

const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.html': 'text/html' };
const roots = { '/three/': path.join(repo, 'tools/model-generator/node_modules/three/'), '/v3/': path.join(repo, dirs.v3, '/'), '/v4/': path.join(repo, dirs.v4, '/') };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); res.end(page); return; }
  if (url === '/favicon.ico') { res.writeHead(204); res.end(); return; }
  const prefix = Object.keys(roots).find((p) => url.startsWith(p)); const file = prefix && path.resolve(roots[prefix], url.slice(prefix.length));
  if (!file || !file.startsWith(roots[prefix]) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(file)] ?? 'application/octet-stream' }); fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(port, '127.0.0.1', r));
fs.mkdirSync(out, { recursive: true });
const browser = await launch({ port: Number(process.env.EQ_CHROME_PORT ?? 9595), gpu: 'swiftshader' });
// The user's view (screenshot qc01-trolley-backreach-blocked-20261204.png): from above the boom near the hinge, looking landward at the
// waterside portal top (beam, platform and crossing stairs) with the rear catenary trolley between the trolley rails in front of it;
// the trolleys have to pass this beam to reach the back reach.
const back = { position: [17, 57.5, 0], target: [-2, 52.3, 0], fov: 50 };
const shots = [
  ['overall-v4', 'v4', { position: [120, 75, 95], target: [8, 32, 0], fov: 40 }, {}, 'QC scene v4: overall, display pose (Overall mode)'],
  ['backreach-user-view-v3', 'v3', back, {}, 'QC scene v3 (as in the user\'s screenshot): the rails on the girder tops at 52.42; the main trolley and the rear catenary trolley run into the waterside upper portal beam'],
  ['backreach-user-view-v4', 'v4', back, {}, 'QC scene v4, same view: rails on the inner bottom brackets at 51.06 (Option A); the trolleys pass under the portal beams and the cross members'],
  ['backreach-v4-trolley-moved-landside', 'v4', back, { moved: true, trolleyDx: -66, rearDx: -24 }, 'QC scene v4, same view: main trolley moved landside to hoist centre X 4 (passing under the waterside portal beam), rear catenary trolley to X -19.5 beyond the beam (ropes hidden while moved)'],
  ['backreach-v4-trolley-at-backreach', 'v4', { ortho: true, width: 34, position: [-47, 49.5, 60], target: [-47, 49.5, 0], clip: [[[0, 0, -1], 2.0]] }, { moved: true, trolleyDx: -120, rearDx: -62.3 }, 'QC scene v4, side section at Z +2.0 (SAGT side cut away), landside left: main trolley at the back-reach limit (hoist centre X -50, cab X -56.4) and rear catenary trolley at its J526A2200 limit (X -57.8) under the girder tail, the tail platform and the TLS equipment (ropes hidden while moved)'],
  ['side-section-v4-trolley-under-portal', 'v4', { ortho: true, width: 22, position: [0, 51.5, 60], target: [0, 51.5, 0], clip: [[[0, 0, -1], 3.0]] }, { moved: true, trolleyDx: -70 }, 'QC scene v4: side section at Z +3.0 (SAGT side cut away), main trolley moved to X 0 under the waterside upper portal beam; rail top 51.06, beam underside 52.30'],
  ['new-parts-trolley-v4', 'v4', { position: [61, 45.5, 13], target: [68.5, 50.2, 0], fov: 50 }, { technical: true, tintList: true }, 'QC scene v4, Technical mode, from below on the SAGT side: the trolley runs between the girder boxes (Option A); list parts tinted orange: cab panels and the rail clips along the trolley rails (the trolley sheave shafts, bearings and wheel axles are inside the girder passage)'],
  ['new-parts-machinery-house-v4', 'v4', { position: [-27, 62, 14], target: [-37, 54, 1], fov: 50, clip: [[[0, -1, 0], 57.2]] }, { technical: true, tintList: true }, 'QC scene v4, Technical mode, roof cut away: machinery-house list parts tinted orange (brake discs and thrusters, emergency drive, rope clamps, transformer windings and cores in open frames)'],
  ['new-parts-gantry-ls-v4', 'v4', { position: [-36, 4.5, -2], target: [-30.3, 1.0, -9], fov: 45 }, { technical: true, tintList: true }, 'QC scene v4, Technical mode: landside gantry bogie B, motor brakes 9-12, brake cover and limit switch, buffer safety device and the moved buffer limit switch (list parts tinted orange)'],
  ['new-parts-boom-tip-v4', 'v4', { position: [80, 56, 8], target: [75, 51.5, 0], fov: 45 }, { technical: true, tintList: true }, 'QC scene v4, Technical mode: boom tip, hoist sheave blocks 1-4, weighing junction box and catenary sheave bearing (list parts tinted orange)'],
  // Repair-U2ae2 (D-546..D-548): rail head 630 (everything on the rail +75, cab floor +45 to the 47845 landing), ropes under the
  // members on the girder and boom tops (hold-down idlers, open girder end frame, slotted tail cross beam, deck on bearers, wall,
  // floor and apex-deck openings), proximity switches at the rail. The rv-* views repeat the Repair-U2ae focused review's views.
  ['u2ae2-user-view', 'v4', back, {}, 'QC scene v4 rev 24 (Repair-U2ae2), the user view: rails on the inner bottom brackets, rail head 51.13 (630 above the box underside); the trolley ropes pass under the waterside portal beam and the boom cross members'],
  ['u2ae2-backreach-trolley-at-backreach', 'v4', { ortho: true, width: 34, position: [-47, 49.5, 60], target: [-47, 49.5, 0], clip: [[[0, 0, -1], 2.0]] }, { moved: true, trolleyDx: -120, rearDx: -62.3 }, 'QC scene v4 rev 24, side section at Z +2.0 (SAGT side cut away): main trolley at the back-reach limit and rear catenary trolley at its landside limit, under the backstay-foot cross member, the house and the tail platform (ropes hidden in moved views)'],
  ['u2ae2-rope-boom-lacing-top', 'v4', { position: [22, 56.5, 5.5], target: [30, 52.5, 0], fov: 45 }, {}, 'QC scene v4 rev 24, the review view rv-rope-boom-lacing-top: the trolley-rope passing runs now run under the boom top lacing and cross members (about 52.05-52.25)'],
  ['u2ae2-rope-boom-side-section', 'v4', { ortho: true, width: 16, position: [26, 52.3, 60], target: [26, 52.3, 0], clip: [[[0, 0, -1], 1.2]] }, {}, 'QC scene v4 rev 24, the review view rv-rope-boom-side-section (Z +1.2 cut, X 18..34): passing run under the lacing and the Z2 cross member, return run on the trolley-rope line'],
  ['u2ae2-rope-tail-side-section', 'v4', { ortho: true, width: 12, position: [-57, 51.8, 60], target: [-57, 51.8, 0], clip: [[[0, 0, -1], 2.9]] }, {}, 'QC scene v4 rev 24, the review view rv-tail-ropes (Z +2.9 cut): hoist and trolley ropes under the backstay-foot cross member (hold-down idlers) and the tail platform, through the open end frame and the TLS anchor slot onto the TLS sheaves'],
  ['u2ae2-rope-tail-from-below', 'v4', { position: [-50.5, 48.6, 1.2], target: [-58.2, 52.0, 0], fov: 50 }, {}, 'QC scene v4 rev 24, from below the girder tail: hoist drum runs in their lanes between the catenary sheaves and the roller-box line, idlers under the backstay-foot cross member, TLS and the trolley tail sheaves'],
  ['u2ae2-rope-house-to-landside-beam', 'v4', { ortho: true, width: 13, position: [-31.5, 52.6, 60], target: [-31.5, 52.6, 0], clip: [[[0, 0, -1], 1.2]] }, {}, 'QC scene v4 rev 24, side section at Z +1.2: seaside trolley ropes from the drum down through the house floor opening to their hold-down idlers under the landside upper portal beam'],
  ['u2ae2-rope-house-landside-wall', 'v4', { position: [-47.5, 54.2, 5.5], target: [-42.4, 53.1, 0.8], fov: 50 }, {}, 'QC scene v4 rev 24: hoist and trolley drum runs leaving the house through the landside end-wall openings and the walkway handrail gaps'],
  ['u2ae2-apex-deck', 'v4', { position: [-7.5, 85.5, 7.5], target: [-2, 81.2, 0], fov: 45 }, {}, 'QC scene v4 rev 24: boom hoist ropes through the apex deck openings (landside edge with a gap in the end rail; falls to the fall-group sheaves under the deck)'],
  ['u2ae2-prox-switch', 'v4', { position: [66, 54.5, -8], target: [71, 51.8, -3.5], fov: 40 }, { technical: true }, 'QC scene v4 rev 24, Technical, the review view rv-prox-switch: trolley limit proximity switches on the rail support beam beside the rail (X 69.9 / 72.9, Z -3.40, base on the beam at 51.037)'],
];
try {
  await browser.viewport(1440, 900);
  await browser.goto(`http://127.0.0.1:${port}/`);
  for (let i = 0; i < 40 && !(await browser.eval('window.ready === true')); i++) await browser.wait(250);
  for (const [name, ver, view, o, caption] of shots) {
    if (only && !name.includes(only)) continue;
    await browser.eval(`window.render('/${ver}/', ${JSON.stringify(view)}, ${JSON.stringify(o)}, ${JSON.stringify('<b>' + caption + '</b>')})`);
    await browser.wait(300);
    await browser.screenshot(path.join(out, `${name}-1440.png`));
    console.log('captured', name);
  }
  const errors = browser.errors(); if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
} finally { await browser.close(); server.close(); }
