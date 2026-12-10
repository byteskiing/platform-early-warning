import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface MergeStats {
  mergedMeshes: number;
  sourceMeshes: number;
  skippedNaN: number;
}

function hasNaNPositions(geo: THREE.BufferGeometry): boolean {
  const posAttr = geo.getAttribute('position');
  if (!posAttr) return true;
  const arr = posAttr.array;
  for (let i = 0; i < arr.length; i++) {
    if (Number.isNaN(arr[i])) return true;
  }
  return false;
}

function normalizeGeometriesForMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry[] {
  if (geos.length === 0) return [];
  const normalized = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const commonAttrs = new Set<string>(Object.keys(normalized[0].attributes));
  for (let i = 1; i < normalized.length; i++) {
    const keys = Object.keys(normalized[i].attributes);
    for (const k of Array.from(commonAttrs)) {
      if (!keys.includes(k)) {
        commonAttrs.delete(k);
      }
    }
  }
  for (const g of normalized) {
    for (const k of Object.keys(g.attributes)) {
      if (!commonAttrs.has(k)) {
        g.deleteAttribute(k);
      }
    }
  }
  return normalized;
}

function safeMerge(geos: THREE.BufferGeometry[]): THREE.BufferGeometry | null {
  if (geos.length === 0) return null;
  if (geos.length === 1) return geos[0];
  const normalized = normalizeGeometriesForMerge(geos);
  const merged = mergeGeometries(normalized, false);
  if (merged) {
    for (const g of normalized) g.dispose();
  }
  return merged;
}

export interface PlantMergeBucket {
  zoneId: string;
  layer: string;
  unitId: string | null;
  equipCode: string | null;
  material: THREE.Material;
  holder: THREE.Object3D;
  name: string;
  geos: THREE.BufferGeometry[];
}

export function mergePlantStaticMeshes(
  scene: THREE.Scene,
  opts: {
    skipObjects: Set<THREE.Object3D>;
    resolveBucketMeta: (obj: THREE.Object3D) => {
      zoneId: string;
      layer: string;
      unitId: string | null;
      equipCode: string | null;
      holder: THREE.Object3D;
      name: string;
    };
  },
): MergeStats {
  scene.updateMatrixWorld(true);
  const buckets = new Map<string, PlantMergeBucket>();
  const lineBuckets = new Map<string, { geos: THREE.BufferGeometry[]; mat: THREE.Material; holder: THREE.Object3D; name: string }>();
  const doomed: THREE.Object3D[] = [];
  let sourceMeshes = 0;
  let skippedNaN = 0;

  scene.traverse((o) => {
    if (opts.skipObjects.has(o)) return;
    let cur: THREE.Object3D | null = o;
    while (cur) {
      if (opts.skipObjects.has(cur)) return;
      cur = cur.parent;
    }

    if ((o as THREE.InstancedMesh).isInstancedMesh) return;

    if ((o as THREE.LineSegments).isLineSegments && !(o as THREE.Mesh).isMesh) {
      const line = o as THREE.LineSegments;
      if (Array.isArray(line.material)) return;
      const meta = opts.resolveBucketMeta(line);
      if (meta.layer === 'hazard' || meta.layer === 'pads') return;
      const key = `${meta.layer}|${line.material.uuid}`;
      const geo = line.geometry.clone();
      geo.applyMatrix4(line.matrixWorld);
      if (hasNaNPositions(geo)) {
        geo.dispose();
        skippedNaN++;
        return;
      }
      if (!lineBuckets.has(key)) {
        lineBuckets.set(key, {
          geos: [],
          mat: line.material,
          holder: meta.holder,
          name: `${meta.layer}-LINES-MERGED`,
        });
      }
      lineBuckets.get(key)!.geos.push(geo);
      doomed.push(line);
      return;
    }

    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    if (Array.isArray(mesh.material)) return;

    sourceMeshes++;
    const meta = opts.resolveBucketMeta(mesh);
    const key = `${meta.zoneId}|${meta.layer}|${mesh.material.uuid}`;
    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    if (hasNaNPositions(geo)) {
      geo.dispose();
      skippedNaN++;
      return;
    }
    if (!buckets.has(key)) {
      buckets.set(key, {
        zoneId: meta.zoneId,
        layer: meta.layer,
        unitId: meta.unitId,
        equipCode: meta.equipCode,
        material: mesh.material,
        holder: meta.holder,
        name: meta.name,
        geos: [],
      });
    }
    buckets.get(key)!.geos.push(geo);
    doomed.push(mesh);
  });

  for (const o of doomed) {
    o.parent?.remove(o);
    const anyO = o as THREE.Mesh;
    anyO.geometry?.dispose();
  }

  let mergedMeshes = 0;
  buckets.forEach((b) => {
    const merged = safeMerge(b.geos);
    if (!merged) return;
    const mm = new THREE.Mesh(merged, b.material);
    mm.name = b.name;
    mm.castShadow = b.layer !== 'ground' && b.layer !== 'pads';
    mm.receiveShadow = true;
    mm.userData.eoManaged = true;
    mm.userData.eoLayer = b.layer;
    mm.userData.eoUnit = b.unitId;
    mm.userData.eoEquipCode = b.equipCode;
    mm.userData.eoZoneId = b.zoneId;
    b.holder.add(mm);
    mergedMeshes++;
  });

  lineBuckets.forEach((b) => {
    const merged = safeMerge(b.geos);
    if (!merged) return;
    const ls = new THREE.LineSegments(merged, b.mat);
    ls.name = b.name;
    ls.userData.eoManaged = true;
    ls.userData.eoLayer = 'equipment';
    b.holder.add(ls);
    mergedMeshes++;
  });

  return { mergedMeshes, sourceMeshes, skippedNaN };
}

const UNIT_AUX_RE = /基础|支腿|鞍座|柱脚|爬梯|梯轨|踏步|栏杆|横杆|立柱|法兰|短柱|裙座|底座|液位计|走桥/;
/** 顶级命名设备（resolveUnitPickInfo 可识别）：其附属件不入 EQUIPAUX 合并桶，保留设备归属供 hover 高亮 */
const UNIT_NAMED_EQUIP_RE =
  /^(BURNER-|R1201-|R1201气化炉|GASIFIER-INLET|DETAIL-R1201|T1301-|T1301洗涤塔|DETAIL-T1301|X1301|V1207A|V1207B|V1303|V1305|V1403|V1309|V1210|M-01|V-01|R-02|R-03)/;
/** 单元场景钢架对象（框架/塔架/管架等）：界区围栏与地坪除外，供"钢架"图层独立显隐 */
const UNIT_STEEL_NAME_RE = /^(?!STRU-界区围栏)STRU-/;
const UNIT_SUB_RE = /^(BURNER-|R1201-SHELL|R1201-REFRACTORY|GASIFIER-INLET|T1301-SHELL|T1301-TRAYS|T1301-DEMOISTER|T1301-INTERNALS|X1301-PROFILE|DETAIL-)/;

export function unitLayerOf(name: string): 'stru' | 'pipe' | 'label' | 'flow' | 'equip' {
  if (/^(STRU-|ZONE-|GROUND|UF-|CONV-|GW-STR)/.test(name)) return 'stru';
  if (/^(PIPE-|VALVE-)/.test(name)) return 'pipe';
  if (/^(EQUIPLABEL|PIPELABEL)/.test(name)) return 'label';
  if (/^FLOW-/.test(name)) return 'flow';
  return 'equip';
}

export function mergeUnitStaticMeshes(
  scene: THREE.Scene,
  animRoots: Set<THREE.Object3D>,
  binStru: THREE.Group,
  binSteel: THREE.Group,
  binPipe: THREE.Group,
  binAux: THREE.Group,
  flowContainer: THREE.Group,
): MergeStats {
  scene.updateMatrixWorld(true);
  const buckets = new Map<
    string,
    { geos: THREE.BufferGeometry[]; mat: THREE.Material; holder: THREE.Object3D; nm: string; zone: string }
  >();
  const doomed: THREE.Mesh[] = [];
  let sourceMeshes = 0;
  let skippedNaN = 0;

  const isInAnim = (obj: THREE.Object3D): boolean => {
    for (let p: THREE.Object3D | null = obj; p; p = p.parent) {
      if (animRoots.has(p)) return true;
    }
    return false;
  };

  scene.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) return;
    if (!(o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite || isInAnim(o)) return;
    const mesh = o as THREE.Mesh;
    if (Array.isArray(mesh.material)) return;
    if (mesh.name.startsWith('UNIT-HAZARD-')) return;

    let top: THREE.Object3D = mesh;
    while (top.parent && top.parent !== scene) top = top.parent;
    const tname = top.name || 'ROOT';
    const cat = unitLayerOf(tname);
    if (cat === 'label') return;

    sourceMeshes++;
    const zone = (top.userData?.eoZone as string | undefined) ?? 'common';
    let key: string;
    let holder: THREE.Object3D;
    let nm: string;

    if (UNIT_SUB_RE.test(tname)) {
      key = `${tname}|${cat}|${mesh.material.uuid}`;
      holder = top;
      nm = `${tname}-MERGED`;
    } else if (cat === 'pipe' && tname.startsWith('VALVE-')) {
      key = `${tname}|${cat}|${mesh.material.uuid}`;
      holder = top;
      nm = `${tname}-MERGED`;
    } else if (cat === 'pipe') {
      key = `PIPEBIN|${cat}|${zone}|${mesh.material.uuid}`;
      holder = binPipe;
      nm = 'PIPE-MERGED';
    } else if (cat === 'stru') {
      // 钢架（框架/塔架/管架等）单独分桶，供"钢架"图层独立显隐；界区围栏与地坪属场景设施
      const isSteel = UNIT_STEEL_NAME_RE.test(tname);
      key = `${isSteel ? 'STEELBIN' : 'STRUBIN'}|${cat}|${zone}|${mesh.material.uuid}`;
      holder = isSteel ? binSteel : binStru;
      nm = isSteel ? 'STEEL-MERGED' : 'STRU-MERGED';
    } else if (cat === 'flow') {
      key = `FLOW|${cat}|${zone}|${mesh.material.uuid}`;
      holder = flowContainer;
      nm = 'FLOW-MERGED';
    } else if (UNIT_AUX_RE.test(mesh.name) && !UNIT_NAMED_EQUIP_RE.test(tname)) {
      // 仅非命名设备的附属件入公共附属桶；命名设备的附属件随顶级名合并，保留设备归属
      key = `EQUIPAUX|${cat}|${zone}|${mesh.material.uuid}`;
      holder = binAux;
      nm = 'EQUIPAUX-MERGED';
    } else {
      key = `${tname}|${cat}|${mesh.material.uuid}`;
      holder = top === mesh ? scene : top;
      nm = `${tname}-MERGED`;
    }

    const geo = mesh.geometry.clone();
    geo.applyMatrix4(mesh.matrixWorld);
    if (hasNaNPositions(geo)) {
      geo.dispose();
      skippedNaN++;
      return;
    }
    if (!buckets.has(key)) {
      buckets.set(key, { geos: [], mat: mesh.material, holder, nm, zone });
    }
    buckets.get(key)!.geos.push(geo);
    doomed.push(mesh);
  });

  for (const m of doomed) {
    m.parent?.remove(m);
    m.geometry.dispose();
  }

  let mergedMeshes = 0;
  buckets.forEach((b) => {
    const merged = safeMerge(b.geos);
    if (!merged) return;
    const mm = new THREE.Mesh(merged, b.mat);
    mm.name = b.nm;
    mm.castShadow = true;
    mm.receiveShadow = true;
    mm.userData.eoZone = b.zone;
    b.holder.add(mm);
    mergedMeshes++;
  });

  return { mergedMeshes, sourceMeshes, skippedNaN };
}
