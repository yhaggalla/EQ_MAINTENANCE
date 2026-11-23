import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { sharedRendererTextures } from './viewerCore';

// Repair-U2b (VIS10/N2): three.js binds one module-level DFG LUT texture to every renderer's PBR materials; each renderer subscribes a
// 'dispose' listener to it. The viewer finds that texture through its renderer's material properties and dispatches 'dispose' on it
// after renderer.dispose(), so no disposed renderer stays subscribed.
describe('shared renderer textures', () => {
  it('finds the dfgLUT texture bound through material uniforms, once', () => {
    const lut = new THREE.DataTexture(new Uint16Array(16 * 16 * 2), 16, 16); lut.name = 'DFG_LUT';
    const pbr1 = new THREE.MeshStandardMaterial(), pbr2 = new THREE.MeshStandardMaterial(), basic = new THREE.MeshBasicMaterial();
    const props = new Map<object, unknown>([[pbr1, { uniforms: { dfgLUT: { value: lut } } }], [pbr2, { uniforms: { dfgLUT: { value: lut } } }], [basic, { uniforms: { diffuse: { value: new THREE.Color() } } }]]);
    const renderer = { properties: { get: (o: object) => props.get(o) ?? {} } } as unknown as Pick<THREE.WebGLRenderer, 'properties'>;
    expect([...sharedRendererTextures(renderer, [pbr1, pbr2, basic, new THREE.MeshStandardMaterial()])]).toEqual([lut]);
  });

  it("dispatching 'dispose' lets every subscribed renderer listener unsubscribe (three.js WebGLTextures behaviour)", () => {
    const lut = new THREE.DataTexture(new Uint16Array(16 * 16 * 2), 16, 16);
    const released: number[] = [];
    const subscribe = (renderer: number) => { const onDispose = (e: { target: THREE.Texture }) => { e.target.removeEventListener('dispose', onDispose); released.push(renderer); }; lut.addEventListener('dispose', onDispose); return onDispose; };
    const listeners = [subscribe(1), subscribe(2), subscribe(3)];
    lut.dispose();
    expect(released).toEqual([1, 2, 3]);
    expect(listeners.some((fn) => lut.hasEventListener('dispose', fn))).toBe(false);
  });
});
