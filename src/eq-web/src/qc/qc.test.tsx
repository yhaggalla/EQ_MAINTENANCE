import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider, createMemoryRouter } from 'react-router';
import type { AdminClient, EqDataSource } from '../api/dataSource';
import type { Session } from '../api/types';
import { createEqQueryClient } from '../app/App';
import { DataSourceContext } from '../app/DataSourceContext';
import { buildRoutes } from '../app/routes';
import { addJobLink } from '../fleet/EquipmentPage';
import type { Hierarchy, TreePosition, WorkbookGroup } from '../fleet/types';
import { SceneVersionMismatch, areaLabelAnchor, buildIndex, checkManifest, containerContents, keysForSelection, labelCandidates, representation, resolvePick, workMarkers, type Manifest, type ManifestNode, type SceneBinding } from './sceneIndex';
import { spareHighlights, workbookLabels } from './workbookScene';
import { withSpareTags } from './spareTags';

// Two synthetic QCs share one model version (same node keys) but have their own position/sub IDs (HIS01, B8).
const node = (key: string, kind: ManifestNode['kind'], extra: Partial<ManifestNode> = {}): ManifestNode => ({ key, kind, label: key, parentKey: null, classification: null, instancing: null, pickable: true, modes: ['overall', 'technical'], bounds: { min: [0, 0, 0], max: [1, 1, 1] }, ...extra });
const manifest: Manifest = {
  schemaVersion: 1, modelCode: 'cict-j526a-sts-scene', equipmentModelCode: 'CICT-J526A-STS', version: 1, revision: 20, units: 'm',
  asset: { file: 'scene.glb', sha256: 'a'.repeat(64), bytes: 10 }, bounds: { min: [-66, -1, -45], max: [76, 84, 45] },
  nodes: [
    node('container.machinery-house', 'container', { enclosure: true }),
    node('hoist.drive.motor.a', 'position', { parentKey: 'container.machinery-house', classification: { main: '01', sub: '011' }, modes: ['technical'], provenance: { kind: 'estimated', sources: [{ drawing: 'J526A0300', pdfPage: 1 }] } }),
    node('hoist.drive.motor.b', 'position', { parentKey: 'container.machinery-house', classification: { main: '01', sub: '011' }, modes: ['technical'] }),
    node('hoist.rope.main', 'position', { classification: { main: '01', sub: '015' }, bounds: { min: [0, 0, 0], max: [40, 0.03, 0.03] } }),
    node('electrical.plc.hotspot', 'hotspot', { parentKey: 'container.machinery-house', classification: { main: '05', sub: '051' } }),
    node('gantry.rail.waterside', 'decorative', { pickable: false }),
  ],
};
function tree(prefix: string): Hierarchy {
  const pos = (id: string, key: string, name: string, open = 0): TreePosition => ({ id: `${prefix}-${id}`, semanticKey: key, displayName: name, kind: 'serialized', state: 'active', visual: 'bound', nodeKey: key, openJobCount: open, current: { summary: '', unknown: true } });
  return { equipmentId: prefix, mains: [
    { instanceId: `${prefix}-m01`, code: '01', name: 'Hoist', openJobCount: 2, subs: [
      { instanceId: `${prefix}-s011`, code: '011', name: 'Hoist drive', openJobCount: 2, positions: [pos('pa', 'hoist.drive.motor.a', 'Main hoist motor A', 2), pos('pb', 'hoist.drive.motor.b', 'Main hoist motor B')] },
      { instanceId: `${prefix}-s015`, code: '015', name: 'Steel rope', openJobCount: 0, positions: [pos('rope', 'hoist.rope.main', 'Main hoist rope set')] },
    ] },
    { instanceId: `${prefix}-m05`, code: '05', name: 'Electrical', openJobCount: 0, subs: [{ instanceId: `${prefix}-s051`, code: '051', name: 'PLC', openJobCount: 0, positions: [] }] },
  ] };
}
function binding(prefix: string, extra: Partial<SceneBinding> = {}): SceneBinding {
  return {
    equipmentId: prefix, available: true, bindingId: `${prefix}-b`, bindingActivatedUtc: null, sceneModelVersionId: 'v1', modelCode: 'cict-j526a-sts-scene', version: 1, revision: 20, versionStatus: 'validated',
    assetUrl: '', manifestUrl: '', assetSha256: 'a'.repeat(64), assetBytes: 10, manifestSha256: 'b'.repeat(64),
    entries: [
      { nodeKey: 'hoist.drive.motor.a', partPositionId: `${prefix}-pa`, subInstanceId: null, source: 'exactKey' },
      { nodeKey: 'hoist.drive.motor.b', partPositionId: `${prefix}-pb`, subInstanceId: null, source: 'exactKey' },
      { nodeKey: 'hoist.rope.main', partPositionId: `${prefix}-rope`, subInstanceId: null, source: 'exactKey' },
      { nodeKey: 'electrical.plc.hotspot', partPositionId: null, subInstanceId: `${prefix}-s051`, source: 'exactKey' },
    ],
    noVisualPositionIds: [], issues: { assetsPromoted: true, unboundActivePositionIds: [], inactiveBoundPositionIds: [], newerVersion: null }, ...extra,
  };
}

describe('scene identity mapping', () => {
  it('uses the bound RTG tyre and shares one trolley area tint with clickable wheel tags', () => {
    const tyreKey = 'gantry.tyre.left.rear.outer';
    const areaKey = 'container.trolley';
    const rtgTree = tree('rtg1');
    const positions = rtgTree.mains[0]!.subs[0]!.positions;
    positions[0] = { ...positions[0]!, semanticKey: tyreKey, displayName: 'Gantry tyre 01' };
    const index = buildIndex(binding('rtg1', { entries: [
      { nodeKey: tyreKey, partPositionId: 'rtg1-pa', subInstanceId: null, source: 'exactKey' },
    ] }), { ...manifest, nodes: [node(tyreKey, 'position'), node(areaKey, 'container')] }, rtgTree);
    const wheels = [{ number: '01', kind: 'driving' }, { number: '03', kind: 'driven' }].map(({ number, kind }) => ({
      key: `major-component.${number}`, name: `Trolley wheel ${number} (${kind} wheel)`, positionId: `wheel-${number}`, workbookRow: 1,
      excel: true, major: true, tag: null, anchorKey: null,
    }));
    const group = { id: 'trolley', name: 'Trolley', anchorKey: areaKey, groups: [], items: wheels };
    const position = (id: string, displayName: string) => ({ id, displayName });
    const { spareFlags, spareTags } = spareHighlights(index, [
      { position: position('rtg1-pa', 'Gantry tyre 01'), flag: 'overdue' },
      { position: position('wheel-01', wheels[0]!.name), flag: 'overdue' },
      { position: position('wheel-03', wheels[1]!.name), flag: 'dueSoon' },
    ], [group]);
    expect([...spareFlags]).toEqual([[tyreKey, 'overdue'], [areaKey, 'overdue']]);
    expect(resolvePick(index, tyreKey)).toEqual({ kind: 'select', scope: 'part', targetId: 'rtg1-pa' });
    expect(resolvePick(index, areaKey)).toEqual({ kind: 'container', key: areaKey });
    expect(withSpareTags([{ id: group.id, keys: [areaKey], text: group.name, priority: 50, next: { grp: group.id } }],
      spareTags, null, 'key').filter(tag => tag.next?.part).map(tag => [tag.keys[0], tag.next?.part, tag.flag]))
      .toEqual([[tyreKey, 'rtg1-pa', 'overdue'], [areaKey, 'wheel-01', 'overdue'], [areaKey, 'wheel-03', 'dueSoon']]);
  });
  it('resolves the same node key to each equipment item\'s own position (shared geometry never shares history)', () => {
    const a = buildIndex(binding('qc1'), manifest, tree('qc1')), b = buildIndex(binding('qc2'), manifest, tree('qc2'));
    expect(resolvePick(a, 'hoist.drive.motor.a')).toEqual({ kind: 'select', scope: 'part', targetId: 'qc1-pa' });
    expect(resolvePick(b, 'hoist.drive.motor.a')).toEqual({ kind: 'select', scope: 'part', targetId: 'qc2-pa' });
  });
  it('selects a sub instance from a bound hotspot, never a container or decorative identity', () => {
    const ix = buildIndex(binding('qc1'), manifest, tree('qc1'));
    expect(resolvePick(ix, 'electrical.plc.hotspot')).toEqual({ kind: 'select', scope: 'sub', targetId: 'qc1-s051' });
    expect(resolvePick(ix, 'container.machinery-house')).toEqual({ kind: 'container', key: 'container.machinery-house' });
    expect(resolvePick(ix, 'gantry.rail.waterside').kind).toBe('none');
    expect(resolvePick(ix, 'not.in.manifest').kind).toBe('none');
  });
  it('focus keys: part = its node, sub = positions plus hotspots, main = union of its subs; equipment none', () => {
    const ix = buildIndex(binding('qc1'), manifest, tree('qc1'));
    expect(keysForSelection(ix, { scope: 'part', targetId: 'qc1-pa' })).toEqual(['hoist.drive.motor.a']);
    expect(keysForSelection(ix, { scope: 'sub', targetId: 'qc1-s011' })).toEqual(['hoist.drive.motor.a', 'hoist.drive.motor.b']);
    expect(keysForSelection(ix, { scope: 'sub', targetId: 'qc1-s051' })).toEqual(['electrical.plc.hotspot']);
    expect(keysForSelection(ix, { scope: 'main', targetId: 'qc1-m01' })).toEqual(['hoist.drive.motor.a', 'hoist.drive.motor.b', 'hoist.rope.main']);
    expect(keysForSelection(ix, { scope: 'part', targetId: 'qc2-pa' })).toEqual([]); // another equipment's ID is never focused
    expect(keysForSelection(ix, { scope: 'equipment', targetId: null })).toEqual([]);
  });
  it('a container lists the positions it contains, grouped by their own mechanism, without owning them', () => {
    const ix = buildIndex(binding('qc1'), manifest, tree('qc1'));
    const groups = containerContents(ix, 'container.machinery-house');
    expect(groups.map((g) => [g.main.code, g.positions.map((p) => p.id)])).toEqual([['01', ['qc1-pa', 'qc1-pb']]]);
  });
  it('reports binding entries whose node is missing or that name another equipment\'s record, instead of guessing', () => {
    const b = binding('qc1', { entries: [...binding('qc1').entries, { nodeKey: 'renamed.node', partPositionId: 'qc1-pa', subInstanceId: null, source: 'exactKey' }, { nodeKey: 'hoist.drive.motor.b', partPositionId: 'qc2-pb', subInstanceId: null, source: 'adminMapping' }] });
    const ix = buildIndex(b, manifest, tree('qc1'));
    expect(ix.issues.missingNodes).toEqual(['renamed.node']);
    expect(ix.issues.foreignTargets).toEqual(['hoist.drive.motor.b']);
    expect(resolvePick(ix, 'hoist.drive.motor.a')).toEqual({ kind: 'select', scope: 'part', targetId: 'qc1-pa' });
  });
  it('refuses a manifest of another version or checksum (no silent reassignment by order or name)', () => {
    expect(() => checkManifest(binding('qc1'), { ...manifest, version: 2 }, null)).toThrow(SceneVersionMismatch);
    expect(() => checkManifest(binding('qc1'), manifest, 'c'.repeat(64))).toThrow(SceneVersionMismatch);
    expect(() => checkManifest(binding('qc1'), { ...manifest, asset: { ...manifest.asset, sha256: 'd'.repeat(64) } }, null)).toThrow(SceneVersionMismatch);
    expect(() => checkManifest(binding('qc1'), manifest, 'b'.repeat(64))).not.toThrow();
  });
  it('open-work markers come from current open-job counts only, and labels follow the three label modes', () => {
    const ix = buildIndex(binding('qc1'), manifest, tree('qc1'));
    const work = workMarkers(ix); expect([...work]).toEqual([['hoist.drive.motor.a', 2]]);
    const sel = { scope: 'part' as const, targetId: 'qc1-pa' };
    const opts = { mode: 'technical' as const, area: null, work, showWork: true };
    expect(labelCandidates(ix, sel, { ...opts, labelMode: 'selected' }).map((c) => c.text)).toEqual(['Main hoist motor A']);
    const related = labelCandidates(ix, sel, { ...opts, labelMode: 'selection' });
    expect(related.map((c) => [c.text, c.selected, c.work])).toEqual([['Main hoist motor A', true, 2], ['Main hoist motor B', false, 0]]);
    const key = labelCandidates(ix, { scope: 'equipment', targetId: null }, { ...opts, mode: 'overall', labelMode: 'key' });
    expect(key.map((c) => c.text)).toEqual(['01 Hoist']); // Overall: key assemblies only; 05 is in Technical
    expect(labelCandidates(ix, { scope: 'equipment', targetId: null }, { ...opts, labelMode: 'key' }).map((c) => c.text)).toEqual(['01 Hoist', '05 Electrical']);
  });
  it('U2-C09: the spread M House and RTG Gantry labels sit on their own area containers; navigation and fit keys are unchanged', () => {
    const ix = buildIndex(binding('qc1'), manifest, tree('qc1'));
    const item = (key: string, positionId: string) => ({ key, name: key, positionId, excel: true, major: true, tag: null, workbookRow: 1, anchorKey: null });
    const groups: WorkbookGroup[] = [
      { id: 'm-mhouse', name: 'M House (Machinery House)', groups: [], items: [item('hoist.drive.motor.a', 'qc1-pa'), item('hoist.rope.main', 'qc1-rope')] },
      { id: 'm-trolley', name: 'Trolley', groups: [], items: [item('hoist.drive.motor.b', 'qc1-pb')] },
    ];
    const labels = workbookLabels(ix, groups, { scope: 'equipment', targetId: null }, 'key', new Map());
    const house = labels.find((label) => label.id === 'm-mhouse')!;
    expect(house.anchorKey).toBe('container.machinery-house'); // U1-C90 / D-244: the enclosure, not the 40 m rope or a motor
    expect(house.keys).toEqual(['hoist.drive.motor.a', 'hoist.rope.main']);
    expect(house.next).toEqual({ grp: 'm-mhouse' });
    expect(labels.find((label) => label.id === 'm-trolley')!.anchorKey).toBe('hoist.drive.motor.b');
    expect(areaLabelAnchor(ix, 'main:04')).toBeUndefined(); // the J526A gantry label keeps its member placement
    // U2-C45 / D-463: imported register groups have new IDs; the label anchor follows the mechanism name.
    const imported = workbookLabels(ix, [{ ...groups[0]!, id: '6f1c2d3e-0000-4000-8000-000000000001' },
      { id: '6f1c2d3e-0000-4000-8000-000000000002', name: 'Boom & Apex', groups: [], items: [item('hoist.drive.motor.b', 'qc1-pb')] }],
      { scope: 'equipment', targetId: null }, 'key', new Map());
    expect(imported.find((label) => label.text === 'M House (Machinery House)')!.anchorKey).toBe('container.machinery-house');
    expect(imported.find((label) => label.text === 'Boom & Apex')!.anchorKey).toBe('hoist.drive.motor.b'); // no A-frame in this fixture: member placement
    const withFrame = { equipmentModelCode: 'CICT-J526A-STS', nodes: new Map([['container.a-frame', { kind: 'container' }]]) } as unknown as Parameters<typeof areaLabelAnchor>[0];
    expect(areaLabelAnchor(withFrame, 'group:Boom & Apex')).toBe('container.a-frame');
    expect(areaLabelAnchor(withFrame, 'group:m-boom-apex')).toBe('container.a-frame');

    const rtgManifest: Manifest = { ...manifest, modelCode: 'cict-zp12-1874-rtg-provisional', equipmentModelCode: 'CICT-ZP12-1874-RTG-PROVISIONAL',
      nodes: [node('container.bogie.right.front', 'container'), node('gantry.tyre.right.front.outer', 'position', { parentKey: 'container.bogie.right.front', classification: { main: '04', sub: '044' } }),
        node('gantry.hydraulic-station.main', 'position', { classification: { main: '04', sub: '043' }, bounds: { min: [-12.9, 3.3, -4.1], max: [12.2, 4.3, 4.1] } })] };
    const pos = (id: string, key: string): TreePosition => ({ id, semanticKey: key, displayName: key, kind: 'serialized', state: 'active', visual: 'bound', nodeKey: key, openJobCount: 0, current: { summary: '', unknown: true } });
    const rtgTree: Hierarchy = { equipmentId: 'rtg1', mains: [{ instanceId: 'rtg1-m04', code: '04', name: 'Gantry', openJobCount: 0, subs: [
      { instanceId: 'rtg1-s044', code: '044', name: 'Tyres', openJobCount: 0, positions: [pos('rtg1-t', 'gantry.tyre.right.front.outer')] },
      { instanceId: 'rtg1-s043', code: '043', name: 'Steering', openJobCount: 0, positions: [pos('rtg1-h', 'gantry.hydraulic-station.main')] }] }] };
    const rtgBinding = binding('rtg1', { modelCode: rtgManifest.modelCode, entries: [
      { nodeKey: 'gantry.tyre.right.front.outer', partPositionId: 'rtg1-t', subInstanceId: null, source: 'exactKey' },
      { nodeKey: 'gantry.hydraulic-station.main', partPositionId: 'rtg1-h', subInstanceId: null, source: 'exactKey' }] });
    const rtg = buildIndex(rtgBinding, rtgManifest, rtgTree);
    const gantry = labelCandidates(rtg, { scope: 'equipment', targetId: null }, { mode: 'overall', labelMode: 'key', area: null, work: new Map(), showWork: true })
      .find((label) => label.text === '04 Gantry')!;
    expect(gantry.anchorKey).toBe('container.bogie.right.front'); // not mid-span above the yard (the hydraulic pipework spans the crane)
    expect(gantry.keys).toEqual(['gantry.tyre.right.front.outer', 'gantry.hydraulic-station.main']);
    expect(gantry.next).toEqual({ main: 'rtg1-m04' });
    expect(areaLabelAnchor(rtg, 'group:m-mhouse')).toBeUndefined();
  });
  it('qualifies estimated and approximate geometry honestly', () => {
    expect(representation(manifest.nodes[1]).text).toMatch(/Estimated geometry.*J526A0300 p\.1/);
    expect(representation(manifest.nodes[4]).badge).toBe('Approx.');
    expect(representation(undefined).text).toMatch(/No visual representation/);
  });
  it('add-job navigation keeps a group selection a group target and names a part only when one is selected', () => {
    const path = { m: { instanceId: 'm' }, s: { instanceId: 's' }, p: { id: 'p' } };
    expect(addJobLink('e', 'main', { m: path.m })).toBe('/eq/jobs/special?equipment=e&new=1&level=main&main=m');
    expect(addJobLink('e', 'sub', { m: path.m, s: path.s })).toBe('/eq/jobs/special?equipment=e&new=1&level=sub&main=m&sub=s');
    expect(addJobLink('e', 'part', path)).toBe('/eq/jobs/special?equipment=e&new=1&level=part&main=m&sub=s&part=p');
    expect(addJobLink('e', 'equipment', undefined)).toBe('/eq/jobs/special?equipment=e&new=1&level=equipment');
  });
});

// ---- component fallbacks (jsdom has no WebGL: the record-first fallback must keep the tree and the panel usable, VIS08)
const E = '11111111-1111-4111-8111-111111111111';
function session(features: string[]): Session {
  return { application: { code: 'eq-maintenance', pathBase: '/eq-maintenance', displayName: 'EQ & FAC Asset Management', apiVersion: 'v1' }, profile: { profileId: E, displayName: 'Test', userName: 'test', email: null }, roles: ['eq-maintenance:eq-team'], access: { policyVersion: 1, features, sections: [{ code: 'eq', tabs: ['fleet', 'jobs'] }], admin: false, noAccess: false, defaultLanding: '/eq/fleet' }, capabilities: {}, settings: { fleetRefreshSeconds: 60, sessionRefreshSeconds: 60, facDashboardRefreshSeconds: 60, businessTimeZone: 'Asia/Colombo' }, businessDate: '2026-11-22', serverTimeUtc: '2026-11-22T04:00:00Z' } as Session;
}
function mount(path: string, get: (path: string, signal?: AbortSignal) => Promise<unknown>, features = ['eq.fleet.view', 'eq.jobs.view', 'eq.work']) {
  const s = session(features); const work = { get, command: vi.fn() } as unknown as AdminClient; const ds: EqDataSource = { getSession: async () => s, work };
  const router = createMemoryRouter(buildRoutes(), { initialEntries: [path] });
  render(<DataSourceContext.Provider value={ds}><QueryClientProvider client={createEqQueryClient()}><RouterProvider router={router} /></QueryClientProvider></DataSourceContext.Provider>);
  return { router };
}
const detail = { id: E, code: 'QC01', name: null, type: 'QC', lifecycle: 'active', dataOrigin: 'developmentFixture', status: { current: 'readyForOps', sinceUtc: '2026-11-21T00:00:00Z', currentChangeId: E, reason: null, durationSeconds: 60 }, lastActivityUtc: '2026-11-22T00:00:00Z', model: { id: E, code: 'CICT-J526A-STS', name: 'J526A' }, scene: { available: true, bindingId: E, versionId: 'v1', reason: 'Verified model binding active.' } };
function get(path: string): unknown {
  if (path.endsWith('/scene')) return binding(E);
  if (path.endsWith('/hierarchy')) return tree(E);
  if (path.includes('/current-state/')) { const q = new URLSearchParams(path.split('?')[1] ?? ''); return { equipmentId: E, scope: q.get('scope') ?? 'equipment', targetId: q.get('targetId'), tab: path.split('/current-state/')[1]!.split('?')[0], rows: [], jobs: [], parameters: [], sourceReferences: { available: false, family: [], position: [] } }; }
  return detail;
}
beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', vi.fn(() => 1)); vi.stubGlobal('cancelAnimationFrame', vi.fn());
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200, headers: { 'content-type': 'application/json' } })));
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('QC view in the equipment page', () => {
  it('restores the workbook tree and filters each tab inside the selected group', async () => {
    const fixture = tree(E);
    const groups: WorkbookGroup[] = [{
      id: 'm-mhouse', name: 'M House (Machinery House)', groups: [{
        id: 'g-hoist', name: 'Hoist Drive', groups: [], items: [
          { key: 'hoist.drive.motor.a', name: 'Workbook Motor A', positionId: `${E}-pa`, excel: true, major: true, tag: null, workbookRow: 8, anchorKey: null },
          { key: 'hoist.drive.motor.b', name: 'Additional Motor B', positionId: `${E}-pb`, excel: false, major: false, tag: null, workbookRow: null, anchorKey: null },
        ],
      }], items: [],
    }];
    const calls = vi.fn(async (path: string) => {
      if (path.endsWith('/hierarchy')) return { ...fixture, workbook: groups };
      const response = get(path);
      if (!path.includes('targetId=g-hoist')) return response;
      return {
        ...(response as object),
        rows: [
          { position: { id: 'a', displayName: 'Spare Alpha' }, serialNumber: 'SER-A', condition: 'original' },
          { position: { id: 'b', displayName: 'Spare Beta' }, serialNumber: 'SER-B', condition: 'original' },
        ],
        jobs: [{ id: 'a', number: 'EQ-01', title: 'Inspect couplings' }, { id: 'b', number: 'EQ-02', title: 'Change oil' }],
        componentPositions: [{ id: 'a', name: 'Trolley bearing' }, { id: 'b', name: 'Brake motor' }],
        parameters: [{ code: 'one', label: 'Trolley gauge', value: 30, observations: [] }, { code: 'two', label: 'Hoist speed', value: 50, observations: [] }],
      };
    });
    const { router } = mount(`/eq/equipment/${E}?view=flat&panel=maintenance`, calls, ['eq.fleet.view', 'eq.jobs.view']);
    await screen.findByLabelText('Search spare parts');
    // U1-C89: Mechanisms starts collapsed behind its toggle.
    expect((document.getElementById('equipment-mechanisms') as HTMLElement).hidden).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Mechanisms' }));
    expect(screen.queryByLabelText(/Excel items only/)).toBeNull();
    expect(screen.queryByText('Additional Motor B')).toBeNull();
    // U1 tree (prototype views-equipment.js): groups stay folded until opened; the twist opens without selecting.
    const twist = (id: string) => document.querySelector(`[data-node-id="${id}"] > .ti > .twist`) as HTMLElement;
    fireEvent.click(twist('m-mhouse'));
    fireEvent.click(twist('g-hoist'));
    expect(screen.getByText('Additional Motor B')).toBeTruthy();
    expect(router.state.location.search).not.toContain('grp=');
    expect(screen.getByText('Workbook Motor A')).toBeTruthy();
    fireEvent.click(screen.getByText('Hoist Drive'));
    await screen.findByText('Spare Alpha', { selector: '.sp-line-name' });
    expect(router.state.location.search).toContain('grp=g-hoist');
    expect(screen.getByRole('navigation', { name: 'Selection breadcrumb' }).textContent).toContain('Hoist Drive');
    expect(screen.getByRole('link', { name: 'Open equipment in Jobs' }).getAttribute('href')).toMatch(new RegExp(`equipment=${E}$`)); // a workbook group opens the equipment (prototype wording)
    fireEvent.change(screen.getByLabelText('Search spare parts'), { target: { value: 'ser-a' } });
    expect(screen.queryByText('Spare Beta')).toBeNull();
    expect(screen.getByText('Spare Alpha', { selector: '.sp-line-name' })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Special/Projects' }));
    fireEvent.change(await screen.findByLabelText('Search special jobs and projects'), { target: { value: 'EQ-02' } }); // U1-C39: one compact search below the tabs
    expect(screen.queryByText('Inspect couplings')).toBeNull();
    expect(screen.getByText('Change oil')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Technical data' }));
    fireEvent.change(await screen.findByLabelText('Search technical data'), { target: { value: 'trolley' } });
    expect(screen.queryByText('Hoist speed')).toBeNull();
    expect(screen.queryByText('Brake motor')).toBeNull();
    expect(screen.getByText('Trolley gauge')).toBeTruthy();
    expect(screen.getByText('Trolley bearing')).toBeTruthy();
    fireEvent.click(screen.getByText('Workbook Motor A'));
    await waitFor(() => expect(router.state.location.search).toContain(`part=${E}-pa`));
    expect(screen.getByRole('link', { name: 'Open in Jobs' }).getAttribute('href')).toBe(`/eq/jobs/spare-parts?equipment=${E}&part=${E}-pa`);
    expect(screen.queryByText('Trolley bearing')).toBeNull();
  });

  it('opens the U1 Details drawer for narrow screens and closes it with Close details or Escape', async () => {
    // Below 1280 px the U1 stylesheet shows the crane panel only as an open drawer (prototype views-equipment.js "Details").
    const calls = vi.fn(async (p: string) => get(p)); mount(`/eq/equipment/${E}`, calls);
    const open = await screen.findByRole('button', { name: 'Details' });
    const panel = document.getElementById('equipment-details') as HTMLElement;
    expect(open.getAttribute('aria-controls')).toBe('equipment-details');
    expect(panel.classList.contains('open')).toBe(false);
    fireEvent.click(open);
    expect(panel.classList.contains('open')).toBe(true);
    expect(open.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Close details' }));
    expect(panel.classList.contains('open')).toBe(false);
    expect(document.activeElement).toBe(open);
    fireEvent.click(open);
    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(panel.classList.contains('open')).toBe(false);
  });

  it('without WebGL keeps the tree, breadcrumbs, panel and scoped Jobs/Add-job links usable', async () => {
    const calls = vi.fn(async (p: string) => get(p)); const { router } = mount(`/eq/equipment/${E}?part=${E}-pa`, calls);
    await screen.findByText(/WebGL is unavailable/);
    expect(document.querySelectorAll('canvas').length).toBe(0);
    expect(screen.getByRole('link', { name: 'Open in Jobs' }).getAttribute('href')).toBe(`/eq/jobs/spare-parts?equipment=${E}&part=${E}-pa`);
    // U1-C21/C51: "Add special job here" in the Projects/Special tab opens the add dialog pre-filled with the selected part.
    fireEvent.click(screen.getByRole('tab', { name: 'Special/Projects' }));
    fireEvent.click((await screen.findByText('Add special job here', {}, { timeout: 3000 })).closest('button')!);
    expect((within(await screen.findByRole('dialog', { name: 'Add special job' })).getByRole('radio', { name: 'Part position' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    // Breadcrumb main -> sub -> part; choosing the sub crumb narrows the URL selection to the group (no part kept).
    fireEvent.click(screen.getByRole('button', { name: '011 Hoist drive' }));
    await waitFor(() => expect(router.state.location.search).toContain(`sub=${E}-s011`));
    expect(router.state.location.search).not.toContain('part=');
    fireEvent.click(screen.getByRole('tab', { name: 'Special/Projects' })); // a new selection reopens the default Spare part status tab
    fireEvent.click((await screen.findByText('Add special job here', {}, { timeout: 3000 })).closest('button')!);
    expect((within(await screen.findByRole('dialog', { name: 'Add special job' })).getByRole('radio', { name: 'Submechanism' }) as HTMLInputElement).checked).toBe(true);
    expect(calls.mock.calls.every(([p]) => !p.includes('/history'))).toBe(true);
  });
  it('shows an honest reason for an equipment item without an active binding and never loads a model', async () => {
    const calls = vi.fn(async (p: string) => p.endsWith('/scene') ? { equipmentId: E, available: false, reason: 'noActiveBinding', message: 'No active model binding for this equipment. Equipment records remain available.' } : get(p));
    mount(`/eq/equipment/${E}`, calls);
    await screen.findByText(/No active model binding/);
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
  it('management sees no add-job action', async () => {
    mount(`/eq/equipment/${E}?main=${E}-m01`, async (p: string) => get(p), ['eq.fleet.view', 'eq.jobs.view']);
    await screen.findByRole('link', { name: 'Open in Jobs' });
    expect(screen.queryByRole('link', { name: /Add special job/ })).toBeNull();
  });
});
