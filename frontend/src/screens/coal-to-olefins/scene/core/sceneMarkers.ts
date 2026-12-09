import * as THREE from 'three';
import {
  GasificationUnitId,
  ProjectedMarkerCoord,
  TwinFocusLevel,
} from '../../../../contracts/scene-controller.contract';
import { EO_PLANT_ANCHORS, EO_UNITS } from '../plant/plantZoneRegistry';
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
  } else if (focusLevel === 'plant') {
    (Object.keys(EO_UNITS) as GasificationUnitId[]).forEach((id) => {
      const a = EO_UNITS[id].anchor;
      tmpVec.set(a[0], a[1], a[2]).project(activeCam);
      const visible = tmpVec.z >= -1 && tmpVec.z <= 1;
      coords.push({
        id,
        xRatio: Math.round((tmpVec.x + 1) * 0.5 * 10000) / 10000,
        yRatio: Math.round((1 - tmpVec.y) * 0.5 * 10000) / 10000,
        visible,
      });
    });
  } else {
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
