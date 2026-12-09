import * as THREE from 'three';
import {
  V,
  addBldg,
  addBox,
  addCone,
  addCyl,
  addCylX,
  addCylZ,
  addEdges,
  addHTank,
  addInclBox,
  addSph,
  addTorusY,
  grp,
  mk,
  pipeRun,
} from '../core/geometryHelpers';
import { PlantMaterials } from '../core/materials';
import { addDike, addLadderS } from '../core/structureHelpers';

function buildPP(parent: THREE.Object3D, prefix: string, X0: number, cz: number, mat: PlantMaterials): void {
  const sub = grp(prefix, parent);
  const zS = cz + 12;
  const zN = cz - 12;
  addBldg(sub, `${prefix}-催化剂制备楼`, X0 + 6, zS, 6, 8, 6, mat.wallLt, mat.roof, mat.black);
  const loop = grp(`${prefix}-环管反应器`, sub);
  [X0 + 14, X0 + 24].forEach((x, li) => {
    const t1 = mk(new THREE.TorusGeometry(4.5, 1.1, 10, 20, Math.PI), mat.vessel, `${prefix}-环管-0${li + 1}-上弯头`);
    t1.position.set(x, 14, zS);
    loop.add(t1);
    const t2 = mk(new THREE.TorusGeometry(4.5, 1.1, 10, 20, Math.PI), mat.vessel, `${prefix}-环管-0${li + 1}-下弯头`);
    t2.rotation.z = Math.PI;
    t2.position.set(x, 5, zS);
    loop.add(t2);
    [-4.5, 4.5].forEach((dx, li2) => addCyl(loop, `${prefix}-环管-0${li + 1}-管腿${li2 + 1}`, mat.vessel, x + dx, 9.5, zS, 1.1, 1.1, 9, 12));
    [
      [x - 4.5, zS - 1.8],
      [x - 4.5, zS + 1.8],
      [x + 4.5, zS - 1.8],
      [x + 4.5, zS + 1.8],
    ].forEach((o, j) => addCyl(loop, `${prefix}-环管支架-0${li + 1}-${j + 1}`, mat.steel, o[0], 2.4, o[1], 0.22, 0.22, 4.8, 8));
  });
  const fr = grp(`${prefix}-环管框架`, sub);
  [
    [X0 + 8, zS - 8],
    [X0 + 30, zS - 8],
    [X0 + 8, zS + 8],
    [X0 + 30, zS + 8],
  ].forEach((o, i) => addCyl(fr, `${prefix}-框架立柱-${i + 1}`, mat.beam, o[0], 8, o[1], 0.4, 0.4, 16, 10));
  [5, 10, 15].forEach((y, j) => {
    addBox(fr, `${prefix}-框架横梁N${j + 1}`, mat.beam, X0 + 19, y, zS - 8, 23, 0.4, 0.4);
    addBox(fr, `${prefix}-框架横梁S${j + 1}`, mat.beam, X0 + 19, y, zS + 8, 23, 0.4, 0.4);
    addBox(fr, `${prefix}-框架横梁W${j + 1}`, mat.beam, X0 + 8, y, zS, 0.4, 0.4, 16);
    addBox(fr, `${prefix}-框架横梁E${j + 1}`, mat.beam, X0 + 30, y, zS, 0.4, 0.4, 16);
  });
  addBox(fr, `${prefix}-框架平台板`, mat.steel, X0 + 19, 10, zS, 22, 0.25, 15);
  addEdges(fr, `${prefix}-环管框架电蓝描边`, 24, 18, 18, X0 + 19, 9, zS, mat.blueEdge);
  [
    [X0 + 10.1, zS],
    [X0 + 27.9, zS],
  ].forEach((o, i) => addBox(loop, `${prefix}-轴流泵电机-${i + 1}`, mat.black, o[0], 3.2, o[1], 1.6, 2.4, 1.8));
  addCylX(loop, `${prefix}-环管顶部连管`, mat.vessel, X0 + 19, 18.5, zS, 0.7, 5, 10);
  addCylX(loop, `${prefix}-环管至闪蒸罐管线`, mat.vessel, X0 + 29, 17.8, zS, 0.6, 7, 10);
  const fl = grp(`${prefix}-闪蒸罐`, sub);
  addCyl(fl, `${prefix}-闪蒸罐-罐体`, mat.vessel, X0 + 34, 7.5, zS, 3, 3, 13, 16);
  addSph(fl, `${prefix}-闪蒸罐-顶封头`, mat.vessel, X0 + 34, 14.5, zS, 3, 1, 0.45, 1);
  const st = grp(`${prefix}-气蒸干燥塔`, sub);
  addCyl(st, `${prefix}-气蒸干燥塔-裙座`, mat.steel, X0 + 42, 1.2, zS, 2.7, 2.8, 2.4, 16);
  addCyl(st, `${prefix}-气蒸干燥塔-塔体`, mat.vesselLt, X0 + 42, 11.4, zS, 2.5, 2.5, 18, 16);
  addSph(st, `${prefix}-气蒸干燥塔-顶封头`, mat.vesselLt, X0 + 42, 20.4, zS, 2.5, 1, 0.45, 1);
  addTorusY(st, `${prefix}-气蒸干燥塔-平台`, mat.steel, X0 + 42, 14.4, zS, 3.1, 0.12);
  addLadderS(st, `${prefix}-气蒸干燥塔-直梯`, mat.steel, X0 + 44.9, zS, 0, 20);
  addBldg(sub, `${prefix}-挤压造粒楼`, X0 + 52, zS, 14, 14, 12, mat.wallLt, mat.roof, mat.black);
  for (let i = 0; i < 8; i++) {
    const x = X0 + 6 + i * 6.5;
    const tag = `${prefix}-料仓-0${i + 1}`;
    addCyl(sub, `${tag}-筒体`, mat.pellet, x, 7, zN, 3.1, 3.1, 11, 16);
    addCone(sub, `${tag}-锥顶`, mat.accentB, x, 13.9, zN, 3.1, 2.6);
    addCyl(sub, `${tag}-支腿1`, mat.steel, x - 2.2, 1.6, zN - 2.2, 0.2, 0.2, 3.2, 8);
    addCyl(sub, `${tag}-支腿2`, mat.steel, x + 2.2, 1.6, zN + 2.2, 0.2, 0.2, 3.2, 8);
  }
  addBldg(sub, `${prefix}-成品平库`, X0 + 64, zN + 2, 13, 11, 22, mat.wall, mat.roof, mat.black);
}

function buildPE(parent: THREE.Object3D, prefix: string, X0: number, cz: number, mat: PlantMaterials): void {
  const sub = grp(prefix, parent);
  const zS = cz + 12;
  const zN = cz - 12;
  addBldg(sub, `${prefix}-催化剂制备楼`, X0 + 6, zS, 6, 8, 6, mat.wallLt, mat.roof, mat.black);
  const rx = grp(`${prefix}-流化床反应器`, sub);
  const rx0 = X0 + 17;
  addCyl(rx, `${prefix}-流化床-裙座`, mat.steel, rx0, 1.6, zS, 6.8, 7.0, 3.2, 22);
  addCyl(rx, `${prefix}-流化床-直筒段`, mat.vessel, rx0, 13, zS, 6, 6, 20, 22);
  addCyl(rx, `${prefix}-流化床-扩大段`, mat.vessel, rx0, 25, zS, 7.5, 6, 6, 22);
  addSph(rx, `${prefix}-流化床-顶封头`, mat.vessel, rx0, 29, zS, 7.5, 1, 0.4, 1);
  addCyl(rx, `${prefix}-流化床-旋风分离器`, mat.vesselLt, rx0, 35, zS, 2.4, 2.4, 9, 16);
  addCyl(rx, `${prefix}-流化床-旋风料腿`, mat.vesselLt, rx0 - 3.4, 29, zS, 0.7, 0.7, 10, 10);
  addCylX(rx, `${prefix}-流化床-内循环管`, mat.vessel, rx0, 24, zS + 5.2, 1.4, 9, 14);
  addTorusY(rx, `${prefix}-流化床-平台`, mat.steel, rx0, 9, zS, 7.2, 0.14);
  addLadderS(rx, `${prefix}-流化床-直梯`, mat.steel, rx0 + 7.4, zS, 0, 20);
  addEdges(rx, `${prefix}-流化床电蓝描边`, 15, 36, 15, rx0, 18, zS, mat.blueEdge);
  [32, 42].forEach((dx, i) => addHTank(sub, `${prefix}-产品出料罐-0${i + 1}`, X0 + dx, zS, 2.5, 10, mat.vessel, mat.steel, 'x', 3.2));
  const dg = grp(`${prefix}-脱气仓`, sub);
  addCyl(dg, `${prefix}-脱气仓-筒体`, mat.vesselLt, X0 + 50, 11, zS, 4, 4, 18, 18);
  addCone(dg, `${prefix}-脱气仓-锥底`, mat.vesselLt, X0 + 50, 0.8, zS, 4, 4.4, true);
  addSph(dg, `${prefix}-脱气仓-顶封头`, mat.vesselLt, X0 + 50, 20.4, zS, 4, 1, 0.45, 1);
  addTorusY(dg, `${prefix}-脱气仓-平台`, mat.steel, X0 + 50, 16, zS, 4.5, 0.12);
  addLadderS(dg, `${prefix}-脱气仓-直梯`, mat.steel, X0 + 54.4, zS, 0, 21);
  addBldg(sub, `${prefix}-挤压造粒楼`, X0 + 60, zS, 14, 14, 12, mat.wallLt, mat.roof, mat.black);
  for (let i = 0; i < 6; i++) {
    const x = X0 + 6 + i * 6;
    const tag = `${prefix}-料仓-0${i + 1}`;
    addCyl(sub, `${tag}-筒体`, mat.pellet, x, 7, zN, 3, 3, 11, 16);
    addCone(sub, `${tag}-锥顶`, mat.accentB, x, 13.9, zN, 3, 2.6);
    addCyl(sub, `${tag}-支腿1`, mat.steel, x - 2.1, 1.6, zN - 2.1, 0.2, 0.2, 3.2, 8);
    addCyl(sub, `${tag}-支腿2`, mat.steel, x + 2.1, 1.6, zN + 2.1, 0.2, 0.2, 3.2, 8);
  }
  addBldg(sub, `${prefix}-成品平库`, X0 + 50, zN + 2, 16, 11, 22, mat.wall, mat.roof, mat.black);
}

function buildMTO(parent: THREE.Object3D, pipeParent: THREE.Object3D, mat: PlantMaterials): void {
  const g = grp('P2-MTO分离', parent);
  const rackSeg = (tag: string, x0: number, x1: number, z: number, h: number, nB: number) => {
    const rg = grp(tag, g);
    const n = Math.max(2, Math.round((x1 - x0) / 16));
    for (let i = 0; i <= n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      [z - 1.1, z + 1.1].forEach((zz, j) => addCyl(rg, `${tag}-立柱-${i}-${j + 1}`, mat.frBlue, x, h / 2, zz, 0.28, 0.28, h, 10));
    }
    const xm = (x0 + x1) / 2;
    [h * 0.55, h * 0.85].forEach((y, j) => {
      addBox(rg, `${tag}-纵梁${j + 1}a`, mat.frBlue, xm, y, z - 1.1, x1 - x0, 0.3, 0.3);
      addBox(rg, `${tag}-纵梁${j + 1}b`, mat.frBlue, xm, y, z + 1.1, x1 - x0, 0.3, 0.3);
    });
    const bm = [mat.pipe, mat.olefin, mat.vesselLt];
    for (let k = 0; k < nB; k++) {
      addCylZ(rg, `${tag}-管束${k + 1}`, bm[k % 3], xm, h * 0.55 + 0.5, z - 0.35 + k * 0.35, 0.18, x1 - x0, 10);
    }
  };

  const cols: [number, number, number, number, string][] = [
    [8, -76, 50, 4.7, '脱甲烷塔-02'],
    [8, -60, 44, 4.2, '脱乙烷塔-03'],
    [19, -68, 46, 4.2, '脱丙烷塔-01'],
    [19, -52, 36, 3.6, '脱丁烷塔-06'],
    [30, -76, 48, 3.8, '精馏塔-05'],
    [30, -60, 42, 3.4, '精馏塔-04'],
  ];
  cols.forEach(([x, z, h, r, lbl]) => {
    const tag = `P2-MTO分离-${lbl}`;
    const tg = grp(tag, g);
    addCyl(tg, `${tag}-裙座`, mat.steel, x, 1.2, z, r + 0.2, r + 0.3, 2.4, 18);
    addCyl(tg, `${tag}-塔体`, mat.vesselLt, x, 2.4 + h / 2, z, r, r, h, 18);
    addSph(tg, `${tag}-顶封头`, mat.vesselLt, x, 2.4 + h, z, r, 1, 0.45, 1);
    addTorusY(tg, `${tag}-平台1`, mat.steel, x, 2.4 + h * 0.33, z, r + 0.6, 0.12);
    addTorusY(tg, `${tag}-平台2`, mat.steel, x, 2.4 + h * 0.66, z, r + 0.6, 0.12);
    addCyl(tg, `${tag}-塔顶法兰短管`, mat.black, x, 3.4 + h, z, 0.4, 0.4, 1.6, 10);
    addLadderS(tg, `${tag}-直梯`, mat.steel, x + r + 1.0, z, 0, 2.4 + h);
    addCylX(tg, `${tag}-塔底接管1`, mat.black, x + r + 1.0, 1.2, z, 0.26, 1.5, 10);
    addCylX(tg, `${tag}-塔底接管2`, mat.black, x - r - 1.0, 1.2, z, 0.26, 1.5, 10);
  });

  const rf = grp('P2-MTO回流罐框架', g);
  [
    [7, -81.5],
    [21, -81.5],
    [7, -86.5],
    [21, -86.5],
  ].forEach((o, i) => addCyl(rf, `P2-MTO回流框架-立柱${i + 1}`, mat.frBlue, o[0], 4, o[1], 0.3, 0.3, 8, 10));
  [-81.5, -86.5].forEach((zz, i) => addBox(rf, `P2-MTO回流框架-横梁${i + 1}a`, mat.frBlue, 14, 5, zz, 14, 0.25, 0.25));
  [7, 21].forEach((xx, i) => addBox(rf, `P2-MTO回流框架-横梁${i + 1}b`, mat.frBlue, xx, 5, -84, 0.25, 0.25, 5));
  addBox(rf, 'P2-MTO回流框架-格栅楼板', mat.flGreen, 14, 5.1, -84, 16, 0.14, 6);
  addHTank(rf, 'P2-MTO回流罐-01', 10, -84, 1.8, 7, mat.vesselLt, mat.steel, 'x', 6.6);
  addHTank(rf, 'P2-MTO回流罐-02', 18, -84, 1.8, 7, mat.vesselLt, mat.steel, 'x', 6.6);
  addBox(rf, 'P2-MTO回流泵-01', mat.black, 11, 0.9, -87, 1.8, 1.6, 1.4);
  addBox(rf, 'P2-MTO回流泵-02', mat.black, 17, 0.9, -87, 1.8, 1.6, 1.4);

  pipeRun(pipeParent, 'PIPE-MTO塔顶冷凝-02', [[8, 53, -76], [8, 55, -80], [10, 9, -84]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-MTO塔顶冷凝-01', [[19, 49, -68], [22, 51, -76], [20, 9, -84]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-MTO塔顶冷凝-05', [[30, 51, -76], [26, 53, -80], [20, 9, -84]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-塔间-MTO-02-03', [[8, 4, -70], [8, 14, -70], [8, 14, -66], [8, 4, -66]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-塔间-MTO-01-06', [[19, 4, -63], [19, 14, -63], [19, 14, -57], [19, 4, -57]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-塔间-MTO-04-05', [[30, 4, -70], [30, 14, -70], [30, 14, -65], [30, 4, -65]], 0.15, mat.vesselLt, mat.black);
  addEdges(g, 'P2-MTO塔群-电蓝描边', 18, 54, 30, 19, 27, -64, mat.blueEdge);

  const cb = grp('P2-深冷分离冷箱', g);
  addBox(cb, 'P2-深冷分离冷箱-箱体', mat.white, 44, 11, -78, 12, 22, 12);
  addBox(cb, 'P2-深冷分离冷箱-顶部管束1', mat.accentB, 42, 23.5, -80, 0.7, 3, 0.7);
  addBox(cb, 'P2-深冷分离冷箱-顶部管束2', mat.accentB, 47, 23.5, -76, 0.7, 3, 0.7);
  addBox(g, 'P2-冷剂压缩机撬-底座', mat.accentD, 38, 0.4, -60, 6, 0.8, 4);
  addBox(g, 'P2-冷剂压缩机撬-撬体', mat.vesselLt, 38, 2.2, -60, 5, 2.8, 3);

  addBldg(g, 'P2-产品气压缩厂房', 58, -66, 14, 12, 12, mat.wall, mat.roof, mat.black);
  addBox(g, 'P2-压缩厂房-二层格栅楼板', mat.flGreen, 58, 9.2, -66, 15, 0.14, 13);
  addCyl(g, 'P2-压缩厂房-透平排气管', mat.vesselLt, 58, 14, -69, 1.1, 1.1, 4, 12);
  addHTank(g, 'P2-吸入闪蒸罐', 56, -78, 2.6, 11, mat.vessel, mat.steel, 'x');
  addHTank(g, 'P2-级间冷却器-01', 54, -57, 2.4, 9, mat.vesselLt, mat.steel, 'x');
  addHTank(g, 'P2-级间冷却器-02', 56, -52, 2.4, 9, mat.vesselLt, mat.steel, 'x');

  const q = grp('P2-急冷塔', g);
  addCyl(q, 'P2-急冷塔-裙座', mat.steel, 74, 1.2, -58, 3.9, 4.0, 2.4, 18);
  addCyl(q, 'P2-急冷塔-塔体', mat.vessel, 74, 12.5, -58, 3.7, 3.7, 22, 18);
  addSph(q, 'P2-急冷塔-顶封头', mat.vessel, 74, 24.5, -58, 3.7, 1, 0.45, 1);
  addTorusY(q, 'P2-急冷塔-平台', mat.steel, 74, 15, -58, 4.3, 0.12);

  const w = grp('P2-水洗塔', g);
  addCyl(w, 'P2-水洗塔-裙座', mat.steel, 74, 1.2, -72, 3.4, 3.5, 2.4, 18);
  addCyl(w, 'P2-水洗塔-塔体', mat.vesselLt, 74, 15.2, -72, 3.2, 3.2, 26, 18);
  addSph(w, 'P2-水洗塔-顶封头', mat.vesselLt, 74, 28.7, -72, 3.2, 1, 0.45, 1);
  [10, 15, 20].forEach((y, i) => addTorusY(w, `P2-水洗塔-中段法兰${i + 1}`, mat.black, 74, y, -72, 3.25, 0.12));
  addTorusY(w, 'P2-水洗塔-平台1', mat.steel, 74, 12, -72, 3.8, 0.12);
  addTorusY(w, 'P2-水洗塔-平台2', mat.steel, 74, 22, -72, 3.8, 0.12);
  addLadderS(w, 'P2-水洗塔-直梯', mat.steel, 77.6, -72, 0, 29);
  addHTank(g, 'P2-急冷水沉降罐', 64, -72, 2.6, 12, mat.vessel, mat.steel, 'x');
  addBox(g, 'P2-急冷水泵撬-底盘', mat.accentD, 60, 0.4, -78, 7, 0.8, 5);
  addBox(g, 'P2-急冷水泵-01', mat.accentB, 58.5, 1.7, -78, 1.8, 2.2, 2.2);
  addBox(g, 'P2-急冷水泵-02', mat.accentB, 61.5, 1.7, -78, 1.8, 2.2, 2.2);
  pipeRun(pipeParent, 'PIPE-急冷至水洗塔顶', [[74, 26, -58], [74, 28, -58], [74, 28, -65], [74, 28, -72], [74, 27, -72]], 0.2, mat.vesselLt, mat.black);

  const reg = grp('P2-MTO再生器', g);
  addCyl(reg, 'P2-MTO再生器-裙座', mat.steel, 94, 1.7, -70, 7.2, 7.4, 3.4, 20);
  addCyl(reg, 'P2-MTO再生器-筒体', mat.vessel, 94, 16, -70, 7.0, 7.0, 26, 20);
  addCyl(reg, 'P2-MTO再生器-旋风分离段', mat.vessel, 94, 32, -70, 4.2, 7.2, 8, 20);
  addSph(reg, 'P2-MTO再生器-顶封头', mat.vessel, 94, 36.5, -70, 4.2, 1, 0.5, 1);
  addTorusY(reg, 'P2-MTO再生器-密相环管', mat.pipe, 94, 7, -70, 7.3, 0.2);
  addTorusY(reg, 'P2-MTO再生器-稀相段平台1', mat.steel, 94, 20, -70, 7.6, 0.14);
  addTorusY(reg, 'P2-MTO再生器-稀相段平台2', mat.steel, 94, 30, -70, 7.8, 0.14);

  const rct = grp('P2-MTO反应器', g);
  addCyl(rct, 'P2-MTO反应器-裙座', mat.steel, 94, 1.5, -54, 5.4, 5.6, 3, 20);
  addCyl(rct, 'P2-MTO反应器-筒体', mat.vessel, 94, 15, -54, 5.2, 5.2, 24, 20);
  addCyl(rct, 'P2-MTO反应器-旋风分离段', mat.vessel, 94, 30, -54, 3.4, 5.4, 7, 20);
  addSph(rct, 'P2-MTO反应器-顶封头', mat.vessel, 94, 34, -54, 3.4, 1, 0.5, 1);

  addInclBox(g, 'P2-MTO催化剂提升管', mat.vessel, V(100, 6, -50), V(100, 26, -64), 2.2, 2.2);
  addInclBox(g, 'P2-MTO再生催化剂斜管', mat.vessel, V(98, 18, -56), V(98, 27, -66), 1.8, 1.8);

  const fr = grp('P2-MTO再生器框架', g);
  [
    [87, -77.5],
    [94, -77.5],
    [101, -77.5],
    [87, -62.5],
    [94, -62.5],
    [101, -62.5],
  ].forEach((o, i) => addCyl(fr, `P2-MTO再生框架-立柱${i + 1}`, mat.frBlue, o[0], 11, o[1], 0.4, 0.4, 22, 10));
  [7, 14, 20].forEach((y, f) => {
    [87, 94, 101].forEach((xx, i) => addBox(fr, `P2-MTO再生框架-横梁Z-${f}-${i + 1}`, mat.frBlue, xx, y, -70, 0.3, 0.3, 16));
    [-77.5, -62.5].forEach((zz, i) => addBox(fr, `P2-MTO再生框架-横梁X-${f}-${i + 1}`, mat.frBlue, 94, y, zz, 14, 0.3, 0.3));
    addBox(fr, `P2-MTO再生框架-楼板${f + 1}`, mat.flRed, 94, y + 0.1, -70, 22, 0.14, 16);
  });

  addCyl(g, 'P2-MTO烟气烟囱-筒体', mat.conc, 99, 21, -82, 1.2, 1.8, 42, 16);
  (
    [
      [12, 1.9, mat.black],
      [24, 1.7, mat.accentD],
      [34, 1.55, mat.black],
    ] as [number, number, THREE.Material][]
  ).forEach(([y, r, m]) => addTorusY(g, `P2-MTO烟气烟囱-环带${y}`, m, 99, y, -82, r + 0.05, 0.25));
  addCyl(g, 'P2-MTO烟气烟囱-顶部法兰', mat.black, 99, 42.8, -82, 1.3, 1.3, 1.2, 14);

  addHTank(g, 'P2-MTO外取热器', 80, -79, 2.8, 12, mat.vessel, mat.steel, 'x');
  [-1.5, 0, 1.5].forEach((dx, i) => addBox(g, `P2-MTO外取热器-翻牌挡板${i + 1}`, mat.steel, 80 + dx * 2, 5.6, -79, 0.5, 2, 2.6));
  addBox(g, 'P2-MTO主风机撬-底盘', mat.accentD, 86, 0.4, -50, 10, 0.8, 6);
  addCyl(g, 'P2-MTO主风机-01', mat.vesselLt, 84, 2.4, -50, 1.8, 1.8, 4, 14);
  addCyl(g, 'P2-MTO主风机-02', mat.vesselLt, 89, 2.4, -49, 1.8, 1.8, 4, 14);
  addEdges(g, 'P2-MTO反再系统-电蓝描边', 24, 40, 26, 94, 18, -61, mat.blueEdge);

  rackSeg('P2-MTO区内管廊北', 24, 92, -85, 9, 3);
  rackSeg('P2-MTO区内管廊南', 8, 36, -47, 8, 2);
  pipeRun(pipeParent, 'PIPE-MTO管廊引接-1', [[24, 6.1, -85], [24, 6.1, -80], [24, 3, -80], [24, 3, -76], [24, 1.5, -76]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-MTO管廊引接-2', [[44, 6.1, -85], [44, 1.5, -85], [44, 1.5, -83.8], [44, 1.2, -83.8]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-MTO管廊引接-3', [[63, 6.1, -85], [63, 6.1, -76], [63, 3, -76], [63, 3, -73], [63, 1.5, -73]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-MTO管廊引接-4', [[74, 6.1, -85], [74, 6.1, -66], [74, 3, -66], [74, 3, -62], [74, 1.5, -62]], 0.15, mat.vesselLt, mat.black);
  pipeRun(pipeParent, 'PIPE-MTO管廊引接-5', [[12, 5.6, -47], [12, 1.4, -47]], 0.15, mat.vesselLt, mat.black);
}

export function buildPlantRow2Downstream(
  scene: THREE.Scene,
  pipeParent: THREE.Object3D,
  mat: PlantMaterials,
): THREE.Group {
  const P2 = grp('P2-下游', scene);
  buildPP(P2, 'P2-PP', -146, -66, mat);
  buildPE(P2, 'P2-PE', -72, -66, mat);

  const gGreen = grp('P2-西端绿地', P2);
  [
    [-176, -66],
    [-154, -66],
  ].forEach((o, i) => {
    const d = mk(new THREE.CylinderGeometry(9, 9, 0.12, 20), mat.greenBelt, `P2-预留绿地-0${i + 1}`);
    d.position.set(o[0], 0.1, o[1]);
    gGreen.add(d);
    addCyl(gGreen, `P2-预留绿地乔木-0${i + 1}a`, mat.green, o[0] - 3, 1.2, o[1] - 2, 0.8, 0.3, 2.4, 8);
    addCyl(gGreen, `P2-预留绿地乔木-0${i + 1}b`, mat.green, o[0] + 3, 1.2, o[1] + 2, 0.8, 0.3, 2.4, 8);
  });

  buildMTO(P2, pipeParent, mat);

  const gSmall = grp('P2-小甲醇罐区', P2);
  addDike(gSmall, 'P2-甲醇小罐围堰', 153, -66, 30, 46, mat.conc, mat.poolShadow);
  [
    [146, -78],
    [160, -78],
    [146, -54],
    [160, -54],
  ].forEach((o, i) => {
    const tag = `P2-甲醇储罐(5000方)-0${i + 1}`;
    const tg = grp(tag, gSmall);
    addCyl(tg, `${tag}-罐体`, mat.vesselLt, o[0], 5.5, o[1], 6, 6, 9, 20);
    addSph(tg, `${tag}-圆顶`, mat.vesselLt, o[0], 10.5, o[1], 6, 1, 0.4, 1);
    addTorusY(tg, `${tag}-罐顶栏杆`, mat.steel, o[0], 10.2, o[1], 6.1, 0.06);
    addTorusY(tg, `${tag}-中腰环带`, mat.accentB, o[0], 5.5, o[1], 6.06, 0.1);
  });
  const g2p = grp('P2-罐区泵撬', gSmall);
  addBox(g2p, 'P2-罐区泵撬-底盘', mat.accentD, 170, 0.5, -70, 5, 0.8, 8);
  [-72, -69, -66].forEach((z, i) => addBox(g2p, `P2-泵-${i + 1}`, mat.accentB, 170, 1.8, z, 1.8, 2.2, 2.2));

  const gSulf = grp('P2-硫回收', P2);
  [-73, -59].forEach((z, i) => {
    const tag = `P2-Claus反应器-0${i + 1}`;
    const cg = grp(tag, gSulf);
    addCylX(cg, `${tag}-筒体`, mat.vessel, 182, 3.4, z, 2.4, 10, 18);
    addBox(cg, `${tag}-鞍座1`, mat.steel, 179, 1.5, z, 1.4, 2.6, 2.6);
    addBox(cg, `${tag}-鞍座2`, mat.steel, 185, 1.5, z, 1.4, 2.6, 2.6);
  });
  addBox(gSulf, 'P2-液硫池-池体', mat.conc, 191, 0.8, -76, 6, 1.6, 4);
  addBox(gSulf, 'P2-液硫池-液硫面', mat.sulfurPool, 191, 1.7, -76, 5.2, 0.1, 3.4);
  const st = grp('P2-热烟囱', gSulf);
  addCyl(st, 'P2-热烟囱-筒体', mat.conc, 193, 16, -60, 1.0, 1.5, 32, 16);
  (
    [
      [10, 1.33, mat.accentD],
      [20, 1.17, mat.black],
      [28, 1.05, mat.accentD],
    ] as [number, number, THREE.Material][]
  ).forEach(([y, r, m]) => addTorusY(st, `P2-热烟囱-环带${y}`, m, 193, y, -60, r + 0.06, 0.3));
  addCyl(st, 'P2-热烟囱-顶部法兰', mat.black, 193, 32.8, -60, 1.1, 1.1, 1.2, 14);

  return P2;
}
