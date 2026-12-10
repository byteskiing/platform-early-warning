import * as THREE from 'three';
import {
  GasificationUnitId,
  ProjectedMarkerCoord,
  TwinFocusLevel,
} from '../../../../contracts/scene-controller.contract';
import { EO_PLANT_ANCHORS } from '../plant/plantZoneRegistry';
import { UNIT_MARKER_ANCHORS } from '../units/gasification/gasificationPipesAndParticles';

const tmpVec = new THREE.Vector3();

export function computeProjectedMarkers(
  focusLevel: TwinFocusLevel,
  activeCam: THREE.Camera,
): ProjectedMarkerCoord[] {
  activeCam.updateMatrixWorld();
  const coords: ProjectedMarkerCoord[] = [];

  if (focusLevel === 'factory') {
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
