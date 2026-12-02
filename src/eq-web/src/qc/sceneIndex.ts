// Pure identity mapping between the scene (node keys) and one equipment item's persisted records (DATA_CONTRACT s10.5, s10.7,
// s10.8). Every maintenance identity comes from the active equipment binding (node key -> equipment-specific position or sub
// instance ID). Nothing here derives an identity from a mesh name, label, array order or instance index, so two QCs sharing the
// same geometry resolve the same node key to their own, different position IDs (HIS01).
import type { Hierarchy, Selection, TreeMain, TreePosition, TreeSub } from '../fleet/types';

export interface ManifestBounds { min: [number, number, number]; max: [number, number, number] }
export interface ManifestNode {
  key: string; kind: 'position' | 'hotspot' | 'container' | 'decorative'; label: string; parentKey: string | null;
  classification: { main: string; sub: string } | null; gltfNodeNames?: string[]; instancing: { gltfNodeName: string } | null;
  pickable: boolean; pickPriority?: number; modes: string[]; enclosure?: boolean; positionKind?: string | null;
  provenance?: { kind: string; sources?: Array<{ drawing?: string; pdfPage?: number; note?: string }> };
  qualifier?: string | null; bounds?: ManifestBounds | null;
}
export interface Manifest {
  schemaVersion: number; modelCode: string; equipmentModelCode: string; version: number; revision?: number; units: string; status?: string;
  asset: { file: string; sha256: string; bytes: number; triangles?: number; drawCallsEstimate?: number };
  bounds: ManifestBounds; nodes: ManifestNode[]; instanceMaps?: Array<{ gltfNodeName: string; instanceKeys: string[] }>;
}
export interface SceneEntry { nodeKey: string; partPositionId: string | null; subInstanceId: string | null; source: string }
export interface SceneUnavailable { equipmentId: string; available: false; reason: string; message: string }
export interface SceneBinding {
  equipmentId: string; available: true; bindingId: string; bindingActivatedUtc: string | null; sceneModelVersionId: string; modelCode: string; version: number;
  revision: number | null; versionStatus: string; assetUrl: string; manifestUrl: string; assetSha256: string; assetBytes: number; manifestSha256: string;
  entries: SceneEntry[]; noVisualPositionIds: string[];
  issues: { assetsPromoted: boolean; unboundActivePositionIds: string[]; inactiveBoundPositionIds: string[]; newerVersion: { id: string; version: number } | null };
}
export type SceneInfo = SceneBinding | SceneUnavailable;

export interface PositionRef { position: TreePosition; main: TreeMain; sub: TreeSub }
export interface SceneIndex {
  equipmentId: string;
  /** Equipment model code of the bound manifest (selects the display-only label anchors below). */
  equipmentModelCode: string;
  nodes: Map<string, ManifestNode>;
  /** node key -> this equipment's position (bound entries only). */
  nodeToPosition: Map<string, PositionRef>;
  /** hotspot node key -> this equipment's sub instance. */
  nodeToSub: Map<string, { main: TreeMain; sub: TreeSub }>;
  positionToNode: Map<string, string>;
  subHotspots: Map<string, string[]>;
  positions: Map<string, PositionRef>;
  mains: Map<string, TreeMain>;
  subs: Map<string, { main: TreeMain; sub: TreeSub }>;
  issues: BindingIssues;
}
export interface BindingIssues {
  /** Binding entries whose node key is not in the loaded manifest (version mismatch or edited asset). Never re-guessed. */
  missingNodes: string[];
  /** Binding entries naming a position/sub that is not in this equipment's active tree. */
  foreignTargets: string[];
  /** Active tree positions without a visual binding (explicit noVisual or added after activation): reachable through the tree only. */
  noVisual: string[];
  unbound: string[];
  /** Manifest nodes absent from the GLB (filled by the viewer after loading). */
  missingGeometry: string[];
}

export class SceneVersionMismatch extends Error {
  constructor(message: string) { super(message); this.name = 'SceneVersionMismatch'; }
}

/** The manifest must be exactly the version the binding names; otherwise nothing from it is used (VIS05). */
export function checkManifest(binding: SceneBinding, manifest: Manifest, manifestSha: string | null): void {
  if (manifest?.schemaVersion !== 1 || manifest.units !== 'm' || !Array.isArray(manifest.nodes) || !manifest.asset
    || !manifest.nodes.every(n => typeof n?.key === 'string' && typeof n.label === 'string' && Array.isArray(n.modes))) {
    throw new SceneVersionMismatch('The model manifest has an unsupported schema.');
  }
  if (manifest.modelCode !== binding.modelCode || manifest.version !== binding.version)
    throw new SceneVersionMismatch(`The model file is ${manifest.modelCode} v${manifest.version}, but this equipment is bound to ${binding.modelCode} v${binding.version}.`);
  if (manifestSha && manifestSha !== binding.manifestSha256) throw new SceneVersionMismatch('The model manifest checksum differs from the registered version.');
  if (manifest.asset.sha256 !== binding.assetSha256) throw new SceneVersionMismatch('The manifest names another model asset than the registered version.');
}

export function buildIndex(binding: SceneBinding, manifest: Manifest, hierarchy: Hierarchy): SceneIndex {
  const nodes = new Map(manifest.nodes.map((n) => [n.key, n]));
  const positions = new Map<string, PositionRef>(); const mains = new Map<string, TreeMain>(); const subs = new Map<string, { main: TreeMain; sub: TreeSub }>();
  for (const main of hierarchy.mains) { mains.set(main.instanceId, main); for (const sub of main.subs) { subs.set(sub.instanceId, { main, sub }); for (const position of sub.positions) positions.set(position.id, { position, main, sub }); } }
  const nodeToPosition = new Map<string, PositionRef>(); const nodeToSub = new Map<string, { main: TreeMain; sub: TreeSub }>();
  const positionToNode = new Map<string, string>(); const subHotspots = new Map<string, string[]>();
  const issues: BindingIssues = { missingNodes: [], foreignTargets: [], noVisual: [...binding.noVisualPositionIds], unbound: [...binding.issues.unboundActivePositionIds], missingGeometry: [] };
  for (const e of binding.entries) {
    const node = nodes.get(e.nodeKey);
    if (!node) { issues.missingNodes.push(e.nodeKey); continue; }
    if (e.partPositionId) {
      const ref = positions.get(e.partPositionId);
      if (!ref || node.kind !== 'position') { issues.foreignTargets.push(e.nodeKey); continue; }
      nodeToPosition.set(e.nodeKey, ref); positionToNode.set(e.partPositionId, e.nodeKey);
    } else if (e.subInstanceId) {
      const ref = subs.get(e.subInstanceId);
      if (!ref || node.kind !== 'hotspot') { issues.foreignTargets.push(e.nodeKey); continue; }
      nodeToSub.set(e.nodeKey, ref); subHotspots.set(e.subInstanceId, [...(subHotspots.get(e.subInstanceId) ?? []), e.nodeKey]);
    }
  }
  return { equipmentId: binding.equipmentId, equipmentModelCode: manifest.equipmentModelCode, nodes, nodeToPosition, nodeToSub, positionToNode, subHotspots, positions, mains, subs, issues };
}

/**
 * Display-only anchors of area labels whose members are spread out (U2-C09, D-408). A multi-member label otherwise sits on its most
 * central member; a member that spans the whole area (ropes, pipework) then puts it on empty space. J526A: the M House label sits on the
 * machinery-house enclosure (U1-C90 / D-244). RTG: the 04 Gantry label sits on the front stair-side bogie, the one facing the home view,
 * instead of mid-span above the yard. Anchors are existing manifest container keys: placement only, never a selection, fit or identity.
 */
const AREA_LABEL_ANCHORS: Record<string, Record<string, string>> = {
  // U2-C45 (D-463): matched by workbook ID (before the Excel import) or by mechanism name (imported register groups have new
  // IDs), so M House keeps its U1-C90 placement after the import. Boom & Apex sits on the A-frame top instead of the middle of
  // its spread parts (it landed on the landside back reach). Trolley and Gantry keep their member placement (D-408).
  'CICT-J526A-STS': {
    'group:m-mhouse': 'container.machinery-house', 'group:M House (Machinery House)': 'container.machinery-house',
    'group:m-boom-apex': 'container.a-frame', 'group:Boom & Apex': 'container.a-frame',
  },
  'CICT-ZP12-1874-RTG-PROVISIONAL': { 'main:04': 'container.bogie.right.front' },
};
export function areaLabelAnchor(index: SceneIndex, label: `group:${string}` | `main:${string}`): string | undefined {
  const key = AREA_LABEL_ANCHORS[index.equipmentModelCode]?.[label];
  return key && index.nodes.get(key)?.kind === 'container' ? key : undefined;
}

/** Node keys representing a sub instance: its bound positions plus its bound hotspots (s10.8). */
export function subKeys(index: SceneIndex, subId: string): string[] {
  const ref = index.subs.get(subId); if (!ref) return [];
  const keys = ref.sub.positions.map((p) => index.positionToNode.get(p.id)).filter((k): k is string => !!k);
  return [...keys, ...(index.subHotspots.get(subId) ?? [])];
}
export function mainKeys(index: SceneIndex, mainId: string): string[] {
  const main = index.mains.get(mainId); if (!main) return [];
  return main.subs.flatMap((s) => subKeys(index, s.instanceId));
}
/** Highlight/focus keys of a selection: part = its node; sub = union of its positions and hotspots; main = union over its subs. */
export function keysForSelection(index: SceneIndex, selection: Selection): string[] {
  if (!selection.targetId) return [];
  if (selection.scope === 'part') { const k = index.positionToNode.get(selection.targetId); return k ? [k] : []; }
  if (selection.scope === 'sub') return subKeys(index, selection.targetId);
  if (selection.scope === 'main') return mainKeys(index, selection.targetId);
  return [];
}

export type PickOutcome =
  | { kind: 'select'; scope: 'part' | 'sub'; targetId: string }
  | { kind: 'container'; key: string }
  | { kind: 'none'; message: string };

/** Picking policy (s10.7) on top of the active binding. A container never becomes a maintenance target. */
export function resolvePick(index: SceneIndex, key: string): PickOutcome {
  const node = index.nodes.get(key);
  if (!node) return { kind: 'none', message: 'This shape is not part of the bound model version. Use the mechanism tree.' };
  if (node.kind === 'container') return { kind: 'container', key };
  if (node.kind === 'position') {
    const ref = index.nodeToPosition.get(key);
    return ref ? { kind: 'select', scope: 'part', targetId: ref.position.id } : { kind: 'none', message: 'This shape has no active position binding for this equipment. Use the mechanism tree.' };
  }
  if (node.kind === 'hotspot') {
    const ref = index.nodeToSub.get(key);
    return ref ? { kind: 'select', scope: 'sub', targetId: ref.sub.instanceId } : { kind: 'none', message: 'This location marker has no binding for this equipment. Use the mechanism tree.' };
  }
  return { kind: 'none', message: 'Not a maintenance position (context geometry).' };
}

export function isDescendant(index: SceneIndex, key: string, containerKey: string): boolean {
  let n = index.nodes.get(key);
  while (n?.parentKey) { if (n.parentKey === containerKey) return true; n = index.nodes.get(n.parentKey); }
  return false;
}

/** Positions spatially inside a container, grouped by their own main mechanism (the container owns none of them, s10.10). */
export function containerContents(index: SceneIndex, containerKey: string): Array<{ main: TreeMain; positions: TreePosition[] }> {
  const groups = new Map<string, { main: TreeMain; positions: TreePosition[] }>();
  for (const [key, ref] of index.nodeToPosition) {
    if (!isDescendant(index, key, containerKey)) continue;
    const g = groups.get(ref.main.instanceId) ?? { main: ref.main, positions: [] };
    g.positions.push(ref.position); groups.set(ref.main.instanceId, g);
  }
  return [...groups.values()].sort((a, b) => a.main.code.localeCompare(b.main.code));
}

/** Open special-job markers per node, from the current open-job counts of the tree (current state, not history). */
export function workMarkers(index: SceneIndex): Map<string, number> {
  const work = new Map<string, number>();
  for (const [key, ref] of index.nodeToPosition) if (ref.position.openJobCount) work.set(key, ref.position.openJobCount);
  return work;
}

export function representation(node: ManifestNode | undefined): { text: string; badge: string | null } {
  if (!node) return { text: 'No visual representation in the bound model; records remain available through the tree.', badge: null };
  const kind = node.kind === 'hotspot' ? 'approximate-location' : node.provenance?.kind ?? 'unknown';
  const sources = (node.provenance?.sources ?? []).map((s) => [s.drawing, s.pdfPage ? `p.${s.pdfPage}` : null].filter(Boolean).join(' ')).filter(Boolean);
  const base = kind === 'measured' ? 'Measured from the drawing' : kind === 'drawing-derived' ? 'Drawing-derived geometry' : kind === 'estimated' ? 'Estimated geometry (simplified representation)'
    : kind === 'approximate-location' ? 'Approximate location (simplified representation)' : 'Simplified representation';
  return { text: [base, node.qualifier && !base.toLowerCase().includes(node.qualifier.toLowerCase()) ? node.qualifier : null, sources.length ? 'Source ' + [...new Set(sources)].slice(0, 3).join('; ') : null].filter(Boolean).join(' · '),
    badge: kind === 'approximate-location' ? 'Approx.' : kind === 'estimated' ? 'Est.' : null };
}

export type LabelMode = 'key' | 'selection' | 'selected';
export interface Candidate { id: string; text: string; keys: string[]; anchorKey?: string; next: Record<string, string>; tier: number; allowHidden: boolean; priority: number; selected: boolean; work: number; badge?: string | null }
const OVERVIEW_MAINS = ['01', '02', '03', '04', '06', '14'];

/**
 * Label candidates (port of the reviewed prototype's U1-C66 label modes on the real tree). Key parts: overview labels (key assemblies
 * in Overall, every mechanism in Technical, the parts of an isolated area) plus the selected item. Selection: the selected item
 * with its related labels. Selected only: just the selected item. Labels are a pointer convenience; the tree is the accessible route.
 */
export function labelCandidates(index: SceneIndex, selection: Selection, opts: { mode: 'overall' | 'technical'; labelMode: LabelMode; area: string | null; work: Map<string, number>; showWork: boolean }): Candidate[] {
  const { work } = opts;
  const partLabel = (ref: PositionRef, selected: boolean): Candidate | null => {
    const key = index.positionToNode.get(ref.position.id); if (!key) return null;
    return { id: key, text: ref.position.displayName, keys: [key], next: { part: ref.position.id }, tier: 3, allowHidden: true, priority: selected ? 100 : 50, selected, work: work.get(key) ?? 0, badge: representation(index.nodes.get(key)).badge };
  };
  const hotspotLabel = (key: string, sub: TreeSub): Candidate => ({ id: key, text: `${sub.code} ${sub.name}`, keys: [key], next: { sub: sub.instanceId }, tier: 3, allowHidden: true, priority: 45, selected: false, work: 0, badge: 'Approx.' });
  const subLabel = (sub: TreeSub, selected: boolean): Candidate => ({ id: sub.instanceId, text: `${sub.code} ${sub.name}`, keys: subKeys(index, sub.instanceId), next: { sub: sub.instanceId }, tier: 2, allowHidden: true, priority: selected ? 100 : 50, selected, work: opts.showWork ? sub.openJobCount : 0 });
  const mainLabel = (main: TreeMain, selected: boolean): Candidate => ({ id: main.instanceId, text: `${main.code} ${main.name}`, keys: mainKeys(index, main.instanceId), anchorKey: areaLabelAnchor(index, `main:${main.code}`), next: { main: main.instanceId }, tier: 1, allowHidden: true, priority: selected ? 100 : 50, selected, work: opts.showWork ? main.openJobCount : 0 });
  const nonEmpty = (c: Candidate | null): c is Candidate => !!c && c.keys.length > 0;

  const partRef = selection.scope === 'part' && selection.targetId ? index.positions.get(selection.targetId) : undefined;
  const subRef = selection.scope === 'sub' && selection.targetId ? index.subs.get(selection.targetId) : partRef ? { main: partRef.main, sub: partRef.sub } : undefined;
  const mainRef = selection.scope === 'main' && selection.targetId ? index.mains.get(selection.targetId) : subRef?.main;

  const related = (): Candidate[] => {
    if (opts.area) {
      const ck = 'container.' + opts.area;
      return [...index.nodeToPosition.entries()].filter(([k]) => isDescendant(index, k, ck)).map(([, ref]) => partLabel(ref, ref.position.id === partRef?.position.id)).filter(nonEmpty);
    }
    if (subRef) {
      const ls = [...subRef.sub.positions.map((p) => partLabel({ position: p, main: subRef.main, sub: subRef.sub }, p.id === partRef?.position.id)).filter(nonEmpty),
        ...(index.subHotspots.get(subRef.sub.instanceId) ?? []).map((k) => hotspotLabel(k, subRef.sub))];
      if (ls.length) return ls;
    }
    if (mainRef) { const ls = mainRef.subs.map((s) => subLabel(s, s.instanceId === subRef?.sub.instanceId)).filter(nonEmpty); if (ls.length) return ls; }
    return overview();
  };
  const overview = (): Candidate[] => {
    if (opts.area) return related();
    return [...index.mains.values()].filter((m) => opts.mode !== 'overall' || OVERVIEW_MAINS.includes(m.code)).map((m) => mainLabel(m, m.instanceId === mainRef?.instanceId)).filter(nonEmpty);
  };
  if (opts.labelMode === 'selection') return related();
  const own = partRef ? partLabel(partRef, true) : subRef ? subLabel(subRef.sub, true) : mainRef ? mainLabel(mainRef, true) : null;
  if (opts.labelMode === 'selected') return nonEmpty(own) ? [own] : [];
  const rest = overview().filter((c) => !own || c.id !== own.id);
  return nonEmpty(own) ? [own, ...rest] : rest;
}
