import * as THREE from 'three';

export interface SceneLightingOptions {
  fogColor?: number;
  fogNear: number;
  fogFar: number;
  sunPos: [number, number, number];
  sunShadowBounds: {
    near: number;
    far: number;
    left: number;
    right: number;
    top: number;
    bottom: number;
  };
  fillPos: [number, number, number];
}

/**
 * Configures balanced architectural/diorama lighting:
 * restrained hemisphere fill + strong neutral key sun for crisp shadow contrast,
 * plus a gentle cool opposite fill so shaded faces keep form without washing out.
 */
export function applyStudioLighting(scene: THREE.Scene, opts: SceneLightingOptions): void {
  scene.fog = new THREE.Fog(opts.fogColor ?? 0x26303b, opts.fogNear, opts.fogFar);

  const hemi = new THREE.HemisphereLight(0xdce4ee, 0x363e4a, 0.68);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xf6f9ff, 4.0);
  sun.position.set(...opts.sunPos);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = opts.sunShadowBounds.near;
  sun.shadow.camera.far = opts.sunShadowBounds.far;
  sun.shadow.camera.left = opts.sunShadowBounds.left;
  sun.shadow.camera.right = opts.sunShadowBounds.right;
  sun.shadow.camera.top = opts.sunShadowBounds.top;
  sun.shadow.camera.bottom = opts.sunShadowBounds.bottom;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x9ab0c8, 0.48);
  fill.position.set(...opts.fillPos);
  scene.add(fill);
}
