import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GasificationUnitId, SceneLayerVisibility, SceneTelemetryStats } from '../../../../contracts/scene-controller.contract';
import { disposeObject3D } from './geometryHelpers';
import { PlantHighlightManager } from './plantHighlight';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UnitSubScene } from '../units/gasification/gasificationPipesAndParticles';
import { applyUnitZoneClipping } from '../units/gasification/unitZoneIsolation';

export function readSceneStats(
  renderer: THREE.WebGLRenderer | null,
  fps: number,
  paused: boolean,
  disposed: boolean,
): SceneTelemetryStats {
  return {
    drawCalls: renderer?.info.render.calls ?? 0,
    triangles: renderer?.info.render.triangles ?? 0,
    geometries: renderer?.info.memory.geometries ?? 0,
    textures: renderer?.info.memory.textures ?? 0,
    fps,
    paused,
    disposed,
  };
}

export function applySubSceneVisibility(
  plant: PlantSubScene | null,
  unit: UnitSubScene | null,
  layers: SceneLayerVisibility,
  hazardActive: boolean,
  unitDetailLod: boolean,
  renderer: THREE.WebGLRenderer | null,
  isolatedUnit: GasificationUnitId | null = null,
): void {
  if (plant) {
    plant.padsGrp.visible = layers.pads;
    plant.pipeGrp.visible = layers.pipeline;
    plant.flowsGrp.visible = layers.flow;
    plant.hazardGroup.visible = layers.hazard && hazardActive;
    plant.scene.traverse((o) => {
      if (!o.userData.eoManaged) return;
      const l = o.userData.eoLayer as string | undefined;
      if (l === 'equipment') o.visible = layers.equipment;
      else if (l === 'pipeline') o.visible = layers.pipeline;
      else if (l === 'flow') o.visible = layers.flow;
      else if (l === 'hazard') o.visible = layers.hazard && hazardActive;
    });
  }
  if (unit) {
    const gasZoneVisible = !isolatedUnit || isolatedUnit === 'gas';
    // 管线/流向锥/场设（地坪、道路、围栏）：common 保留（管线按分区棱柱截断）
    const zoneOk = (z: string | undefined) => !isolatedUnit || z === undefined || z === 'common' || z === isolatedUnit;
    // 设备/辅件/钢架/阀门：common 一律隐藏（除气化分区外其他地面设备不保留）
    const zoneOkStrict = (z: string | undefined) => !isolatedUnit || z === isolatedUnit;
    const filterBin = (bin: THREE.Object3D, layerVisible: boolean, ok = zoneOk) => {
      bin.visible = layerVisible;
      bin.children.forEach((m) => {
        m.visible = layerVisible && ok(m.userData.eoZone as string | undefined);
      });
    };
    filterBin(unit.binStru, layers.equipment);
    filterBin(unit.binSteel, layers.steel, zoneOkStrict);
    filterBin(unit.binAux, layers.equipment, zoneOkStrict);
    filterBin(unit.binPipe, layers.pipeline);
    filterBin(unit.flowGroup, layers.flow);
    unit.flowPtsGroup.visible = layers.flow && gasZoneVisible;
    unit.intPtsGroup.visible = unit.devs.R1201.state === 'interior' && layers.flow && gasZoneVisible;
    unit.hazardGroup.visible = layers.hazard && hazardActive && gasZoneVisible;
    unit.scene.children.forEach((child) => {
      if (
        child === unit.binStru ||
        child === unit.binSteel ||
        child === unit.binAux ||
        child === unit.binPipe ||
        child === unit.flowGroup ||
        child === unit.flowPtsGroup ||
        child === unit.intPtsGroup ||
        child === unit.hazardGroup
      ) {
        return;
      }
      const z = child.userData.eoZone as string | undefined;
      const steel = child.userData.eoSteel === true;
      const site = child.userData.eoSite === true;
      // 灯光无几何体、无分区归属，不参与分区/图层过滤，否则场景失去光照
      if ((child as THREE.Light).isLight) return;
      if (child.name.startsWith('ZONE-')) child.visible = layers.pads && zoneOk(z);
      else if (child.name.startsWith('VALVE-')) child.visible = layers.pipeline && zoneOkStrict(z);
      else if (steel) child.visible = layers.steel && zoneOkStrict(z);
      else if (site) child.visible = zoneOk(z);
      else if (z !== undefined) child.visible = zoneOkStrict(z);
    });
    unit.refreshInspection(unitDetailLod, layers.equipment, gasZoneVisible);
    // 分区裁剪：截断超出分区包围盒的管线等几何
    applyUnitZoneClipping(unit.scene, isolatedUnit);
  }
  if (renderer) {
    renderer.shadowMap.needsUpdate = true;
  }
}

export const MAX_BACKING_DIM = 3840;

export function resolveSafePixelRatio(
  w: number,
  h: number,
  renderer?: THREE.WebGLRenderer | null,
): number {
  const baseDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  const gl = renderer?.getContext?.();
  const glLimit = typeof gl?.getParameter === 'function'
    ? Number(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE)) || MAX_BACKING_DIM
    : MAX_BACKING_DIM;
  const maxDim = Math.max(1, Math.min(MAX_BACKING_DIM, glLimit));
  const maxSide = Math.max(w, h, 1);
  return maxSide * baseDpr > maxDim ? Math.max(0.25, maxDim / maxSide) : baseDpr;
}

export function syncCamerasViewport(
  container: HTMLElement | null,
  renderer: THREE.WebGLRenderer | null,
  plantCamera: THREE.PerspectiveCamera | null,
  unitCamera: THREE.OrthographicCamera | null,
  unitFrustum: number,
): boolean {
  if (!container || !renderer || !plantCamera || !unitCamera) return false;
  if (renderer.getContext?.()?.isContextLost?.()) return false;
  const w = Math.max(container.clientWidth, 1);
  const h = Math.max(container.clientHeight, 1);
  const nextDpr = resolveSafePixelRatio(w, h, renderer);
  const curDpr = renderer.getPixelRatio?.();
  const dom = renderer.domElement;
  if (
    dom &&
    typeof dom.width === 'number' &&
    typeof dom.height === 'number' &&
    curDpr === nextDpr &&
    dom.width === Math.floor(w * nextDpr) &&
    dom.height === Math.floor(h * nextDpr)
  ) {
    return false;
  }
  const aspect = w / h;
  if (curDpr !== nextDpr) renderer.setPixelRatio(nextDpr);
  renderer.setSize(w, h, false);
  plantCamera.aspect = aspect;
  plantCamera.updateProjectionMatrix();
  unitCamera.left = (-unitFrustum * aspect) / 2;
  unitCamera.right = (unitFrustum * aspect) / 2;
  unitCamera.top = unitFrustum / 2;
  unitCamera.bottom = -unitFrustum / 2;
  unitCamera.updateProjectionMatrix();
  return true;
}

export function disposeTwinResources(
  renderer: THREE.WebGLRenderer | null,
  controls: OrbitControls | null,
  plantHighlight: PlantHighlightManager,
  plant: PlantSubScene | null,
  unit: UnitSubScene | null,
): void {
  if (renderer) {
    renderer.domElement.parentNode?.removeChild(renderer.domElement);
  }
  controls?.dispose();
  plantHighlight.dispose();
  if (plant) {
    disposeObject3D(plant.scene);
    plant.dispose();
  }
  if (unit) {
    applyUnitZoneClipping(unit.scene, null);
    disposeObject3D(unit.scene);
    unit.dispose();
  }
  if (renderer) {
    renderer.dispose();
    renderer.forceContextLoss?.();
  }
}
