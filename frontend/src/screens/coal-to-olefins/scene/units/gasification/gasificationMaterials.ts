import * as THREE from 'three';
import { EquipmentInspectionMode } from '../../../../../contracts/scene-controller.contract';

export interface UnitMaterials {
  vessel: THREE.MeshStandardMaterial;
  firebrick: THREE.MeshStandardMaterial;
  jacket: THREE.MeshStandardMaterial;
  greyPaint: THREE.MeshStandardMaterial;
  pumpBody: THREE.MeshStandardMaterial;
  pipe: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  mid: THREE.MeshStandardMaterial;
  orange: THREE.MeshStandardMaterial;
  blue: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
  coolW: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  bath: THREE.MeshStandardMaterial;
  bathSub: THREE.MeshStandardMaterial;
  conc: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  coal: THREE.MeshStandardMaterial;
  grating: THREE.MeshStandardMaterial;
  beam: THREE.MeshStandardMaterial;
  fireRed: THREE.MeshStandardMaterial;
  oxygen: THREE.MeshStandardMaterial;
  ventGrey: THREE.MeshStandardMaterial;
  red: THREE.MeshStandardMaterial;
  ring: THREE.MeshStandardMaterial;
  silver: THREE.MeshStandardMaterial;
  refr: THREE.MeshStandardMaterial;
  refrFace: THREE.MeshStandardMaterial;
  meshWire: THREE.MeshStandardMaterial;
  roadMat: THREE.MeshStandardMaterial;
  laneMat: THREE.MeshBasicMaterial;
  lampMat: THREE.MeshStandardMaterial;
  padSlab: THREE.MeshStandardMaterial;
  padEdge1: THREE.LineBasicMaterial;
  padEdge2: THREE.LineBasicMaterial;
  padPlane: THREE.MeshBasicMaterial;
  groundMat: THREE.MeshStandardMaterial;
  plinthMat: THREE.MeshStandardMaterial;
  slagLineMat: THREE.LineBasicMaterial;
}

export interface UnitFlowMaterials {
  o: THREE.MeshStandardMaterial;
  b: THREE.MeshStandardMaterial;
  g: THREE.MeshStandardMaterial;
  o2: THREE.MeshStandardMaterial;
  c: THREE.MeshStandardMaterial;
  w: THREE.MeshStandardMaterial;
}

function makeMeshAlpha(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 64, 64);
  for (let i = 0; i < 64; i += 8) {
    c.clearRect(i, 0, 4, 64);
    c.clearRect(0, i, 64, 4);
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(10, 10);
  return t;
}

function makeGratingAlpha(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 64;
  cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, 64, 64);
  c.clearRect(8, 0, 10, 64);
  c.clearRect(30, 0, 10, 64);
  c.clearRect(52, 0, 10, 64);
  c.clearRect(0, 8, 64, 10);
  c.clearRect(0, 30, 64, 10);
  c.clearRect(0, 52, 64, 10);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 3);
  return t;
}

export function createDotTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 32;
  cv.height = 32;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(16, 16, 2, 16, 16, 14);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(cv);
}

export function createUnitMaterials(): {
  mat: UnitMaterials;
  flow: UnitFlowMaterials;
  textures: THREE.Texture[];
  allMaterials: THREE.Material[];
} {
  const gratingAlpha = makeGratingAlpha();
  const meshAlpha = makeMeshAlpha();

  const mat: UnitMaterials = {
    vessel: new THREE.MeshStandardMaterial({ color: 0xc4cdd6, metalness: 0.08, roughness: 0.72 }),
    firebrick: new THREE.MeshStandardMaterial({ color: 0x58626e, metalness: 0.15, roughness: 0.72 }),
    jacket: new THREE.MeshStandardMaterial({ color: 0xdbe2e9, metalness: 0.06, roughness: 0.74 }),
    greyPaint: new THREE.MeshStandardMaterial({ color: 0x9aa4b0, metalness: 0.08, roughness: 0.72 }),
    pumpBody: new THREE.MeshStandardMaterial({ color: 0x2f7d60, metalness: 0.12, roughness: 0.62 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0xb2bcc6, metalness: 0.12, roughness: 0.65 }),
    black: new THREE.MeshStandardMaterial({ color: 0x343c46, metalness: 0.08, roughness: 0.78 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xaeb7c0, metalness: 0.1, roughness: 0.74 }),
    mid: new THREE.MeshStandardMaterial({ color: 0x76808a, metalness: 0.12, roughness: 0.68 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xd96b2b, metalness: 0.1, roughness: 0.6 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x4e86c2, metalness: 0.1, roughness: 0.6 }),
    green: new THREE.MeshStandardMaterial({ color: 0x3c9460, metalness: 0.1, roughness: 0.62 }),
    coolW: new THREE.MeshStandardMaterial({ color: 0x2ea3a3, metalness: 0.1, roughness: 0.6 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2c6570, metalness: 0.08, roughness: 0.42 }),
    bath: new THREE.MeshStandardMaterial({ color: 0x9fd4d8, metalness: 0.05, roughness: 0.35 }),
    bathSub: new THREE.MeshStandardMaterial({
      color: 0x9fd4d8,
      transparent: true,
      opacity: 0.35,
      metalness: 0.05,
      roughness: 0.35,
      depthWrite: false,
    }),
    conc: new THREE.MeshStandardMaterial({ color: 0x8e98a2, metalness: 0.02, roughness: 0.92 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xe0e6ec, metalness: 0.03, roughness: 0.84 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x20262e, metalness: 0.04, roughness: 0.96 }),
    grating: new THREE.MeshStandardMaterial({
      color: 0x8f99a3,
      metalness: 0.15,
      roughness: 0.72,
      alphaMap: gratingAlpha,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    }),
    beam: new THREE.MeshStandardMaterial({ color: 0x9ea8b2, metalness: 0.1, roughness: 0.72 }),
    fireRed: new THREE.MeshStandardMaterial({ color: 0xcc483f, metalness: 0.1, roughness: 0.62 }),
    oxygen: new THREE.MeshStandardMaterial({ color: 0x4595e3, metalness: 0.1, roughness: 0.58 }),
    ventGrey: new THREE.MeshStandardMaterial({ color: 0xb0b8c0, metalness: 0.1, roughness: 0.68 }),
    red: new THREE.MeshStandardMaterial({ color: 0xc83737, metalness: 0.1, roughness: 0.62 }),
    ring: new THREE.MeshStandardMaterial({ color: 0x59626c, metalness: 0.15, roughness: 0.68 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xe2e8ee, metalness: 0.18, roughness: 0.55 }),
    refr: new THREE.MeshStandardMaterial({ color: 0x844b39, metalness: 0.04, roughness: 0.9, side: THREE.DoubleSide }),
    refrFace: new THREE.MeshStandardMaterial({ color: 0x5e3e33, metalness: 0.04, roughness: 0.92, side: THREE.DoubleSide }),
    meshWire: new THREE.MeshStandardMaterial({
      color: 0xd0d8e0,
      metalness: 0.15,
      roughness: 0.6,
      alphaMap: meshAlpha,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
    }),
    roadMat: new THREE.MeshStandardMaterial({ color: 0x3c4652, metalness: 0.02, roughness: 0.94 }),
    laneMat: new THREE.MeshBasicMaterial({ color: 0x2ffce4, transparent: true, opacity: 0.75 }),
    lampMat: new THREE.MeshStandardMaterial({ color: 0xe8f4ff, emissive: 0xcfe8ff, emissiveIntensity: 1.5 }),
    padSlab: new THREE.MeshStandardMaterial({ color: 0x54606e, roughness: 0.94 }),
    padEdge1: new THREE.LineBasicMaterial({ color: 0x2ffce4, transparent: true, opacity: 0.95 }),
    padEdge2: new THREE.LineBasicMaterial({ color: 0x1fbfae, transparent: true, opacity: 0.45 }),
    padPlane: new THREE.MeshBasicMaterial({
      color: 0x2ffce4,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    groundMat: new THREE.MeshStandardMaterial({ color: 0x4e5966, roughness: 0.95, metalness: 0.02 }),
    plinthMat: new THREE.MeshStandardMaterial({ color: 0x6c7784, roughness: 0.92 }),
    slagLineMat: new THREE.LineBasicMaterial({ color: 0x46d68a }),
  };

  const flow: UnitFlowMaterials = {
    o: new THREE.MeshStandardMaterial({ color: 0xffa040, emissive: 0xff7a00, emissiveIntensity: 1.3 }),
    b: new THREE.MeshStandardMaterial({ color: 0x6aa8ff, emissive: 0x1e5fff, emissiveIntensity: 1.3 }),
    g: new THREE.MeshStandardMaterial({ color: 0x46d68a, emissive: 0x12a355, emissiveIntensity: 1.3 }),
    o2: new THREE.MeshStandardMaterial({ color: 0x7ab4ee, emissive: 0x2b7fd4, emissiveIntensity: 1.3 }),
    c: new THREE.MeshStandardMaterial({ color: 0x40e0d0, emissive: 0x18b0a0, emissiveIntensity: 1.3 }),
    w: new THREE.MeshStandardMaterial({ color: 0xbfc7cd, emissive: 0x9aa4aa, emissiveIntensity: 1.2 }),
  };

  return {
    mat,
    flow,
    textures: [gratingAlpha, meshAlpha],
    allMaterials: [...Object.values(mat), ...Object.values(flow)],
  };
}

export type InspectableEquipCode = 'R1201' | 'T1301' | 'X1301';

export interface DevInspectionEntry {
  state: EquipmentInspectionMode;
  clip: number;
  slider: [number, number];
  plane: THREE.Plane;
  shell: string[];
  detail: string[];
  ints: string[];
  refr: string[];
  mats: { shell: THREE.Material[]; int: THREE.Material[] };
  clonedList: THREE.Material[];
}

export function createDevRegistry(): Record<InspectableEquipCode, DevInspectionEntry> {
  return {
    R1201: {
      state: 'exterior',
      clip: -8,
      slider: [-12.5, -5],
      plane: new THREE.Plane(new THREE.Vector3(0, 0, -1), 60),
      shell: ['R1201-SHELL外壳', 'BURNER-烧嘴总成'],
      detail: ['DETAIL-R1201SHELL'],
      ints: ['GASIFIER-INLET'],
      refr: ['R1201-REFRACTORY衬里'],
      mats: { shell: [], int: [] },
      clonedList: [],
    },
    T1301: {
      state: 'exterior',
      clip: -11,
      slider: [-13.5, -9.5],
      plane: new THREE.Plane(new THREE.Vector3(0, 0, -1), 60),
      shell: ['T1301-SHELL外壳'],
      detail: ['DETAIL-T1301SHELL'],
      ints: ['T1301-TRAYS塔板', 'T1301-DEMOISTER除沫器', 'T1301-INTERNALS内件'],
      refr: [],
      mats: { shell: [], int: [] },
      clonedList: [],
    },
    X1301: {
      state: 'exterior',
      clip: -7.6,
      slider: [-8.6, -6.8],
      plane: new THREE.Plane(new THREE.Vector3(0, 0, -1), 60),
      shell: ['X1301-PROFILE本体'],
      detail: [],
      ints: [],
      refr: [],
      mats: { shell: [], int: [] },
      clonedList: [],
    },
  };
}

export function cloneDevMats(scene: THREE.Scene, devs: Record<InspectableEquipCode, DevInspectionEntry>): void {
  (Object.keys(devs) as InspectableEquipCode[]).forEach((tag) => {
    const d = devs[tag];
    const cache = new Map<string, THREE.Material>();
    const collect = (n: string, cls: 'shell' | 'int') => {
      const g = scene.getObjectByName(n);
      if (!g) return;
      g.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (((mesh as THREE.Mesh).isMesh || (mesh as THREE.InstancedMesh).isInstancedMesh) && mesh.material && !Array.isArray(mesh.material)) {
          let m = cache.get(mesh.material.uuid);
          if (!m) {
            m = mesh.material.clone();
            m.clippingPlanes = [d.plane];
            m.clipShadows = true;
            cache.set(mesh.material.uuid, m);
            d.mats[cls].push(m);
            d.clonedList.push(m);
          }
          mesh.material = m;
        }
      });
    };
    d.shell.concat(d.detail).forEach((n) => collect(n, 'shell'));
    d.ints.concat(d.refr).forEach((n) => collect(n, 'int'));
  });
}

export function refreshDevInspection(
  scene: THREE.Scene,
  devs: Record<InspectableEquipCode, DevInspectionEntry>,
  detailInUnitLod: boolean,
  equipLayerVisible: boolean,
  gasZoneVisible = true,
): void {
  (Object.keys(devs) as InspectableEquipCode[]).forEach((tag) => {
    const d = devs[tag];
    const st = d.state;
    const shellVis = st !== 'interior' && equipLayerVisible && gasZoneVisible;
    d.shell.forEach((n) => {
      const g = scene.getObjectByName(n);
      if (g) g.visible = shellVis;
    });
    d.refr.forEach((n) => {
      const g = scene.getObjectByName(n);
      if (g) g.visible = st !== 'exterior' && equipLayerVisible && gasZoneVisible;
    });
    d.ints.forEach((n) => {
      const g = scene.getObjectByName(n);
      if (g) g.visible = st !== 'exterior' && equipLayerVisible && gasZoneVisible;
    });
    d.detail.forEach((n) => {
      const g = scene.getObjectByName(n);
      if (g) g.visible = shellVis && detailInUnitLod;
    });
    d.mats.shell.forEach((m) => {
      if (st === 'translucent') {
        m.transparent = true;
        m.opacity = 0.28;
        m.depthWrite = false;
      } else {
        m.transparent = false;
        m.opacity = 1;
        m.depthWrite = true;
      }
      m.needsUpdate = true;
    });
    d.plane.constant = st === 'cutaway' ? d.clip : 60;
    const ro = st === 'translucent';
    d.shell.concat(d.detail).forEach((n) => {
      const g = scene.getObjectByName(n);
      if (g) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.renderOrder = ro ? 2 : 0; });
    });
    d.ints.concat(d.refr).forEach((n) => {
      const g = scene.getObjectByName(n);
      if (g) g.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.renderOrder = ro ? 1 : 0; });
    });
  });
}
