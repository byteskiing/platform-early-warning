import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GasificationUnitId, TwinFocusLevel } from '../../../../contracts/scene-controller.contract';
import { resolveSafePixelRatio } from './sceneStateSync';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UNIT_ZONE_CAMERAS, UnitViewCamera } from '../units/gasification/unitZoneIsolation';
import {
  UNIT_CAMERA_PRESETS,
  UnitCameraPreset,
  UnitSubScene,
} from '../units/gasification/gasificationPipesAndParticles';

export const PLANT_ISO_ELEV = 0.611;
export const PLANT_ISO_AZ = 0.628;
export const PLANT_ISO_DIR = new THREE.Vector3(
  Math.cos(PLANT_ISO_ELEV) * Math.cos(PLANT_ISO_AZ),
  Math.sin(PLANT_ISO_ELEV),
  Math.cos(PLANT_ISO_ELEV) * Math.sin(PLANT_ISO_AZ),
);
export const HOME_TARGET = new THREE.Vector3(0, 4, 0);
export const HOME_DIST = 480;

export const UNIT_FRUSTUM = 108;
export const UNIT_ISO_DIR = new THREE.Vector3(
  Math.cos(Math.PI / 6) * Math.cos(Math.PI / 4),
  Math.sin(Math.PI / 6),
  Math.cos(Math.PI / 6) * Math.sin(Math.PI / 4),
);

const IDLE_FRAME_INTERVAL_MS = 1000 / 30;
// Allow small variations around the display's refresh timestamp.
const IDLE_FRAME_TOLERANCE_MS = 1;

export function nextIdleFrameDeadline(now: number, deadline: number): number | null {
  if (now + IDLE_FRAME_TOLERANCE_MS < deadline) return null;
  if (deadline === 0 || now - deadline >= IDLE_FRAME_INTERVAL_MS) return now + IDLE_FRAME_INTERVAL_MS;
  return deadline + IDLE_FRAME_INTERVAL_MS;
}

export function createSceneRenderer(host: HTMLElement): THREE.WebGLRenderer {
  const w = Math.max(host.clientWidth, 1);
  const h = Math.max(host.clientHeight, 1);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.localClippingEnabled = true;
  renderer.setPixelRatio(resolveSafePixelRatio(w, h, renderer));
  renderer.setSize(w, h, false);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';
  host.appendChild(renderer.domElement);
  return renderer;
}

export function createSceneCamerasAndControls(
  w: number,
  h: number,
  domElement: HTMLElement,
): {
  plantCamera: THREE.PerspectiveCamera;
  unitCamera: THREE.OrthographicCamera;
  controls: OrbitControls;
} {
  const aspect = w / h;
  const plantCamera = new THREE.PerspectiveCamera(38, aspect, 10, 3000);
  plantCamera.position.copy(HOME_TARGET).addScaledVector(PLANT_ISO_DIR, HOME_DIST);

  const unitCamera = new THREE.OrthographicCamera(
    (-UNIT_FRUSTUM * aspect) / 2,
    (UNIT_FRUSTUM * aspect) / 2,
    UNIT_FRUSTUM / 2,
    -UNIT_FRUSTUM / 2,
    1,
    900,
  );
  const overview = UNIT_CAMERA_PRESETS.overview;
  unitCamera.position.set(...overview.target).addScaledVector(UNIT_ISO_DIR, overview.dist);
  unitCamera.lookAt(...overview.target);
  unitCamera.zoom = overview.zoom;
  unitCamera.updateProjectionMatrix();

  const controls = new OrbitControls(plantCamera, domElement);
  controls.target.copy(HOME_TARGET);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.minDistance = 180;
  controls.maxDistance = 900;
  controls.maxPolarAngle = 1.5;

  return { plantCamera, unitCamera, controls };
}

// Use the real framebuffer so shader variants match the visible pass. A single pixel
// also exercises buffer uploads and the shadow pass without shading the full viewport.
export function warmUnitOverview(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.OrthographicCamera) {
  const scissor = renderer.getScissor(new THREE.Vector4());
  const enabled = renderer.getScissorTest();
  try {
    renderer.setScissor(0, 0, 1, 1);
    renderer.setScissorTest(true);
    renderer.render(scene, camera);
  } finally {
    renderer.setScissor(scissor);
    renderer.setScissorTest(enabled);
    renderer.shadowMap.needsUpdate = true;
  }
}

export function stepPlantSceneFrame(
  plant: PlantSubScene,
  plantCamera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  goalTarget: THREE.Vector3,
  goalDist: number,
  focusing: boolean,
  flowVisible: boolean,
  elapsed: number,
): boolean {
  let stillFocusing = focusing;
  if (stillFocusing) {
    controls.target.lerp(goalTarget, 0.07);
    const cur = plantCamera.position.distanceTo(controls.target);
    plantCamera.position.copy(controls.target).addScaledVector(PLANT_ISO_DIR, cur + (goalDist - cur) * 0.07);
    if (controls.target.distanceTo(goalTarget) < 0.5 && Math.abs(cur - goalDist) < 0.5) {
      stillFocusing = false;
    }
  }
  if (flowVisible) {
    const pulse = 0.85 + 0.25 * Math.sin(elapsed * 3.2);
    Object.values(plant.flow).forEach((m) => {
      m.emissiveIntensity = pulse;
    });
  }
  plant.flameMat.emissiveIntensity = 1.2 + 0.3 * Math.sin(elapsed * 6.3) + 0.1 * Math.sin(elapsed * 11.7);
  plant.flameMesh.scale.set(
    1 + 0.1 * Math.sin(elapsed * 9.1),
    1 + 0.22 * Math.sin(elapsed * 7.3),
    1 + 0.1 * Math.sin(elapsed * 8.2),
  );
  plant.steamCones.forEach((s, i) => {
    const b = 1 + 0.14 * Math.sin(elapsed * 1.6 + i * 2.1);
    s.scale.set(b, 1 + 0.1 * Math.sin(elapsed * 1.3 + i), b);
  });
  controls.update();
  return stillFocusing;
}

export function stepUnitSceneFrame(
  unit: UnitSubScene,
  unitCamera: THREE.OrthographicCamera,
  controls: OrbitControls,
  dt: number,
  elapsed: number,
  flowVisible: boolean,
  equipVisible: boolean,
  prevLod: boolean,
  gasZoneVisible = true,
): boolean {
  unit.agit.rotation.y += dt * 1.25;
  unit.agit2.rotation.y += dt * 1.25;
  unit.rake.rotation.y += dt * 0.25;
  unit.hoist.position.x = 2.5 + 3.0 * Math.sin(elapsed * 0.3);

  const nextLod = unitCamera.zoom >= 1.6;
  if (nextLod !== prevLod) {
    unit.refreshInspection(nextLod, equipVisible, gasZoneVisible);
  }
  if (flowVisible) unit.updateFlowParticles(dt);
  if (unit.intPtsGroup.visible) unit.updateInteriorParticles(dt);
  controls.update();
  return nextLod;
}

export function applyCameraForFocus(
  level: TwinFocusLevel,
  controls: OrbitControls | null,
  plantCamera: THREE.PerspectiveCamera | null,
  unitCamera: THREE.OrthographicCamera | null,
  goalTarget: THREE.Vector3,
  selectedUnit: GasificationUnitId = 'gas',
): { goalDist: number; focusing: boolean } {
  if (!controls || !plantCamera || !unitCamera) {
    return { goalDist: HOME_DIST, focusing: false };
  }
  if (level === 'unit' || level === 'plant') {
    // 装置层级（气化装置全貌）与单元层级（分区聚焦）都渲染气化装置3D图（正交相机）
    controls.object = unitCamera;
    controls.minDistance = 0;
    controls.maxDistance = Infinity;
    controls.minZoom = 0.4;
    controls.maxZoom = 5;
    controls.maxPolarAngle = 1.45;
    const preset: UnitViewCamera =
      level === 'unit' ? UNIT_ZONE_CAMERAS[selectedUnit] : UNIT_CAMERA_PRESETS.overview;
    controls.target.set(preset.target[0], preset.target[1], preset.target[2]);
    unitCamera.position.copy(controls.target).addScaledVector(UNIT_ISO_DIR, preset.dist);
    unitCamera.zoom = preset.zoom;
    unitCamera.updateProjectionMatrix();
    controls.update();
    return { goalDist: HOME_DIST, focusing: false };
  }
  controls.object = plantCamera;
  controls.minZoom = 0;
  controls.maxZoom = Infinity;
  controls.maxDistance = 900;
  controls.maxPolarAngle = 1.5;
  controls.minDistance = 180;
  goalTarget.copy(HOME_TARGET);
  return { goalDist: HOME_DIST, focusing: true };
}

export function applyUnitCameraPreset(
  preset: UnitCameraPreset,
  unit: UnitSubScene,
  unitCamera: THREE.OrthographicCamera,
  controls: OrbitControls,
  unitDetailLod: boolean,
  equipVisible: boolean,
  flowVisible: boolean,
  cameraOverride?: UnitViewCamera,
): void {
  const v = cameraOverride ?? UNIT_CAMERA_PRESETS[preset];
  controls.target.set(v.target[0], v.target[1], v.target[2]);
  unitCamera.position.copy(controls.target).addScaledVector(UNIT_ISO_DIR, v.dist);
  unitCamera.zoom = v.zoom;
  unitCamera.updateProjectionMatrix();
  controls.update();

  if (preset === 'overview') {
    (['R1201', 'T1301', 'X1301'] as const).forEach((k) => { unit.devs[k].state = 'exterior'; });
  } else if (preset === 'chillerInterior') unit.devs.R1201.state = 'translucent';
  else if (preset === 'scrubberInterior') unit.devs.T1301.state = 'translucent';
  else if (preset === 'venturi') unit.devs.X1301.state = 'translucent';

  unit.refreshInspection(unitDetailLod, equipVisible);
  unit.intPtsGroup.visible = unit.devs.R1201.state === 'interior' && flowVisible;
}
