// Repair-U2ae step 2 (U2-C65, D-539): per-cell travel sweep. For each (y,z) cell of the moving subject's profile, the subject's x extent at its pose
// is swept over the travel [dMin, dMax] (offsets from the pose); a static piece clashes when its x range meets the swept range of a
// cell it occupies. Running surfaces (trolley.rail.*, gantry.rail*) count only above the rail top (end stops), ropes are skipped.
// node tools/repair-u2ae/sweep-travel.mjs <model-dir> <set: main|main-upper|cat-rear|cat-front> <dMin> <dMax> [shiftUpper] [out.json]
import fs from 'node:fs';
const [dir, set, da, db, sh, out] = process.argv.slice(2); const D0 = +da, D1 = +db, SH = set === 'main-upper' ? +sh : 0;
const buf = fs.readFileSync(dir + '/scene.glb'); const jl = buf.readUInt32LE(12); const J = JSON.parse(buf.subarray(20, 20 + jl)); const bin = buf.subarray(28 + jl);
const M = JSON.parse(fs.readFileSync(dir + '/manifest.json')); const RAIL = M.landmarks.trolleyRail;
function acc(id) { const a = J.accessors[id], v = J.bufferViews[a.bufferView]; const o = (v.byteOffset || 0) + (a.byteOffset || 0); const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const cs = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1; const st = v.byteStride || n * cs; const r = new Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) { const p = o + i * st + k * cs; r[i * n + k] = a.componentType === 5126 ? bin.readFloatLE(p) : a.componentType === 5125 ? bin.readUInt32LE(p) : a.componentType === 5123 ? bin.readUInt16LE(p) : bin.readUInt8(p); } return r; }
const quatRot = (q, v) => { const [x, y, z, w] = q; const [vx, vy, vz] = v; const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
const byKey = new Map(M.nodes.map((n) => [n.key, n]));
const gl2key = new Map(); for (const n of M.nodes) for (const g of n.gltfNodeNames || []) gl2key.set(g, n.key);
const anc = (k) => { const c = []; let n = byKey.get(k); while (n && n.parentKey) { c.push(n.parentKey); n = byKey.get(n.parentKey); } return c; };
const instKeys = new Map(M.instanceMaps.map((m) => [m.gltfNodeName, m.instanceKeys]));
const hidden = new Set(M.nodes.filter((n) => n.modes && n.modes.length === 0).map((n) => n.key));
const ROPES = /^(hoist\.rope\.set\.main|trolley\.rope\.set\.main|trolley\.catenary-rope\.set\.main|boom\.rope\.set\.main)$/;
const RIDE = /^(trolley\.rail\.|gantry\.rail)/;
const isMain = (key, bx) => { const a = anc(key); return (a.includes('container.trolley') || a.includes('container.headblock-spreader')) && bx[0] > 60 && bx[3] < 74; }; // the keyed trolley sheaves ride on the trolley since U1-C81
const isRear = (key) => /^(trolley\.catenary\.landside|trolley\.catenary-rear\.|reeving\.catenary-sheave\.[78]|list\.boom-apex-catenary-system\.catenary-sheave\.catenary-roller-rope-support-system$)/.test(key); // Repair-U2ae: the rear trolley's rollers are list part row 340
const isFront = (key) => /^(trolley\.catenary\.waterside|trolley\.catenary-front\.|reeving\.catenary-sheave\.[56])/.test(key);
const inSet = (key, bx) => set.startsWith('main') ? isMain(key, bx) : set === 'cat-rear' ? isRear(key) : isFront(key);
const moving = (key, bx) => isMain(key, bx) || isRear(key) || isFront(key) || /^(trolley\.catenary-(rear|front)\.)/.test(key);
const items = new Map();
function push(key, a, b, c) { let it = items.get(key); if (!it) items.set(key, it = { t: [], bx: [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity] }); it.t.push([a, b, c]);
  for (const p of [a, b, c]) for (let k = 0; k < 3; k++) { it.bx[k] = Math.min(it.bx[k], p[k]); it.bx[k + 3] = Math.max(it.bx[k + 3], p[k]); } }
for (const n of J.nodes) { if (n.mesh === undefined) continue; const pos = [], idx = [];
  for (const q of J.meshes[n.mesh].primitives) { const p = acc(q.attributes.POSITION); const base = pos.length / 3; const ii = q.indices !== undefined ? acc(q.indices) : [...Array(p.length / 3).keys()]; for (const v of p) pos.push(v); for (const i of ii) idx.push(i + base); }
  const inst = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
  const emit = (key, xf) => { if (hidden.has(key)) return; for (let t = 0; t < idx.length; t += 3) { const P = [idx[t], idx[t + 1], idx[t + 2]].map((i) => xf([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]])); push(key, P[0], P[1], P[2]); } };
  if (inst) { const T = acc(inst.TRANSLATION), R = inst.ROTATION !== undefined ? acc(inst.ROTATION) : null, S = inst.SCALE !== undefined ? acc(inst.SCALE) : null; const keys = instKeys.get(n.name) || [];
    for (let i = 0; i < T.length / 3; i++) emit(keys[i] || n.name + '#' + i, (p) => { if (S) p = [p[0] * S[i * 3], p[1] * S[i * 3 + 1], p[2] * S[i * 3 + 2]]; if (R) p = quatRot(R.slice(i * 4, i * 4 + 4), p); return [p[0] + T[i * 3], p[1] + T[i * 3 + 1], p[2] + T[i * 3 + 2]]; }); }
  else emit(gl2key.get(n.name) || n.name, (p) => p); }
const C = 0.05, MAXE = 0.2, E = 0.012, TX = 0.01; // cell, max subdivided edge, cell inset, x tolerance
function sub(a, b, c, cb, d = 0) { const L = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); const ab = L(a, b), bc = L(b, c), ca = L(c, a), m = Math.max(ab, bc, ca);
  if (m > MAXE && d < 16) { const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2]; if (m === ab) { const x = mid(a, b); sub(a, x, c, cb, d + 1); sub(x, b, c, cb, d + 1); } else if (m === bc) { const x = mid(b, c); sub(a, b, x, cb, d + 1); sub(a, x, c, cb, d + 1); } else { const x = mid(c, a); sub(a, b, x, cb, d + 1); sub(x, b, c, cb, d + 1); } return; }
  cb([Math.min(a[0], b[0], c[0]), Math.min(a[1], b[1], c[1]), Math.min(a[2], b[2], c[2]), Math.max(a[0], b[0], c[0]), Math.max(a[1], b[1], c[1]), Math.max(a[2], b[2], c[2])]); }
const prof = new Map(); let subjX = [Infinity, -Infinity], subjY = [Infinity, -Infinity], subjZ = [Infinity, -Infinity]; const subjKeys = [];
for (const [key, it] of items) { if (!inSet(key, it.bx)) continue; subjKeys.push(key);
  const shift = set === 'main-upper' && anc(key).includes('container.headblock-spreader') ? SH : 0;
  subjX = [Math.min(subjX[0], it.bx[0]), Math.max(subjX[1], it.bx[3])];
  for (const [a, b, c] of it.t) sub(a, b, c, (bx) => {
    subjY = [Math.min(subjY[0], bx[1] + shift), Math.max(subjY[1], bx[4] + shift)]; subjZ = [Math.min(subjZ[0], bx[2]), Math.max(subjZ[1], bx[5])];
    for (let y = Math.floor((bx[1] + shift + E) / C); y <= Math.floor((bx[4] + shift - E) / C); y++) for (let z = Math.floor((bx[2] + E) / C); z <= Math.floor((bx[5] - E) / C); z++) {
      const k = y + ',' + z; const s = prof.get(k); if (!s) prof.set(k, { x0: bx[0], x1: bx[3], keys: new Set([key]) }); else { s.x0 = Math.min(s.x0, bx[0]); s.x1 = Math.max(s.x1, bx[3]); s.keys.add(key); } } }); }
const X0 = subjX[0] + D0, X1 = subjX[1] + D1;
const res = new Map();
for (const [key, it] of items) { if (moving(key, it.bx) || ROPES.test(key)) continue; const b = it.bx; const ride = RIDE.test(key);
  if (b[3] < X0 - TX || b[0] > X1 + TX || b[4] < subjY[0] - 0.1 || b[1] > subjY[1] + 0.1 || b[5] < subjZ[0] - 0.1 || b[2] > subjZ[1] + 0.1) continue;
  for (const [a, bb, c] of it.t) sub(a, bb, c, (bx) => { if (bx[3] < X0 - TX || bx[0] > X1 + TX) return; const y0 = ride ? Math.max(bx[1], RAIL + 0.005) : bx[1]; if (y0 > bx[4]) return; let hit = null;
    for (let y = Math.floor((y0 + E) / C); y <= Math.floor((bx[4] - E) / C) && !hit; y++) for (let z = Math.floor((bx[2] + E) / C); z <= Math.floor((bx[5] - E) / C); z++) {
      const s = prof.get(y + ',' + z); if (s && bx[3] > s.x0 + D0 + TX && bx[0] < s.x1 + D1 - TX) { hit = s; break; } }
    if (!hit) return; let r = res.get(key); if (!r) res.set(key, r = { x: [Infinity, -Infinity], y: [Infinity, -Infinity], z: [Infinity, -Infinity], n: 0, hits: new Set() });
    r.x = [Math.min(r.x[0], bx[0]), Math.max(r.x[1], bx[3])]; r.y = [Math.min(r.y[0], y0), Math.max(r.y[1], bx[4])]; r.z = [Math.min(r.z[0], bx[2]), Math.max(r.z[1], bx[5])]; r.n++; for (const k of hit.keys) r.hits.add(k); }); }
const f = (a) => a.map((v) => +v.toFixed(3));
const rows = [...res].sort((a, b) => a[1].x[0] - b[1].x[0]).map(([k, r]) => ({ key: k, modes: byKey.get(k)?.modes ?? null, label: byKey.get(k)?.label ?? null, x: f(r.x), y: f(r.y), z: f(r.z), pieces: r.n, hitsSubject: [...r.hits].sort().slice(0, 12) }));
const summary = { model: dir, set, railTop: RAIL, travelOffsets: [D0, D1], upperShift: SH, subjectXAtPose: f(subjX), sweptX: f([X0, X1]), subjectY: f(subjY), subjectZ: f(subjZ), subjectKeys: subjKeys.length, profileCells: prof.size, clashes: rows.length };
console.log(JSON.stringify(summary));
for (const r of rows) console.log(r.key.padEnd(52), (r.modes || []).join('/').padEnd(18), 'x', r.x.join('..').padEnd(18), 'y', r.y.join('..').padEnd(16), 'z', r.z.join('..').padEnd(16), 'n', r.pieces, '|', r.hitsSubject.slice(0, 4).join(','));
if (out) fs.writeFileSync(out, JSON.stringify({ summary, subjectKeys: subjKeys.sort(), rows }, null, 1));
