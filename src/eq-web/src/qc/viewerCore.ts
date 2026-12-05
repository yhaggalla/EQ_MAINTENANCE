// QcViewer: Three.js viewer core for the CICT-J526A-STS scene. Promoted in P10 from the reviewed P03 prototype
// (artifacts/prototypes/p03-qc-model/js/viewer.mjs) with the same picking, focus, label and mode behaviour.
// Contract: DATA_CONTRACT s10.6-s10.9. The core knows node keys only: it never holds an equipment, position or history identity.
// Identity resolution (node key -> equipment-specific position) is done by the caller through the active binding (sceneIndex.ts).
// Rendering is on demand: frames are requested by control changes, camera transitions, selection, label and mode changes.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Manifest, ManifestBounds, ManifestNode } from './sceneIndex';

const SEL_COLOR = new THREE.Color('#1677ff'); // selection overlay: never red, so it cannot read as paint or as Isolated
const MIN_EXTENT = 0.5; // DATA_CONTRACT s10.8: thin items (ropes) are padded before fitting

export const SPARE_TINTS = { overdue: '#F4A3A8', dueSoon: '#F6D27A' } as const;
export type SpareTintFlag = keyof typeof SPARE_TINTS;
type SpareTint = (typeof SPARE_TINTS)[SpareTintFlag];
/** Repair-U2p review: Material.clone() deep-copies userData through JSON, so a clone of a material that already holds its cached _hi/_ghost
 *  variant would carry a plain object there and break dispose(). Variants start with empty userData. */
export function cloneMaterial<T extends THREE.Material>(m: T): T { const c = m.clone() as T; c.userData = {}; return c; }

export function spareTintFor(flag: string | null | undefined, selected: boolean): SpareTint | undefined {
  return !selected && (flag === 'overdue' || flag === 'dueSoon') ? SPARE_TINTS[flag] : undefined;
}

export interface PickHit { key: string; nodeKind: string; viaInstance?: boolean }
export interface LabelCandidate {
  id: string; keys: string[]; anchorKey?: string; text: string; priority: number; tier?: number; selected?: boolean; allowHidden?: boolean;
  badge?: string | null; work?: number; hint?: string; next: Record<string, string>;
  /** U2-C32: overdue / due-soon spare tag (coral or amber border matching the model tint). */
  flag?: SpareTintFlag;
  /** D-551: chip text of an area's Due soon summary ("14 Due soon"); the flag word otherwise. */
  flagText?: string;
}
export interface FrameInfo { calls: number; triangles: number; geometries: number; textures: number; programs: number | null }
export interface ViewerOptions {
  reducedMotion?: boolean;
  homeDirection?: [number, number, number];
  rtgYard?: boolean;
  onPick?: (hit: PickHit) => void;
  onBackground?: () => void;
  onLabel?: (c: LabelCandidate) => void;
  onContextLost?: () => void;
  onResize?: () => void;
  onFrame?: (info: FrameInfo) => void;
  onUserCamera?: () => void;
}

/** Page-level counters for VIS10/OPS03 evidence: live viewers, created/disposed totals and the last frame's renderer counts. */
export interface ViewerProbe {
  project(key: string): { x: number; y: number } | null; pick(clientX: number, clientY: number): PickHit | null; selected(): string[]; container(): string | null; mode(): string; isolate(): string | null;
  camera(): { distance: number; position: number[]; target: number[]; orthographic: boolean }; transitioning(): boolean; labels(): Array<{ text: string; x: number; y: number; w: number; h: number; selected: boolean }>;
  bounds(key: string): ManifestBounds | null; yard(): ManifestBounds | null; screenRect(key: string): { x0: number; y0: number; x1: number; y1: number } | null;
  labelAnchors(): Array<{ id: string; keys: string[]; world: [number, number, number]; x: number; y: number }>;
  memory(): { geometries: number; textures: number; programs: number | null }; info(): FrameInfo | null; missing(): string[];
  spareTints(): Record<string, string>;
  orbit(seconds: number): Promise<{ frames: number; seconds: number; fps: number }>;
}
/**
 * Read-only diagnostics for the evidence walkthrough (VIS04/VIS10/OPS03): counters plus geometry probes of the live viewer. It exposes
 * node keys, screen points and renderer counts only, never a record, identity or credential, and cannot change data.
 */
export interface ViewerDiagnostics { created: number; disposed: number; active: number; lastInfo: FrameInfo | null; frames: number; listeners: number; transitionsCancelled: number; probe: ViewerProbe | null }
const diag: ViewerDiagnostics = { created: 0, disposed: 0, active: 0, lastInfo: null, frames: 0, listeners: 0, transitionsCancelled: 0, probe: null };
export function viewerDiagnostics(): ViewerDiagnostics { return diag; }
(globalThis as unknown as { __EQ_QC_DIAG__?: ViewerDiagnostics }).__EQ_QC_DIAG__ = diag;

export function webglAvailable(): boolean {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null; // not a secure context: the server's checksum check still applies
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

type AnyMaterial = THREE.Material & { color?: THREE.Color; emissive?: THREE.Color; emissiveIntensity?: number; map?: THREE.Texture | null };
type Ud = Record<string, unknown>;
const ud = (o: THREE.Object3D): Ud => o.userData as Ud;

interface Tween { from: THREE.Vector3; fromT: THREE.Vector3; to: THREE.Vector3; toT: THREE.Vector3; t0: number; dur: number; cancelled: boolean }
interface Placed { r: { x: number; y: number; w: number; h: number; moved?: boolean }; c: LabelCandidate }

export class QcViewer {
  readonly host: HTMLElement;
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  private readonly perspective = new THREE.PerspectiveCamera(35, 1, 0.3, 3000);
  private orthographic: THREE.OrthographicCamera | null = null;
  private flat = false;
  get camera() { return this.flat && this.orthographic ? this.orthographic : this.perspective; }
  readonly controls: OrbitControls;
  readonly labelLayer: HTMLDivElement;
  manifest: Manifest | null = null;
  root: THREE.Object3D | null = null;
  mode: 'overall' | 'technical' = 'overall';
  isolate: string | null = null;
  selected = new Set<string>();
  selContainer: string | null = null;
  labelsOn = true;
  contextLost = false;
  checksumVerified = false;
  missing: string[] = [];
  craneBox: THREE.Box3 | null = null;
  modelBox: THREE.Box3 | null = null;
  lastInfo: FrameInfo | null = null;
  frames = 0;
  nodeByKey = new Map<string, ManifestNode>();
  objByKey = new Map<string, THREE.Object3D>();
  private opts: ViewerOptions;
  private reducedMotion: boolean;
  private shells = new Map<string, THREE.Object3D>();
  private carriers = new Map<string, THREE.InstancedMesh>();
  private meshes: THREE.Mesh[] = [];
  private instanceKeyOf = new Map<string, string[]>();
  private instOfKey = new Map<string, { carrier: THREE.InstancedMesh; index: number }>();
  private labelCandidates: LabelCandidate[] = [];
  private anchorCache = new Map<string, { p: THREE.Vector3; hidden: boolean } | null>();
  private placedLabels: Placed[] = [];
  private hoverLabel: string | null = null;
  private selBoxes: THREE.Box3Helper[] = [];
  private spareFlags: ReadonlyMap<string, SpareTintFlag> = new Map();
  private visibleSpareTints = new Map<string, string>();
  private spareMaterials = new Map<THREE.Material, Map<SpareTint | 'carrier', THREE.Material>>();
  private ownedTextures = new Set<THREE.Texture>();
  private needs = false;
  private raf = 0;
  private tweenRaf = 0;
  private tween: Tween | null = null;
  private disposed = false;
  private listeners: Array<[EventTarget, string, EventListener]> = [];
  private ptr: { x: number; y: number } | null = null;
  private ro: ResizeObserver;
  private rootNode: Node;
  private width = 0;
  private height = 0;

  constructor(host: HTMLElement, opts: ViewerOptions = {}) {
    this.host = host; this.opts = opts;
    this.reducedMotion = opts.reducedMotion ?? !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setClearColor('#e9eef2');
    r.info.autoReset = false;
    r.domElement.className = 'qc-canvas';
    r.domElement.setAttribute('aria-hidden', 'true'); // the mechanism tree and the panel are the accessible equivalent
    host.appendChild(r.domElement);
    this.labelLayer = document.createElement('div'); this.labelLayer.className = 'qc-labels'; this.labelLayer.setAttribute('aria-hidden', 'true'); host.appendChild(this.labelLayer);

    this.scene.add(new THREE.HemisphereLight('#ffffff', '#8a8f86', 1.6));
    const sun = new THREE.DirectionalLight('#ffffff', 1.7); sun.position.set(-60, 120, 80); this.scene.add(sun);
    const fill = new THREE.DirectionalLight('#dfe8f0', 0.7); fill.position.set(80, 40, -90); this.scene.add(fill);

    // OrbitControls adds a capture-phase keydown listener on domElement.getRootNode() and removes it from the same call at dispose.
    // React detaches the canvas before passive-effect cleanup runs, so at dispose that call returns the detached subtree and the
    // document listener (with everything it retains) would leak once per viewer. Remember the real root and remove it there (D-341).
    this.rootNode = r.domElement.getRootNode();
    this.controls = new OrbitControls(this.camera, r.domElement);
    this.controls.enableDamping = false;
    this.controls.screenSpacePanning = true;
    this.controls.maxDistance = 600; this.controls.minDistance = 2;
    // U2-C12: the RTG camera never orbits below the horizontal through its target, so it cannot look up at the crane from under the yard.
    if (opts.rtgYard) this.controls.maxPolarAngle = Math.PI / 2;
    this.on(this.controls as unknown as EventTarget, 'change', () => this.requestRender());
    // A drag cancels a running focus transition, so the camera never fights the user (VIS04).
    this.on(this.controls as unknown as EventTarget, 'start', () => { if (this.tween) { this.cancelTransition(); this.opts.onUserCamera?.(); } });
    this.on(r.domElement, 'webglcontextlost', (e) => { e.preventDefault(); this.contextLost = true; this.opts.onContextLost?.(); });
    this.on(r.domElement, 'pointerdown', (e) => { const p = e as PointerEvent; this.ptr = { x: p.clientX, y: p.clientY }; });
    this.on(r.domElement, 'pointermove', (e) => {
      const p = e as PointerEvent; if (p.buttons) return;
      const c = this.labelAt(p.clientX, p.clientY); const id = c ? c.id : null;
      if (id !== this.hoverLabel) {
        this.hoverLabel = id; r.domElement.style.cursor = id ? 'pointer' : '';
        this.labelLayer.querySelectorAll<HTMLElement>('.qc-label').forEach((el) => el.classList.toggle('hover', el.dataset.id === id));
      }
    });
    this.on(r.domElement, 'pointerup', (e) => { const p = e as PointerEvent; if (this.ptr && Math.hypot(p.clientX - this.ptr.x, p.clientY - this.ptr.y) < 5) this.click(p); this.ptr = null; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.resize();
    diag.created++; diag.active++;
    diag.probe = this.probe();
  }

  private probe(): ViewerProbe {
    return {
      project: (key) => this.projectCenter(key),
      pick: (x, y) => { const r = this.renderer.domElement.getBoundingClientRect(); return this.pickAt(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1)); },
      selected: () => [...this.selected], container: () => this.selContainer, mode: () => this.mode, isolate: () => this.isolate,
      camera: () => ({ distance: this.camera.position.distanceTo(this.controls.target), position: this.camera.position.toArray(), target: this.controls.target.toArray(), orthographic: this.camera === this.orthographic }),
      transitioning: () => this.transitioning,
      labels: () => { const r = this.renderer.domElement.getBoundingClientRect(); return this.placedLabels.map((p) => ({ text: p.c.text, x: r.left + p.r.x, y: r.top + p.r.y, w: p.r.w, h: p.r.h, selected: !!p.c.selected })); },
      bounds: (key) => this.describeBounds(this.boundsOf([key])),
      yard: () => this.describeBounds(this.context?.visible && this.context.name === 'rtg-yard' ? new THREE.Box3().setFromObject(this.context) : null),
      screenRect: (key) => {
        const b = this.boundsOf([key]); if (!b) return null;
        const pts = [b.min.x, b.max.x].flatMap((x) => [b.min.y, b.max.y].flatMap((y) => [b.min.z, b.max.z].map((z) => this.projectPoint(new THREE.Vector3(x, y, z)))));
        return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
      },
      labelAnchors: () => this.placedLabels.flatMap(({ c }) => {
        const anchor = this.worldAnchor(c);
        return anchor ? [{ id: c.id, keys: c.anchorKey ? [c.anchorKey] : [...c.keys], world: anchor.p.toArray(), ...this.projectPoint(anchor.p) }] : [];
      }),
      memory: () => ({ geometries: this.renderer.info.memory.geometries, textures: this.renderer.info.memory.textures, programs: this.renderer.info.programs?.length ?? null }),
      info: () => this.lastInfo, missing: () => [...this.missing], spareTints: () => Object.fromEntries(this.visibleSpareTints),
      orbit: (seconds) => new Promise((resolve) => {
        // Ten-second orbit for the FPS budget (OPS03): rotates about the current target, rendering every animation frame.
        const start = performance.now(); const f0 = this.frames; const offset = this.camera.position.clone().sub(this.controls.target);
        const step = (now: number) => {
          if (this.disposed) { resolve({ frames: 0, seconds: 0, fps: 0 }); return; }
          const t = (now - start) / 1000; const o = offset.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), (t / seconds) * Math.PI * 2);
          this.camera.position.copy(this.controls.target).add(o); this.camera.lookAt(this.controls.target); this.renderNow();
          if (t < seconds) requestAnimationFrame(step); else { const frames = this.frames - f0; resolve({ frames, seconds: t, fps: frames / t }); }
        };
        requestAnimationFrame(step);
      }),
    };
  }

  private describeBounds(box: THREE.Box3 | null): ManifestBounds | null {
    return box ? { min: box.min.toArray(), max: box.max.toArray() } : null;
  }

  private on(target: EventTarget, ev: string, fn: EventListener) { target.addEventListener(ev, fn); this.listeners.push([target, ev, fn]); diag.listeners++; }

  /** Parse the already fetched (and checksum-checked) GLB. */
  async load(glb: ArrayBuffer, manifest: Manifest): Promise<void> {
    this.manifest = manifest;
    const gltf = await new GLTFLoader().parseAsync(glb, '');
    if (this.disposed) { disposeObject(gltf.scene, new Set()); return; }
    this.root = gltf.scene;
    this.scene.add(this.root);
    this.index();
    if (manifest.equipmentModelCode === 'CICT-J526A-STS') this.addContext();
    else if (this.opts.rtgYard) this.addRtgYard(manifest);
    this.setMode('overall');
    this.resetView(true);
  }

  /** U1-C76: the selected crane's number on the crane-number decal (blank in the model). '' clears it. */
  setCraneNumber(text: string): boolean {
    if (!this.root) return false;
    let mesh: THREE.Mesh | null = null;
    this.root.traverse((o) => { if ((o as THREE.Mesh).isMesh && ud(o).decalRole === 'crane-number') mesh = o as THREE.Mesh; });
    if (!mesh) return false;
    const m = mesh as THREE.Mesh;
    const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
    if (!g) return false;
    g.clearRect(0, 0, 256, 160);
    if (text) { g.fillStyle = '#ffffff'; g.font = 'bold 118px Arial, Helvetica, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(text).slice(0, 2), 128, 86); }
    const tex = new THREE.CanvasTexture(c); tex.flipY = false; tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const mat = (ud(m)._baseMat ?? m.material) as AnyMaterial;
    if (mat.map && this.ownedTextures.has(mat.map)) { mat.map.dispose(); this.ownedTextures.delete(mat.map); }
    mat.map = tex; mat.alphaTest = 0.5; mat.needsUpdate = true; this.ownedTextures.add(tex);
    this.requestRender();
    return true;
  }

  private index() {
    const m = this.manifest!; const root = this.root!;
    this.nodeByKey = new Map(m.nodes.map((n) => [n.key, n]));
    this.objByKey = new Map(); this.shells = new Map(); this.carriers = new Map(); this.meshes = [];
    this.instanceKeyOf = new Map((m.instanceMaps ?? []).map((im) => [im.gltfNodeName, im.instanceKeys]));
    root.traverse((o) => {
      const u = ud(o);
      if (typeof u.nodeKey === 'string') this.objByKey.set(u.nodeKey, o);
      if (typeof u.shellOf === 'string') this.shells.set(u.shellOf, o);
      if (u.instanceCarrier && typeof u.carrierName === 'string') this.carriers.set(u.carrierName, o as THREE.InstancedMesh);
      if ((o as THREE.Mesh).isMesh) { this.meshes.push(o as THREE.Mesh); u._baseMat = (o as THREE.Mesh).material; }
    });
    // Instanced positions resolve through the versioned instance map only (never persisted as an identity).
    this.instOfKey = new Map();
    for (const [name, keys] of this.instanceKeyOf) { const carrier = this.carriers.get(name); if (carrier) keys.forEach((k, i) => this.instOfKey.set(k, { carrier, index: i })); }
    for (const c of this.carriers.values()) c.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(c.count * 3).fill(1), 3);
    // Nodes absent from the GLB are reported, never guessed.
    this.missing = m.nodes.filter((n) => !n.instancing && !this.objByKey.has(n.key)).map((n) => n.key);
    this.modelBox = new THREE.Box3().setFromObject(root);
    this.craneBox = new THREE.Box3();
    for (const n of m.nodes.filter((x) => x.kind !== 'decorative' && x.bounds)) this.craneBox.union(new THREE.Box3(new THREE.Vector3(...n.bounds!.min), new THREE.Vector3(...n.bounds!.max)));
  }

  /** Overall: normal appearance, technical-only internals hidden. Technical: enclosures transparent and not pickable. */
  setMode(mode: 'overall' | 'technical') {
    this.mode = mode;
    if (!this.root) return;
    const tech = mode === 'technical';
    const isolateAncestors = new Set<string>();
    for (let key = this.isolate; key; key = this.nodeByKey.get(key)?.parentKey ?? null) isolateAncestors.add(key);
    this.root.traverse((o) => {
      const data = ud(o);
      const modes = data.modes;
      const node = typeof data.nodeKey === 'string' ? this.nodeByKey.get(data.nodeKey) : undefined;
      if (typeof modes === 'string') o.visible = modes.split(',').includes(mode) && this.isoVisible(o);
      else if (data.shellOf) o.visible = this.isoVisible(o);
      else if (node) {
        o.visible = node.modes.includes(mode) && (isolateAncestors.has(node.key) || this.isoVisible(o));
      } else if ((o as THREE.Mesh).isMesh && this.keyOf(o)) {
        o.visible = this.isoVisible(o);
      }
    });
    for (const [key, shell] of this.shells) {
      const node = this.nodeByKey.get(key);
      shell.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = tech && node?.enclosure ? this.ghost(ud(o)._baseMat as THREE.Material) : ud(o)._baseMat as THREE.Material; });
    }
    this.anchorCache.clear();
    this.applySelection();
    this.requestRender();
  }

  /**
   * U1-C33/C34 (D-173), ported in Repair-U2: decorative yard and sea display context. Rail/yard level 0 m, sea surface -5 m, quay edge
   * at +5.3 m from the waterside rail (existing drawing context); horizontal extents illustrative. Not pickable (outside this.meshes),
   * excluded from fitting (craneBox) and hidden while an area is isolated. Static shader ripples: no texture download or animation.
   */
  context: THREE.Group | null = null;
  private addContext() {
    const quay = this.objByKey.get('gantry.quay.reference'); if (quay) quay.visible = false;
    const group = new THREE.Group(); group.name = 'display-context'; this.context = group; this.scene.add(group);
    const box = (name: string, size: [number, number, number], xyz: [number, number, number], material: THREE.Material | THREE.Material[]) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material); mesh.name = name; mesh.position.set(...xyz); group.add(mesh);
    };
    box('Yard', [1005.3, 1000, 2000], [-497.35, -500, 0], new THREE.MeshStandardMaterial({ color: '#c3c5c0', roughness: 0.9 }));
    box('Quay coping', [0.65, 0.16, 2000], [4.975, -0.08, 0], new THREE.MeshStandardMaterial({ color: '#8b9497', roughness: 0.9 }));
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
    group.visible = !this.isolate;
  }

  /**
   * U2-C12 (D-411): illustrative container-yard slab for the RTG family, top face at the tyre contact level read from the manifest (the
   * lowest tyre bound; the model's overall minimum includes a stair foot slightly below it). Same display rules as the QC context: world
   * space, not pickable (outside this.meshes), excluded from fitting (craneBox) and hidden while an area is isolated. Both faces render
   * so the Flat elevation (camera inside the slab's horizontal extent, looking along it) shows the ground below the tyres. The RTG
   * workbench files and the scene asset are not changed.
   */
  private addRtgYard(manifest: Manifest) {
    const contacts = manifest.nodes.flatMap((node) => node.kind === 'position' && node.key.startsWith('gantry.tyre.') && node.bounds ? [node.bounds.min[1]] : []);
    const level = contacts.length ? Math.min(...contacts) : manifest.bounds.min[1];
    const depth = 80;
    const yard = new THREE.Mesh(new THREE.BoxGeometry(1800, depth, 1800),
      new THREE.MeshStandardMaterial({ color: '#c3c5c0', roughness: 0.9, side: THREE.DoubleSide }));
    yard.name = 'Yard';
    yard.position.set((manifest.bounds.min[0] + manifest.bounds.max[0]) / 2, level - depth / 2, (manifest.bounds.min[2] + manifest.bounds.max[2]) / 2);
    const group = new THREE.Group(); group.name = 'rtg-yard'; group.add(yard);
    this.context = group; this.scene.add(group);
    group.visible = !this.isolate;
  }

  /** Isolate one container (for example the machinery house) for inspection of its internals. null = show all. */
  setIsolate(containerKey: string | null) {
    this.isolate = containerKey;
    if (this.context) this.context.visible = !containerKey;
    this.setMode(this.mode);
    if (containerKey) this.fitKeys([containerKey]);
  }

  private isoVisible(o: THREE.Object3D): boolean {
    if (!this.isolate) return true;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (ud(p).nodeKey === this.isolate) return true;
    return false;
  }

  private ghost(mat: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] {
    const list = Array.isArray(mat) ? mat : [mat];
    const out = list.map((m) => { const u = m.userData as Ud; if (!u._ghost) { const g = cloneMaterial(m); g.transparent = true; g.opacity = 0.14; g.depthWrite = false; u._ghost = g; } return u._ghost as THREE.Material; });
    return Array.isArray(mat) ? out : out[0]!;
  }

  private hi(mat: THREE.Material | THREE.Material[]): THREE.Material | THREE.Material[] {
    const list = Array.isArray(mat) ? mat : [mat];
    const out = list.map((m) => {
      const u = m.userData as Ud;
      if (!u._hi) {
        const h = cloneMaterial(m) as AnyMaterial;
        if (h.emissive) { h.emissive = SEL_COLOR.clone(); h.emissiveIntensity = 0.75; }
        if (h.color && (m as AnyMaterial).color) h.color = (m as AnyMaterial).color!.clone().lerp(SEL_COLOR, 0.35);
        if (h.transparent) h.opacity = Math.max(h.opacity, 0.6);
        u._hi = h;
      }
      return u._hi as THREE.Material;
    });
    return Array.isArray(mat) ? out : out[0]!;
  }

  private spareMaterial(mat: THREE.Material, tint: SpareTint | 'carrier') {
    let variants = this.spareMaterials.get(mat);
    if (!variants) { variants = new Map(); this.spareMaterials.set(mat, variants); }
    let variant = variants.get(tint);
    if (!variant) {
      const clone = cloneMaterial(mat) as AnyMaterial;
      clone.color?.set(tint === 'carrier' ? '#ffffff' : tint);
      if (tint !== 'carrier') {
        if (clone.map) clone.map = null;
        clone.emissive?.set(tint);
        clone.emissiveIntensity = 0.25;
      }
      variant = clone;
      variants.set(tint, variant);
    }
    return variant;
  }

  /** keys: node keys (positions/hotspots) to highlight; container: spatial selection (never a maintenance identity). */
  setSelection(keys: Iterable<string>, { container = null as string | null, focus = true, spareFlags = this.spareFlags } = {}) {
    this.selected = new Set(keys);
    this.selContainer = container;
    this.spareFlags = spareFlags;
    this.applySelection();
    if (focus) {
      const fk = container ? [container] : [...this.selected];
      if (fk.length) this.fitKeys(fk); else this.requestRender();
    } else this.requestRender();
    return this.visibleSpareTints.size > 0;
  }

  private applySelection() {
    if (!this.root) return;
    const tech = this.mode === 'technical';
    this.visibleSpareTints.clear();
    // A part tint takes precedence over an area tint. Area-only register rows use
    // the manifest's existing container and its descendants, including instances.
    const tintKey = (key: string | null): string | undefined => {
      for (let node = key; node; node = this.nodeByKey.get(node)?.parentKey ?? null) {
        if (this.selected.has(node)) return undefined;
        if (this.spareFlags.has(node)) return node;
      }
      return undefined;
    };
    for (const mesh of this.meshes) {
      if ((mesh as THREE.InstancedMesh).isInstancedMesh) continue;
      const shellKey = this.shellKey(mesh);
      const key = this.keyOf(mesh);
      const sel = !!key && this.selected.has(key);
      const enclosure = tech && this.isEnclosure(shellKey ?? key);
      const base = ud(mesh)._baseMat as THREE.Material | THREE.Material[];
      const painted = tintKey(key ?? shellKey);
      const tint = painted ? spareTintFor(this.spareFlags.get(painted), sel) : undefined;
      const normal = enclosure ? this.ghost(base) : base;
      mesh.material = sel ? this.hi(base) : tint ? (Array.isArray(normal) ? normal.map(mat => this.spareMaterial(mat, tint)) : this.spareMaterial(normal, tint)) : normal;
      if (painted && tint && this.effVisible(mesh)) {
        const material = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as AnyMaterial | undefined;
        if (material?.color) this.visibleSpareTints.set(painted, '#' + material.color.getHexString().toUpperCase());
      }
    }
    for (const [name, c] of this.carriers) {
      const keys = this.instanceKeyOf.get(name) ?? [];
      const base = ud(c)._baseMat as AnyMaterial;
      const baseColor = base.color;
      const paintedKeys = keys.map(tintKey);
      const neutral = !!baseColor && paintedKeys.some(Boolean);
      c.material = neutral ? this.spareMaterial(base, 'carrier') : base;
      const visible = neutral && this.effVisible(c);
      const color = new THREE.Color();
      keys.forEach((key, index) => {
        const selected = this.selected.has(key);
        const painted = paintedKeys[index];
        const tint = painted && neutral ? spareTintFor(this.spareFlags.get(painted), selected) : undefined;
        if (painted && tint) {
          color.set(tint);
          c.setColorAt(index, color);
          if (visible) {
            c.getColorAt(index, color);
            this.visibleSpareTints.set(painted, '#' + color.getHexString().toUpperCase());
          }
        } else {
          const { r, g, b } = neutral ? baseColor : color.setRGB(1, 1, 1);
          c.instanceColor!.setXYZ(index, r * (selected ? 0.35 : 1), g * (selected ? 1.3 : 1), b * (selected ? 4 : 1));
        }
      });
      c.instanceColor!.needsUpdate = true;
    }
    // Selection outline boxes are an overlay separate from the paint: union for a container, per key otherwise (max 16).
    for (const b of this.selBoxes) { this.scene.remove(b); b.geometry.dispose(); (b.material as THREE.Material).dispose(); }
    this.selBoxes = [];
    const boxKeys = this.selContainer ? [this.selContainer] : [...this.selected].slice(0, 16);
    for (const k of boxKeys) {
      const b = this.boundsOf([k]); if (!b) continue;
      const helper = new THREE.Box3Helper(b, this.selContainer ? new THREE.Color('#7a4cc2') : SEL_COLOR);
      const mat = helper.material as THREE.LineBasicMaterial;
      mat.depthTest = false; mat.transparent = true; mat.opacity = 0.9; helper.renderOrder = 10;
      this.scene.add(helper); this.selBoxes.push(helper);
    }
  }

  private keyOf(o: THREE.Object3D): string | null { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (typeof ud(p).nodeKey === 'string') return ud(p).nodeKey as string; return null; }
  // A container's shell and its decals (for example the CICT logo on the house wall) resolve to the container itself.
  private shellKey(o: THREE.Object3D): string | null {
    for (let p: THREE.Object3D | null = o; p; p = p.parent) { const u = ud(p); if (typeof u.shellOf === 'string') return u.shellOf; if (typeof u.decalOf === 'string') return u.decalOf; if (u.nodeKey) return null; }
    return null;
  }

  private isEnclosure(key: string | null): boolean {
    return key !== null && this.nodeByKey.get(key)?.enclosure === true;
  }

  /** Union bounds of the visible geometry of node keys (containers include visible descendants). Thin items padded to 0.5 m. */
  boundsOf(keys: string[]): THREE.Box3 | null {
    const box = new THREE.Box3(); let any = false;
    const add = (b: THREE.Box3) => { if (!b.isEmpty() && [b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].every(Number.isFinite)) { box.union(b); any = true; } };
    for (const k of keys) {
      const inst = this.instOfKey.get(k);
      if (inst) {
        if (!this.effVisible(inst.carrier)) continue;
        const m = new THREE.Matrix4(); inst.carrier.getMatrixAt(inst.index, m); m.premultiply(inst.carrier.matrixWorld);
        inst.carrier.geometry.computeBoundingBox(); add(inst.carrier.geometry.boundingBox!.clone().applyMatrix4(m));
        continue;
      }
      const o = this.objByKey.get(k); if (!o) continue;
      const node = this.nodeByKey.get(k);
      if (node?.kind === 'container') {
        const b = new THREE.Box3();
        if (this.effVisible(o)) o.traverseVisible((c) => { if ((c as THREE.Mesh).isMesh && !(c as THREE.InstancedMesh).isInstancedMesh) b.expandByObject(c); });
        add(b);
        for (const [key, n] of this.nodeByKey) if (n.instancing && this.isDescendant(key, k)) { const ib = this.boundsOf([key]); if (ib) add(ib); }
        continue;
      }
      if (!this.effVisible(o)) continue;
      add(new THREE.Box3().setFromObject(o));
    }
    if (!any) return null;
    const size = box.getSize(new THREE.Vector3()); const c = box.getCenter(new THREE.Vector3());
    for (const ax of ['x', 'y', 'z'] as const) if (size[ax] < MIN_EXTENT) { box.min[ax] = c[ax] - MIN_EXTENT / 2; box.max[ax] = c[ax] + MIN_EXTENT / 2; }
    return box;
  }

  private isDescendant(key: string, containerKey: string): boolean { let n = this.nodeByKey.get(key); while (n?.parentKey) { if (n.parentKey === containerKey) return true; n = this.nodeByKey.get(n.parentKey); } return false; }
  private effVisible(o: THREE.Object3D): boolean { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; }

  /** Fit the camera to the union bounds of keys. Returns false (camera unchanged) when nothing is visible (DATA s10.8). */
  fitKeys(keys: string[]): boolean {
    const b = this.boundsOf(keys);
    if (!b) { this.requestRender(); return false; }
    if (this.flat) this.fitFlat(b);
    else this.fitBox(b, this.unoccludedDir(b, keys));
    return true;
  }

  private fitDistance(box: THREE.Box3): number {
    const r = Math.max(box.getSize(new THREE.Vector3()).length() / 2, 0.75);
    const vFov = THREE.MathUtils.degToRad(this.perspective.fov); const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.perspective.aspect);
    // Clamped: small parts keep some context and a huge or degenerate box can never send the camera to infinity.
    return Math.min(Math.max(r / Math.sin(Math.min(vFov, hFov) / 2) * 1.12 + Math.min(8, 2 + r * 0.5), 9), 450);
  }

  /** For one small selection keep the view direction unless another part hides it; then try standard directions (no unreachable parts). */
  private unoccludedDir(box: THREE.Box3, keys: string[]): THREE.Vector3 {
    const cur = this.camera.position.clone().sub(this.controls.target).normalize();
    if (keys.length !== 1 || box.getSize(new THREE.Vector3()).length() > 25) return cur;
    const c = box.getCenter(new THREE.Vector3()); const d = this.fitDistance(box);
    const cands = [cur, ...[[1, 0.7, 0.45], [1, 0.7, -0.45], [-1, 0.7, 0.45], [-1, 0.7, -0.45], [0.45, 0.7, 1], [0.45, 0.7, -1], [-0.45, 0.7, 1], [-0.45, 0.7, -1], [0.1, 1, 0.1], [1, 0.2, 0.35], [-1, 0.2, 0.35], [1, 0.2, -0.35], [-1, 0.2, -0.35]].map((v) => new THREE.Vector3(v[0], v[1], v[2]).normalize())];
    const ray = new THREE.Raycaster(); const targets = this.pickTargets();
    for (const dir of cands) {
      ray.set(c.clone().add(dir.clone().multiplyScalar(d)), dir.clone().negate()); ray.far = d + 1;
      const first = ray.intersectObjects(targets, false).map((h) => this.resolveHit(h)).find((x) => x);
      if (!first || first.key === keys[0]) return dir;
    }
    return cur;
  }

  private pickTargets(): THREE.Object3D[] {
    const tech = this.mode === 'technical';
    return this.meshes.filter((m) => {
      if (!this.effVisible(m)) return false;
      return !(tech && this.isEnclosure(this.shellKey(m) ?? this.keyOf(m))); // transparent enclosures are not pickable (s10.7)
    });
  }

  private resolveHit(h: THREE.Intersection): PickHit | null {
    const obj = h.object as THREE.InstancedMesh;
    if (obj.isInstancedMesh && h.instanceId !== undefined) {
      const key = this.instanceKeyOf.get(ud(obj).carrierName as string)?.[h.instanceId];
      return key ? { key, nodeKind: 'position', viaInstance: true } : null;
    }
    const shellKey = this.shellKey(h.object);
    if (shellKey) return { key: shellKey, nodeKind: 'container' };
    const key = this.keyOf(h.object); const node = key ? this.nodeByKey.get(key) : undefined;
    if (!key || !node) return null;
    return { key, nodeKind: node.kind };
  }

  private fitBox(box: THREE.Box3, dir: THREE.Vector3) {
    const c = box.getCenter(new THREE.Vector3());
    const d = this.fitDistance(box);
    const viewDir = dir.clone().normalize();
    if (!Number.isFinite(viewDir.x) || viewDir.lengthSq() < 0.5) viewDir.set(-0.55, 0.45, 0.7).normalize();
    this.transition(c.clone().add(viewDir.multiplyScalar(d)), c);
  }

  setFlat(flat: boolean) {
    if (flat === this.flat) return;
    this.cancelTransition();
    if (flat && !this.orthographic) this.orthographic = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.3, 3000);
    this.flat = flat;
    this.controls.object = this.camera;
    this.controls.enableRotate = !flat;
    this.controls.mouseButtons.LEFT = flat ? THREE.MOUSE.PAN : THREE.MOUSE.ROTATE;
    this.controls.touches.ONE = flat ? THREE.TOUCH.PAN : THREE.TOUCH.ROTATE;
    this.anchorCache.clear();
    const focus = this.selContainer ? [this.selContainer] : this.selected.size ? [...this.selected] : this.isolate ? [this.isolate] : [];
    const box = this.boundsOf(focus);
    if (flat && box) this.fitFlat(box);
    else this.resetView(true);
  }

  private fitFlat(box: THREE.Box3) {
    if (!this.orthographic) return;
    const size = box.getSize(new THREE.Vector3());
    const aspect = Math.max(this.perspective.aspect, 0.1);
    const halfHeight = Math.max(size.y, size.x / aspect, 1) * 0.6;
    this.orthographic.zoom = 1;
    this.orthographic.top = halfHeight; this.orthographic.bottom = -halfHeight;
    this.orthographic.right = halfHeight * aspect; this.orthographic.left = -this.orthographic.right;
    this.orthographic.updateProjectionMatrix();
    const centre = box.getCenter(new THREE.Vector3());
    this.transition(centre.clone().add(new THREE.Vector3(0, 0, size.z + 50)), centre, true);
  }

  /** Useful full-crane view (supplied waterside three-quarter composition, boom to the right). */
  resetView(instant = false) {
    const box = (this.craneBox && !this.craneBox.isEmpty() ? this.craneBox : this.modelBox ?? new THREE.Box3(new THREE.Vector3(-62, 0, -14), new THREE.Vector3(76, 84, 14))).clone();
    if (this.flat) { this.fitFlat(box); return; }
    box.min.z = Math.max(box.min.z, -16); box.max.z = Math.min(box.max.z, 16); // ignore the wide quay context
    const c = box.getCenter(new THREE.Vector3());
    const vFov = THREE.MathUtils.degToRad(this.perspective.fov); const hFov = 2 * Math.atan(Math.tan(vFov / 2) * this.perspective.aspect);
    const dir = new THREE.Vector3(...(this.opts.homeDirection ?? [0.55, 0.22, 0.8])).normalize();
    const right = new THREE.Vector3().crossVectors(this.camera.up, dir).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right).normalize();
    const bounds = this.manifest?.nodes.filter((n) => n.kind === 'position' && n.bounds).map((n) => n.bounds!) ?? [{ min: box.min.toArray(), max: box.max.toArray() }];
    const points = bounds.flatMap((b) => [b.min[0], b.max[0]].flatMap((x) => [b.min[1], b.max[1]].flatMap((y) => [b.min[2], b.max[2]].map((z) => new THREE.Vector3(x, y, z)))));
    if (!points.length) points.push(box.min.clone(), box.max.clone());
    const xs = points.map((p) => p.clone().sub(c).dot(right)), ys = points.map((p) => p.clone().sub(c).dot(up));
    const qc = this.manifest?.equipmentModelCode === 'CICT-J526A-STS';
    c.addScaledVector(right, (Math.min(...xs) + Math.max(...xs)) / 2 + (qc ? 6 : 0)).addScaledVector(up, (Math.min(...ys) + Math.max(...ys)) / 2 - (qc ? 1 : 0));
    let distance = 0;
    for (const point of points) {
      const p = point.clone().sub(c), depth = p.dot(dir);
      distance = Math.max(distance, depth + Math.abs(p.dot(right)) / (Math.tan(hFov / 2) * 0.86), depth + Math.abs(p.dot(up)) / (Math.tan(vFov / 2) * 0.86));
    }
    distance = Math.min(Math.max(distance, 20), 590);
    this.transition(c.clone().addScaledVector(dir, distance), c, instant);
  }

  get transitioning(): boolean { return !!this.tween; }

  cancelTransition() {
    if (this.tween) { this.tween.cancelled = true; this.tween = null; diag.transitionsCancelled++; }
    if (this.tweenRaf) { cancelAnimationFrame(this.tweenRaf); this.tweenRaf = 0; }
  }

  private transition(pos: THREE.Vector3, target: THREE.Vector3, instant = false) {
    this.cancelTransition();
    if (instant || this.reducedMotion) {
      this.camera.position.copy(pos); this.controls.target.copy(target); this.controls.update(); this.requestRender(); return;
    }
    const t: Tween = (this.tween = { from: this.camera.position.clone(), fromT: this.controls.target.clone(), to: pos, toT: target, t0: performance.now(), dur: 650, cancelled: false });
    const step = (now: number) => {
      if (t.cancelled || this.disposed) return;
      const k = Math.min(1, (now - t.t0) / t.dur); const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
      this.camera.position.lerpVectors(t.from, t.to, e); this.controls.target.lerpVectors(t.fromT, t.toT, e);
      this.controls.update(); this.renderNow();
      if (k < 1) this.tweenRaf = requestAnimationFrame(step); else { this.tween = null; this.tweenRaf = 0; }
    };
    this.tweenRaf = requestAnimationFrame(step);
  }

  /** Dolly the camera towards the target (zoom buttons). */
  zoom(scale: number) {
    this.cancelTransition();
    if (this.flat && this.orthographic) {
      this.orthographic.zoom = THREE.MathUtils.clamp(this.orthographic.zoom * scale, 0.1, 20);
      this.orthographic.updateProjectionMatrix();
      this.controls.update(); this.requestRender();
      return;
    }
    const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(1 / scale);
    const len = Math.min(Math.max(offset.length(), this.controls.minDistance), this.controls.maxDistance);
    this.camera.position.copy(this.controls.target).add(offset.setLength(len));
    this.controls.update(); this.requestRender();
  }

  setReducedMotion(on: boolean) { this.reducedMotion = on; if (on && this.tween) { const t = this.tween; this.cancelTransition(); this.camera.position.copy(t.to); this.controls.target.copy(t.toT); this.controls.update(); this.requestRender(); } }
  setLabels(on: boolean) { this.labelsOn = on; this.requestRender(); }
  /** Label candidates supplied by the app. Labels are clickable (U1-C07) and call opts.onLabel(candidate). */
  setLabelCandidates(list: LabelCandidate[]) { this.labelCandidates = list; this.anchorCache = new Map(); this.requestRender(); }

  /** Placed label under a CSS-pixel point (labels take no pointer events, so a drag starting on one still reaches the controls). */
  labelAt(clientX: number, clientY: number): LabelCandidate | null {
    const rect = this.renderer.domElement.getBoundingClientRect(); const x = clientX - rect.left, y = clientY - rect.top;
    for (const { r, c } of this.placedLabels) if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return c;
    return null;
  }

  private click(e: PointerEvent) {
    if (!this.root) return;
    const lc = this.labelAt(e.clientX, e.clientY);
    if (lc) { this.opts.onLabel?.(lc); return; }
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const hit = this.pickAt(ndc);
    if (hit) this.opts.onPick?.(hit); else this.opts.onBackground?.();
  }

  /** Picking policy (DATA_CONTRACT s10.7): nearest pickable hit resolved to its node key. */
  pickAt(ndc: THREE.Vector2): PickHit | null {
    const ray = new THREE.Raycaster(); ray.setFromCamera(ndc, this.camera);
    for (const h of ray.intersectObjects(this.pickTargets(), false)) { const r = this.resolveHit(h); if (r) return r; }
    return null;
  }

  /** Test/diagnostic helper: CSS-pixel centre of a node's visible bounds (null if not visible). */
  projectCenter(key: string): { x: number; y: number } | null {
    const b = this.boundsOf([key]); if (!b) return null;
    return this.projectPoint(b.getCenter(new THREE.Vector3()));
  }

  private projectPoint(world: THREE.Vector3): { x: number; y: number } {
    const p = world.clone().project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height };
  }

  private worldAnchor(c: LabelCandidate) {
    const ck = c.id + '|' + this.mode + '|' + (this.isolate ?? '');
    if (this.anchorCache.has(ck)) return this.anchorCache.get(ck)!;
    const boxes: THREE.Box3[] = []; let hidden = false;
    const keys = c.anchorKey ? [c.anchorKey] : c.keys;
    for (const k of keys) { const b = this.boundsOf([k]); if (b) boxes.push(b); }
    if (!boxes.length && c.allowHidden) {
      // Hidden in this mode (internals in Overall): anchor on the manifest bounds, unless isolation hides it.
      for (const k of keys) {
        const n = this.nodeByKey.get(k); if (!n?.bounds) continue;
        const o = this.objByKey.get(k) ?? (n.instancing ? this.carriers.get(n.instancing.gltfNodeName) : undefined);
        if (this.isolate && (!o || !this.isoVisible(o))) continue;
        boxes.push(new THREE.Box3(new THREE.Vector3(...n.bounds.min), new THREE.Vector3(...n.bounds.max)));
      }
      hidden = boxes.length > 0;
    }
    let a: { p: THREE.Vector3; hidden: boolean } | null = null;
    if (boxes.length) {
      const cs = boxes.map((b) => b.getCenter(new THREE.Vector3()));
      let best = 0, bestD = Infinity;
      if (cs.length > 2) cs.forEach((p, i) => { const d = cs.reduce((s, q) => s + p.distanceTo(q), 0); if (d < bestD) { bestD = d; best = i; } });
      const b = boxes[best]!;
      a = { p: new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2), hidden };
    }
    this.anchorCache.set(ck, a);
    return a;
  }

  /** Priority/declutter placement (s5 brief): labels never overlap; a displaced label gets a leader; off-view anchors pin to the edge. */
  private layoutLabels() {
    const layer = this.labelLayer; layer.textContent = ''; this.placedLabels = [];
    if (!this.labelsOn || !this.labelCandidates.length) return;
    const placed: Placed['r'][] = []; const w = this.renderer.domElement.clientWidth, h = this.renderer.domElement.clientHeight;
    const cands = [...this.labelCandidates].sort((a, b) => b.priority - a.priority);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'qc-leaders'); svg.setAttribute('width', String(w)); svg.setAttribute('height', String(h)); layer.appendChild(svg);
    const hit = (r: Placed['r']) => placed.some((q) => r.x < q.x + q.w + 4 && r.x + r.w + 4 > q.x && r.y < q.y + q.h + 2 && r.y + r.h + 2 > q.y);
    let n = 0;
    for (const c of cands) {
      if (!c.flag && n >= 30) continue;
      const wa = this.worldAnchor(c); if (!wa) continue;
      const pv = wa.p.clone().applyMatrix4(this.camera.matrixWorldInverse); const behind = pv.z > -0.01;
      const p = wa.p.clone().project(this.camera); if (behind) { p.x = -p.x; p.y = -p.y; }
      let a = { x: (p.x + 1) / 2 * w, y: (1 - p.y) / 2 * h };
      const box = { x0: 14, x1: w - 14, y0: 56, y1: h - 40 }; // clear of the status badge and the legend
      const out = behind || a.x < box.x0 || a.x > box.x1 || a.y < box.y0 || a.y > box.y1;
      let arrow = '';
      if (out) {
        const cx = w / 2, cy = (box.y0 + box.y1) / 2; const dx = a.x - cx; let dy = a.y - cy; if (!dx && !dy) dy = 1;
        const k = Math.min(Math.abs((box.x1 - cx) / (dx || 1e-9)), Math.abs((box.y1 - cy) / (dy || 1e-9)));
        a = { x: cx + dx * Math.min(k, 1e6), y: cy + dy * Math.min(k, 1e6) };
        a.x = Math.min(Math.max(a.x, box.x0), box.x1); a.y = Math.min(Math.max(a.y, box.y0), box.y1);
        const ang = Math.atan2(dy, dx) * 180 / Math.PI; arrow = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'][((Math.round(ang / 45) % 8) + 8) % 8] ?? '';
      }
      const el = document.createElement('div');
      el.className = 'qc-label' + (c.selected ? ' sel' : '') + (c.tier ? ' tier' + c.tier : '') + (wa.hidden ? ' hidden-in-mode' : '') + (out ? ' edge' : '') + (c.flag ? ' spare-' + c.flag : '');
      el.dataset.id = c.id;
      if (c.flag) el.dataset.flag = c.flag;
      if (out) { const s = document.createElement('span'); s.className = 'qc-arrow'; s.textContent = arrow; el.appendChild(s); el.dataset.offscreen = '1'; }
      el.appendChild(document.createTextNode(c.text));
      // U2-C60 (D-511): a part hidden in the current mode keeps the dashed border, the tooltip and the Technical click,
      // but no longer carries a "Technical" word; only explicit badges (c.badge) are drawn.
      const badge = c.badge;
      if (badge) { const b = document.createElement('span'); b.className = 'qc-badge'; b.textContent = badge; el.appendChild(b); }
      if (c.flag) { const f = document.createElement('span'); f.className = 'qc-flag'; f.textContent = c.flagText ?? (c.flag === 'overdue' ? 'Overdue' : 'Due soon'); el.appendChild(f); }
      if (c.work) { const b = document.createElement('span'); b.className = 'qc-work'; b.textContent = String(c.work); el.appendChild(b); }
      el.title = c.hint || (c.text + (wa.hidden ? ' (inside; opens in Technical mode)' : ''));
      layer.appendChild(el);
      const lw = el.offsetWidth || c.text.length * 7 + 14, lh = el.offsetHeight || 20; let r: Placed['r'] | null = null;
      const tries: Array<[number, number]> = [[0, 0]]; for (let k = 1; k <= 7; k++) tries.push([0, -k], [0, k], [1, -k], [-1, -k], [1, k], [-1, k]);
      for (const [dx, dy] of tries) {
        const cand = { x: a.x - lw / 2 + dx * (lw / 2 + 6), y: a.y - lh - 6 + dy * (lh + 3), w: lw, h: lh };
        if (cand.x < 2 || cand.x + lw > w - 2 || cand.y < 44 || cand.y + lh > h - 30) continue;
        if (!hit(cand)) { r = { ...cand, moved: dx !== 0 || dy !== 0 }; break; }
      }
      if (!r && c.flag) {
        const maxX = w - lw - 2, maxY = h - lh - 30;
        let bestDistance = Infinity;
        const xs = [2, Math.min(a.x - lw / 2, maxX), maxX, ...placed.flatMap(q => [q.x - lw - 4, q.x + q.w + 4])];
        const ys = [44, Math.min(a.y - lh - 6, maxY), maxY, ...placed.flatMap(q => [q.y - lh - 2, q.y + q.h + 2])];
        for (const y of ys) for (const x of xs) {
          if (x < 2 || x > maxX || y < 44 || y > maxY) continue;
          const distance = (x + lw / 2 - a.x) ** 2 + (y + lh / 2 - a.y) ** 2;
          if (distance >= bestDistance) continue;
          const candidate = { x, y, w: lw, h: lh, moved: true };
          if (hit(candidate)) continue;
          r = candidate; bestDistance = distance;
        }
      }
      if (!r) { el.remove(); continue; }
      el.style.transform = `translate(${Math.round(r.x)}px, ${Math.round(r.y)}px)`;
      if (r.moved && (!out || c.flag)) {
        const ln = document.createElementNS('http://www.w3.org/2000/svg', 'line');
        const ex = Math.min(Math.max(a.x, r.x), r.x + lw), ey = r.y + (a.y > r.y ? lh : 0);
        ln.setAttribute('x1', String(a.x)); ln.setAttribute('y1', String(a.y)); ln.setAttribute('x2', String(ex)); ln.setAttribute('y2', String(ey));
        if (c.selected) ln.setAttribute('class', 'sel');
        svg.appendChild(ln);
        const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); dot.setAttribute('cx', String(a.x)); dot.setAttribute('cy', String(a.y)); dot.setAttribute('r', '2.5'); svg.appendChild(dot);
      }
      if (c.id === this.hoverLabel) el.classList.add('hover');
      placed.push(r); this.placedLabels.push({ r, c }); if (!c.flag) n++;
    }
  }

  /** Placed label texts (evidence and tests). */
  placedLabelTexts(): string[] { return this.placedLabels.map((p) => p.c.text); }

  resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    const changed = this.width !== w || this.height !== h;
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this.perspective.aspect = w / h; this.perspective.updateProjectionMatrix();
    if (this.flat && this.orthographic) {
      this.orthographic.right = this.orthographic.top * this.perspective.aspect;
      this.orthographic.left = -this.orthographic.right;
      this.orthographic.updateProjectionMatrix();
    }
    if (changed) this.opts.onResize?.();
    this.requestRender();
  }

  requestRender() {
    if (this.needs || this.disposed) return;
    this.needs = true;
    this.raf = requestAnimationFrame(() => { this.needs = false; this.renderNow(); });
  }

  private renderNow() {
    if (this.disposed || this.contextLost) return;
    this.renderer.info.reset();
    this.renderer.render(this.scene, this.camera);
    const i = this.renderer.info;
    this.lastInfo = { calls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length ?? null };
    this.frames++; diag.frames++; diag.lastInfo = this.lastInfo;
    this.layoutLabels();
    this.opts.onFrame?.(this.lastInfo);
  }

  /** Release GPU resources, listeners, observers and the canvas. Everything here is owned by this instance, except three.js's shared DFG LUT, which is released only by unsubscribing this renderer (Repair-U2b). */
  dispose() {
    if (this.disposed) return;
    this.disposed = true; this.cancelTransition(); cancelAnimationFrame(this.raf);
    for (const [t, ev, fn] of this.listeners) t.removeEventListener(ev, fn);
    diag.listeners -= this.listeners.length; this.listeners = [];
    this.ro.disconnect(); this.controls.dispose();
    const intercept = (this.controls as unknown as { _interceptControlDown?: EventListener })._interceptControlDown;
    if (intercept) this.rootNode.removeEventListener('keydown', intercept, { capture: true });
    for (const b of this.selBoxes) { b.geometry.dispose(); (b.material as THREE.Material).dispose(); }
    this.selBoxes = [];
    const mats = new Set<THREE.Material>();
    for (const variants of this.spareMaterials.values()) for (const variant of variants.values()) mats.add(variant);
    this.spareMaterials.clear();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      for (const m of [mesh.material, ud(o)._baseMat].flat()) if (m) { const mm = m as THREE.Material; mats.add(mm); const u = mm.userData as Ud; for (const v of [u._hi, u._ghost]) if ((v as THREE.Material | undefined)?.isMaterial) mats.add(v as THREE.Material); }
    });
    const shared = sharedRendererTextures(this.renderer, mats); // before the materials (and their renderer properties) are released
    disposeObject(this.scene, mats);
    for (const t of this.ownedTextures) t.dispose();
    this.ownedTextures.clear();
    this.renderer.dispose(); this.renderer.forceContextLoss();
    // Repair-U2b (VIS10/N2): three.js keeps one module-level DFG LUT texture for all renderers. Each renderer that uploads it subscribes a
    // 'dispose' listener that renderer.dispose() never removes, so every disposed viewer (its WebGL state and context wrapper) stayed
    // reachable from that texture, one per QC visit. Dispatching 'dispose' makes each subscribed renderer drop its copy and unsubscribe;
    // a live renderer re-uploads the 16x16 table on its next frame. The texture object and its data stay in three.js.
    for (const t of shared) t.dispose();
    this.renderer.domElement.remove(); this.labelLayer.remove();
    this.root = null; this.context = null; this.meshes = []; this.objByKey.clear(); this.carriers.clear(); this.shells.clear();
    diag.disposed++; diag.active--;
    if (diag.active === 0) diag.probe = null;
  }
}

/**
 * Textures that three.js shares between renderers and binds through material uniforms (the PBR `dfgLUT` lookup table), found through
 * this renderer's material properties. They are not owned by any viewer, so they are released only by unsubscribing (see dispose()).
 */
export function sharedRendererTextures(renderer: Pick<THREE.WebGLRenderer, 'properties'>, materials: Iterable<THREE.Material>): Set<THREE.Texture> {
  const found = new Set<THREE.Texture>();
  for (const m of materials) {
    const uniforms = (renderer.properties.get(m) as { uniforms?: Record<string, { value?: unknown } | undefined> } | undefined)?.uniforms;
    const value = uniforms?.dfgLUT?.value as THREE.Texture | null | undefined;
    if (value?.isTexture) found.add(value);
  }
  return found;
}

/** Dispose geometries, materials (including the given extra set) and every texture slot they reference. */
function disposeObject(root: THREE.Object3D, mats: Set<THREE.Material>) {
  const textures = new Set<THREE.Texture>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.geometry) mesh.geometry.dispose();
    for (const m of [mesh.material].flat()) if (m) mats.add(m as THREE.Material);
  });
  for (const m of mats) {
    for (const v of Object.values(m)) if ((v as THREE.Texture | null)?.isTexture) textures.add(v as THREE.Texture);
    m.dispose();
  }
  for (const t of textures) t.dispose();
}
