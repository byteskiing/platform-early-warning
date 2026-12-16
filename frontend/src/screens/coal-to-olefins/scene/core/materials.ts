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
    vessel: new THREE.MeshStandardMaterial({ color: 0xc8d1da, metalness: 0.06, roughness: 0.78 }),
    vesselLt: new THREE.MeshStandardMaterial({ color: 0xe2e8ee, metalness: 0.04, roughness: 0.75 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x9aa4b0, metalness: 0.1, roughness: 0.74 }),
    beam: new THREE.MeshStandardMaterial({ color: 0x85909c, metalness: 0.08, roughness: 0.78 }),
    black: new THREE.MeshStandardMaterial({ color: 0x323d4a, metalness: 0.05, roughness: 0.85 }),
    conc: new THREE.MeshStandardMaterial({ color: 0x7c8794, metalness: 0.02, roughness: 0.94 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xcfd7df, metalness: 0.03, roughness: 0.86 }),
    wallLt: new THREE.MeshStandardMaterial({ color: 0xdce3ea, metalness: 0.03, roughness: 0.84 }),
    roof: new THREE.MeshStandardMaterial({ color: 0x74808c, metalness: 0.05, roughness: 0.88 }),
    coal: new THREE.MeshStandardMaterial({ color: 0x202832, metalness: 0.04, roughness: 0.96 }),
    pellet: new THREE.MeshStandardMaterial({ color: 0xd5dfe8, metalness: 0.05, roughness: 0.76 }),
    oxygen: new THREE.MeshStandardMaterial({ color: 0x6392bd, metalness: 0.1, roughness: 0.64 }),
    slurry: new THREE.MeshStandardMaterial({ color: 0xa6623d, metalness: 0.1, roughness: 0.68 }),
    green: new THREE.MeshStandardMaterial({ color: 0x43826d, metalness: 0.08, roughness: 0.68 }),
    methanol: new THREE.MeshStandardMaterial({ color: 0x3ca398, metalness: 0.1, roughness: 0.64 }),
    olefin: new THREE.MeshStandardMaterial({ color: 0x6da8bd, metalness: 0.1, roughness: 0.64 }),
    acid: new THREE.MeshStandardMaterial({ color: 0x726d8a, metalness: 0.08, roughness: 0.68 }),
    fireRed: new THREE.MeshStandardMaterial({ color: 0x944f47, metalness: 0.08, roughness: 0.68 }),
    accentB: new THREE.MeshStandardMaterial({ color: 0x5684b8, metalness: 0.08, roughness: 0.68 }),
    accentD: new THREE.MeshStandardMaterial({ color: 0x3a5b7d, metalness: 0.08, roughness: 0.72 }),
    white: new THREE.MeshStandardMaterial({ color: 0xe4ebf2, metalness: 0.04, roughness: 0.76 }),
    water: new THREE.MeshStandardMaterial({ color: 0x285466, metalness: 0.08, roughness: 0.42 }),
    pipe: new THREE.MeshStandardMaterial({ color: 0xa8b3be, metalness: 0.12, roughness: 0.68 }),
    road: new THREE.MeshStandardMaterial({ color: 0x3d4754, metalness: 0.02, roughness: 0.94 }),
    corridor: new THREE.MeshStandardMaterial({ color: 0x4c5866, roughness: 0.9, transparent: true, opacity: 0.55 }),
    paving: new THREE.MeshStandardMaterial({ color: 0x667280, roughness: 0.9 }),
    greenBelt: new THREE.MeshStandardMaterial({ color: 0x3f5b4c, roughness: 0.94 }),
    sulfurPool: new THREE.MeshStandardMaterial({ color: 0xd8c25a, emissive: 0x6a5a10, emissiveIntensity: 0.25 }),
    poolWater: new THREE.MeshStandardMaterial({ color: 0x2c6872, metalness: 0.08, roughness: 0.4, transparent: true, opacity: 0.85 }),
    rawWater: new THREE.MeshStandardMaterial({ color: 0x357c88, transparent: true, opacity: 0.85 }),
    poolShadow: new THREE.MeshStandardMaterial({ color: 0x25303d, roughness: 0.9, transparent: true, opacity: 0.35 }),
    padSlab: new THREE.MeshStandardMaterial({ color: 0x465260, roughness: 0.94 }),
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
