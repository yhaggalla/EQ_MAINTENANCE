import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { cloneMaterial, spareTintFor } from './viewerCore';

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
