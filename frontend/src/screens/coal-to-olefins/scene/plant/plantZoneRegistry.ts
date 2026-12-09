import * as THREE from 'three';
import { GasificationUnitId } from '../../../../contracts/scene-controller.contract';
import { grp } from '../core/geometryHelpers';
import {
  MaterialVariantCache,
  PlantFlowMaterials,
  PlantMaterials,
  createPlantMaterials,
  createSkyGradientTexture,
} from '../core/materials';
import { MergeStats, mergePlantStaticMeshes } from '../core/mergeOptimizer';
import { buildPlantGroundAndPads } from './plantGroundAndPads';
import { buildPlantPipesAndFlows } from './plantPipesAndFlows';
import { buildPlantRow1Storage } from './plantRow1Storage';
import { buildPlantRow2Downstream } from './plantRow2Downstream';
import { buildPlantRow3Core } from './plantRow3Core';
import { buildPlantRow3PurifyAndMethanol } from './plantRow3PurifyAndMethanol';
import { buildPlantRow4Utilities } from './plantRow4Utilities';

export const ZONE_NAMES = [
  'P1-铁路装卸', 'P1-球罐区', 'P1-大甲醇罐区', 'P1-污水',
  'P2-PP', 'P2-PE', 'P2-MTO分离', 'P2-小甲醇罐区', 'P2-硫回收',
  'P3-卸煤站', 'P3-煤', 'P3-气化装置', 'P3-净化T1', 'P3-净化T2',
  'P3-甲醇合成', 'P3-精馏', 'P3-PSA', 'P3-火炬',
  'P4-水池空冷', 'P4-锅炉', 'P4-空分', 'P4-CCR', 'P4-化验', 'P4-变电站', 'P4-消防',
] as const;

export const EO_UNITS: Record<
  GasificationUnitId,
  {
    name: string;
    patterns: string[];
    target: [number, number, number];
    anchor: [number, number, number];
    distance: number;
  }
> = {
  coal: { name: '磨煤', patterns: ['P3-球磨机-'], target: [-89, 7, 44], anchor: [-89, 14, 44], distance: 66 },
  slurry: { name: '制浆', patterns: ['P3-煤浆储槽-', 'P3-煤浆泵-'], target: [-70, 7, 46], anchor: [-70, 14, 46], distance: 62 },
  gas: { name: '气化', patterns: ['P3-气化框架', 'P3-气化炉-', 'P3-洗气塔-'], target: [-93, 14, 1], anchor: [-98, 38, 1], distance: 96 },
  flash: { name: '闪蒸', patterns: ['P3-高压闪蒸罐', 'P3-低压闪蒸罐'], target: [-60, 7, 0], anchor: [-60, 17, 0], distance: 58 },
  water: { name: '灰水', patterns: ['P3-灰水澄清浓缩槽'], target: [-58, 5, 32], anchor: [-58, 11, 32], distance: 55 },
  shift: { name: '变换', patterns: ['P3-气化装置-变换T1', 'P3-气化装置-变换T2', 'P3-变换T1-', 'P3-变换T2-'], target: [-17, 13, 0], anchor: [-18, 26, 0], distance: 92 },
};

export const EO_PLANT_ANCHORS: Record<string, [number, number, number]> = {
  air: [-14, 38, 100],
  synthesis: [66, 32, 12],
  gasification: [-76, 42, 10],
  sulfur: [160, 40, -66],
  purification: [18, 50, 0],
};

interface ZoneProxySpec {
  zoneName: string;
  center: [number, number, number];
  size: [number, number, number];
}

const ZONE_PROXY_SPECS: ZoneProxySpec[] = [
  { zoneName: 'P1-铁路装卸', center: [-175, 5, -125], size: [50, 10, 50] },
  { zoneName: 'P1-球罐区', center: [-62, 10, -125], size: [150, 20, 50] },
  { zoneName: 'P1-大甲醇罐区', center: [49, 10, -125], size: [70, 20, 50] },
  { zoneName: 'P1-污水', center: [152.5, 4, -125], size: [115, 8, 50] },
  { zoneName: 'P2-PP', center: [-111, 10, -66], size: [70, 20, 44] },
  { zoneName: 'P2-PE', center: [-37, 18, -66], size: [66, 36, 44] },
  { zoneName: 'P2-MTO分离', center: [52, 26, -66], size: [96, 52, 44] },
  { zoneName: 'P2-小甲醇罐区', center: [153, 7, -66], size: [30, 14, 44] },
  { zoneName: 'P2-硫回收', center: [192, 16, -66], size: [34, 32, 44] },
  { zoneName: 'P3-卸煤站', center: [-205, 6, 4], size: [20, 12, 54] },
  { zoneName: 'P3-煤', center: [-158, 12, 4], size: [68, 24, 56] },
  { zoneName: 'P3-气化装置', center: [-79, 18, 14], size: [86, 36, 92] },
  { zoneName: 'P3-净化T1', center: [-1, 28, -20], size: [42, 56, 30] },
  { zoneName: 'P3-净化T2', center: [7, 28, 16], size: [42, 56, 30] },
  { zoneName: 'P3-甲醇合成', center: [66, 14, 2], size: [46, 28, 56] },
  { zoneName: 'P3-精馏', center: [97, 26, 0], size: [20, 52, 56] },
  { zoneName: 'P3-PSA', center: [119, 11, 4], size: [20, 22, 68] },
  { zoneName: 'P3-火炬', center: [185, 29, 14], size: [30, 58, 46] },
  { zoneName: 'P4-水池空冷', center: [-152.5, 9, 102], size: [115, 18, 56] },
  { zoneName: 'P4-锅炉', center: [-72, 34, 102], size: [36, 68, 56] },
  { zoneName: 'P4-空分', center: [-14, 16, 102], size: [44, 32, 56] },
  { zoneName: 'P4-CCR', center: [66, 6, 102], size: [30, 12, 56] },
  { zoneName: 'P4-化验', center: [104, 5, 102], size: [18, 10, 56] },
  { zoneName: 'P4-变电站', center: [150, 8, 102], size: [44, 16, 56] },
  { zoneName: 'P4-消防', center: [191, 9, 102], size: [38, 18, 56] },
];

export interface PlantSubScene {
  scene: THREE.Scene;
  mat: PlantMaterials;
  flow: PlantFlowMaterials;
  normalBackground: THREE.Texture;
  selectedBackground: THREE.Color;
  normalFogColor: THREE.Color;
  selectedFogColor: THREE.Color;
  padsGrp: THREE.Group;
  pipeGrp: THREE.Group;
  flowsGrp: THREE.Group;
  hazardGroup: THREE.Group;
  flameMat: THREE.MeshStandardMaterial;
  flameMesh: THREE.Mesh;
  steamCones: THREE.Mesh[];
  zoneProxyMeshes: THREE.Mesh[];
  zoneBoxes: Map<string, THREE.Box3>;
  plantPickables: THREE.Object3D[];
  hoverBox: THREE.Box3Helper;
  hoverBox3: THREE.Box3;
  materialVariants: MaterialVariantCache;
  allBaseMaterials: THREE.Material[];
  mergeStats: MergeStats;
  dispose: () => void;
}

function getAncestors(obj: THREE.Object3D): string[] {
  const names: string[] = [];
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (cur.name) names.push(cur.name);
    cur = cur.parent;
  }
  return names;
}

export function resolveUnitIdFromAncestors(names: string[]): GasificationUnitId | null {
  if (names.some((n) => n.startsWith('EOEC-HAZARD-'))) return 'gas';
  for (const id of Object.keys(EO_UNITS) as GasificationUnitId[]) {
    if (names.some((n) => EO_UNITS[id].patterns.some((p) => n.startsWith(p)))) {
      return id;
    }
  }
  return null;
}

export function resolvePlantEquipFromAncestors(names: string[]): 'R1201' | 'T1301' | 'X1301' | null {
  if (names.some((n) => n.includes('文丘里'))) return 'X1301';
  if (names.some((n) => n.startsWith('P3-气化炉-'))) return 'R1201';
  if (names.some((n) => n.startsWith('P3-洗气塔-'))) return 'T1301';
  return null;
}

export function buildPlantSubScene(): PlantSubScene {
  const scene = new THREE.Scene();
  const normalBackground = createSkyGradientTexture(['#05080d', '#0a1220', '#0e1826']);
  scene.background = normalBackground;
  scene.fog = new THREE.Fog(0x070d16, 600, 1500);

  const selectedBackground = new THREE.Color(0x02080d);
  const normalFogColor = new THREE.Color(0x070d16);
  const selectedFogColor = new THREE.Color(0x02080d);

  scene.add(new THREE.HemisphereLight(0x3a4e66, 0x0c1219, 0.4));
  const sun = new THREE.DirectionalLight(0xcfe0f2, 1.5);
  sun.position.set(-180, 260, 60);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 40;
  sun.shadow.camera.far = 720;
  sun.shadow.camera.left = -240;
  sun.shadow.camera.right = 240;
  sun.shadow.camera.top = 190;
  sun.shadow.camera.bottom = -190;
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x27405e, 0.45);
  fill.position.set(200, 120, -160);
  scene.add(fill);
  scene.add(new THREE.AmbientLight(0x1c2530, 0.28));

  const { mat, flow, allMaterials } = createPlantMaterials();
  const { padsGrp, groundGrp, railGrp } = buildPlantGroundAndPads(scene, mat);
  const P1 = buildPlantRow1Storage(scene, mat);
  const P2 = buildPlantRow2Downstream(scene, scene, mat);
  const P3 = grp('P3-核心工艺', scene);
  buildPlantRow3Core(P3, scene, mat);
  const { flameMat, flameMesh } = buildPlantRow3PurifyAndMethanol(P3, scene, mat);
  const { group: P4, steamCones } = buildPlantRow4Utilities(scene, mat);
  const { pipeGrp, flowsGrp } = buildPlantPipesAndFlows(scene, P3, mat, flow);

  /* 气化炉橙色隐患定位环 */
  const hazardGroup = grp('EOEC-HAZARD-气化炉预警', scene);
  hazardGroup.userData.noPick = true;
  const eoHazardMat = new THREE.MeshBasicMaterial({
    color: 0xff7a32,
    transparent: true,
    opacity: 0.3,
    wireframe: true,
    depthWrite: false,
  });
  const eoHazardRingMat = new THREE.MeshBasicMaterial({
    color: 0xff7a32,
    transparent: true,
    opacity: 0.88,
    depthWrite: false,
  });
  [-26, -8, 10, 28].forEach((z, idx) => {
    const zone = new THREE.Mesh(new THREE.CylinderGeometry(6.3, 6.3, 36, 24, 1, true), eoHazardMat);
    zone.position.set(-98, 18, z);
    zone.name = `EOEC-HAZARD-气化炉轮廓-${idx + 1}`;
    hazardGroup.add(zone);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(6.3, 0.12, 8, 40), eoHazardRingMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(-98, 36, z);
    ring.name = `EOEC-HAZARD-气化炉定位环-${idx + 1}`;
    hazardGroup.add(ring);
  });
  const hazardLight = new THREE.PointLight(0xff7a32, 0.8, 85);
  hazardLight.position.set(-96, 23, 1);
  hazardGroup.add(hazardLight);
  hazardGroup.visible = false;

  /* 25 zoneProxyMeshes for fast factory-level picking */
  const proxyGrp = grp('INTERACT-ZONE-PROXIES', scene);
  const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
  const zoneProxyMeshes: THREE.Mesh[] = [];
  const zoneBoxes = new Map<string, THREE.Box3>();
  ZONE_PROXY_SPECS.forEach((spec) => {
    const pm = new THREE.Mesh(
      new THREE.BoxGeometry(spec.size[0], spec.size[1], spec.size[2]),
      proxyMat,
    );
    pm.position.set(spec.center[0], spec.center[1], spec.center[2]);
    pm.name = `PROXY-${spec.zoneName}`;
    pm.userData.zoneName = spec.zoneName;
    proxyGrp.add(pm);
    zoneProxyMeshes.push(pm);
    const half = new THREE.Vector3(spec.size[0] / 2, spec.size[1] / 2, spec.size[2] / 2);
    const ctr = new THREE.Vector3(spec.center[0], spec.center[1], spec.center[2]);
    zoneBoxes.set(spec.zoneName, new THREE.Box3(ctr.clone().sub(half), ctr.clone().add(half)));
  });

  const hoverBox3 = new THREE.Box3(new THREE.Vector3(), new THREE.Vector3());
  const hoverBox = new THREE.Box3Helper(hoverBox3, new THREE.Color(0x2ffce4));
  (hoverBox.material as THREE.LineBasicMaterial).transparent = true;
  (hoverBox.material as THREE.LineBasicMaterial).opacity = 0.85;
  hoverBox.visible = false;
  hoverBox.name = 'INTERACT-高亮壳';
  scene.add(hoverBox);

  const skipObjects = new Set<THREE.Object3D>([
    flameMesh,
    ...steamCones,
    hazardGroup,
    proxyGrp,
    hoverBox,
    padsGrp,
  ]);

  const gGas = P3.getObjectByName('P3-气化装置') || P3;

  const mergeStats = mergePlantStaticMeshes(scene, {
    skipObjects,
    resolveBucketMeta: (obj) => {
      const names = getAncestors(obj);
      if (names.some((n) => n.startsWith('GROUND-') || n.startsWith('RAIL-'))) {
        return { zoneId: 'GROUND', layer: 'ground', unitId: null, equipCode: null, holder: groundGrp, name: 'GROUND-MERGED' };
      }
      if (names.some((n) => n.startsWith('FLOW-'))) {
        return { zoneId: 'FLOW', layer: 'flow', unitId: null, equipCode: null, holder: flowsGrp, name: 'FLOW-MERGED' };
      }
      if (names.some((n) => n.startsWith('PIPE-'))) {
        return { zoneId: 'PIPE', layer: 'pipeline', unitId: null, equipCode: null, holder: pipeGrp, name: 'PIPE-MERGED' };
      }
      const unitId = resolveUnitIdFromAncestors(names);
      if (unitId || names.some((n) => n === 'P3-气化装置')) {
        const equipCode = resolvePlantEquipFromAncestors(names);
        const uKey = unitId ?? 'gas';
        const zId = equipCode ? `P3-气化装置:${uKey}:${equipCode}` : `P3-气化装置:${uKey}`;
        return {
          zoneId: zId,
          layer: 'equipment',
          unitId: uKey,
          equipCode,
          holder: gGas,
          name: `${zId}-MERGED`,
        };
      }
      if (names.some((n) => n === 'P1-储运')) {
        return { zoneId: 'P1', layer: 'equipment', unitId: null, equipCode: null, holder: P1, name: 'P1-MERGED' };
      }
      if (names.some((n) => n === 'P2-下游')) {
        return { zoneId: 'P2', layer: 'equipment', unitId: null, equipCode: null, holder: P2, name: 'P2-MERGED' };
      }
      if (names.some((n) => n === 'P4-公用辅助')) {
        return { zoneId: 'P4', layer: 'equipment', unitId: null, equipCode: null, holder: P4, name: 'P4-MERGED' };
      }
      return { zoneId: 'P3-OTHER', layer: 'equipment', unitId: null, equipCode: null, holder: P3, name: 'P3-OTHER-MERGED' };
    },
  });

  const plantPickables: THREE.Object3D[] = [];
  scene.traverse((o) => {
    const names = getAncestors(o);
    if (names.some((n) => n.startsWith('GROUND-') || n.startsWith('RAIL-') || n.startsWith('INTERACT-'))) return;
    if ((o as THREE.InstancedMesh).isInstancedMesh) {
      const unitId = resolveUnitIdFromAncestors(names);
      const layer = names.some((n) => n.startsWith('PIPE-')) ? 'pipeline' : 'equipment';
      o.userData.eoManaged = true;
      o.userData.eoUnit = unitId;
      o.userData.eoLayer = layer;
      if (unitId) plantPickables.push(o);
      return;
    }
    if ((o as THREE.Mesh).isMesh && o.userData.eoManaged && o.userData.eoUnit && o.userData.eoLayer !== 'hazard') {
      plantPickables.push(o);
    }
  });

  // Ensure animated objects are tracked in eoManaged
  [flameMesh, ...steamCones].forEach((m) => {
    m.userData.eoManaged = true;
    m.userData.eoLayer = 'equipment';
    m.userData.eoUnit = null;
  });
  // Ensure railGrp & groundGrp stay untouched by dimming unless desired
  void railGrp;

  const materialVariants = new MaterialVariantCache();

  return {
    scene,
    mat,
    flow,
    normalBackground,
    selectedBackground,
    normalFogColor,
    selectedFogColor,
    padsGrp,
    pipeGrp,
    flowsGrp,
    hazardGroup,
    flameMat,
    flameMesh,
    steamCones,
    zoneProxyMeshes,
    zoneBoxes,
    plantPickables,
    hoverBox,
    hoverBox3,
    materialVariants,
    allBaseMaterials: [
      ...allMaterials,
      eoHazardMat,
      eoHazardRingMat,
      proxyMat,
      flameMat,
      hoverBox.material as THREE.Material,
    ],
    mergeStats,
    dispose: () => {
      materialVariants.dispose();
      normalBackground.dispose();
      allMaterials.forEach((m) => m.dispose());
      eoHazardMat.dispose();
      eoHazardRingMat.dispose();
      proxyMat.dispose();
      flameMat.dispose();
      (hoverBox.material as THREE.Material).dispose();
    },
  };
}
