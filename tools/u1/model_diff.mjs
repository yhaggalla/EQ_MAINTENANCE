// U1 repair: report the node changes between the committed P03 manifest (git HEAD) and the regenerated draft v1 rev 2.
// Orphaned keys (removed) would need Admin repair before any binding could be activated; none is expected.
// Usage: node tools/u1/model_diff.mjs [--base HEAD] [--base-file FILE] [--manifest FILE] [--out FILE] -> docs/evidence/U1/repair/model-revision-diff.json by default
// (U1 round 2 added --out; the round-2 report compares the committed revision 2 with revision 3)
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.argv.includes('--base') ? process.argv[process.argv.indexOf('--base') + 1] : 'HEAD';
// U2-C61: --base-file compares another committed manifest (for example scene/2) with the revised one.
const file = process.argv.includes('--base-file') ? process.argv[process.argv.indexOf('--base-file') + 1] : 'artifacts/models/cict-j526a-sts-scene/1/manifest.json';
const oldM = JSON.parse(execFileSync('git', ['show', `${base}:${file}`], { encoding: 'utf8', maxBuffer: 64 << 20 }));
const revisedFile = process.argv.includes('--manifest') ? process.argv[process.argv.indexOf('--manifest') + 1] : file;
const newM = JSON.parse(fs.readFileSync(revisedFile, 'utf8'));
const oldDecals = new Map((oldM.decals ?? []).map(decal => [decal.gltfNodeName, decal]));
const newDecals = new Map((newM.decals ?? []).map(decal => [decal.gltfNodeName, decal]));
const decals = {
  added: [...newDecals.keys()].filter(key => !oldDecals.has(key)),
  removed: [...oldDecals.keys()].filter(key => !newDecals.has(key)),
  changed: [...oldDecals.keys()].filter(key => newDecals.has(key) && JSON.stringify(oldDecals.get(key)) !== JSON.stringify(newDecals.get(key))),
};
const om = new Map(oldM.nodes.map((n) => [n.key, n])); const nm = new Map(newM.nodes.map((n) => [n.key, n]));
const added = [...nm.keys()].filter((k) => !om.has(k)).map((k) => ({ key: k, kind: nm.get(k).kind, sub: nm.get(k).classification?.sub || null, label: nm.get(k).label }));
const removed = [...om.keys()].filter((k) => !nm.has(k));
const changed = [];
for (const [k, o] of om) {
  const n = nm.get(k); if (!n) continue;
  const d = {};
  for (const f of ['kind', 'parentKey', 'positionKind', 'uom']) if (JSON.stringify(o[f]) !== JSON.stringify(n[f])) d[f] = [o[f], n[f]];
  if (JSON.stringify(o.classification) !== JSON.stringify(n.classification)) d.classification = [o.classification, n.classification];
  if (JSON.stringify(o.instancing) !== JSON.stringify(n.instancing)) d.instancing = [o.instancing, n.instancing];
  if (JSON.stringify(o.bounds) !== JSON.stringify(n.bounds)) d.boundsChanged = true;
  if (o.label !== n.label) d.label = [o.label, n.label];
  if (JSON.stringify(o.hotspot) !== JSON.stringify(n.hotspot)) d.hotspot = [o.hotspot?.point, n.hotspot?.point, o.hotspot?.representation || 'marker', n.hotspot?.representation || 'marker'];
  if (JSON.stringify(o.modes) !== JSON.stringify(n.modes)) d.modes = [o.modes, n.modes];
  if (Object.keys(d).length) changed.push({ key: k, ...d });
}
const rep = {
  base, baseAsset: { sha256: oldM.asset.sha256, bytes: oldM.asset.bytes, nodes: oldM.nodes.length }, revised: { revision: newM.revision, sha256: newM.asset.sha256, bytes: newM.asset.bytes, nodes: newM.nodes.length },
  summary: { added: added.length, removed: removed.length, changed: changed.length, identityChanges: changed.filter((c) => c.kind || c.classification || c.instancing || c.positionKind).length },
  note: 'Keys, kinds, classification and instancing of existing nodes are unchanged unless listed; bounds changes are geometry corrections.',
  added, removed, changed, decals,
};
fs.writeFileSync(process.argv.includes('--out') ? process.argv[process.argv.indexOf('--out') + 1] : 'docs/evidence/U1/repair/model-revision-diff.json', JSON.stringify(rep, null, 2) + '\n');
console.log(JSON.stringify(rep.summary), 'decals:', JSON.stringify(decals), 'removed:', removed, 'parent/hotspot changes:', changed.filter((c) => c.parentKey || c.hotspot).map((c) => c.key));
