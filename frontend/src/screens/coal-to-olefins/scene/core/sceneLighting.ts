import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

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
 * Configures bright architectural/diorama lighting:
 * high-key hemisphere fill, neutral key sun with crisp shadows,
 * balanced opposite fill light, and subtle studio IBL intensity.
 */
export function applyStudioLighting(scene: THREE.Scene, opts: SceneLightingOptions): void {
  scene.fog = new THREE.Fog(opts.fogColor ?? 0x263240, opts.fogNear, opts.fogFar);
  scene.environmentIntensity = 0.42;

  const hemi = new THREE.HemisphereLight(0xf3f7fc, 0x98a4b2, 1.45);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 4.4);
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

  const fill = new THREE.DirectionalLight(0xc8d6e6, 1.35);
  fill.position.set(...opts.fillPos);
  scene.add(fill);
}

/**
 * Generates one shared PMREM studio environment texture so matte and satin surfaces
 * receive soft multi-directional bounce instead of reflecting black.
 */
export function applySceneEnvironment(
  renderer: THREE.WebGLRenderer,
  ...scenes: THREE.Scene[]
): THREE.WebGLRenderTarget | null {
  if (typeof renderer.getContext !== 'function') return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const roomEnv = new RoomEnvironment();
  const envTarget = pmrem.fromScene(roomEnv, 0.04);
  roomEnv.dispose();
  pmrem.dispose();
  for (const scene of scenes) {
    scene.environment = envTarget.texture;
  }
  return envTarget;
}
