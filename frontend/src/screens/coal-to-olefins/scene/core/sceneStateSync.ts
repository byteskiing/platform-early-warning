import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { SceneLayerVisibility } from '../../../../contracts/scene-controller.contract';
import { disposeObject3D } from './geometryHelpers';
import { PlantHighlightManager } from './plantHighlight';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UnitSubScene } from '../units/gasification/gasificationPipesAndParticles';

export function applySubSceneVisibility(
  plant: PlantSubScene | null,
  unit: UnitSubScene | null,
  layers: SceneLayerVisibility,
  hazardActive: boolean,
  unitDetailLod: boolean,
  renderer: THREE.WebGLRenderer | null,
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
    unit.binStru.visible = layers.equipment;
    unit.binAux.visible = layers.equipment;
    unit.binPipe.visible = layers.pipeline;
    unit.flowGroup.visible = layers.flow;
    unit.flowPtsGroup.visible = layers.flow;
    unit.hazardGroup.visible = layers.hazard && hazardActive;
    unit.intPtsGroup.visible = unit.devs.R1201.state === 'interior' && layers.flow;
    unit.scene.traverse((o) => {
      if (o.name.startsWith('ZONE-')) o.visible = layers.pads;
      else if (o.name.startsWith('VALVE-')) o.visible = layers.pipeline;
    });
    unit.refreshInspection(unitDetailLod, layers.equipment);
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
    disposeObject3D(unit.scene);
    unit.dispose();
  }
  if (renderer) {
    renderer.dispose();
    renderer.forceContextLoss?.();
  }
}
