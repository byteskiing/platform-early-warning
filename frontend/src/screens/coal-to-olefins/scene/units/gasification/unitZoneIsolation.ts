import * as THREE from 'three';
import { GasificationUnitId } from '../../../../../contracts/scene-controller.contract';

/** 气化装置六分区包围盒（与 ZONE- 地坪一致）：左上制浆、左下磨煤、中上气化、中下闪蒸、右上变换、右下灰水 */
interface ZoneRect {
  id: GasificationUnitId;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

const ZONE_RECTS: ZoneRect[] = [
  { id: 'slurry', minX: -49, maxX: -17, minZ: -27, maxZ: -5 },
  { id: 'coal', minX: -49, maxX: -17, minZ: 6, maxZ: 30 },
  // 气化分区向中心扩张到 z=1：锁斗/渣斗/冲洗水罐等归入气化单元（与 ZONE-气化区 地坪一致）
  { id: 'gas', minX: -14, maxX: 18, minZ: -30, maxZ: 1 },
  { id: 'flash', minX: -13, maxX: 17, minZ: 5, maxZ: 27 },
  { id: 'shift', minX: 20, maxX: 48, minZ: -28, maxZ: -4 },
  { id: 'water', minX: 18, maxX: 48, minZ: 5, maxZ: 31 },
];

const ZONE_PAD_ZONE_BY_NAME: Record<string, GasificationUnitId> = {
  'ZONE-磨煤区': 'coal',
  'ZONE-制浆区': 'slurry',
  'ZONE-气化区': 'gas',
  'ZONE-闪蒸区': 'flash',
  'ZONE-变换单元区': 'shift',
  'ZONE-灰水区': 'water',
};

const COMMON_PREFIX_RE = /^(GROUND-|UF-|STRU-界区围栏|EQUIPAUX-|LAYERS-)/;
/** 跨区长管线（如氧气线：缓冲罐→烧嘴，包围盒中心落在西侧）强制归入气化分区，隔离时按棱柱截断保留进界段 */
const GAS_NAMED_RE = /^(FLOW-主流程粒子|FLOW-内部粒子|UNIT-HAZARD-|PIPE-氧气线)/;
/** 钢架图层对象（框架/塔架/管架等）：界区围栏属场景设施，不随钢架图层隐藏 */
const STEEL_NAME_RE = /^(?!STRU-界区围栏)STRU-/;
/** 场景设施（地坪/道路/界区围栏/照明等）：单元隔离时始终保留，其余 common 设备隐藏 */
const SITE_NAME_RE = /^(GROUND-|UF-|STRU-界区围栏)/;

export type UnitZone = GasificationUnitId | 'common';

export interface UnitViewCamera {
  target: [number, number, number];
  dist: number;
  zoom: number;
}

/** 进入单元后的分区聚焦相机（中上气化分区应呈现气化炉 R1201 与洗气塔 T1301） */
export const UNIT_ZONE_CAMERAS: Record<GasificationUnitId, UnitViewCamera> = {
  gas: { target: [2, 12, -12], dist: 190, zoom: 1.8 },
  slurry: { target: [-33, 8, -14], dist: 190, zoom: 1.8 },
  coal: { target: [-33, 8, 18], dist: 190, zoom: 1.8 },
  flash: { target: [2, 7, 16], dist: 190, zoom: 1.8 },
  shift: { target: [34, 9, -16], dist: 190, zoom: 1.8 },
  water: { target: [33, 8, 19], dist: 190, zoom: 1.8 },
};

function resolveZoneOfTop(child: THREE.Object3D): UnitZone {
  const padZone = ZONE_PAD_ZONE_BY_NAME[child.name];
  if (padZone) return padZone;
  if (GAS_NAMED_RE.test(child.name)) return 'gas';
  if (COMMON_PREFIX_RE.test(child.name)) return 'common';
  const box = new THREE.Box3().setFromObject(child);
  if (box.isEmpty()) return 'common';
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  for (const rect of ZONE_RECTS) {
    if (cx >= rect.minX && cx <= rect.maxX && cz >= rect.minZ && cz <= rect.maxZ) return rect.id;
  }
  return 'common';
}

/** 为单元场景每个场景直接子对象标注分区（eoZone）、钢架（eoSteel）与场设（eoSite）归属 */
export function assignUnitZones(scene: THREE.Scene): void {
  scene.updateMatrixWorld(true);
  scene.children.forEach((child) => {
    child.userData.eoZone = resolveZoneOfTop(child);
    child.userData.eoSteel = STEEL_NAME_RE.test(child.name);
    child.userData.eoSite = SITE_NAME_RE.test(child.name);
  });
}

/* ---------- 分区裁剪：单元隔离时把超出分区包围盒的几何（管线/流向锥）截断 ---------- */

const zoneClipPlanes = new Map<GasificationUnitId, THREE.Plane[]>();
const clippedMaterials = new Set<THREE.Material>();
const unclippedCloneCache = new Map<THREE.Material, THREE.Material>();
/** 公共分区中的跨区管线/流向锥/阀门：隔离时按分区棱柱截断 */
const PIPELIKE_NAME_RE = /^(PIPE|FLOW|VALVE-)/;

function getZoneClipPlanes(id: GasificationUnitId): THREE.Plane[] | null {
  let planes = zoneClipPlanes.get(id);
  if (!planes) {
    const rect = ZONE_RECTS.find((r) => r.id === id);
    if (!rect) return null;
    planes = [
      new THREE.Plane(new THREE.Vector3(-1, 0, 0), rect.maxX),
      new THREE.Plane(new THREE.Vector3(1, 0, 0), -rect.minX),
      new THREE.Plane(new THREE.Vector3(0, 0, -1), rect.maxZ),
      new THREE.Plane(new THREE.Vector3(0, 0, 1), -rect.minZ),
    ];
    zoneClipPlanes.set(id, planes);
  }
  return planes;
}

function zoneOfObject(o: THREE.Object3D): string | undefined {
  let cur: THREE.Object3D | null = o;
  while (cur) {
    const z = cur.userData?.eoZone as string | undefined;
    if (typeof z === 'string') return z;
    cur = cur.parent;
  }
  return undefined;
}

/**
 * 单元隔离时对该分区材质应用分区包围盒裁剪平面，超出分区的管线等几何在边界处截断；
 * 公共管线/流向锥（跨区连管）同样截断到分区棱柱内，而地坪/道路/钢构等公共设施保持完整；
 * 与裁剪材质共享的非裁剪对象克隆为未裁剪材质，避免被误裁。
 * isolatedUnit 为 null 时还原全部材质。
 */
export function applyUnitZoneClipping(scene: THREE.Scene, isolatedUnit: GasificationUnitId | null): void {
  if (!isolatedUnit) {
    clippedMaterials.forEach((m) => {
      m.clippingPlanes = null;
    });
    clippedMaterials.clear();
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.userData.eoBaseMat) return;
      mesh.material = mesh.userData.eoBaseMat as THREE.Material;
      delete mesh.userData.eoBaseMat;
    });
    unclippedCloneCache.forEach((clone) => clone.dispose());
    unclippedCloneCache.clear();
    return;
  }
  const planes = getZoneClipPlanes(isolatedUnit);
  if (!planes) return;
  scene.updateMatrixWorld(true);
  // 第一遍：收集需要裁剪的材质（分区对象 + 公共管线/流向锥），与遍历顺序无关
  const entries: Array<{ mesh: THREE.Mesh; mats: THREE.Material[]; clip: boolean }> = [];
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const zone = zoneOfObject(mesh);
    const clip =
      zone === isolatedUnit ||
      ((zone === 'common' || zone === undefined) && PIPELIKE_NAME_RE.test(mesh.name));
    entries.push({ mesh, mats, clip });
  });
  entries.forEach(({ mesh, mats, clip }) => {
    if (clip) {
      mats.forEach((m) => {
        if (!m) return;
        m.clippingPlanes = planes;
        m.clipShadows = true;
        clippedMaterials.add(m);
      });
      return;
    }
    for (let i = 0; i < mats.length; i++) {
      const m = mats[i];
      if (!m || !clippedMaterials.has(m)) continue;
      let clone = unclippedCloneCache.get(m);
      if (!clone) {
        clone = m.clone();
        clone.clippingPlanes = null;
        unclippedCloneCache.set(m, clone);
      }
      if (!mesh.userData.eoBaseMat) mesh.userData.eoBaseMat = mesh.material;
      if (Array.isArray(mesh.material)) {
        const next = (mesh.material as THREE.Material[]).slice();
        next[i] = clone;
        mesh.material = next;
      } else {
        mesh.material = clone;
      }
    }
  });
}
