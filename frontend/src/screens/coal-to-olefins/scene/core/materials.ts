import * as THREE from 'three';

export interface PlantMaterials {
  vessel: THREE.MeshStandardMaterial;
  vesselLt: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  beam: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  conc: THREE.MeshStandardMaterial;
  wall: THREE.MeshStandardMaterial;
  wallLt: THREE.MeshStandardMaterial;
  roof: THREE.MeshStandardMaterial;
  coal: THREE.MeshStandardMaterial;
  pellet: THREE.MeshStandardMaterial;
  oxygen: THREE.MeshStandardMaterial;
  slurry: THREE.MeshStandardMaterial;
  green: THREE.MeshStandardMaterial;
  methanol: THREE.MeshStandardMaterial;
  olefin: THREE.MeshStandardMaterial;
  acid: THREE.MeshStandardMaterial;
  fireRed: THREE.MeshStandardMaterial;
  accentB: THREE.MeshStandardMaterial;
  accentD: THREE.MeshStandardMaterial;
  white: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  pipe: THREE.MeshStandardMaterial;
  road: THREE.MeshStandardMaterial;
  corridor: THREE.MeshStandardMaterial;
  paving: THREE.MeshStandardMaterial;
  greenBelt: THREE.MeshStandardMaterial;
  sulfurPool: THREE.MeshStandardMaterial;
  poolWater: THREE.MeshStandardMaterial;
  rawWater: THREE.MeshStandardMaterial;
  poolShadow: THREE.MeshStandardMaterial;
  padSlab: THREE.MeshStandardMaterial;
  padEdge: THREE.LineBasicMaterial;
  blueEdge: THREE.LineBasicMaterial;
  gridLine: THREE.LineBasicMaterial;
  outerGridLine: THREE.LineBasicMaterial;
  cornerLine: THREE.LineBasicMaterial;
  rimLine: THREE.LineBasicMaterial;
  halo: THREE.MeshStandardMaterial;
  pilotLamp: THREE.MeshStandardMaterial;
  steam: THREE.MeshStandardMaterial;
  frBlue: THREE.MeshStandardMaterial;
  flGreen: THREE.MeshStandardMaterial;
  flRed: THREE.MeshStandardMaterial;
}

export interface PlantFlowMaterials {
  coal: THREE.MeshStandardMaterial;
  gas: THREE.MeshStandardMaterial;
  water: THREE.MeshStandardMaterial;
  oxy: THREE.MeshStandardMaterial;
  meoh: THREE.MeshStandardMaterial;
  olef: THREE.MeshStandardMaterial;
  pellet: THREE.MeshStandardMaterial;
  flare: THREE.MeshStandardMaterial;
}

export function createPlantMaterials(): {
  mat: PlantMaterials;
  flow: PlantFlowMaterials;
  allMaterials: THREE.Material[];
} {
  const mat: PlantMaterials = {
    vessel: new THREE.MeshStandardMaterial({ color: 0x64798c, metalness: 0.15, roughness: 0.65 }),
    vesselLt: new THREE.MeshStandardMaterial({ color: 0x9fb2c4, metalness: 0.15, roughness: 0.6 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x46586a, metalness: 0.2, roughness: 0.7 }),
    beam: new THREE.MeshStandardMaterial({ color: 0x3c4c5c, metalness: 0.15, roughness: 0.7 }),
    black: new THREE.MeshStandardMaterial({ color: 0x1c242e, metalness: 0.1, roughness: 0.8 }),
    conc: new THREE.MeshStandardMaterial({ color: 0x3f4c5a, metalness: 0.05, roughness: 0.95 }),
    wall: new THREE.MeshStandardMaterial({ color: 0x8496a6, metalness: 0.05, roughness: 0.85 }),
    wallLt: new THREE.MeshStandardMaterial({ color: 0x9fb2c4, metalness: 0.05, roughness: 0.85 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x2c3a48, metalness: 0.1, roughness: 0.9 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x141a20, metalness: 0.05, roughness: 1 }),
    pellet: new THREE.MeshStandardMaterial({ color: 0xa8b8c4, metalness: 0.1, roughness: 0.7 }),
    oxygen: new THREE.MeshStandardMaterial({ color: 0x4a739c, metalness: 0.4, roughness: 0.4 }),
    slurry: new THREE.MeshStandardMaterial({ color: 0x8a4a28, metalness: 0.4, roughness: 0.45 }),
    green: new THREE.MeshStandardMaterial({ color: 0x2e6352, metalness: 0.4, roughness: 0.45 }),
    methanol: new THREE.MeshStandardMaterial({ color: 0x2a8a80, metalness: 0.4, roughness: 0.4 }),
    olefin: new THREE.MeshStandardMaterial({ color: 0x5a93a8, metalness: 0.4, roughness: 0.4 }),
    acid: new THREE.MeshStandardMaterial({ color: 0x55506a, metalness: 0.3, roughness: 0.5 }),
    fireRed: new THREE.MeshStandardMaterial({ color: 0x6e3a34, metalness: 0.2, roughness: 0.6 }),
    accentB: new THREE.MeshStandardMaterial({ color: 0x3e6a9e, metalness: 0.15, roughness: 0.6 }),
    accentD: new THREE.MeshStandardMaterial({ color: 0x27425f, metalness: 0.15, roughness: 0.65 }),
    white: new THREE.MeshStandardMaterial({ color: 0xb8c6d2, metalness: 0.1, roughness: 0.7 }),
    water: new THREE.MeshStandardMaterial({ color: 0x16303e, metalness: 0.15, roughness: 0.3 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0x51616f, metalness: 0.3, roughness: 0.6 }),
    road: new THREE.MeshStandardMaterial({ color: 0x1d232b, roughness: 0.95 }),
    corridor: new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.9, transparent: true, opacity: 0.5 }),
    paving: new THREE.MeshStandardMaterial({ color: 0x3a4450, roughness: 0.9 }),
    greenBelt: new THREE.MeshStandardMaterial({ color: 0x24382e, roughness: 0.95 }),
    sulfurPool: new THREE.MeshStandardMaterial({ color: 0xd8c25a, emissive: 0x6a5a10, emissiveIntensity: 0.25 }),
    poolWater: new THREE.MeshStandardMaterial({ color: 0x1e4a52, metalness: 0.15, roughness: 0.3, transparent: true, opacity: 0.85 }),
    rawWater: new THREE.MeshStandardMaterial({ color: 0x25606a, transparent: true, opacity: 0.85 }),
    poolShadow: new THREE.MeshStandardMaterial({ color: 0x0e1620, roughness: 0.9, transparent: true, opacity: 0.7 }),
    padSlab: new THREE.MeshStandardMaterial({ color: 0x1a212b, roughness: 0.95 }),
    padEdge: new THREE.LineBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.35 }),
    blueEdge: new THREE.LineBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.6 }),
    gridLine: new THREE.LineBasicMaterial({ color: 0x2a4456, transparent: true, opacity: 0.10 }),
    outerGridLine: new THREE.LineBasicMaterial({ color: 0x1a2a38, transparent: true, opacity: 0.12 }),
    cornerLine: new THREE.LineBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.5 }),
    rimLine: new THREE.LineBasicMaterial({ color: 0x4d7ba6, transparent: true, opacity: 0.85 }),
    halo: new THREE.MeshStandardMaterial({ color: 0xff8c1a, transparent: true, opacity: 0.12, depthWrite: false }),
    pilotLamp: new THREE.MeshStandardMaterial({ color: 0xffc070, emissive: 0xffa030, emissiveIntensity: 1.4 }),
    steam: new THREE.MeshStandardMaterial({ color: 0xdde8ee, transparent: true, opacity: 0.18, depthWrite: false }),
    frBlue: new THREE.MeshStandardMaterial({ color: 0x4a6a9a, roughness: 0.7 }),
    flGreen: new THREE.MeshStandardMaterial({ color: 0x2e7d4f, roughness: 0.85 }),
    flRed: new THREE.MeshStandardMaterial({ color: 0x8a5a3a, roughness: 0.85 }),
  };

  const flow: PlantFlowMaterials = {
    coal: new THREE.MeshStandardMaterial({ color: 0x8a4a28, emissive: 0xa85a28, emissiveIntensity: 0.9 }),
    gas: new THREE.MeshStandardMaterial({ color: 0x64798c, emissive: 0x6a7c8c, emissiveIntensity: 0.9 }),
    water: new THREE.MeshStandardMaterial({ color: 0x2e6352, emissive: 0x2a8a62, emissiveIntensity: 0.9 }),
    oxy: new THREE.MeshStandardMaterial({ color: 0x4a739c, emissive: 0x2a5a8e, emissiveIntensity: 0.9 }),
    meoh: new THREE.MeshStandardMaterial({ color: 0x2a8a80, emissive: 0x1a8a7e, emissiveIntensity: 0.9 }),
    olef: new THREE.MeshStandardMaterial({ color: 0x5a93a8, emissive: 0x2e86a2, emissiveIntensity: 0.9 }),
    pellet: new THREE.MeshStandardMaterial({ color: 0xa8b8c4, emissive: 0x6a7c8c, emissiveIntensity: 0.85 }),
    flare: new THREE.MeshStandardMaterial({ color: 0x64798c, emissive: 0x5a6a78, emissiveIntensity: 0.85 }),
  };

  const allMaterials: THREE.Material[] = [
    ...Object.values(mat),
    ...Object.values(flow),
  ];

  return { mat, flow, allMaterials };
}

export class MaterialVariantCache {
  private readonly variants = new WeakMap<THREE.Material, { highlight?: THREE.Material; dim?: THREE.Material }>();
  private readonly created: THREE.Material[] = [];
  private readonly highlightTint = new THREE.Color(0xf1f8fb);
  private readonly highlightEmission = new THREE.Color(0x547888);

  get(material: THREE.Material, highlighted: boolean): THREE.Material {
    let entry = this.variants.get(material);
    if (!entry) {
      entry = {};
      this.variants.set(material, entry);
    }
    const key = highlighted ? 'highlight' : 'dim';
    if (!entry[key]) {
      const cloned = material.clone();
      const std = cloned as THREE.MeshStandardMaterial;
      if (std.color) {
        if (highlighted) std.color.lerp(this.highlightTint, 0.32);
        else std.color.multiplyScalar(0.2);
      }
      if (std.emissive) {
        if (highlighted) {
          std.emissive.lerp(this.highlightEmission, 0.42);
          std.emissiveIntensity = Math.max(std.emissiveIntensity || 0, 0.62);
        } else {
          std.emissive.multiplyScalar(0.12);
        }
      }
      entry[key] = cloned;
      this.created.push(cloned);
    }
    return entry[key]!;
  }

  dispose(): void {
    for (const m of this.created) {
      m.dispose();
    }
    this.created.length = 0;
  }
}

export function createSkyGradientTexture(stops: [string, string, string]): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 2;
  cv.height = 512;
  const ctx = cv.getContext('2d')!;
  const gr = ctx.createLinearGradient(0, 0, 0, 512);
  gr.addColorStop(0, stops[0]);
  gr.addColorStop(0.55, stops[1]);
  gr.addColorStop(1, stops[2]);
  ctx.fillStyle = gr;
  ctx.fillRect(0, 0, 2, 512);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
