import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cloneMaterial, spareTintFor, type LabelCandidate } from './viewerCore';
import { withSpareTags, type SpareTag } from './spareTags';

describe('model spare name tags (U2-C32)', () => {
  const tags: SpareTag[] = [
    { key: 'trolley.wheel.a', positionId: 'p-wheel', name: 'Trolley wheel position A', flag: 'overdue' },
    { key: 'boom.rope', positionId: 'p-rope', name: 'Boom hoist rope set', flag: 'dueSoon' },
  ];
  const area: LabelCandidate = { id: 'm1', keys: ['a', 'b'], text: 'Trolley', priority: 50, next: { main: 'm1' } };

  it('adds a clickable tag per flagged part that selects the part', () => {
    const out = withSpareTags([area], tags, new Set(), 'key');
    expect(out).toHaveLength(3);
    const wheel = out.find(c => c.keys[0] === 'trolley.wheel.a')!;
    expect(wheel).toMatchObject({ text: 'Trolley wheel position A', flag: 'overdue', next: { part: 'p-wheel' }, priority: 60 });
    expect(out.find(c => c.keys[0] === 'boom.rope')!.flag).toBe('dueSoon');
  });

  it('flags the part\'s own label instead of adding a second one, and leaves the selected part alone', () => {
    const own: LabelCandidate = { id: 'trolley.wheel.a', keys: ['trolley.wheel.a'], text: 'Trolley wheel position A', priority: 50, next: { part: 'p-wheel' } };
    const out = withSpareTags([own], tags, new Set(['boom.rope']), 'selection');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ flag: 'overdue', priority: 60 });
  });

  it('shows no tags with "Selected only" labels', () => {
    expect(withSpareTags([area], tags, new Set(), 'selected')).toEqual([area]);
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
