// Repair-U2aa (U2-C61): box-level clash report for the rear catenary trolley set (or SUBJ regex) against all other geometry in an x window.
// Usage: node tools/repair-u2aa/catenary-clash.mjs <model-dir> <x0> <x1> [eps=-0.01]; boxes are shrunk by |eps| so only interpenetration counts.
import fs from 'node:fs';
const [dir, xa, xb, e] = process.argv.slice(2); const X0 = +xa, X1 = +xb, EPS = e === undefined ? -0.01 : +e, MAXE = 0.25;
const SUBJ = new RegExp(process.env.SUBJ || "^(trolley\.catenary\.landside|trolley\.catenary-rear\.|reeving\.catenary-sheave\.[78]|trolley\.catenary-rope\.set\.main)");
const buf = fs.readFileSync(dir + '/scene.glb'); const jl = buf.readUInt32LE(12); const J = JSON.parse(buf.subarray(20, 20 + jl)); const bin = buf.subarray(28 + jl);
const manifest = JSON.parse(fs.readFileSync(dir + '/manifest.json'));
function acc(id) { const a = J.accessors[id], v = J.bufferViews[a.bufferView]; const o = (v.byteOffset || 0) + (a.byteOffset || 0); const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const cs = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1; const st = v.byteStride || n * cs; const out = new Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) { const p = o + i * st + k * cs; out[i * n + k] = a.componentType === 5126 ? bin.readFloatLE(p) : a.componentType === 5125 ? bin.readUInt32LE(p) : a.componentType === 5123 ? bin.readUInt16LE(p) : bin.readUInt8(p); } return out; }
const quatRot = (q, v) => { const [x, y, z, w] = q; const [vx, vy, vz] = v; const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
const instKeys = new Map(manifest.instanceMaps.map((m) => [m.gltfNodeName, m.instanceKeys]));
const hidden = new Set(manifest.nodes.filter((n) => n.modes && n.modes.length === 0).map((n) => n.key));
const boxes = { s: [], o: [] };
const W = [X0, 51.5, -5, X1, 56, 5];
function addTri(key, a, b, c, d) { for (let k = 0; k < 3; k++) { if (Math.max(a[k], b[k], c[k]) < W[k] || Math.min(a[k], b[k], c[k]) > W[k + 3]) return; } const L = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); const ab = L(a, b), bc = L(b, c), ca = L(c, a), m = Math.max(ab, bc, ca);
  if (m > MAXE && d < 14) { const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]; if (m === ab) { const x = mid(a, b); addTri(key, a, x, c, d + 1); addTri(key, x, b, c, d + 1); } else if (m === bc) { const x = mid(b, c); addTri(key, a, b, x, d + 1); addTri(key, a, x, c, d + 1); } else { const x = mid(c, a); addTri(key, a, b, x, d + 1); addTri(key, x, b, c, d + 1); } return; }
  const bx = [Math.min(a[0], b[0], c[0]) - EPS, Math.min(a[1], b[1], c[1]) - EPS, Math.min(a[2], b[2], c[2]) - EPS, Math.max(a[0], b[0], c[0]) + EPS, Math.max(a[1], b[1], c[1]) + EPS, Math.max(a[2], b[2], c[2]) + EPS];
  if (bx[3] < X0 || bx[0] > X1) return; (SUBJ.test(key) ? boxes.s : boxes.o).push([key, bx]); }
function tris(key, pos, idx, xf) { for (let t = 0; t < idx.length; t += 3) { const P = [idx[t], idx[t + 1], idx[t + 2]].map((i) => xf([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]])); addTri(key, P[0], P[1], P[2], 0); } }
for (const n of J.nodes) { if (n.mesh === undefined) continue; let pos = [], idx = [];
  for (const q of J.meshes[n.mesh].primitives) { const p = acc(q.attributes.POSITION); const base = pos.length / 3; const ii = q.indices !== undefined ? acc(q.indices) : [...Array(p.length / 3).keys()]; pos.push(...p); for (const i of ii) idx.push(i + base); }
  const inst = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
  if (inst) { const T = acc(inst.TRANSLATION), R = inst.ROTATION !== undefined ? acc(inst.ROTATION) : null, S = inst.SCALE !== undefined ? acc(inst.SCALE) : null; const keys = instKeys.get(n.name) || [];
    for (let i = 0; i < T.length / 3; i++) { const key = keys[i] || n.name + '#' + i; if (hidden.has(key)) continue; tris(key, pos, idx, (p) => { if (S) p = [p[0] * S[i * 3], p[1] * S[i * 3 + 1], p[2] * S[i * 3 + 2]]; if (R) p = quatRot(R.slice(i * 4, i * 4 + 4), p); return [p[0] + T[i * 3], p[1] + T[i * 3 + 1], p[2] + T[i * 3 + 2]]; }); } }
  else { if (hidden.has(n.name)) continue; tris(n.name, pos, idx, (p) => p); } }
const hits = new Map(); const CELL = 0.5; const grid = new Map();
for (const ob of boxes.o) { const b = ob[1]; for (let x = Math.floor(b[0] / CELL); x <= Math.floor(b[3] / CELL); x++) for (let y = Math.floor(b[1] / CELL); y <= Math.floor(b[4] / CELL); y++) for (let z = Math.floor(b[2] / CELL); z <= Math.floor(b[5] / CELL); z++) { const k = x + ',' + y + ',' + z; let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(ob); } }
for (const [ks, a] of boxes.s) { const seen = new Set(); for (let x = Math.floor(a[0] / CELL); x <= Math.floor(a[3] / CELL); x++) for (let y = Math.floor(a[1] / CELL); y <= Math.floor(a[4] / CELL); y++) for (let z = Math.floor(a[2] / CELL); z <= Math.floor(a[5] / CELL); z++) for (const ob of grid.get(x + ',' + y + ',' + z) || []) { if (seen.has(ob)) continue; seen.add(ob); const [ko, b] = ob; if (a[0] <= b[3] && a[3] >= b[0] && a[1] <= b[4] && a[4] >= b[1] && a[2] <= b[5] && a[5] >= b[2]) { const k = ks + ' x ' + ko; const h = hits.get(k) || [Infinity, -Infinity, 0]; h[0] = Math.min(h[0], Math.max(a[0], b[0])); h[1] = Math.max(h[1], Math.min(a[3], b[3])); h[2]++; hits.set(k, h); } } }
for (const [k, h] of [...hits].sort()) console.log(k.padEnd(95), 'x', h[0].toFixed(2), '..', h[1].toFixed(2), ' n', h[2]);
console.log('subject boxes', boxes.s.length, 'other boxes', boxes.o.length);
