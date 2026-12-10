import * as THREE from 'three';
import { GasificationUnitId } from '../../../../../contracts/scene-controller.contract';
import { V, grp } from '../../core/geometryHelpers';
import { MergeStats, mergeUnitStaticMeshes } from '../../core/mergeOptimizer';
import { buildCoalFlashShiftWater } from './coalFlashShiftWater';
import { buildGasificationAuxSystems } from './gasificationAuxSystems';
import {
  DevInspectionEntry,
  InspectableEquipCode,
  UnitFlowMaterials,
  UnitMaterials,
  cloneDevMats,
  createDevRegistry,
  createDotTexture,
  createUnitMaterials,
  refreshDevInspection,
} from './gasificationMaterials';
import { buildGasificationPipesAndValves } from './gasificationPipes';
import { buildGasifierAndBurner } from './gasifierAndBurner';
import { buildScrubberAndVenturi } from './scrubberAndVenturi';
import { assignUnitZones } from './unitZoneIsolation';

export type UnitCameraPreset =
  | 'overview'
  | 'gasifier'
  | 'scrubber'
  | 'lockpot'
  | 'rack'
  | 'burner'
  | 'chillerInterior'
  | 'scrubberInterior'
  | 'venturi';

export const UNIT_CAMERA_PRESETS: Record<
  UnitCameraPreset,
  { target: [number, number, number]; dist: number; zoom: number }
> = {
  overview: { target: [0, 9, 0], dist: 190, zoom: 1 },
  gasifier: { target: [0, 15, -10], dist: 55, zoom: 1 },
  scrubber: { target: [13.5, 7, -12], dist: 42, zoom: 1 },
  lockpot: { target: [4, 3, -2.8], dist: 26, zoom: 1 },
  rack: { target: [12, 5, 25], dist: 70, zoom: 1 },
  burner: { target: [0, 29.5, -10], dist: 20, zoom: 3.0 },
  chillerInterior: { target: [0, 8, -10], dist: 14, zoom: 4.5 },
  scrubberInterior: { target: [13.5, 7, -12], dist: 14, zoom: 4.0 },
  venturi: { target: [9.5, 3.5, -7.8], dist: 16, zoom: 3.6 },
};

export const UNIT_MARKER_ANCHORS: Record<GasificationUnitId, [number, number, number]> = {
  gas: [0, 38, -10],
  coal: [-42, 16, 26],
  slurry: [-34, 16, -12],
  flash: [-12, 16, 22],
  water: [28, 14, 24],
  shift: [30, 22, -16],
};

export interface FlowParticleSystem {
  obj: THREE.Points;
  P: THREE.Vector3[];
  segs: number[];
  total: number;
  pos: Float32Array;
  offs: number[];
  count: number;
  geo: THREE.BufferGeometry;
}

export interface UnitSubScene {
  scene: THREE.Scene;
  mat: UnitMaterials;
  flow: UnitFlowMaterials;
  devs: Record<InspectableEquipCode, DevInspectionEntry>;
  binStru: THREE.Group;
  binSteel: THREE.Group;
  binPipe: THREE.Group;
  binAux: THREE.Group;
  flowGroup: THREE.Group;
  flowPtsGroup: THREE.Group;
  intPtsGroup: THREE.Group;
  hazardGroup: THREE.Group;
  agit: THREE.Group;
  agit2: THREE.Group;
  rake: THREE.Group;
  hoist: THREE.Group;
  flowSys: FlowParticleSystem[];
  updateFlowParticles: (dt: number) => void;
  updateInteriorParticles: (dt: number) => void;
  refreshInspection: (detailInUnitLod: boolean, equipVisible: boolean, gasZoneVisible?: boolean) => void;
  mergeStats: MergeStats;
  dispose: () => void;
}

function makeFlowPts(
  parent: THREE.Object3D,
  name: string,
  pts: [number, number, number][],
  color: number,
  count: number,
  size: number,
  dotTex: THREE.CanvasTexture,
): FlowParticleSystem {
  const P = pts.map((p) => V(p[0], p[1], p[2]));
  const segs: number[] = [];
  let total = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const l = P[i].distanceTo(P[i + 1]);
    segs.push(l);
    total += l;
  }
  const pos = new Float32Array(count * 3);
  const offs: number[] = [];
  for (let i = 0; i < count; i++) offs.push((total * i) / count + Math.random() * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({
    color,
    map: dotTex,
    size,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const obj = new THREE.Points(geo, mat);
  obj.name = name;
  obj.frustumCulled = false;
  parent.add(obj);
  return { obj, P, segs, total, pos, offs, count, geo };
}

export function resolveUnitPickInfo(
  obj: THREE.Object3D,
  scene: THREE.Scene,
): { equipCode: string; meshName: string; unitId: GasificationUnitId; valveRoot: THREE.Object3D | null } | null {
  let top: THREE.Object3D = obj;
  while (top.parent && top.parent !== scene) top = top.parent;
  const rawName = (top.name || obj.name || '').replace('-MERGED', '');

  if (/^UNIT-HAZARD-/.test(rawName)) return null;
  if (/^VALVE-/.test(rawName)) {
    return { equipCode: rawName, meshName: obj.name || rawName, unitId: 'gas', valveRoot: top };
  }
  if (/^(BURNER-|R1201-|R1201气化炉|GASIFIER-INLET|DETAIL-R1201)/.test(rawName)) {
    return { equipCode: 'R1201', meshName: obj.name || rawName, unitId: 'gas', valveRoot: null };
  }
  if (/^(T1301-|T1301洗涤塔|DETAIL-T1301)/.test(rawName)) {
    return { equipCode: 'T1301', meshName: obj.name || rawName, unitId: 'gas', valveRoot: null };
  }
  if (/^X1301/.test(rawName)) {
    return { equipCode: 'X1301', meshName: obj.name || rawName, unitId: 'gas', valveRoot: null };
  }
  if (rawName.startsWith('V1207A')) return { equipCode: 'V1207A', meshName: rawName, unitId: 'gas', valveRoot: null };
  if (rawName.startsWith('V1207B')) return { equipCode: 'V1207B', meshName: rawName, unitId: 'gas', valveRoot: null };
  if (rawName.startsWith('V1303')) return { equipCode: 'V1303', meshName: rawName, unitId: 'flash', valveRoot: null };
  if (rawName.startsWith('V1305')) return { equipCode: 'V1305', meshName: rawName, unitId: 'flash', valveRoot: null };
  if (rawName.startsWith('V1403')) return { equipCode: 'V1403', meshName: rawName, unitId: 'water', valveRoot: null };
  if (rawName.startsWith('V1309')) return { equipCode: 'V1309', meshName: rawName, unitId: 'water', valveRoot: null };
  if (rawName.startsWith('V1210')) return { equipCode: 'V1210', meshName: rawName, unitId: 'gas', valveRoot: null };
  if (rawName.startsWith('M-01')) return { equipCode: 'M-01', meshName: rawName, unitId: 'coal', valveRoot: null };
  if (rawName.startsWith('V-01')) return { equipCode: 'V-01', meshName: rawName, unitId: 'slurry', valveRoot: null };
  if (rawName.startsWith('R-02')) return { equipCode: 'R-02', meshName: rawName, unitId: 'shift', valveRoot: null };
  if (rawName.startsWith('R-03')) return { equipCode: 'R-03', meshName: rawName, unitId: 'shift', valveRoot: null };
  return null;
}

export function buildUnitSubScene(): UnitSubScene {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x29323d, 260, 560);

  scene.add(new THREE.HemisphereLight(0xe4e9ef, 0x777b81, 1.05));
  const sun = new THREE.DirectionalLight(0xf0f4fa, 4);
  sun.position.set(-52, 80, 48);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 260;
  sun.shadow.camera.left = -85;
  sun.shadow.camera.right = 85;
  sun.shadow.camera.top = 85;
  sun.shadow.camera.bottom = -75;
  sun.shadow.bias = -0.0006;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xaab3bf, 0.6);
  fill.position.set(60, 40, -50);
  scene.add(fill);

  const { mat, flow, textures, allMaterials } = createUnitMaterials();
  const dotTex = createDotTexture();
  textures.push(dotTex);

  const { hoist, makePump } = buildGasifierAndBurner(scene, mat);
  buildScrubberAndVenturi(scene, mat, makePump);
  const { agit, agit2, rake } = buildCoalFlashShiftWater(scene, mat, makePump);
  buildGasificationAuxSystems(scene, mat, makePump);
  buildGasificationPipesAndValves(scene, mat, flow);

  /* Clone materials for R1201 / T1301 / X1301 BEFORE merging */
  const devs = createDevRegistry();
  cloneDevMats(scene, devs);

  /* 按六分区（左上制浆/左下磨煤/中上气化/中下闪蒸/右上变换/右下灰水）标注场景顶级对象，供分区隔离 */
  assignUnitZones(scene);

  const binStru = grp('LAYERS-STRU钢构', scene);
  const binSteel = grp('LAYERS-STEEL钢架', scene);
  const binPipe = grp('LAYERS-PIPE管线', scene);
  const binAux = grp('LAYERS-EQUIPAUX设备辅件', scene);
  const flowGroup = grp('LAYERS-FLOW流向锥', scene);

  const animRoots = new Set<THREE.Object3D>([agit, agit2, rake, hoist]);
  const mergeStats = mergeUnitStaticMeshes(scene, animRoots, binStru, binSteel, binPipe, binAux, flowGroup);

  /* Unit-local orange warning ring around R1201 (0, 18, -10) */
  const hazardGroup = grp('UNIT-HAZARD-R1201', scene);
  hazardGroup.userData.noPick = true;
  const hzWireMat = new THREE.MeshBasicMaterial({
    color: 0xff7a32,
    transparent: true,
    opacity: 0.34,
    wireframe: true,
    depthWrite: false,
  });
  const hzRingMat = new THREE.MeshBasicMaterial({
    color: 0xff7a32,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
  });
  const hzCyl = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.4, 34, 24, 1, true), hzWireMat);
  hzCyl.position.set(0, 18, -10);
  hzCyl.name = 'UNIT-HAZARD-R1201轮廓';
  hzCyl.userData.noPick = true;
  hazardGroup.add(hzCyl);
  const hzRing = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.1, 8, 40), hzRingMat);
  hzRing.rotation.x = Math.PI / 2;
  hzRing.position.set(0, 35.5, -10);
  hzRing.name = 'UNIT-HAZARD-R1201定位环';
  hzRing.userData.noPick = true;
  hazardGroup.add(hzRing);
  const hzLight = new THREE.PointLight(0xff7a32, 1.0, 45);
  hzLight.position.set(0, 26, -10);
  hazardGroup.add(hzLight);
  hazardGroup.visible = false;

  /* 流动粒子系统 */
  const flowPtsGroup = grp('FLOW-主流程粒子', scene);
  const flowSys: FlowParticleSystem[] = [
    makeFlowPts(flowPtsGroup, '粒子-煤浆入炉', [[-24, 1.5, -10], [-24, 32, -10], [-2, 32, -10], [-2, 30.4, -10], [-0.4, 30.4, -10], [-0.4, 30.0, -10]], 0xffa040, 9, 0.8, dotTex),
    makeFlowPts(flowPtsGroup, '粒子-氧气入炉', [[-47.55, 3.4, -2], [-46.4, 3.4, -2], [-46.4, 0.9, -2], [-46.4, 0.9, -0.6], [-42, 0.9, -0.6], [-42, 20, -0.6], [8.5, 20, -0.6], [8.5, 30.2, -0.6], [8.5, 30.2, -10], [0.55, 30.2, -10], [0.55, 30.0, -10]], 0x7ab4ee, 10, 0.8, dotTex),
    makeFlowPts(flowPtsGroup, '粒子-合成气全流程', [[2.85, 8.5, -10], [7.5, 8.5, -10], [7.5, 5.3, -10], [7.5, 5.3, -7.8], [8.55, 5.3, -7.8], [9.5, 5.4, -7.8], [9.5, 4.7, -7.8], [9.5, 4.0, -7.8], [9.5, 3.2, -7.8], [9.5, 1.8, -7.8], [10.63, 2.4, -7.8], [12.95, 2.4, -7.8], [12.95, 2.4, -9.9], [12.83, 3.2, -10.28], [13.5, 3.4, -12], [13.5, 12.5, -12], [13.5, 16, -12], [30, 16, -12], [30, 16, -14], [30, 11.3, -14]], 0x6aa8ff, 12, 0.8, dotTex),
    makeFlowPts(flowPtsGroup, '粒子-激冷水闭环', [[24.2, 1.6, -12.2], [24.2, 1.6, -16], [7.5, 1.6, -16], [7.5, 11.5, -16], [3.0, 11.5, -16], [3.0, 11.5, -10], [2.52, 10.5, -10], [1.0, 10.6, -10]], 0x46d68a, 9, 0.7, dotTex),
    makeFlowPts(flowPtsGroup, '粒子-烧嘴冷却水回路', [[-13.2, 0.6, -7.5], [-13.2, 0.6, -11.8], [-12.0, 0.6, -11.8], [-12.0, 1.6, -11.6], [-12.0, 2.5, -11.6], [-12.0, 2.5, -9], [-11.4, 1.5, -9], [-8.45, 1.5, -9], [-8.45, 2.0, -9], [-5.6, 2.0, -7.8], [-5.6, 29.3, -7.8], [-5.6, 29.3, -10], [-0.62, 29.3, -10], [-0.62, 29.5, -10], [0.62, 29.5, -10], [0.62, 29.3, -10], [0.62, 29.3, -8.6], [-5.0, 29.3, -8.6], [-5.0, 2.2, -8.6], [-5.0, 2.2, -11], [-5.9, 2.2, -11], [-6.5, 1.0, -11], [-6.5, 0.55, -11], [-6.5, 0.55, -7.5], [-12.32, 0.55, -7.5]], 0x40e0d0, 10, 0.7, dotTex),
  ];

  const intPtsGroup = grp('FLOW-内部粒子', scene);
  intPtsGroup.visible = false;
  const spraySys = makeFlowPts(intPtsGroup, '粒子-激冷喷淋水滴', [], 0x9fd4d8, 24, 0.45, dotTex);
  const sprayAng = Array.from({ length: 24 }, () => Math.random() * Math.PI * 2);
  const sprayPh = Array.from({ length: 24 }, () => Math.random());

  const bubbleSys = makeFlowPts(intPtsGroup, '粒子-水浴气泡', [], 0xcfeff2, 20, 0.35, dotTex);
  const bubbleR = Array.from({ length: 20 }, () => Math.random() * 1.3);
  const bubbleA = Array.from({ length: 20 }, () => Math.random() * Math.PI * 2);
  const bubblePh = Array.from({ length: 20 }, () => Math.random());

  const speeds = [1.8, 1.6, 1.5, 1.7, 1.4];
  const updateFlowParticles = (dt: number) => {
    flowSys.forEach((sys, idx) => {
      const speed = speeds[idx] ?? 1.5;
      for (let i = 0; i < sys.count; i++) {
        sys.offs[i] = (sys.offs[i] + speed * dt) % sys.total;
        let t = sys.offs[i];
        let si = 0;
        while (si < sys.segs.length - 1 && t > sys.segs[si]) {
          t -= sys.segs[si];
          si++;
        }
        const A = sys.P[si];
        const B = sys.P[si + 1];
        const L = sys.segs[si] || 1e-6;
        const f = Math.min(t / L, 1);
        sys.pos[i * 3] = A.x + (B.x - A.x) * f;
        sys.pos[i * 3 + 1] = A.y + (B.y - A.y) * f;
        sys.pos[i * 3 + 2] = A.z + (B.z - A.z) * f;
      }
      sys.geo.attributes.position.needsUpdate = true;
    });
  };

  const updateInteriorParticles = (dt: number) => {
    for (let i = 0; i < 24; i++) {
      sprayPh[i] = (sprayPh[i] + dt * 0.35) % 1;
      const a = sprayAng[i];
      const r = 1.0 * (1 - sprayPh[i] * 0.75);
      spraySys.pos[i * 3] = Math.cos(a) * r;
      spraySys.pos[i * 3 + 1] = 10.45 - sprayPh[i] * 4.35;
      spraySys.pos[i * 3 + 2] = -10 + Math.sin(a) * r;
    }
    spraySys.geo.attributes.position.needsUpdate = true;

    for (let i = 0; i < 20; i++) {
      bubblePh[i] = (bubblePh[i] + dt * 0.25) % 1;
      bubbleSys.pos[i * 3] = Math.cos(bubbleA[i]) * bubbleR[i];
      bubbleSys.pos[i * 3 + 1] = 5.65 + bubblePh[i] * 0.45;
      bubbleSys.pos[i * 3 + 2] = -10 + Math.sin(bubbleA[i]) * bubbleR[i];
    }
    bubbleSys.geo.attributes.position.needsUpdate = true;
  };

  /* 合并后补标后创建的分组（LAYERS 容器/预警环/粒子系统），保持分区标注完整 */
  assignUnitZones(scene);

  refreshDevInspection(scene, devs, false, true);

  return {
    scene,
    mat,
    flow,
    devs,
    binStru,
    binSteel,
    binPipe,
    binAux,
    flowGroup,
    flowPtsGroup,
    intPtsGroup,
    hazardGroup,
    agit,
    agit2,
    rake,
    hoist,
    flowSys,
    updateFlowParticles,
    updateInteriorParticles,
  refreshInspection: (detailInUnitLod: boolean, equipVisible: boolean, gasZoneVisible?: boolean) =>
    refreshDevInspection(scene, devs, detailInUnitLod, equipVisible, gasZoneVisible ?? true),
    mergeStats,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      allMaterials.forEach((m) => m.dispose());
      hzWireMat.dispose();
      hzRingMat.dispose();
      (Object.keys(devs) as InspectableEquipCode[]).forEach((k) => {
        devs[k].clonedList.forEach((m) => m.dispose());
      });
    },
  };
}
