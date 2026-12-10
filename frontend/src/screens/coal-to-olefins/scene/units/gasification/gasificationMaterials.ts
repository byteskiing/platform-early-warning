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
    vessel: new THREE.MeshStandardMaterial({ color: 0x747a80, metalness: 0.4, roughness: 0.38 }),
    firebrick: new THREE.MeshStandardMaterial({ color: 0x3a3f46, metalness: 0.72, roughness: 0.34 }),
    jacket: new THREE.MeshStandardMaterial({ color: 0xb2bac2, metalness: 0.55, roughness: 0.5 }),
    greyPaint: new THREE.MeshStandardMaterial({ color: 0x6b7480, metalness: 0.55, roughness: 0.5 }),
    pumpBody: new THREE.MeshStandardMaterial({ color: 0x1f5c46, metalness: 0.5, roughness: 0.45 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x85898d, metalness: 0.35, roughness: 0.48 }),
    black: new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.5, roughness: 0.55 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x929aa2, metalness: 0.35, roughness: 0.7 }),
    mid: new THREE.MeshStandardMaterial({ color: 0x505050, metalness: 0.6, roughness: 0.4 }),
    orange: new THREE.MeshStandardMaterial({ color: 0xc4561a, metalness: 0.55, roughness: 0.4 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x3a6ea8, metalness: 0.55, roughness: 0.4 }),
    green: new THREE.MeshStandardMaterial({ color: 0x2e7d4f, metalness: 0.5, roughness: 0.45 }),
    coolW: new THREE.MeshStandardMaterial({ color: 0x1f8a8a, metalness: 0.5, roughness: 0.4 }),
    water: new THREE.MeshStandardMaterial({ color: 0x1e4a52, metalness: 0.25, roughness: 0.3 }),
    bath: new THREE.MeshStandardMaterial({ color: 0x9fd4d8, metalness: 0.1, roughness: 0.25 }),
    bathSub: new THREE.MeshStandardMaterial({
      color: 0x9fd4d8,
      transparent: true,
      opacity: 0.35,
      metalness: 0.1,
      roughness: 0.3,
      depthWrite: false,
    }),
    conc: new THREE.MeshStandardMaterial({ color: 0x6f757b, metalness: 0.05, roughness: 0.9 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xcfd5da, metalness: 0.05, roughness: 0.85 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x14161a, metalness: 0.05, roughness: 1 }),
    grating: new THREE.MeshStandardMaterial({
      color: 0x6a7076,
      metalness: 0.55,
      roughness: 0.6,
      alphaMap: gratingAlpha,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
    }),
    beam: new THREE.MeshStandardMaterial({ color: 0x828a92, metalness: 0.35, roughness: 0.55 }),
    fireRed: new THREE.MeshStandardMaterial({ color: 0xb5342c, metalness: 0.35, roughness: 0.5 }),
    oxygen: new THREE.MeshStandardMaterial({ color: 0x2b7fd4, metalness: 0.5, roughness: 0.35 }),
    ventGrey: new THREE.MeshStandardMaterial({ color: 0x8a8f94, metalness: 0.5, roughness: 0.5 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb02020, metalness: 0.4, roughness: 0.45 }),
    ring: new THREE.MeshStandardMaterial({ color: 0x3a3f44, metalness: 0.6, roughness: 0.4 }),
    silver: new THREE.MeshStandardMaterial({ color: 0xc9d0d8, metalness: 0.85, roughness: 0.28 }),
    refr: new THREE.MeshStandardMaterial({ color: 0x6e3a2a, metalness: 0.05, roughness: 0.9, side: THREE.DoubleSide }),
    refrFace: new THREE.MeshStandardMaterial({ color: 0x4a2f26, metalness: 0.05, roughness: 0.95, side: THREE.DoubleSide }),
    meshWire: new THREE.MeshStandardMaterial({
      color: 0xb8c2cc,
      metalness: 0.8,
      roughness: 0.35,
      alphaMap: meshAlpha,
      alphaTest: 0.3,
      side: THREE.DoubleSide,
    }),
    roadMat: new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.95 }),
    laneMat: new THREE.MeshBasicMaterial({ color: 0x2ffce4, transparent: true, opacity: 0.75 }),
    lampMat: new THREE.MeshStandardMaterial({ color: 0xe8f4ff, emissive: 0xcfe8ff, emissiveIntensity: 1.5 }),
    padSlab: new THREE.MeshStandardMaterial({ color: 0x2e353d, roughness: 0.95 }),
    padEdge1: new THREE.LineBasicMaterial({ color: 0x2ffce4, transparent: true, opacity: 0.95 }),
    padEdge2: new THREE.LineBasicMaterial({ color: 0x1fbfae, transparent: true, opacity: 0.45 }),
    padPlane: new THREE.MeshBasicMaterial({
      color: 0x2ffce4,
      transparent: true,
      opacity: 0.15,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    groundMat: new THREE.MeshStandardMaterial({ color: 0x11161d, roughness: 0.98, metalness: 0.02 }),
    plinthMat: new THREE.MeshStandardMaterial({ color: 0x424b54, roughness: 0.95 }),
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
