import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GasificationUnitId, SceneLayerVisibility } from '../../../../contracts/scene-controller.contract';
import { disposeObject3D } from './geometryHelpers';
import { PlantHighlightManager } from './plantHighlight';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UnitSubScene } from '../units/gasification/gasificationPipesAndParticles';
import { applyUnitZoneClipping } from '../units/gasification/unitZoneIsolation';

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
    const zoneOk = (z: string | undefined) => !isolatedUnit || z === undefined || z === 'common' || z === isolatedUnit;
    const filterBin = (bin: THREE.Object3D, layerVisible: boolean) => {
      bin.visible = layerVisible;
      bin.children.forEach((m) => {
        m.visible = layerVisible && zoneOk(m.userData.eoZone as string | undefined);
      });
    };
    filterBin(unit.binStru, layers.equipment);
    filterBin(unit.binSteel, layers.steel);
    filterBin(unit.binAux, layers.equipment);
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
      if (child.name.startsWith('ZONE-')) child.visible = layers.pads && zoneOk(z);
      else if (child.name.startsWith('VALVE-')) child.visible = layers.pipeline && zoneOk(z);
      else if (steel) child.visible = layers.steel && zoneOk(z);
      else if (z !== undefined) child.visible = zoneOk(z);
    });
    unit.refreshInspection(unitDetailLod, layers.equipment, gasZoneVisible);
    // 分区裁剪：截断超出分区包围盒的管线等几何
    applyUnitZoneClipping(unit.scene, isolatedUnit);
  }
  if (renderer) {
    renderer.shadowMap.needsUpdate = true;
  }
}

export function syncCamerasViewport(
  container: HTMLElement | null,
  renderer: THREE.WebGLRenderer | null,
  plantCamera: THREE.PerspectiveCamera | null,
  unitCamera: THREE.OrthographicCamera | null,
  unitFrustum: number,
): void {
  if (!container || !renderer || !plantCamera || !unitCamera) return;
  const w = Math.max(container.clientWidth, 1);
  const h = Math.max(container.clientHeight, 1);
  const aspect = w / h;
  renderer.setSize(w, h, false);
  plantCamera.aspect = aspect;
  plantCamera.updateProjectionMatrix();
  unitCamera.left = (-unitFrustum * aspect) / 2;
  unitCamera.right = (unitFrustum * aspect) / 2;
  unitCamera.top = unitFrustum / 2;
  unitCamera.bottom = -unitFrustum / 2;
  unitCamera.updateProjectionMatrix();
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
