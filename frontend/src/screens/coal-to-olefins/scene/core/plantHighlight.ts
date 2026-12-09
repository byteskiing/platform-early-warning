import * as THREE from 'three';
import { GasificationUnitId } from '../../../../contracts/scene-controller.contract';
import { PlantSubScene } from '../plant/plantZoneRegistry';

export class PlantHighlightManager {
  private readonly originalMaterials = new Map<THREE.Object3D, THREE.Material | THREE.Material[]>();
  private readonly selectionShells: THREE.Mesh[] = [];
  private readonly outlineMaterial = new THREE.MeshBasicMaterial({
    color: 0xeaf8ff,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  clear(plant: PlantSubScene): void {
    while (this.selectionShells.length) {
      const shell = this.selectionShells.pop()!;
      shell.parent?.remove(shell);
    }
    this.originalMaterials.forEach((mat, obj) => {
      (obj as THREE.Mesh).material = mat;
    });
    this.originalMaterials.clear();
    plant.scene.background = plant.normalBackground;
    if (plant.scene.fog) {
      plant.scene.fog.color.copy(plant.normalFogColor);
    }
  }

  emphasize(plant: PlantSubScene, target: 'plant' | GasificationUnitId | null): void {
    this.clear(plant);
    if (!target) return;

    plant.scene.background = plant.selectedBackground;
    if (plant.scene.fog) {
      plant.scene.fog.color.copy(plant.selectedFogColor);
    }

    const shellCandidates: THREE.Mesh[] = [];
    plant.scene.traverse((obj) => {
      if (!obj.userData.eoManaged || !obj.visible || obj.userData.eoLayer === 'hazard') return;
      const mesh = obj as THREE.Mesh;
      if (!mesh.material) return;
      const isHighlighted = target === 'plant' ? Boolean(obj.userData.eoUnit) : obj.userData.eoUnit === target;
      const original = mesh.material;
      this.originalMaterials.set(mesh, original);
      mesh.material = Array.isArray(original)
        ? original.map((m) => plant.materialVariants.get(m, isHighlighted))
        : plant.materialVariants.get(original, isHighlighted);

      if (mesh.isMesh && !(mesh as THREE.InstancedMesh).isInstancedMesh && isHighlighted && mesh.geometry) {
        mesh.geometry.computeBoundingSphere();
        if (!mesh.geometry.boundingSphere || mesh.geometry.boundingSphere.radius > 0.45) {
          shellCandidates.push(mesh);
        }
      }
    });

    for (const obj of shellCandidates) {
      const shell = new THREE.Mesh(obj.geometry, this.outlineMaterial);
      shell.scale.setScalar(1.022);
      shell.renderOrder = -1;
      obj.add(shell);
      this.selectionShells.push(shell);
    }
  }

  dispose(): void {
    while (this.selectionShells.length) {
      const shell = this.selectionShells.pop()!;
      shell.parent?.remove(shell);
    }
    this.originalMaterials.clear();
    this.outlineMaterial.dispose();
  }
}
