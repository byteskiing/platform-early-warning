import * as THREE from 'three';
import {
  GasificationUnitId,
  ProjectedMarkerCoord,
  TwinFocusLevel,
} from '../../../../contracts/scene-controller.contract';
import { EO_PLANT_ANCHORS } from '../plant/plantZoneRegistry';
import { UNIT_MARKER_ANCHORS, resolveUnitPickInfo } from '../units/gasification/gasificationPipesAndParticles';

const tmpVec = new THREE.Vector3();

/** Use the same top-level groups and equipment keys as ray picking. Built once per scene. */
export function equipmentAnchors(scene: THREE.Scene): Map<string, THREE.Vector3> {
  const boxes = new Map<string, THREE.Box3>();
  for (const group of scene.children) {
    const info = resolveUnitPickInfo(group, scene);
    if (!info || info.valveRoot) continue;
    const box = boxes.get(info.equipCode) ?? new THREE.Box3();
    box.expandByObject(group);
    boxes.set(info.equipCode, box);
  }
  const anchors = new Map<string, THREE.Vector3>();
  for (const [key, box] of boxes) {
    if (!box.isEmpty()) anchors.set(key, box.getCenter(new THREE.Vector3()).setY(box.max.y));
  }
  return anchors;
}

export function computeProjectedMarkers(
  focusLevel: TwinFocusLevel,
  activeCam: THREE.Camera,
  equipment?: Map<string, THREE.Vector3>,
): ProjectedMarkerCoord[] {
  activeCam.updateMatrixWorld();
  const coords: ProjectedMarkerCoord[] = [];

  if (focusLevel === 'unit' && equipment) {
    for (const [id, point] of equipment) {
      tmpVec.copy(point).project(activeCam);
      coords.push({
        id,
        xRatio: Math.round((tmpVec.x + 1) * 5000) / 10000,
        yRatio: Math.round((1 - tmpVec.y) * 5000) / 10000,
        visible: tmpVec.z >= -1 && tmpVec.z <= 1,
      });
    }
  } else if (focusLevel === 'factory') {
    (Object.keys(EO_PLANT_ANCHORS) as Array<keyof typeof EO_PLANT_ANCHORS>).forEach((id) => {
      const a = EO_PLANT_ANCHORS[id];
      tmpVec.set(a[0], a[1], a[2]).project(activeCam);
      const visible = tmpVec.z >= -1 && tmpVec.z <= 1;
      coords.push({
        id: `plant-${id}`,
        xRatio: Math.round((tmpVec.x + 1) * 0.5 * 10000) / 10000,
        yRatio: Math.round((1 - tmpVec.y) * 0.5 * 10000) / 10000,
        visible,
      });
    });
  } else {
    // 装置层级与单元层级均渲染气化装置3D图，标牌使用单元场景锚点
    (Object.keys(UNIT_MARKER_ANCHORS) as GasificationUnitId[]).forEach((id) => {
      const a = UNIT_MARKER_ANCHORS[id];
      tmpVec.set(a[0], a[1], a[2]).project(activeCam);
      const visible = tmpVec.z >= -1 && tmpVec.z <= 1;
      coords.push({
        id,
        xRatio: Math.round((tmpVec.x + 1) * 0.5 * 10000) / 10000,
        yRatio: Math.round((1 - tmpVec.y) * 0.5 * 10000) / 10000,
        visible,
      });
    });
  }

  return coords;
}
