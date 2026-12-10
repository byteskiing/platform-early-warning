import * as THREE from 'three';
import {
  GasificationUnitId,
  PickedEquipmentEvent,
  TwinFocusLevel,
} from '../../../../contracts/scene-controller.contract';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UnitSubScene, resolveUnitPickInfo } from '../units/gasification/gasificationPipesAndParticles';

export interface HoverResult {
  hoveredTarget: string | null;
  emphasisChanged: boolean;
}

const HAZARD_NAME_RE = /^(UNIT|PLANT|EOEC)-HAZARD-/;

function isPickExcluded(obj: THREE.Object3D): boolean {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return true;
    if (cur.userData?.noPick === true) return true;
    if (cur.name && HAZARD_NAME_RE.test(cur.name)) return true;
    cur = cur.parent;
  }
  return false;
}

function collectUnitPickTargets(unitScene: THREE.Scene): THREE.Object3D[] {
  const targets: THREE.Object3D[] = [];
  unitScene.traverseVisible((o) => {
    if (((o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh) && !isPickExcluded(o)) {
      targets.push(o);
    }
  });
  return targets;
}

export function resolveSceneHover(
  focusLevel: TwinFocusLevel,
  mouseNDC: THREE.Vector2,
  raycaster: THREE.Raycaster,
  renderer: THREE.WebGLRenderer,
  plant: PlantSubScene | null,
  unit: UnitSubScene | null,
  plantCamera: THREE.PerspectiveCamera | null,
  unitCamera: THREE.OrthographicCamera | null,
  prevHovered: string | null,
): HoverResult {
  if (focusLevel === 'factory' && plant && plantCamera) {
    raycaster.setFromCamera(mouseNDC, plantCamera);
    const hits = raycaster.intersectObjects(plant.zoneProxyMeshes, false);
    const zoneName = hits.length ? (hits[0].object.userData.zoneName as string) : null;
    if (zoneName && plant.zoneBoxes.has(zoneName)) {
      plant.hoverBox3.copy(plant.zoneBoxes.get(zoneName)!);
      plant.hoverBox.visible = true;
      renderer.domElement.style.cursor = 'pointer';
    } else {
      plant.hoverBox.visible = false;
      renderer.domElement.style.cursor = '';
    }
    const nextHover = zoneName === 'P3-气化装置' ? 'gasification' : zoneName;
    return { hoveredTarget: nextHover, emphasisChanged: false };
  }

  if (focusLevel === 'plant' && plant && plantCamera) {
    plant.hoverBox.visible = false;
    raycaster.setFromCamera(mouseNDC, plantCamera);
    const hits = raycaster.intersectObjects(
      plant.plantPickables.filter((o) => !isPickExcluded(o)),
      false,
    );
    const nextUnit = hits.length ? ((hits[0].object.userData.eoUnit as GasificationUnitId) ?? null) : null;
    renderer.domElement.style.cursor = nextUnit ? 'pointer' : '';
    return { hoveredTarget: nextUnit, emphasisChanged: nextUnit !== prevHovered };
  }

  if (focusLevel !== 'factory' && unit && unitCamera) {
    // 装置层级与单元层级均渲染气化装置3D图（unit 场景），拾取逻辑一致
    raycaster.setFromCamera(mouseNDC, unitCamera);
    const targets = collectUnitPickTargets(unit.scene);
    const hits = raycaster.intersectObjects(targets, false);
    const info = hits.length ? resolveUnitPickInfo(hits[0].object, unit.scene) : null;
    const nextHover = info?.equipCode ?? null;
    renderer.domElement.style.cursor = nextHover ? 'pointer' : '';
    return { hoveredTarget: nextHover, emphasisChanged: false };
  }

  return { hoveredTarget: prevHovered, emphasisChanged: false };
}

export interface ClickAction {
  kind:
    | 'enter-plant'
    | 'focus-zone'
    | 'reset'
    | 'pick-equipment'
    | 'enter-unit'
    | 'none';
  zoneName?: string;
  unitId?: GasificationUnitId;
  equipment?: PickedEquipmentEvent;
}

export function resolveSceneClick(
  clientX: number,
  clientY: number,
  focusLevel: TwinFocusLevel,
  mouseNDC: THREE.Vector2,
  raycaster: THREE.Raycaster,
  plant: PlantSubScene | null,
  unit: UnitSubScene | null,
  plantCamera: THREE.PerspectiveCamera | null,
  unitCamera: THREE.OrthographicCamera | null,
): ClickAction {
  if (focusLevel === 'factory' && plant && plantCamera) {
    raycaster.setFromCamera(mouseNDC, plantCamera);
    const hits = raycaster.intersectObjects(plant.zoneProxyMeshes, false);
    if (!hits.length) return { kind: 'reset' };
    const zoneName = hits[0].object.userData.zoneName as string;
    if (zoneName === 'P3-气化装置') {
      return { kind: 'enter-plant', zoneName };
    }
    return { kind: 'focus-zone', zoneName };
  }

  if (focusLevel === 'plant' && plant && plantCamera) {
    raycaster.setFromCamera(mouseNDC, plantCamera);
    const hits = raycaster.intersectObjects(
      plant.plantPickables.filter((o) => !isPickExcluded(o)),
      false,
    );
    if (!hits.length) return { kind: 'reset' };
    const hitObj = hits[0].object;
    const equipCode = hitObj.userData.eoEquipCode as 'R1201' | 'T1301' | 'X1301' | null;
    const unitId = (hitObj.userData.eoUnit as GasificationUnitId | null) ?? null;
    if (equipCode) {
      return {
        kind: 'pick-equipment',
        equipment: {
          equipCode,
          meshName: hitObj.name || equipCode,
          unitId: 'gas',
          screenX: clientX,
          screenY: clientY,
        },
      };
    }
    if (unitId) {
      return { kind: 'enter-unit', unitId };
    }
    return { kind: 'reset' };
  }

  if (focusLevel !== 'factory' && unit && unitCamera) {
    const isPlantLevel = focusLevel === 'plant';
    raycaster.setFromCamera(mouseNDC, unitCamera);
    const targets = collectUnitPickTargets(unit.scene);
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length) return { kind: isPlantLevel ? 'reset' : 'none' };
    const info = resolveUnitPickInfo(hits[0].object, unit.scene);
    if (!info) return { kind: isPlantLevel ? 'reset' : 'none' };
    if (isPlantLevel && info.equipCode !== 'R1201' && info.equipCode !== 'T1301' && info.equipCode !== 'X1301') {
      // 装置层级点击其他分区设备 → 进入对应单元
      return { kind: 'enter-unit', unitId: info.unitId };
    }
    if (info.valveRoot) {
      info.valveRoot.userData.open = !info.valveRoot.userData.open;
      const body = info.valveRoot.userData.body as THREE.Mesh | undefined;
      const wh = info.valveRoot.userData.wh as THREE.Object3D | undefined;
      if (body) body.material = info.valveRoot.userData.open ? unit.mat.black : unit.mat.red;
      if (wh) wh.rotateZ(Math.PI / 2);
    }
    return {
      kind: 'pick-equipment',
      equipment: {
        equipCode: info.equipCode,
        meshName: info.meshName,
        unitId: info.unitId,
        screenX: clientX,
        screenY: clientY,
      },
    };
  }

  return { kind: 'none' };
}
