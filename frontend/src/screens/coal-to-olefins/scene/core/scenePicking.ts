import * as THREE from 'three';
import {
  GasificationUnitId,
  PickedEquipmentEvent,
  TwinFocusLevel,
} from '../../../../contracts/scene-controller.contract';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UnitSubScene, resolveUnitPickInfo } from '../units/gasification/gasificationPipesAndParticles';
import { zoneOfObject } from './sceneEmphasis';

export interface HoverResult {
  hoveredTarget: string | null;
  emphasisChanged: boolean;
}

const HAZARD_NAME_RE = /^(UNIT|PLANT|EOEC)-HAZARD-/;

/** 射线穿透扫描上限：跳过不可解析命中的最大检查数 */
const MAX_PICK_SCAN = 12;

type UnitPickInfo = ReturnType<typeof resolveUnitPickInfo>;

/**
 * 射线穿透扫描：合并网格（PIPE-MERGED/STEEL-MERGED/EQUIPAUX-MERGED 等）无法解析设备时
 * 继续检查后续命中，取第一个可解析的设备；同时记录首个命中的 eoZone 分区，
 * 供装置层级悬停在管线/钢架上时回退触发分区高亮。
 */
function scanUnitHits(hits: THREE.Intersection[], scene: THREE.Scene): { info: UnitPickInfo; firstZone: string | undefined } {
  const firstZone = hits.length ? zoneOfObject(hits[0].object) : undefined;
  for (const hit of hits.slice(0, MAX_PICK_SCAN)) {
    const info = resolveUnitPickInfo(hit.object, scene);
    if (info) return { info, firstZone };
  }
  return { info: null, firstZone };
}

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
    const isGasPlant = zoneName === 'P3-气化装置';
    const nextHover = isGasPlant ? 'gasification' : zoneName;
    const prevGasPlant = prevHovered === 'gasification' || prevHovered === 'P3-气化装置';
    return { hoveredTarget: nextHover, emphasisChanged: isGasPlant !== prevGasPlant };
  }

  if (focusLevel !== 'factory' && unit && unitCamera) {
    // 装置层级与单元层级均渲染气化装置3D图（unit 场景），拾取逻辑一致
    raycaster.setFromCamera(mouseNDC, unitCamera);
    const targets = collectUnitPickTargets(unit.scene);
    const hits = raycaster.intersectObjects(targets, false);
    const { info, firstZone } = scanUnitHits(hits, unit.scene);
    // 装置层级 hover 返回分区 id（首个命中网格的 eoZone 优先，管线/钢架上也能触发分区高亮），
    // 单元层级返回设备位号（穿透扫描取第一个可解析设备，避免被前方管线挡住）
    const nextHover =
      focusLevel === 'plant' ? (firstZone ?? info?.unitId ?? null) : (info?.equipCode ?? null);
    renderer.domElement.style.cursor = nextHover ? 'pointer' : '';
    return { hoveredTarget: nextHover, emphasisChanged: nextHover !== prevHovered };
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

  if (focusLevel !== 'factory' && unit && unitCamera) {
    const isPlantLevel = focusLevel === 'plant';
    raycaster.setFromCamera(mouseNDC, unitCamera);
    const targets = collectUnitPickTargets(unit.scene);
    const hits = raycaster.intersectObjects(targets, false);
    // 点击与 hover 使用同一穿透扫描：命中合并网格时继续找其后第一个可解析设备
    const { info } = scanUnitHits(hits, unit.scene);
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
