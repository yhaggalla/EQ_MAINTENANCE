// Repair-U2aa (U2-C61): per glTF node and per instance key geometry hash comparison between two scene folders.
// Usage: node tools/repair-u2aa/mesh-diff.mjs <old-dir> <new-dir>
import fs from 'node:fs'; import crypto from 'node:crypto';
function load(dir) {
  const buf = fs.readFileSync(dir + '/scene.glb'); const jl = buf.readUInt32LE(12); const J = JSON.parse(buf.subarray(20, 20 + jl)); const bin = buf.subarray(28 + jl);
  const m = JSON.parse(fs.readFileSync(dir + '/manifest.json')); const instKeys = new Map(m.instanceMaps.map((x) => [x.gltfNodeName, x.instanceKeys]));
  const view = (id) => { const a = J.accessors[id], v = J.bufferViews[a.bufferView]; const o = (v.byteOffset || 0) + (a.byteOffset || 0); return bin.subarray(o, o + v.byteLength - (a.byteOffset || 0)); };
  const out = new Map();
  for (const n of J.nodes) { const h = crypto.createHash('sha256'); h.update(JSON.stringify([n.translation, n.rotation, n.scale, n.matrix, n.extras]));
    if (n.mesh !== undefined) for (const q of J.meshes[n.mesh].primitives) { h.update(view(q.attributes.POSITION)); if (q.indices !== undefined) h.update(view(q.indices)); h.update(String(q.material)); }
    const inst = n.extensions?.EXT_mesh_gpu_instancing?.attributes;
    if (inst) { const keys = instKeys.get(n.name) || []; const T = view(inst.TRANSLATION); const R = inst.ROTATION !== undefined ? view(inst.ROTATION) : null; const S = inst.SCALE !== undefined ? view(inst.SCALE) : null;
      keys.forEach((k, i) => { const hh = crypto.createHash('sha256'); hh.update(T.subarray(i * 12, i * 12 + 12)); if (R) hh.update(R.subarray(i * 16, i * 16 + 16)); if (S) hh.update(S.subarray(i * 12, i * 12 + 12)); out.set('instance ' + k, hh.digest('hex')); }); }
    out.set(n.name || '(unnamed)', h.digest('hex')); }
  return out;
}
const a = load(process.argv[2]), b = load(process.argv[3]);
const changed = [...a.keys()].filter((k) => b.has(k) && a.get(k) !== b.get(k)); const added = [...b.keys()].filter((k) => !a.has(k)); const removed = [...a.keys()].filter((k) => !b.has(k));
console.log(JSON.stringify({ nodesA: a.size, nodesB: b.size, changed, added, removed }, null, 1));
