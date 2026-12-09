import * as THREE from 'three';
import {
  addBldg,
  addBox,
  addCyl,
  addCylX,
  addCylZ,
  addEdges,
  addHTank,
  addSph,
  addTorusX,
  addTorusY,
  grp,
  mk,
  pipeRun,
} from '../core/geometryHelpers';
import { PlantMaterials } from '../core/materials';
import { BAND_FS, addLadderS, addRingBand } from '../core/structureHelpers';

type PurCol = [number, number, number, string, 'A' | 'B' | 'C'];

export function buildPlantRow3PurifyAndMethanol(
  P3: THREE.Group,
  pipeParent: THREE.Object3D,
  mat: PlantMaterials,
): { flameMat: THREE.MeshStandardMaterial; flameMesh: THREE.Mesh } {
  const mkPump = (p: THREE.Object3D, tag: string, x: number, z: number, dir = 1) => {
    addBox(p, `${tag}-底座`, mat.conc, x, 0.25, z, 2.2, 0.5, 1.2);
    addSph(p, `${tag}-泵体`, mat.green, x, 0.95, z, 0.5);
    addCylX(p, `${tag}-电机`, mat.black, x + dir * 1.2, 0.95, z, 0.38, 1.1, 12);
  };

  /* --- P3-D 净化装置区 --- */
  const buildPurTrain = (
    prefix: string,
    xoff: number,
    zN: number,
    zS: number,
    rowN: PurCol[],
    rowS: PurCol[],
  ): THREE.Group => {
    const t = grp(prefix, P3);
    t.position.x = xoff;
    const buildRow = (cols: PurCol[], tz: number) => {
      cols.forEach(([x, H, r, nm, tier]) => {
        const tag = `${prefix}-${nm}`;
        const gg = grp(tag, t);
        const yB = 2.4;
        const top = yB + H;
        addCyl(gg, `${tag}-裙座`, mat.steel, x, 1.2, tz, r + 0.2, r + 0.3, 2.4, 18);
        if (tier === 'A') {
          addCyl(gg, `${tag}-下段筒体`, mat.vesselLt, x, yB + H * 0.18, tz, r, r, H * 0.36, 18);
          addCyl(gg, `${tag}-中段筒体(细腰)`, mat.vesselLt, x, yB + H * 0.53, tz, r * 0.97, r * 0.97, H * 0.34, 18);
          addCyl(gg, `${tag}-上段筒体`, mat.vesselLt, x, yB + H * 0.85, tz, r, r, H * 0.3, 18);
          addTorusY(gg, `${tag}-段间法兰环下`, mat.black, x, yB + H * 0.36, tz, r * 0.99, 0.1);
          addTorusY(gg, `${tag}-段间法兰环上`, mat.black, x, yB + H * 0.7, tz, r * 0.99, 0.1);
          [0.2, 0.42, 0.65, 0.85].forEach((f, k) => addTorusY(gg, `${tag}-平台${k + 1}`, mat.steel, x, yB + H * f, tz, r + 0.6, 0.12));
          addRingBand(gg, `${tag}-塔盘环带`, mat.steel, x, yB, H, tz, r + 0.05, 0.07, BAND_FS);
          addTorusY(gg, `${tag}-除沫器段环带`, mat.steel, x, top - 1.2, tz, r + 0.1, 0.18);
          addCyl(gg, `${tag}-净化气出口加强短管`, mat.vesselLt, x, top + 1, tz, r * 0.28, r * 0.28, 1.6, 12);
          addTorusY(gg, `${tag}-出口法兰`, mat.black, x, top + 1.9, tz, r * 0.36, 0.09);
          addCylX(gg, `${tag}-原料气入口接管`, mat.black, x - r - 0.9, yB + H * 0.3, tz, r * 0.24, 1.6, 10);
        } else if (tier === 'B') {
          addCyl(gg, `${tag}-塔体`, mat.vesselLt, x, yB + H / 2, tz, r, r, H, 18);
          [0.25, 0.5, 0.75].forEach((f, k) => addTorusY(gg, `${tag}-平台${k + 1}`, mat.steel, x, yB + H * f, tz, r + 0.6, 0.12));
          addRingBand(gg, `${tag}-塔盘环带`, mat.steel, x, yB, H, tz, r + 0.05, 0.07, BAND_FS);
          [0.4, 0.62].forEach((f, k) => addTorusY(gg, `${tag}-中段法兰环${k + 1}`, mat.black, x, yB + H * f, tz, r + 0.05, 0.1));
          addTorusY(gg, `${tag}-除沫器段环带`, mat.steel, x, top - 1.2, tz, r + 0.08, 0.14);
          addCyl(gg, `${tag}-塔顶法兰短管`, mat.black, x, top + 0.8, tz, 0.4, 0.4, 1.6, 10);
        } else {
          addCyl(gg, `${tag}-塔体`, mat.vesselLt, x, yB + H / 2, tz, r, r, H, 18);
          [0.35, 0.7].forEach((f, k) => addTorusY(gg, `${tag}-平台${k + 1}`, mat.steel, x, yB + H * f, tz, r + 0.6, 0.12));
          addRingBand(gg, `${tag}-塔盘环带`, mat.steel, x, yB, H, tz, r + 0.05, 0.07, BAND_FS);
          addTorusY(gg, `${tag}-中段法兰环`, mat.black, x, yB + H * 0.52, tz, r + 0.05, 0.1);
          const px = x + r + 3.2 + 2 <= 39.5 ? x + r + 3.2 : x - r - 3.2;
          mkPump(gg, `${tag}-塔底泵`, px, tz + 4.5);
        }
        addSph(gg, `${tag}-顶封头`, mat.vesselLt, x, top, tz, r, 1, 0.45, 1);
        addCylX(gg, `${tag}-塔底接管1`, mat.black, x + r + 0.8, 1.2, tz, 0.26, 1.4, 10);
        addCylX(gg, `${tag}-塔底接管2`, mat.black, x - r - 0.8, 1.2, tz, 0.26, 1.4, 10);
      });
    };
    buildRow(rowN, zN);
    buildRow(rowS, zS);
    pipeRun(t, `PIPE-${prefix}-吸收塔底溶剂去闪蒸塔`, [[6.1, 3, zN], [6.1, 3, zN - 5.2], [29.6, 3, zN - 5.2], [29.6, 6, zN - 5.2], [29.6, 6, zN + 0.5]], 0.3, mat.vesselLt, mat.black);
    pipeRun(t, `PIPE-${prefix}-闪蒸塔去再生塔`, [[30.2, 8, zN], [30.2, 8, zN + 5], [28.6, 8, zN + 5]], 0.25, mat.vesselLt, mat.black);
    return t;
  };

  const purRowN: PurCol[] = [
    [1.5, 54, 3.3, 'CO₂洗涤塔-01', 'A'],
    [13, 38, 2.8, 'H₂S吸收塔-02', 'A'],
    [24.5, 44, 2.5, '再生塔-03', 'B'],
    [34, 24, 2.2, '闪蒸塔-04', 'C'],
  ];
  const purRowS: PurCol[] = [
    [7, 32, 2, '回收塔-05', 'B'],
    [21, 28, 1.8, '水洗塔-06', 'C'],
    [33, 24, 1.6, '精洗塔-07', 'C'],
  ];
  const t1 = buildPurTrain('P3-净化T1', -19, -28, -12, purRowN, purRowS);
  addHTank(t1, 'P3-净化T1-酸性气分液罐-01', 31, -22, 1.6, 6, mat.vessel, mat.steel, 'x');
  const t2 = buildPurTrain('P3-净化T2', -11, 8, 24, purRowN, purRowS);
  addHTank(t2, 'P3-净化T2-酸性气分液罐-02', 31, 18, 1.6, 6, mat.vessel, mat.steel, 'x');

  /* --- P3-E 甲醇合成 + 压缩 --- */
  const gSyn = grp('P3-甲醇合成', P3);
  gSyn.position.z = -12;
  [-8, 14].forEach((z, i) => {
    const tag = `P3-甲醇合成反应器-0${i + 1}`;
    const gg = grp(tag, gSyn);
    addCyl(gg, `${tag}-裙座`, mat.steel, 58, 1.6, z, 4.8, 5.0, 3.2, 20);
    addCyl(gg, `${tag}-筒体`, mat.vessel, 58, 12, z, 4.6, 4.6, 18, 20);
    addSph(gg, `${tag}-球冠封头`, mat.vessel, 58, 21.5, z, 4.6, 1, 0.5, 1);
    addTorusY(gg, `${tag}-平台`, mat.steel, 58, 10, z, 5.1, 0.12);
    addLadderS(gg, `${tag}-直梯`, mat.steel, 58 + 5.2, z, 0, 13);
    [9, 15].forEach((y, k) => addTorusX(gg, `${tag}-催化剂床层法兰${k + 1}`, mat.black, 58, y, z, 4.65, 0.14));
    addCyl(gg, `${tag}-顶部进气大接管`, mat.vesselLt, 58, 24.2, z, 0.9, 0.9, 2.4, 14);
    addTorusY(gg, `${tag}-进气法兰`, mat.black, 58, 25.5, z, 1.15, 0.12);
    addCylX(gg, `${tag}-反应气出口大接管`, mat.vesselLt, 60.2, 17, z, 0.9, 2.2, 14);
    addTorusX(gg, `${tag}-出口法兰`, mat.black, 61.4, 17, z, 1.15, 0.12);
    addTorusY(gg, `${tag}-检修平台2`, mat.steel, 58, 15, z, 5.0, 0.12);
    [6, 13, 19].forEach((y, k) => addTorusY(gg, `${tag}-保温蒙皮环带${k + 1}`, mat.vesselLt, 58, y, z, 4.68, 0.15));
  });

  const UZ = [-8, 14];
  const UZC = [-14, 3];
  UZ.forEach((z0, i) => {
    const n = `0${i + 1}`;
    const zc = UZC[i];
    const bf = grp(`P3-甲醇合成-缓冲罐-${n}`, gSyn);
    addCyl(bf, `P3-甲醇合成-缓冲罐-${n}-裙座`, mat.steel, 47, 1.1, z0, 2.0, 2.1, 2.2, 16);
    addCyl(bf, `P3-甲醇合成-缓冲罐-${n}-罐体`, mat.vessel, 47, 6.5, z0, 1.8, 1.8, 8, 16);
    addSph(bf, `P3-甲醇合成-缓冲罐-${n}-顶封头`, mat.vessel, 47, 10.9, z0, 1.8, 1, 0.45, 1);
    addTorusY(bf, `P3-甲醇合成-缓冲罐-${n}-平台`, mat.steel, 47, 8.8, z0, 2.4, 0.1);
    addLadderS(bf, `P3-甲醇合成-缓冲罐-${n}-直梯`, mat.steel, 49.3, z0, 0, 12);
    addCylX(bf, `P3-甲醇合成-缓冲罐-${n}-合成气入口接管`, mat.vesselLt, 45, 9.8, z0, 0.3, 1.2, 10);

    const gd = grp(`P3-甲醇合成-保护床-${n}`, gSyn);
    addCyl(gd, `P3-甲醇合成-保护床-${n}-裙座`, mat.steel, 51.5, 1.0, z0, 1.4, 1.5, 2.0, 14);
    addCyl(gd, `P3-甲醇合成-保护床-${n}-罐体`, mat.vessel, 51.5, 5.5, z0, 1.3, 1.3, 7, 14);
    addSph(gd, `P3-甲醇合成-保护床-${n}-顶封头`, mat.vessel, 51.5, 9.2, z0, 1.3, 1, 0.45, 1);
    [0.35, 0.62].forEach((k) => addTorusY(gd, `P3-甲醇合成-保护床-${n}-催化剂床层环带${k}`, mat.black, 51.5, 2 + 7 * k, z0, 1.35, 0.08));
    addLadderS(gd, `P3-甲醇合成-保护床-${n}-直梯`, mat.steel, 53.2, z0, 0, 10);

    const sp = grp(`P3-甲醇合成-分离器-${n}`, gSyn);
    addCyl(sp, `P3-甲醇合成-分离器-${n}-裙座`, mat.steel, 82, 0.9, z0, 2.4, 2.5, 1.8, 16);
    addCyl(sp, `P3-甲醇合成-分离器-${n}-筒体`, mat.vessel, 82, 7.3, z0, 2.2, 2.2, 11, 16);
    addSph(sp, `P3-甲醇合成-分离器-${n}-顶封头`, mat.vessel, 82, 13.3, z0, 2.2, 1, 0.45, 1);
    addTorusY(sp, `P3-甲醇合成-分离器-${n}-平台`, mat.steel, 82, 11, z0, 2.7, 0.1);
    addLadderS(sp, `P3-甲醇合成-分离器-${n}-直梯`, mat.steel, 84.7, z0, 0, 14);

    const cp = grp(`P3-甲醇合成-循环气压缩机-${n}`, gSyn);
    addCylX(cp, `P3-甲醇合成-循环气压缩机-${n}-电机`, mat.black, 70.8, 1.6, zc, 0.8, 2.2, 14);
    addCylX(cp, `P3-甲醇合成-循环气压缩机-${n}-缸体`, mat.green, 73.6, 1.6, zc, 0.6, 1.8, 12);

    const dm = grp(`P3-甲醇合成-汽包-${n}`, gSyn);
    [
      [67.5, z0 - 3.5],
      [70.5, z0 - 3.5],
      [67.5, z0 + 3.5],
      [70.5, z0 + 3.5],
    ].forEach((o, k) => addCyl(dm, `P3-甲醇合成-汽包-${n}-支柱${k + 1}`, mat.steel, o[0], 5.5, o[1], 0.3, 0.3, 11, 8));
    addCylZ(dm, `P3-甲醇合成-汽包-${n}-筒体`, mat.vessel, 69, 13, z0, 1.6, 7, 16);
    addCyl(dm, `P3-甲醇合成-汽包-${n}-液位计`, mat.water, 69, 13, z0 + 3.4, 0.06, 0.06, 4, 8);
    addCyl(dm, `P3-甲醇合成-汽包-${n}-蒸汽出口接管`, mat.vesselLt, 69, 15.3, z0, 0.4, 0.4, 1.4, 10);
    addCyl(dm, `P3-甲醇合成-汽包-${n}-下降管接管`, mat.vesselLt, 67.5, 10.7, z0, 0.3, 0.3, 1.4, 10);

    const ph = grp(`P3-甲醇合成-预热器-${n}`, gSyn);
    addCylX(ph, `P3-甲醇合成-预热器-${n}-筒体`, mat.vessel, 64, 2.4, z0 - 9, 1.0, 7, 14);
    addTorusX(ph, `P3-甲醇合成-预热器-${n}-管箱法兰`, mat.black, 60.8, 2.4, z0 - 9, 1.05, 0.09);

    const ix = grp(`P3-甲醇合成-中间换热器-${n}`, gSyn);
    addCylX(ix, `P3-甲醇合成-中间换热器-${n}-筒体`, mat.vessel, 64, 2.4, z0 + 7, 1.1, 7, 14);
    addTorusX(ix, `P3-甲醇合成-中间换热器-${n}-折流板环1`, mat.black, 62.8, 2.4, z0 + 7, 1.13, 0.07);
    addTorusX(ix, `P3-甲醇合成-中间换热器-${n}-折流板环2`, mat.black, 65.4, 2.4, z0 + 7, 1.13, 0.07);

    const cd = grp(`P3-甲醇合成-冷凝器-${n}`, gSyn);
    addCylX(cd, `P3-甲醇合成-冷凝器-${n}-筒体`, mat.vesselLt, 75, 2.4, z0, 1.1, 7, 14);
    addTorusX(cd, `P3-甲醇合成-冷凝器-${n}-水室法兰`, mat.black, 71.8, 2.4, z0, 1.15, 0.09);
  });

  const fl = grp('P3-甲醇低压闪蒸罐', gSyn);
  addCyl(fl, 'P3-甲醇低压闪蒸罐-裙座', mat.steel, 82, 1.1, 3, 2.1, 2.2, 2.2, 16);
  addCyl(fl, 'P3-甲醇低压闪蒸罐-罐体', mat.vesselLt, 82, 6, 3, 2.0, 2.0, 8, 16);
  addSph(fl, 'P3-甲醇低压闪蒸罐-顶封头', mat.vesselLt, 82, 10.4, 3, 2.0, 1, 0.45, 1);
  addTorusY(fl, 'P3-甲醇低压闪蒸罐-平台', mat.steel, 82, 8.4, 3, 2.6, 0.1);
  addLadderS(fl, 'P3-甲醇低压闪蒸罐-直梯', mat.steel, 84.5, 3, 0, 11);

  addBldg(gSyn, 'P3-合成气压缩厂房', 66, 30, 34, 14, 12, mat.wall, mat.roof, mat.black);
  addCylX(gSyn, 'P3-合成气压缩机组-01缸体', mat.accentB, 58, 2.6, 38, 1.6, 8, 14);
  addCylX(gSyn, 'P3-合成气压缩机组-02缸体', mat.accentB, 74, 2.6, 38, 1.6, 8, 14);
  addBox(gSyn, 'P3-合成气压缩机组-01电机', mat.black, 52, 2.6, 38, 2.6, 3.2, 3.2);
  addBox(gSyn, 'P3-合成气压缩机组-02电机', mat.black, 80, 2.6, 38, 2.6, 3.2, 3.2);

  UZ.forEach((_, i) => {
    pipeRun(gSyn, `PIPE-甲醇合成-分离器底部去闪蒸罐-${i + 1}`, [[82, 1.5, i === 0 ? -5.5 : 11.5], [82, 1.5, i === 0 ? 1.0 : 5.0]], 0.26, mat.methanol, mat.black);
  });
  pipeRun(gSyn, 'PIPE-甲醇低压闪蒸罐至粗甲醇缓冲罐', [[84.0, 1.5, 3], [86, 1.5, 3], [86, 1.5, 26], [86, 6, 26], [87.8, 6, 26]], 0.26, mat.methanol, mat.black);

  const sm = new THREE.Matrix4();
  let sk = 0;
  const sim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 1.6, 2.0), mat.steel, UZ.length * 6);
  sim.name = 'P3-甲醇合成-鞍座(实例化)';
  UZ.forEach((z0) => {
    [
      [62, z0 - 9],
      [66, z0 - 9],
      [62, z0 + 7],
      [66, z0 + 7],
      [73, z0],
      [77, z0],
    ].forEach((o) => {
      sm.makeTranslation(o[0], 1.2, o[1]);
      sim.setMatrixAt(sk++, sm);
    });
  });
  sim.castShadow = true;
  sim.instanceMatrix.needsUpdate = true;
  gSyn.add(sim);

  const kim = new THREE.InstancedMesh(new THREE.BoxGeometry(5, 0.6, 2.6), mat.steel, UZC.length);
  kim.name = 'P3-甲醇合成-压缩机撬座(实例化)';
  UZC.forEach((zc, i) => {
    sm.makeTranslation(74, 0.3, zc);
    kim.setMatrixAt(i, sm);
  });
  kim.castShadow = true;
  kim.instanceMatrix.needsUpdate = true;
  gSyn.add(kim);

  /* --- P3-F 甲醇精馏 --- */
  const gDist = grp('P3-精馏', P3);
  gDist.position.set(-10, 0, -27);
  (
    [
      [107, 6, 38, 2, '预塔-01', 3],
      [107, 26, 50, 2.2, '加压主塔-02', 4],
      [107, 46, 48, 2.2, '常压主塔-03', 3],
    ] as [number, number, number, number, string, number][]
  ).forEach(([x, z, H, r, nm, np]) => {
    const tag = `P3-甲醇精馏-${nm}`;
    const gg = grp(tag, gDist);
    const yB = 2.4;
    const top = yB + H;
    addCyl(gg, `${tag}-裙座`, mat.steel, x, 1.2, z, r + 0.2, r + 0.3, 2.4, 18);
    addCyl(gg, `${tag}-塔体`, mat.vesselLt, x, yB + H / 2, z, r, r, H, 18);
    addSph(gg, `${tag}-顶封头`, mat.vesselLt, x, top, z, r, 1, 0.45, 1);
    [0.2, 0.45, 0.7, 0.9].slice(0, np).forEach((f, k) => addTorusY(gg, `${tag}-平台${k + 1}`, mat.steel, x, yB + H * f, z, r + 0.6, 0.12));
    addRingBand(gg, `${tag}-塔盘环带`, mat.steel, x, yB, H, z, r + 0.05, 0.07, BAND_FS);
    if (np === 4) addTorusY(gg, `${tag}-除沫器段环带`, mat.steel, x, top - 1.2, z, r + 0.1, 0.16);
    addLadderS(gg, `${tag}-直梯`, mat.steel, x + r + 0.9, z, 0, top);
    addCylX(gg, `${tag}-塔底接管1`, mat.black, x + r + 0.8, 1.2, z, 0.24, 1.4, 10);
    addCylX(gg, `${tag}-塔底接管2`, mat.black, x - r - 0.8, 1.2, z, 0.24, 1.4, 10);
    const rz = z + r + 3;
    addCylZ(gg, `${tag}-再沸器`, mat.vessel, x, 2.8, rz, 1.1, 4, 14);
    addBox(gg, `${tag}-再沸器鞍座1`, mat.steel, x, 1.2, rz - 1.4, 2.0, 1.6, 0.5);
    addBox(gg, `${tag}-再沸器鞍座2`, mat.steel, x, 1.2, rz + 1.4, 2.0, 1.6, 0.5);
    pipeRun(gg, `${tag}-塔底去再沸器`, [[x, 1.0, z + r], [x, 1.0, rz], [x + 1.2, 1.0, rz], [x + 1.2, 2.8, rz]], 0.2, mat.black, mat.black);
    pipeRun(gg, `${tag}-再沸器返塔`, [[x - 1.2, 3.9, rz], [x - 1.2, 6.5, rz], [x - 1.2, 6.5, z + r - 0.2]], 0.2, mat.black, mat.black);
  });
  [10, 26, 42].forEach((z, i) => mkPump(gDist, `P3-甲醇精馏循环泵-0${i + 1}`, 101, z, -1));
  pipeRun(gDist, 'PIPE-甲醇精馏泵吸入总管', [[101, 1.2, 6], [101, 1.2, 46]], 0.18, mat.black, mat.black);
  pipeRun(gDist, 'PIPE-甲醇精馏-加压常压热耦合', [[107, 42, 26], [107, 42, 46], [107, 38.5, 46]], 0.3, mat.vesselLt, mat.black);

  /* --- P3-G PSA --- */
  const gPsa = grp('P3-PSA', P3);
  gPsa.position.set(-17, 0, -18);
  [-5, 1, 7, 13, 19, 25, 31, 37, 43, 49].forEach((z, i) => {
    const tag = `P3-PSA吸附塔-${i < 9 ? '0' : ''}${i + 1}`;
    addCyl(gPsa, `${tag}-塔体`, mat.vessel, 134, 9.6, z, 1.5, 1.5, 18.2, 14);
    addSph(gPsa, `${tag}-顶封头`, mat.vessel, 134, 19.2, z, 1.5, 1, 0.45, 1);
    addSph(gPsa, `${tag}-底封头`, mat.vessel, 134, 0.6, z, 1.5, 1, 0.45, 1);
    addRingBand(gPsa, `${tag}-吸附床层环带`, mat.steel, 134, 0.5, 18.2, z, 1.56, 0.09, [0.32, 0.66]);
  });
  addCylZ(gPsa, 'P3-PSA吸附塔列-底部集合管', mat.pipe, 131.5, 1.2, 22, 0.8, 60, 14);

  const ib = grp('P3-PSA入口缓冲罐', gPsa);
  addCyl(ib, 'P3-PSA入口缓冲罐-裙座', mat.steel, 140, 1.2, -12, 2.3, 2.4, 2.4, 16);
  addCyl(ib, 'P3-PSA入口缓冲罐-罐体', mat.vessel, 140, 7.7, -12, 2.2, 2.2, 11, 16);
  addSph(ib, 'P3-PSA入口缓冲罐-顶封头', mat.vessel, 140, 13.6, -12, 2.2, 1, 0.45, 1);
  addTorusY(ib, 'P3-PSA入口缓冲罐-平台', mat.steel, 140, 10.5, -12, 2.8, 0.12);
  addLadderS(ib, 'P3-PSA入口缓冲罐-直梯', mat.steel, 142.8, -12, 0, 14);

  const ob = grp('P3-PSA出口缓冲罐', gPsa);
  addCyl(ob, 'P3-PSA出口缓冲罐-裙座', mat.steel, 140, 1.2, 56, 2.1, 2.2, 2.4, 16);
  addCyl(ob, 'P3-PSA出口缓冲罐-罐体', mat.vessel, 140, 7.7, 56, 2.0, 2.0, 11, 16);
  addSph(ob, 'P3-PSA出口缓冲罐-顶封头', mat.vessel, 140, 13.6, 56, 2.0, 1, 0.45, 1);
  addTorusY(ob, 'P3-PSA出口缓冲罐-平台', mat.steel, 140, 10.5, 56, 2.6, 0.12);
  addLadderS(ob, 'P3-PSA出口缓冲罐-直梯', mat.steel, 142.5, 56, 0, 14);

  /* --- 粗甲醇缓冲罐 --- */
  const gDrum = grp('P3-粗甲醇缓冲罐', P3);
  addCyl(gDrum, 'P3-粗甲醇缓冲罐-裙座', mat.steel, 90, 1.2, 14, 2.3, 2.4, 2.4, 16);
  addCyl(gDrum, 'P3-粗甲醇缓冲罐-罐体', mat.vesselLt, 90, 7.4, 14, 2.2, 2.2, 8, 16);
  addSph(gDrum, 'P3-粗甲醇缓冲罐-顶封头', mat.vesselLt, 90, 11.8, 14, 2.2, 1, 0.45, 1);
  addTorusY(gDrum, 'P3-粗甲醇缓冲罐-平台', mat.steel, 90, 9.5, 14, 2.8, 0.12);
  addLadderS(gDrum, 'P3-粗甲醇缓冲罐-直梯', mat.steel, 92.8, 14, 0, 12);

  /* --- P3-I 火炬 --- */
  const gFlare = grp('P3-火炬', P3);
  const FX = 185;
  const FZ = 14;
  addCyl(gFlare, 'P3-火炬-桁架塔体', mat.steel, FX, 26, FZ, 0.9, 1.6, 52, 14);
  addTorusY(gFlare, 'P3-火炬-环带1', mat.accentD, FX, 46, FZ, 1.0, 0.22);
  addTorusY(gFlare, 'P3-火炬-环带2', mat.accentD, FX, 49, FZ, 0.95, 0.22);

  const diagLen = Math.sqrt(2.4 * 2.4 + 8 * 8);
  const dgeo = new THREE.BoxGeometry(diagLen, 0.12, 0.12);
  const dim = new THREE.InstancedMesh(dgeo, mat.steel, 24);
  dim.name = 'P3-火炬-腹杆(实例化)';
  const dm = new THREE.Matrix4();
  const dq = new THREE.Quaternion();
  const dv = new THREE.Vector3(1, 0, 0);
  const sc = new THREE.Vector3(1, 1, 1);
  const dirs: [number, number, number][] = [
    [2.4, 8, 0],
    [-2.4, 8, 0],
    [0, 8, 2.4],
    [0, 8, -2.4],
  ];
  let di = 0;
  for (let k = 0; k < 6; k++) {
    const ym = 8 + k * 8;
    dirs.forEach((d) => {
      dq.setFromUnitVectors(dv, new THREE.Vector3(d[0], d[1], d[2]).normalize());
      dm.compose(new THREE.Vector3(FX, ym, FZ), dq, sc);
      dim.setMatrixAt(di++, dm);
    });
  }
  dim.castShadow = true;
  dim.instanceMatrix.needsUpdate = true;
  gFlare.add(dim);

  addTorusY(gFlare, 'P3-火炬-平台1', mat.steel, FX, 42, FZ, 2.0, 0.1);
  addTorusY(gFlare, 'P3-火炬-平台2', mat.steel, FX, 49, FZ, 1.8, 0.1);
  const halo = mk(new THREE.SphereGeometry(2.8, 14, 12), mat.halo, 'P3-火炬-光晕');
  halo.position.set(FX, 57, FZ);
  gFlare.add(halo);
  addCyl(gFlare, 'P3-火炬-火炬头', mat.black, FX, 52.8, FZ, 0.45, 0.7, 2.4, 12);
  addSph(gFlare, 'P3-火炬-常明灯', mat.pilotLamp, FX, 54.5, FZ, 0.55);

  const flameMat = new THREE.MeshStandardMaterial({
    color: 0xffdf9e,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.2,
    transparent: true,
    opacity: 0.85,
  });
  const flameMesh = mk(new THREE.ConeGeometry(1.1, 4.2, 10), flameMat, 'P3-火炬-火舌');
  flameMesh.position.set(FX, 56.8, FZ);
  gFlare.add(flameMesh);

  addEdges(gFlare, 'P3-火炬-电蓝描边', 3.5, 54, 3, FX, 27, FZ, mat.blueEdge);
  const kod = grp('P3-火炬分液罐', gFlare);
  addCylX(kod, 'P3-火炬分液罐-罐体', mat.vessel, 176, 2.6, 34, 2, 8, 16);
  addBox(kod, 'P3-火炬分液罐-鞍座1', mat.steel, 173, 1.2, 34, 1.2, 2.2, 2.4);
  addBox(kod, 'P3-火炬分液罐-鞍座2', mat.steel, 179, 1.2, 34, 1.2, 2.2, 2.4);
  pipeRun(pipeParent, 'P3-分液罐至火炬管线', [[179, 2.6, 34], [183, 2.6, 34], [183, 2.6, 14], [184.5, 2.6, 14], [184.5, 48, 14]], 0.22, mat.pipe, mat.black);

  return { flameMat, flameMesh };
}
