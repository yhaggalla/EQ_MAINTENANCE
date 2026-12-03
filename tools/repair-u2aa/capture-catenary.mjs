// Repair-U2aa (U2-C61): before / after captures of the rear (landside) catenary trolley, side elevation and plan, at 1440 px.
// Usage: node tools/repair-u2aa/capture-catenary.mjs <out-dir> [--before artifacts/models/cict-j526a-sts-scene/2] [--after .../3]
// Serves only the two model folders and three.js (tools/model-generator/node_modules/three) on 127.0.0.1, renders each GLB in
// headless Chrome (SwiftShader) with fixed orthographic cameras, tints the rear catenary trolley set blue and prints the
// clearances read from each manifest. No network beyond 127.0.0.1; nothing is written outside <out-dir>.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch } from '../p03/cdp.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const opt = (name, def) => (args.includes(name) ? args[args.indexOf(name) + 1] : def);
const out = path.resolve(args[0] && !args[0].startsWith('--') ? args[0] : 'tmp/u2aa/catenary');
const dirs = { before: opt('--before', 'artifacts/models/cict-j526a-sts-scene/2'), after: opt('--after', 'artifacts/models/cict-j526a-sts-scene/3') };
const port = Number(process.env.EQ_U2AA_CAPTURE_PORT ?? 5993);
process.env.EQ_CHROME_LOCAL_ONLY = '1';

const REAR = /^(trolley\.catenary\.landside|trolley\.catenary-rear\.|reeving\.catenary-sheave\.[78])$/;
function clearances(dir) {
  const m = JSON.parse(fs.readFileSync(path.join(repo, dir, 'manifest.json'), 'utf8'));
  const b = (k) => m.nodes.find((n) => n.key === k).bounds;
  const trolley = b('trolley.catenary.landside');
  return { version: m.version, revision: m.revision, trolleyX: [trolley.min[0], trolley.max[0]], upperBeamSeasideFace: b('structure.portal.waterside.upper-beam').max[0], portalTopPlatformSeasideEdge: b('access.platform.portal-top').max[0] };
}

const page = `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:#e8edf1;font:14px Segoe UI,Arial,sans-serif}#cap{position:fixed;left:16px;top:12px;background:#fffd;padding:8px 12px;border:1px solid #9aa;max-width:1380px}canvas{display:block}</style>
<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script></head><body><div id="cap"></div>
<script type="module">
import * as THREE from 'three'; import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const W = innerWidth, H = innerHeight; const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(W, H); renderer.localClippingEnabled = true; document.body.appendChild(renderer.domElement);
const REAR = ${REAR};
window.render = async (url, view, caption) => {
  const gltf = await new GLTFLoader().loadAsync(url); const scene = new THREE.Scene(); scene.background = new THREE.Color('#e8edf1');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 2.2)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(30, 80, 60); scene.add(sun);
  const blue = new THREE.MeshStandardMaterial({ color: '#1f6fd1', roughness: 0.5, side: THREE.DoubleSide });
  gltf.scene.traverse((o) => {
    if (o.userData?.modes === '') o.visible = false;
    if (!o.isMesh) return;
    // double-sided so that boxes cut by the clipping plane (upper portal beam, girder) still show their far faces
    for (const m of [o.material].flat()) m.side = THREE.DoubleSide;
    // GLTFLoader strips dots from object names; the semantic key is in extras.nodeKey (userData) of the node or its group
    const key = o.userData?.nodeKey || o.userData?.carrierName || o.parent?.userData?.nodeKey || o.parent?.userData?.carrierName || '';
    if (REAR.test(key)) o.material = blue;
    if (o.isInstancedMesh && /^(trolley\.catenary-wheels|reeving\.catenary-trolley-sheaves)\.instanced$/.test(key)) {
      // tint only the rear instances: the instance order is the manifest instanceKeys order (front 1-4 then rear 1-4; sheaves 5, 6, 7, 8)
      const n = o.count; o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
      for (let i = 0; i < n; i++) o.setColorAt(i, new THREE.Color(i >= n / 2 ? '#1f6fd1' : '#c8c8c8'));
      o.material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5, side: THREE.DoubleSide });
    }
  });
  scene.add(gltf.scene);
  const half = view.width / 2, hh = half * H / W; const cam = new THREE.OrthographicCamera(-half, half, hh, -hh, 0.1, 400);
  cam.position.set(...view.position); cam.up.set(...view.up); cam.lookAt(...view.target); cam.updateMatrixWorld();
  renderer.clippingPlanes = view.clip.map(([n, c]) => new THREE.Plane(new THREE.Vector3(...n), c));
  renderer.render(scene, cam); document.getElementById('cap').innerHTML = caption; return true;
};
window.ready = true;
</script></body></html>`;

const types = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.glb': 'model/gltf-binary', '.json': 'application/json', '.html': 'text/html' };
const roots = { '/three/': path.join(repo, 'tools/model-generator/node_modules/three/'), '/before/': path.join(repo, dirs.before, '/'), '/after/': path.join(repo, dirs.after, '/') };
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
const browser = await launch({ port: Number(process.env.EQ_CHROME_PORT ?? 9593), gpu: 'swiftshader' });
const report = {};
try {
  await browser.viewport(1440, 900);
  await browser.goto(`http://127.0.0.1:${port}/`);
  for (let i = 0; i < 40 && !(await browser.eval('window.ready === true')); i++) await browser.wait(250);
  const views = {
    // side elevation from the SAGT (+Z) side: landside left, seaside right; everything nearer than z 3.45 m (near-side stair,
    // walkway and A-frame leg) is cut away, so the far-side (gate house) crossing stair and the portal beam show behind the trolley
    side: { width: 17, position: [2.5, 53.6, 60], target: [2.5, 53.6, 0], up: [0, 1, 0], clip: [[[0, 0, -1], 3.45]] },
    // plan from above: seaside right, gate house (-Z) at the top; everything above 56 m (A-frame, forestays) is cut away
    top: { width: 17, position: [2.5, 120, 0], target: [2.5, 0, 0], up: [0, 0, -1], clip: [[[0, -1, 0], 56]] },
  };
  for (const [when, dir] of Object.entries(dirs)) {
    const c = clearances(dir); report[when] = c;
    const t = c.trolleyX.map((v) => v.toFixed(2)).join(' .. ');
    for (const [name, view] of Object.entries(views)) {
      const caption = `<b>${when === 'before' ? 'Before' : 'After'} (QC scene version ${c.version}, revision ${c.revision}), ${name === 'side' ? 'side elevation from the SAGT side, landside left' : 'plan from above, seaside right'}</b><br>`
        + `Rear catenary trolley set (blue): X ${t} m from the waterside rail. Seaside face of the waterside upper portal beam X ${c.upperBeamSeasideFace.toFixed(2)} m; portal-top platform edge X ${c.portalTopPlatformSeasideEdge.toFixed(2)} m; walkway crossing stair foot X 2.27 m.`;
      await browser.eval(`window.render('/${when}/scene.glb', ${JSON.stringify(view)}, ${JSON.stringify(caption)})`);
      await browser.wait(300);
      await browser.screenshot(path.join(out, `catenary-${name}-${when}-1440.png`));
    }
  }
  const errors = browser.errors(); if (errors.length) throw new Error('page errors: ' + errors.join(' | '));
  console.log(JSON.stringify(report));
} finally { await browser.close(); server.close(); }
