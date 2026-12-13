import type { ProjectedMarkerCoord } from '../../../contracts/scene-controller.contract';

// A label can remain visible at the edge when its projected anchor is just outside the camera.
export function isMarkerInBounds(coord: ProjectedMarkerCoord | undefined): coord is ProjectedMarkerCoord {
  return !!coord?.visible &&
    coord.xRatio >= -0.05 && coord.xRatio <= 1.05 &&
    coord.yRatio >= -0.05 && coord.yRatio <= 1.05;
}
