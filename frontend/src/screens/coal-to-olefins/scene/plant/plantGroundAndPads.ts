import * as THREE from 'three';
import { addBox, grp, mk } from '../core/geometryHelpers';
import { PlantMaterials } from '../core/materials';

export type PadTuple = [string, number, number, number, number];

export const PLANT_PADS: PadTuple[] = [
  ['P1-铁路装卸', -175, -125, 50, 50],
  ['P1-球罐区', -62, -125, 150, 50],
  ['P1-大甲醇罐区', 49, -125, 70, 50],
  ['P1-污水', 152.5, -125, 115, 50],
  ['P2-PP', -111, -66, 70, 44],
  ['P2-PE', -37, -66, 66, 44],
  ['P2-MTO分离', 52, -66, 96, 44],
  ['P2-小甲醇罐区', 153, -66, 30, 44],
  ['P2-硫回收', 192, -66, 34, 44],
  ['P3-煤', -172, 4, 88, 60],
  ['P3-气化装置', -79, 14, 86, 92],
  ['P3-净化装置', 3.5, -4, 53, 76],
  ['P3-甲醇装置', 93.7, 14, 97, 89],
  ['P3-火炬', 185, 14, 30, 46],
  ['P4-水池空冷', -152.5, 102, 115, 56],
  ['P4-锅炉', -72, 102, 36, 56],
  ['P4-空分', -14, 102, 44, 56],
  ['P4-CCR', 66, 102, 30, 56],
  ['P4-化验', 104, 102, 18, 56],
  ['P4-变电站', 150, 102, 44, 56],
  ['P4-消防', 191, 102, 38, 56],
];

export function buildPlantGroundAndPads(
  scene: THREE.Scene,
  mat: PlantMaterials,
): { padsGrp: THREE.Group; groundGrp: THREE.Group; railGrp: THREE.Group } {
  const base = grp('GROUND-diorama台座', scene);

  const bmesh = (geo: THREE.BufferGeometry, material: THREE.Material, name: string) => {
    const m = new THREE.Mesh(geo, material);
    m.name = name;
    m.receiveShadow = true;
    return m;
  };

  const baseTopMat = new THREE.MeshStandardMaterial({ color: 0x46515c, roughness: 0.95, metalness: 0.05 });
  const baseSkirtMat = new THREE.MeshStandardMaterial({ color: 0x1e252e, roughness: 0.95, metalness: 0.05 });
  const baseRimMat = new THREE.MeshStandardMaterial({ color: 0x10161e, roughness: 0.95, metalness: 0.05 });
  const outerMat = new THREE.ShadowMaterial({ opacity: 0.28, depthWrite: false, fog: false });

  const top = bmesh(new THREE.BoxGeometry(448, 2.5, 322), baseTopMat, 'GROUND-台座顶板');
  top.position.set(0, -1.25, 0);
  base.add(top);

  const skirt = bmesh(new THREE.BoxGeometry(448, 7, 322), baseSkirtMat, 'GROUND-台座侧裙');
  skirt.position.set(0, -6, 0);
  base.add(skirt);

  const rim = bmesh(new THREE.BoxGeometry(444, 1.2, 318), baseRimMat, 'GROUND-台座底缘');
  rim.position.set(0, -10.1, 0);
  base.add(rim);

  const pts: number[] = [];
  for (let x = -220; x <= 220; x += 20) pts.push(x, 0.03, -160, x, 0.03, 160);
  for (let z = -160; z <= 160; z += 20) pts.push(-220, 0.03, z, 220, 0.03, z);
  const gridGeo = new THREE.BufferGeometry();
  gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const grid = new THREE.LineSegments(gridGeo, mat.gridLine);
  grid.name = 'GROUND-台面网格';
  base.add(grid);

  const outer = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), outerMat);
  outer.rotation.x = -Math.PI / 2;
  outer.position.y = -10.9;
  outer.receiveShadow = true;
  outer.name = 'GROUND-台外地面';
  base.add(outer);

  const pts2: number[] = [];
  for (let x = -800; x <= 800; x += 40) pts2.push(x, -10.85, -800, x, -10.85, 800);
  for (let z = -800; z <= 800; z += 40) pts2.push(-800, -10.85, z, 800, -10.85, z);
  const geo2 = new THREE.BufferGeometry();
  geo2.setAttribute('position', new THREE.Float32BufferAttribute(pts2, 3));
  const grid2 = new THREE.LineSegments(geo2, mat.outerGridLine);
  grid2.name = 'GROUND-台外网格';
  base.add(grid2);

  const corners: [number, number][] = [
    [-224, -161],
    [224, -161],
    [-224, 161],
    [224, 161],
  ];
  corners.forEach((o, i) => {
    const g3 = new THREE.BufferGeometry();
    const s = o[0] > 0 ? -8 : 8;
    const t = o[1] > 0 ? -8 : 8;
    g3.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [o[0], 0.06, o[1], o[0] + s, 0.06, o[1], o[0], 0.06, o[1], o[0], 0.06, o[1] + t],
        3,
      ),
    );
    const cm = new THREE.LineSegments(g3, mat.cornerLine);
    cm.name = `GROUND-角标${i + 1}`;
    base.add(cm);
  });

  const rimLine = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(448, 2.5, 322)),
    mat.rimLine,
  );
  rimLine.position.set(0, -1.25, 0);
  rimLine.name = 'GROUND-台座描边';
  base.add(rimLine);

  const padsGrp = grp('GROUND-分区地坪', scene);
  PLANT_PADS.forEach(([tag, x, z, w, d]) => {
    const slab = mk(new THREE.BoxGeometry(w, 0.14, d), mat.padSlab, `${tag}-地坪`);
    slab.position.set(x, tag === 'P3-净化装置' ? 0.09 : 0.07, z);
    padsGrp.add(slab);
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.02, d)), mat.padEdge);
    e.position.set(x, 0.16, z);
    e.name = `${tag}-地坪描边`;
    padsGrp.add(e);
  });
  padsGrp.visible = false;

  const railGrp = grp('RAIL-铁路', scene);
  addBox(railGrp, 'RAIL-铁路-道床', mat.conc, -205, 0.2, -53, 7, 0.4, 194);
  addBox(railGrp, 'RAIL-铁路-钢轨W', mat.steel, -207.5, 0.5, -53, 0.35, 0.15, 194);
  addBox(railGrp, 'RAIL-铁路-钢轨E', mat.steel, -202.5, 0.5, -53, 0.35, 0.15, 194);

  const roadGrp = grp('GROUND-道路', scene);
  addBox(roadGrp, 'GROUND-道路-一排二排间', mat.road, 0, 0.07, -93, 424, 0.14, 8);
  addBox(roadGrp, 'GROUND-道路-二排三排间', mat.road, 0, 0.07, -37, 424, 0.14, 8);
  addBox(roadGrp, 'GROUND-道路-三排四排间', mat.road, 0, 0.07, 65, 424, 0.14, 8);
  addBox(roadGrp, 'GROUND-道路-南界厂前路', mat.road, 0, 0.07, 134, 424, 0.14, 8);
  addBox(roadGrp, 'GROUND-道路-纵向西北段', mat.road, -140, 0.07, -124, 8, 0.14, 56);
  addBox(roadGrp, 'GROUND-道路-纵向西南段', mat.road, -140, 0.07, 82, 8, 0.14, 108);
  addBox(roadGrp, 'GROUND-道路-纵向中', mat.road, 0, 0.07, -8, 8, 0.14, 288);
  addBox(roadGrp, 'GROUND-道路-纵向东', mat.road, 130, 0.07, -8, 8, 0.14, 288);
  addBox(roadGrp, 'GROUND-道路-厂外道路', mat.road, 0, 0.07, 144, 432, 0.14, 12);

  addBox(roadGrp, 'GROUND-管廊带-走廊1', mat.corridor, 0, 0.05, -103, 424, 0.12, 6);
  addBox(roadGrp, 'GROUND-管廊带-走廊2', mat.corridor, 0, 0.05, -46, 424, 0.12, 6);
  addBox(roadGrp, 'GROUND-管廊带-走廊3', mat.corridor, 0, 0.05, 58, 424, 0.12, 6);

  addBox(roadGrp, 'GROUND-道路-装卸区通道', mat.road, -192, 0.06, -125, 6, 0.12, 52);
  addBox(roadGrp, 'GROUND-道路-卸煤站前路', mat.road, -148, 0.06, 47, 60, 0.12, 6);
  addBox(roadGrp, 'GROUND-铺装-绿地1衔接', mat.paving, -156, 0.06, -66, 30, 0.1, 4);
  addBox(roadGrp, 'GROUND-铺装-绿地2衔接', mat.paving, 103, 0.06, -20, 10, 0.1, 10);

  return { padsGrp, groundGrp: base, railGrp };
}
