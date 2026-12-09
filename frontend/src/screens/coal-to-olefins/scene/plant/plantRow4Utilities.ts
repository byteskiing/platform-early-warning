import * as THREE from 'three';
import {
  V,
  addBldg,
  addBox,
  addCone,
  addCyl,
  addCylX,
  addEdges,
  addHTank,
  addInclBox,
  addSph,
  addTorusY,
  grp,
  mk,
} from '../core/geometryHelpers';
import { PlantMaterials } from '../core/materials';
import { addLadderS } from '../core/structureHelpers';

export function buildPlantRow4Utilities(
  scene: THREE.Scene,
  mat: PlantMaterials,
): { group: THREE.Group; steamCones: THREE.Mesh[] } {
  const P4 = grp('P4-公用辅助', scene);
  const steamCones: THREE.Mesh[] = [];

  /* --- P4-A 水池 + 空冷岛 --- */
  const gWater = grp('P4-水池空冷', P4);
  addBox(gWater, 'P4-循环水池-堰墙N', mat.conc, -192, 1.3, 112.6, 40, 2.6, 0.8);
  addBox(gWater, 'P4-循环水池-堰墙S', mat.conc, -192, 1.3, 85.4, 40, 2.6, 0.8);
  addBox(gWater, 'P4-循环水池-堰墙W', mat.conc, -211.6, 1.3, 99, 0.8, 2.6, 28);
  addBox(gWater, 'P4-循环水池-堰墙E', mat.conc, -172.4, 1.3, 99, 0.8, 2.6, 28);
  addBox(gWater, 'P4-循环水池-水面', mat.poolWater, -192, 1.9, 99, 38.4, 0.12, 26.4);

  addBox(gWater, 'P4-原水池-堰墙N', mat.conc, -157, 1.3, 108.6, 26, 2.4, 0.8);
  addBox(gWater, 'P4-原水池-堰墙S', mat.conc, -157, 1.3, 89.4, 26, 2.4, 0.8);
  addBox(gWater, 'P4-原水池-堰墙W', mat.conc, -169.6, 1.3, 99, 0.8, 2.4, 20);
  addBox(gWater, 'P4-原水池-堰墙E', mat.conc, -144.4, 1.3, 99, 0.8, 2.4, 20);
  addBox(gWater, 'P4-原水池-水面', mat.rawWater, -157, 1.9, 99, 24.4, 0.12, 18.4);

  [
    [-120, 88],
    [-120, 112],
  ].forEach((o, ci) => {
    const tag = `P4-空冷岛-0${ci + 1}`;
    const ag = grp(tag, gWater);
    addBox(ag, `${tag}-平台板`, mat.steel, o[0], 6, o[1], 30, 0.5, 12);
    addBox(ag, `${tag}-平台裙板`, mat.accentD, o[0], 5.6, o[1], 30, 0.7, 12);
    for (let i = 0; i < 8; i++) {
      const x = o[0] - 14 + i * 4;
      addCyl(ag, `${tag}-支腿${i + 1}a`, mat.steel, x, 3, o[1] - 5.5, 0.35, 0.35, 6, 8);
      addCyl(ag, `${tag}-支腿${i + 1}b`, mat.steel, x, 3, o[1] + 5.5, 0.35, 0.35, 6, 8);
    }
    for (let i = 0; i < 9; i++) {
      const x = o[0] - 12.8 + i * 3.2;
      addInclBox(ag, `${tag}-A形管束-${i + 1}a`, mat.wallLt, V(x, 6.2, o[1] - 5.4), V(x, 13.5, o[1]), 2.2, 0.3);
      addInclBox(ag, `${tag}-A形管束-${i + 1}b`, mat.wallLt, V(x, 6.2, o[1] + 5.4), V(x, 13.5, o[1]), 2.2, 0.3);
      addCyl(ag, `${tag}-风叶盘-${i + 1}`, mat.beam, x, 5.4, o[1], 1.6, 1.6, 0.1, 14);
    }
    const fgeo = new THREE.TorusGeometry(1.9, 0.18, 10, 24);
    fgeo.rotateX(Math.PI / 2);
    const fim = new THREE.InstancedMesh(fgeo, mat.black, 9);
    fim.name = `${tag}-轴流风机环(实例化)`;
    const fm = new THREE.Matrix4();
    for (let i = 0; i < 9; i++) {
      fm.makeTranslation(o[0] - 12.8 + i * 3.2, 5.4, o[1]);
      fim.setMatrixAt(i, fm);
    }
    fim.castShadow = true;
    fim.instanceMatrix.needsUpdate = true;
    ag.add(fim);

    [-9, 0, 9].forEach((dx, i) => {
      const steam = mk(new THREE.ConeGeometry(3.2, 5, 14), mat.steam, `${tag}-羽流-${i + 1}`);
      steam.position.set(o[0] + dx, 16.5, o[1]);
      ag.add(steam);
      steamCones.push(steam);
    });
    addBldg(ag, `${tag}-凝液泵房`, o[0] - 21, o[1], 4, 3, 3, mat.wallLt, mat.roof, mat.black);
  });
  addBldg(gWater, 'P4-循环水泵房', -152, 120, 11, 6, 8, mat.wallLt, mat.roof, mat.black);

  /* --- P4-B 锅炉 --- */
  const gBoiler = grp('P4-锅炉', P4);
  addBldg(gBoiler, 'P4-锅炉厂房', -72, 88, 16, 20, 30, mat.wallLt, mat.roof, mat.black);
  addCylX(gBoiler, 'P4-锅炉本体-01汽包', mat.vessel, -86, 7, 80, 2.4, 9, 16);
  addCylX(gBoiler, 'P4-锅炉本体-02汽包', mat.vessel, -86, 7, 96, 2.4, 9, 16);
  addBox(gBoiler, 'P4-锅炉本体-01钢架', mat.beam, -90, 4, 80, 6, 8, 5);
  addBox(gBoiler, 'P4-锅炉本体-02钢架', mat.beam, -90, 4, 96, 6, 8, 5);

  const kd = grp('P4-锅炉燃料气分液罐', gBoiler);
  addCyl(kd, 'P4-锅炉燃料气分液罐-裙座', mat.steel, -52, 1.1, 96, 1.3, 1.4, 2.2, 14);
  addCyl(kd, 'P4-锅炉燃料气分液罐-罐体', mat.vessel, -52, 4.8, 96, 1.2, 1.2, 5, 14);
  addSph(kd, 'P4-锅炉燃料气分液罐-顶封头', mat.vessel, -52, 7.5, 96, 1.2, 1, 0.45, 1);
  addTorusY(kd, 'P4-锅炉燃料气分液罐-平台', mat.steel, -52, 6.2, 96, 1.6, 0.1);
  addLadderS(kd, 'P4-锅炉燃料气分液罐-直梯', mat.steel, -50.6, 96, 0, 8);

  addCyl(gBoiler, 'P4-蒸汽烟囱-筒体', mat.conc, -72, 34, 116, 3.2, 4.6, 68, 20);
  (
    [
      [16, 4.3, mat.accentD],
      [32, 4.0, mat.black],
      [48, 3.7, mat.accentD],
      [60, 3.5, mat.black],
    ] as [number, number, THREE.Material][]
  ).forEach(([y, r, m]) => addTorusY(gBoiler, `P4-蒸汽烟囱-环带${y}`, m, -72, y, 116, r + 0.06, 0.9));

  /* --- P4-C 空分装置 --- */
  const gAsu = grp('P4-空分', P4);
  const asu = grp('P4-ASU冷箱', gAsu);
  addBox(asu, 'P4-ASU冷箱-主箱体', mat.white, -16, 14, 78, 14, 28, 10);
  addBox(asu, 'P4-ASU冷箱-副箱体', mat.white, -2, 10, 78, 8, 20, 8);
  addCyl(asu, 'P4-ASU冷箱-顶部管束1', mat.vesselLt, -20, 30, 76, 0.5, 0.5, 4, 10);
  addCyl(asu, 'P4-ASU冷箱-顶部管束2', mat.vesselLt, -16, 30, 76, 0.5, 0.5, 4, 10);
  addCyl(asu, 'P4-ASU冷箱-顶部弯管', mat.vesselLt, -18, 32.4, 78, 0.5, 0.5, 9, 10);
  addEdges(asu, 'P4-ASU冷箱-电蓝描边', 15, 29, 10, -16, 14.5, 78, mat.blueEdge);
  addBox(gAsu, 'P4-空分吸风口塔', mat.wall, -32, 4, 77, 6, 8, 3);

  const ac = grp('P4-空分水洗塔', gAsu);
  addCyl(ac, 'P4-空分水洗塔-下塔', mat.vesselLt, -22, 8, 92, 3.2, 3.2, 16, 16);
  addCyl(ac, 'P4-空分水洗塔-上塔', mat.vesselLt, -22, 18, 92, 2.3, 2.3, 14, 16);
  addSph(ac, 'P4-空分水洗塔-顶封头', mat.vesselLt, -22, 25.5, 92, 2.3, 1, 0.45, 1);
  [
    [-6, 1],
    [2, 2],
  ].forEach(([x, idx]) => {
    addCyl(ac, `P4-空分精馏塔-吸附器${idx}`, mat.vesselLt, x, 4.5, 92, 1.8, 1.8, 8, 14);
    addSph(ac, `P4-空分精馏塔-吸附器${idx}-下封头`, mat.vesselLt, x, 0.5, 92, 1.8, 1, 0.45, 1);
    addSph(ac, `P4-空分精馏塔-吸附器${idx}-顶封头`, mat.vesselLt, x, 8.5, 92, 1.8, 1, 0.45, 1);
  });

  [
    [-26, 110],
    [-8, 110],
    [-26, 124],
    [-8, 124],
  ].forEach((o, i) => {
    const nm = `P4-空分-低温储罐-0${i + 1}`;
    addHTank(gAsu, nm, o[0], o[1], 2.5, 16, mat.vesselLt, mat.steel, 'x');
    addSph(gAsu, `${nm}-西封头`, mat.vesselLt, o[0] - 8, 3.2, o[1], 2.5, 0.45, 1, 1);
    addSph(gAsu, `${nm}-东封头`, mat.vesselLt, o[0] + 8, 3.2, o[1], 2.5, 0.45, 1, 1);
  });
  [
    [4, 110],
    [4, 124],
  ].forEach((o, i) => {
    const tag = `P4-空分-汽化器-0${i + 1}`;
    addCyl(gAsu, `${tag}-筒体`, mat.vesselLt, o[0], 3, o[1], 1.3, 1.3, 6, 12);
    [-0.9, 0.9].forEach((dx, j) => addBox(gAsu, `${tag}-翅片${j + 1}`, mat.steel, o[0] + dx, 3, o[1], 0.12, 4, 1.6));
  });
  [
    [-44, 84],
    [-44, 112],
  ].forEach((o, i) => {
    const d = mk(new THREE.CylinderGeometry(6, 6, 0.12, 20), mat.greenBelt, `P4-隔离绿化带-0${i + 1}`);
    d.position.set(o[0], 0.1, o[1]);
    gAsu.add(d);
    addCyl(gAsu, `P4-隔离绿化乔木-0${i + 1}a`, mat.green, o[0] - 2, 1.2, o[1] - 1, 0.8, 0.3, 2.4, 8);
    addCyl(gAsu, `P4-隔离绿化乔木-0${i + 1}b`, mat.green, o[0] + 2, 1.2, o[1] + 1, 0.8, 0.3, 2.4, 8);
  });

  /* --- P4-E CCR & P4-F 化验 --- */
  const gCcr = grp('P4-CCR', P4);
  addBldg(gCcr, 'P4-中央控制室', 66, 99, 30, 10, 18, mat.wallLt, mat.roof, mat.black);
  addBox(gCcr, 'P4-中央控制室-窗带', mat.black, 66, 7.2, 99, 28, 0.8, 16.5);
  addBox(gCcr, 'P4-中央控制室-阶梯平台', mat.conc, 66, 0.5, 88.5, 12, 1, 4);

  addBldg(grp('P4-化验', P4), 'P4-化验室', 104, 99, 12, 9, 14, mat.wallLt, mat.roof, mat.black);

  /* --- P4-G 变电站 --- */
  const gSub = grp('P4-变电站', P4);
  addBldg(gSub, 'P4-变电站-GIS配电楼', 136, 90, 16, 10, 10, mat.wall, mat.roof, mat.black);
  [143, 151, 159, 167].forEach((x, i) => {
    const bt = `P4-主变压器-0${i + 1}`;
    addBox(gSub, `${bt}-罐体`, mat.steel, x, 1.8, 106, 5, 3.6, 4);
    for (let k = 0; k < 3; k++) addCyl(gSub, `${bt}-高压套管${k + 1}`, mat.black, x - 1.4 + k * 1.4, 4.6, 106, 0.25, 0.25, 2.4, 10);
    for (let k = 0; k < 3; k++) addBox(gSub, `${bt}-散热翅${k + 1}`, mat.steel, x - 1.2 + k * 1.2, 1.9, 108.2, 0.16, 2.4, 0.28);
    addCyl(gSub, `P4-进线构架-立柱${i + 1}a`, mat.steel, x - 3, 4.5, 98, 0.3, 0.3, 9, 10);
    addCyl(gSub, `P4-进线构架-立柱${i + 1}b`, mat.steel, x + 3, 4.5, 98, 0.3, 0.3, 9, 10);
    addBox(gSub, `P4-进线构架-横梁${i + 1}`, mat.steel, x, 9, 98, 6.6, 0.3, 0.3);
    for (let k = 0; k < 2; k++) addCyl(gSub, `P4-绝缘子串-${i + 1}-${k + 1}`, mat.black, x - 0.7 + k * 1.4, 8.2, 98, 0.12, 0.12, 1.4, 8);
  });
  [
    [133, 114],
    [167, 114],
  ].forEach((o, i) => {
    addCyl(gSub, `P4-避雷针-${i + 1}-杆`, mat.steel, o[0], 7, o[1], 0.05, 0.14, 14, 8);
    addCone(gSub, `P4-避雷针-${i + 1}-尖端`, mat.steel, o[0], 14.6, o[1], 0.2, 1.2);
  });
  addBox(gSub, 'P4-变电所围墙-N', mat.conc, 150, 0.8, 83.2, 42, 1.6, 0.25);
  addBox(gSub, 'P4-变电所围墙-S', mat.conc, 150, 0.8, 114.8, 42, 1.6, 0.25);
  addBox(gSub, 'P4-变电所围墙-W', mat.conc, 129.2, 0.8, 99, 0.25, 1.6, 31.4);
  addBox(gSub, 'P4-变电所围墙-E', mat.conc, 170.8, 0.8, 99, 0.25, 1.6, 31.4);

  /* --- P4-H 消防站 --- */
  const gFire = grp('P4-消防', P4);
  addBldg(gFire, 'P4-消防站-车库', 183, 86, 16, 8, 11, mat.fireRed, mat.roof, mat.black);
  addBox(gFire, 'P4-消防站-车库门(朝厂内)', mat.wallLt, 183, 2, 80.4, 12, 3.6, 0.3);
  addBldg(gFire, 'P4-消防水泵房', 195, 86, 9, 5, 7, mat.fireRed, mat.roof, mat.black);
  [
    [199, 104],
    [199, 114],
  ].forEach((o, i) => {
    const tag = `P4-消防水罐-0${i + 1}`;
    addCyl(gFire, `${tag}-罐体`, mat.accentB, o[0], 3.8, o[1], 4, 4, 7, 18);
    addTorusY(gFire, `${tag}-顶缘环带`, mat.wallLt, o[0], 7, o[1], 4.05, 0.12);
  });
  [179, 187, 195].forEach((x, i) => addHTank(gFire, `P4-泡沫罐-0${i + 1}`, x, 118, 2.5, 10, mat.fireRed, mat.steel, 'x'));
  addBldg(gFire, 'P4-训练塔', 203, 88, 6, 18, 6, mat.wall, mat.roof, mat.black);

  return { group: P4, steamCones };
}
