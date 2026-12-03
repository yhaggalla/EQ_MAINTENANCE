// Repair-U2aa (U2-C61): list the geometry (per node / instance key) with vertices inside a box, to read clearances.
// Usage: node tools/repair-u2aa/geometry-near.mjs <model-dir> x0 x1 y0 y1 z0 z1
import fs from 'node:fs';
const [dir, ...r] = process.argv.slice(2); const [X0, X1, Y0, Y1, Z0, Z1] = r.map(Number);
const buf = fs.readFileSync(dir + '/scene.glb'); const jl = buf.readUInt32LE(12); const J = JSON.parse(buf.subarray(20, 20 + jl)); const bin = buf.subarray(28 + jl);
const manifest = JSON.parse(fs.readFileSync(dir + '/manifest.json'));
function acc(id) { const a = J.accessors[id], v = J.bufferViews[a.bufferView]; const o = (v.byteOffset || 0) + (a.byteOffset || 0); const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type];
  const cs = a.componentType === 5126 || a.componentType === 5125 ? 4 : a.componentType === 5123 ? 2 : 1; const st = v.byteStride || n * cs; const out = new Array(a.count * n);
  for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) { const p = o + i * st + k * cs; out[i * n + k] = a.componentType === 5126 ? bin.readFloatLE(p) : a.componentType === 5125 ? bin.readUInt32LE(p) : a.componentType === 5123 ? bin.readUInt16LE(p) : bin.readUInt8(p); } return out; }
const quatRot = (q, v) => { const [x, y, z, w] = q; const [vx, vy, vz] = v; const ix = w * vx + y * vz - z * vy, iy = w * vy + z * vx - x * vz, iz = w * vz + x * vy - y * vx, iw = -x * vx - y * vy - z * vz;
  return [ix * w + iw * -x + iy * -z - iz * -y, iy * w + iw * -y + iz * -x - ix * -z, iz * w + iw * -z + ix * -y - iy * -x]; };
const instKeys = new Map(manifest.instanceMaps.map((m) => [m.gltfNodeName, m.instanceKeys]));
const hidden = new Set(manifest.nodes.filter((n) => n.modes && n.modes.length === 0).map((n) => n.key));
const res = new Map();
const add = (key, p) => { if (p[0] < X0 || p[0] > X1 || p[1] < Y0 || p[1] > Y1 || p[2] < Z0 || p[2] > Z1) return; let b = res.get(key); if (!b) { b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity, 0]; res.set(key, b); } for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p[k]); b[k + 3] = Math.max(b[k + 3], p[k]); } b[6]++; };
for (const n of J.nodes) { if (n.mesh === undefined) continue;
  const pos = []; for (const q of J.meshes[n.mesh].primitives) for (const v of acc(q.attributes.POSITION)) pos.push(v);
  const inst = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
  if (inst) { const T = acc(inst.TRANSLATION), R = inst.ROTATION !== undefined ? acc(inst.ROTATION) : null, S = inst.SCALE !== undefined ? acc(inst.SCALE) : null; const keys = instKeys.get(n.name) || [];
    for (let i = 0; i < T.length / 3; i++) { const key = keys[i] || n.name + '#' + i; if (hidden.has(key)) continue; for (let v = 0; v < pos.length; v += 3) { let p = [pos[v], pos[v + 1], pos[v + 2]]; if (S) p = [p[0] * S[i * 3], p[1] * S[i * 3 + 1], p[2] * S[i * 3 + 2]]; if (R) p = quatRot(R.slice(i * 4, i * 4 + 4), p); add(key + ' [' + n.name + ']', [p[0] + T[i * 3], p[1] + T[i * 3 + 1], p[2] + T[i * 3 + 2]]); } } }
  else { if (hidden.has(n.name)) continue; for (let v = 0; v < pos.length; v += 3) add(n.name, [pos[v], pos[v + 1], pos[v + 2]]); } }
for (const [k, b] of [...res].sort((a, b) => a[1][0] - b[1][0])) console.log(k.padEnd(70), 'x', b[0].toFixed(3), b[3].toFixed(3), ' y', b[1].toFixed(3), b[4].toFixed(3), ' z', b[2].toFixed(3), b[5].toFixed(3), ' n', b[6]);
