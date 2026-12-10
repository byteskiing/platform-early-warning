import * as THREE from 'three';
import { TwinFocusLevel } from '../../../../contracts/scene-controller.contract';
import { MaterialVariantCache } from './materials';
import { PlantHighlightManager } from './plantHighlight';
import { PlantSubScene } from '../plant/plantZoneRegistry';
import { UnitSubScene, resolveUnitPickInfo } from '../units/gasification/gasificationPipesAndParticles';

const MAX_SHELLS = 48;

/** 求对象所属分区（沿父链取第一个 eoZone 标注） */
export function zoneOfObject(obj: THREE.Object3D): string | undefined {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const z = cur.userData?.eoZone;
    if (typeof z === 'string') return z;
    cur = cur.parent;
  }
  return undefined;
}

export type UnitHighlightPredicate = (mesh: THREE.Mesh) => boolean;

export function makeZonePredicate(zone: string): UnitHighlightPredicate {
  return (mesh) => zoneOfObject(mesh) === zone;
}

export function makeEquipPredicate(scene: THREE.Scene, equipCode: string): UnitHighlightPredicate {
  return (mesh) => resolveUnitPickInfo(mesh, scene)?.equipCode === equipCode;
}

/**
 * 单元场景（气化装置3D图）hover 高亮：命中网格换高亮克隆材质并加白色背面轮廓壳，
 * 视觉规格与总图（PlantHighlightManager）保持一致（无橙色自发光）；
 * 克隆材质继承原材质的分区裁剪平面，避免隔离状态下高亮导致超界管线重新出现。
 */
export class UnitHighlightManager {
  private readonly original = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
  private readonly variants = new MaterialVariantCache();
  private readonly shells: THREE.Mesh[] = [];
  private readonly outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0xeaf8ff,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  highlight(scene: THREE.Scene, predicate: UnitHighlightPredicate): void {
    this.clear();
    scene.updateMatrixWorld(true);
    const shellCandidates: THREE.Mesh[] = [];
    scene.traverseVisible((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material || mesh.userData.noPick === true) return;
      if (!predicate(mesh)) return;
      const original = mesh.material;
      this.original.set(mesh, original);
      mesh.material = Array.isArray(original)
        ? original.map((m) => (m ? this.variantOf(m) : m))
        : this.variantOf(original);
      if (shellCandidates.length < MAX_SHELLS && mesh.geometry && !(mesh as THREE.InstancedMesh).isInstancedMesh) {
        mesh.geometry.computeBoundingSphere();
        if ((mesh.geometry.boundingSphere?.radius ?? 0) > 0.4) shellCandidates.push(mesh);
      }
    });
    for (const m of shellCandidates) {
      const shell = new THREE.Mesh(m.geometry, this.outlineMaterial);
      shell.scale.setScalar(1.022);
      shell.renderOrder = -1;
      m.add(shell);
      this.shells.push(shell);
    }
  }

  private variantOf(m: THREE.Material): THREE.Material {
    const v = this.variants.get(m, true);
    v.clippingPlanes = m.clippingPlanes;
    v.clipShadows = m.clipShadows;
    return v;
  }

  clear(): void {
    this.original.forEach((mat, mesh) => {
      mesh.material = mat;
    });
    this.original.clear();
    while (this.shells.length) {
      const s = this.shells.pop()!;
      s.parent?.remove(s);
    }
  }

  dispose(): void {
    this.clear();
    this.variants.dispose();
    this.outlineMaterial.dispose();
  }
}

/** 按空间层级应用 hover 高亮：总图=气化装置整体（其余压暗）；装置=单元分区；单元=设备 */
export function applySceneEmphasis(
  plant: PlantSubScene | null,
  unit: UnitSubScene | null,
  plantHighlight: PlantHighlightManager,
  unitHighlight: UnitHighlightManager,
  focusLevel: TwinFocusLevel,
  hoveredTarget: string | null,
): void {
  if (plant && focusLevel === 'factory') {
    const gasPlant = hoveredTarget === 'gasification' || hoveredTarget === 'P3-气化装置';
    plantHighlight.emphasize(plant, gasPlant ? 'plant' : null);
  }
  if (unit && focusLevel !== 'factory') {
    if (focusLevel === 'plant' && hoveredTarget) {
      unitHighlight.highlight(unit.scene, makeZonePredicate(hoveredTarget));
    } else if (focusLevel === 'unit' && hoveredTarget) {
      unitHighlight.highlight(unit.scene, makeEquipPredicate(unit.scene, hoveredTarget));
    } else {
      unitHighlight.clear();
    }
  }
}
