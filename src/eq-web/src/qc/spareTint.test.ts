import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cloneMaterial, QcViewer, spareTintFor, type LabelCandidate } from './viewerCore';
import { withSpareTags, type SpareTag } from './spareTags';

describe('model spare name tags (U2-C32)', () => {
  const tags: SpareTag[] = [
    { key: 'trolley.wheel.a', positionId: 'p-wheel', name: 'Trolley wheel position A', flag: 'overdue' },
    { key: 'boom.rope', positionId: 'p-rope', name: 'Boom hoist rope set', flag: 'dueSoon' },
  ];
  const area: LabelCandidate = { id: 'm1', keys: ['a', 'b'], text: 'Trolley', priority: 50, next: { main: 'm1' } };

  it('adds a clickable tag per flagged part that selects the part', () => {
    const out = withSpareTags([area], tags, null, 'key');
    expect(out).toHaveLength(3);
    const wheel = out.find(c => c.keys[0] === 'trolley.wheel.a')!;
    expect(wheel).toMatchObject({ text: 'Trolley wheel position A', flag: 'overdue', next: { part: 'p-wheel' }, priority: 60, allowHidden: true });
    expect(out.find(c => c.keys[0] === 'boom.rope')!.flag).toBe('dueSoon');
  });

  it('flags the part\'s own label instead of adding a second one, and leaves the selected part alone', () => {
    const own: LabelCandidate = { id: 'trolley.wheel.a', keys: ['trolley.wheel.a'], text: 'Trolley wheel position A', priority: 50, next: { part: 'p-wheel' } };
    const out = withSpareTags([own], tags, 'p-rope', 'selection');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ flag: 'overdue', priority: 60, allowHidden: true });
  });

  it('shows no tags with "Selected only" labels', () => {
    expect(withSpareTags([area], tags, null, 'selected')).toEqual([area]);
  });

  it('lays out 36 clickable tags from hidden manifest bounds in Overall without clipping them at 30, and honours isolation', () => {
    const camera = new THREE.PerspectiveCamera(45, 2, 0.1, 100);
    camera.position.z = 10;
    camera.updateMatrixWorld();
    const labelLayer = document.createElement('div');
    const hiddenTags = Array.from({ length: 36 }, (_, index): SpareTag => ({ key: 'inside', positionId: `p-${index}`, name: `Internal part ${index}`, flag: index % 2 ? 'dueSoon' : 'overdue' }));
    const viewer = Object.assign(Object.create(QcViewer.prototype) as object, {
      perspective: camera, labelLayer, renderer: { domElement: { clientWidth: 930, clientHeight: 580 } },
      labelsOn: true, mode: 'overall', isolate: null, anchorCache: new Map(),
      nodeByKey: new Map([['inside', { bounds: { min: [-1, -1, -1], max: [1, 1, 1] } }]]),
      objByKey: new Map([['inside', new THREE.Object3D()]]), isoVisible: () => false,
      boundsOf: () => null, labelCandidates: withSpareTags([], hiddenTags, null, 'selection'),
    });
    const layout = Reflect.get(viewer, 'layoutLabels');
    Reflect.apply(layout, viewer, []);
    expect(labelLayer.querySelectorAll('.qc-label.hidden-in-mode[data-flag]')).toHaveLength(36);
    expect(labelLayer.querySelectorAll('.qc-leaders line').length).toBeGreaterThan(0);
    // U2-C60 (D-511): no "Technical" word on hidden-part labels; the dashed class and the flag stay.
    const first = labelLayer.querySelector<HTMLElement>('.qc-label.hidden-in-mode[data-flag]')!;
    expect(labelLayer.querySelectorAll('.qc-badge')).toHaveLength(0);
    expect(labelLayer.textContent).not.toContain('Technical');
    expect(first.querySelector('.qc-flag')?.textContent).toMatch(/^(Overdue|Due soon)$/);
    Reflect.set(viewer, 'isolate', 'container.other');
    Reflect.apply(layout, viewer, []);
    expect(labelLayer.querySelectorAll('.qc-label')).toHaveLength(0);
  });

  it('keeps explicit badges and work counts on a hidden-part label but adds no "Technical" word (U2-C60)', () => {
    const camera = new THREE.PerspectiveCamera(45, 2, 0.1, 100);
    camera.position.z = 10;
    camera.updateMatrixWorld();
    const labelLayer = document.createElement('div');
    const cands: LabelCandidate[] = [
      { id: 'plain', keys: ['inside'], text: 'Internal part', priority: 50, allowHidden: true, next: { part: 'p-1' } },
      { id: 'approx', keys: ['inside'], text: 'Approximate part', priority: 40, allowHidden: true, badge: 'Approx.', work: 2, next: { part: 'p-2' } },
    ];
    const viewer = Object.assign(Object.create(QcViewer.prototype) as object, {
      perspective: camera, labelLayer, renderer: { domElement: { clientWidth: 930, clientHeight: 580 } },
      labelsOn: true, mode: 'overall', isolate: null, anchorCache: new Map(),
      nodeByKey: new Map([['inside', { bounds: { min: [-1, -1, -1], max: [1, 1, 1] } }]]),
      objByKey: new Map([['inside', new THREE.Object3D()]]), isoVisible: () => false,
      boundsOf: () => null, labelCandidates: cands,
    });
    Reflect.apply(Reflect.get(viewer, 'layoutLabels'), viewer, []);
    const plain = labelLayer.querySelector<HTMLElement>('.qc-label[data-id="plain"]')!;
    const approx = labelLayer.querySelector<HTMLElement>('.qc-label[data-id="approx"]')!;
    expect(plain.classList.contains('hidden-in-mode')).toBe(true);
    expect(plain.textContent).toBe('Internal part');
    expect(plain.title).toBe('Internal part (inside; opens in Technical mode)');
    expect(approx.querySelector('.qc-badge')?.textContent).toBe('Approx.');
    expect(approx.querySelector('.qc-work')?.textContent).toBe('2');
    expect(labelLayer.textContent).not.toContain('Technical');
  });
});

describe('model spare tints', () => {
  it('maps only overdue and due-soon flags to the model colours', () => {
    expect(spareTintFor('overdue', false)).toBe('#F4A3A8');
    expect(spareTintFor('dueSoon', false)).toBe('#F6D27A');
    for (const flag of ['ok', 'notRecorded', null, undefined]) expect(spareTintFor(flag, false)).toBeUndefined();
  });

  it('suppresses spare tint on selected geometry so the blue highlight wins', () => {
    expect(spareTintFor('overdue', true)).toBeUndefined();
    expect(spareTintFor('dueSoon', true)).toBeUndefined();
    expect(spareTintFor('overdue', false)).toBe('#F4A3A8');
  });

  it('starts material variants with empty userData so cached _hi/_ghost variants are never copied as plain objects', () => {
    const base = new THREE.MeshStandardMaterial();
    base.userData._hi = new THREE.MeshStandardMaterial();
    base.userData._ghost = new THREE.MeshStandardMaterial();
    const variant = cloneMaterial(base);
    expect(variant.userData).toEqual({});
    expect(() => variant.dispose()).not.toThrow();
  });
});
