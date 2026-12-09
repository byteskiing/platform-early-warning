import * as THREE from 'three';
import {
  V,
  addBox,
  addCone,
  addCyl,
  addCylX,
  addCylXTaper,
  addEdges,
  addInclBox,
  addSph,
  addTorusX,
  addTorusY,
  grp,
  mk,
  pipeRun,
} from '../core/geometryHelpers';
import { PlantMaterials } from '../core/materials';
import { addLadderS } from '../core/structureHelpers';

export function buildPlantRow3Core(
  P3: THREE.Group,
  pipeParent: THREE.Object3D,
  mat: PlantMaterials,
): void {
  /* --- P3-A 煤场 + 煤仓 + 卸煤站 --- */
  const gCoal = grp('P3-煤', P3);
  gCoal.position.set(-15, 0, -15);

  const us = grp('P3-卸煤站', gCoal);
  addBox(us, 'P3-卸煤站-防尘棚顶', mat.steel, -190, 9.5, 19, 18, 0.8, 50);
  addBox(us, 'P3-卸煤站-防尘棚脊', mat.accentD, -190, 10.3, 19, 2, 0.4, 50);
  [
    [-198, -4],
    [-198, 19],
    [-198, 42],
    [-182, -4],
    [-182, 19],
    [-182, 42],
  ].forEach((o, i) => addCyl(us, `P3-卸煤站-棚柱${i + 1}`, mat.steel, o[0], 4.7, o[1], 0.35, 0.35, 9.4, 10));
  addBox(us, 'P3-卸煤站-受煤坑', mat.black, -190, 0.8, 19, 7, 1.6, 10);
  const hop = mk(new THREE.ConeGeometry(4, 5, 16), mat.vessel, 'P3-卸煤站-受煤斗');
  hop.rotation.x = Math.PI;
  hop.position.set(-190, 6.5, 19);
  us.add(hop);
  [
    [-193.5, 16],
    [-186.5, 16],
    [-193.5, 22],
    [-186.5, 22],
  ].forEach((o, i) => addCyl(us, `P3-卸煤站-斗撑${i + 1}`, mat.steel, o[0], 2.6, o[1], 0.22, 0.22, 5.2, 8));
  addBox(us, 'P3-卸煤站-值班房', mat.wallLt, -190, 3, -11, 8, 6, 5);

  [
    [-158, 2],
    [-158, 36],
    [-126, 2],
    [-126, 36],
  ].forEach((o, si) => {
    const tag = `P3-穹顶煤仓-0${si + 1}`;
    const d = grp(tag, gCoal);
    addCyl(d, `${tag}-筒壁`, mat.wallLt, o[0], 6, o[1], 11, 11, 12, 28, true);
    addSph(d, `${tag}-穹顶`, mat.wall, o[0], 12, o[1], 11, 1, 0.68, 1);
    addTorusY(d, `${tag}-加劲环1`, mat.steel, o[0], 4, o[1], 11.06, 0.15);
    addTorusY(d, `${tag}-加劲环2`, mat.steel, o[0], 9, o[1], 11.06, 0.15);
    addCyl(d, `${tag}-通气帽`, mat.wallLt, o[0], 19.9, o[1], 1.2, 1.2, 1.8, 12);
    addCone(d, `${tag}-帽顶`, mat.wallLt, o[0], 21.2, o[1], 1.3, 0.8);
    addBox(d, `${tag}-仓顶入煤口`, mat.black, o[0], 19.2, o[1] + (o[1] > 18 ? -7 : 7), 3, 1.6, 3);
  });

  const cv = grp('P3-站内皮带廊', gCoal);
  addInclBox(cv, 'P3-皮带廊-桁架段', mat.steel, V(-186, 7, 19), V(-158, 23, 19), 2.4, 1.8);
  addInclBox(cv, 'P3-皮带廊-廊体段', mat.beam, V(-186, 6.4, 19), V(-158, 22.4, 19), 2.0, 1.4);
  addBox(cv, 'P3-皮带廊-支架1', mat.steel, -176, 4.5, 20, 0.5, 9, 0.5);
  addBox(cv, 'P3-皮带廊-支架2', mat.steel, -166, 9, 19.5, 0.5, 18, 0.5);
  addBox(cv, 'P3-皮带廊-支架3', mat.steel, -158, 14, 19, 0.5, 16, 0.5);
  addBox(cv, 'P3-皮带廊-仓顶走廊', mat.steel, -142, 23, 19, 64, 1.6, 2.2);
  addBox(cv, 'P3-皮带廊-仓顶走廊桁架', mat.beam, -142, 23, 19, 64, 0.4, 2.6);
  addInclBox(cv, 'P3-皮带廊-煤仓至磨煤', mat.steel, V(-118, 3, 38), V(-104, 5, 58), 2.2, 1.6);
  addBox(cv, 'P3-皮带廊-支架4', mat.steel, -114, 3.5, 42, 0.5, 7, 0.5);
  addBox(cv, 'P3-皮带廊-支架5', mat.steel, -108, 4, 50, 0.5, 8, 0.5);
  addBox(cv, 'P3-皮带廊-支架6', mat.steel, -104, 4.5, 55, 0.5, 9, 0.5);

  /* --- P3-B 气化装置 --- */
  const gGas = grp('P3-气化装置', P3);
  const units = [28, 10, -8, -26].map((_, i) => grp(`P3-气化装置-单元${i + 1}`, gGas));

  const fr = grp('P3-气化框架', gGas);
  [
    [-106, -32],
    [-90, -32],
    [-106, 34],
    [-90, 34],
    [-106, 1],
    [-90, 1],
  ].forEach((o, i) => addBox(fr, `P3-气化框架-立柱${i + 1}`, mat.beam, o[0], 16, o[1], 0.7, 32, 0.7));
  [11, 22, 30].forEach((y, j) => {
    addBox(fr, `P3-气化框架-横梁N${j + 1}`, mat.beam, -98, y, -32, 17, 0.5, 0.5);
    addBox(fr, `P3-气化框架-横梁S${j + 1}`, mat.beam, -98, y, 34, 17, 0.5, 0.5);
    addBox(fr, `P3-气化框架-横梁W${j + 1}`, mat.beam, -106, y, 1, 0.5, 0.5, 67);
    addBox(fr, `P3-气化框架-横梁E${j + 1}`, mat.beam, -90, y, 1, 0.5, 0.5, 67);
  });
  addBox(fr, 'P3-气化框架-平台板1', mat.steel, -98, 8.2, 1, 14, 0.25, 62);
  addBox(fr, 'P3-气化框架-平台板2', mat.steel, -98, 16.2, 1, 14, 0.25, 62);
  addEdges(fr, 'P3-气化框架-电蓝描边', 18, 33, 68, -98, 16, 1, mat.blueEdge);

  const gasPositions: [number, number][] = [
    [-98, -26],
    [-98, -8],
    [-98, 10],
    [-98, 28],
  ];
  gasPositions.forEach((o, i) => {
    const ui = 3 - i;
    const tag = `P3-气化炉-${ui + 1}#`;
    const gg = grp(tag, units[ui]);
    addCyl(gg, `${tag}-裙座`, mat.steel, o[0], 1.4, o[1], 4.6, 4.8, 2.8, 20);
    addSph(gg, `${tag}-激冷室下封头`, mat.vessel, o[0], 3.6, o[1], 4.2, 1, 0.5, 1);
    addCyl(gg, `${tag}-激冷室筒体`, mat.vessel, o[0], 6.2, o[1], 4.2, 4.2, 4.6, 20);
    addTorusY(gg, `${tag}-衔接法兰焊缝环`, mat.steel, o[0], 8.7, o[1], 4.35, 0.22);
    addCyl(gg, `${tag}-衔接锥段(上粗下细)`, mat.vessel, o[0], 10.4, o[1], 5.2, 4.2, 3.2, 20);
    addCyl(gg, `${tag}-燃烧室筒体`, mat.vessel, o[0], 19.5, o[1], 5.2, 5.2, 16.4, 20);
    addSph(gg, `${tag}-上球形封头`, mat.vessel, o[0], 28.2, o[1], 5.2, 1, 0.5, 1);
    addTorusY(gg, `${tag}-炉顶大法兰环`, mat.steel, o[0], 29.6, o[1], 2.2, 0.18);
    addCyl(gg, `${tag}-烧嘴短管`, mat.black, o[0], 31.4, o[1], 0.7, 0.7, 3.2, 12);
    addTorusY(gg, `${tag}-激冷水接管法兰环`, mat.pipe, o[0], 9.2, o[1], 4.9, 0.16);
    addLadderS(gg, `${tag}-直梯`, mat.steel, o[0] + 6.2, o[1], 0, 14);
  });

  const rgeo = new THREE.TorusGeometry(5.28, 0.14, 10, 28);
  rgeo.rotateX(Math.PI / 2);
  const rim = new THREE.InstancedMesh(rgeo, mat.steel, 16);
  rim.name = 'P3-气化炉-环形加强筋(实例化)';
  const rm4 = new THREE.Matrix4();
  let ri = 0;
  gasPositions.forEach((o) => {
    [13, 17, 21, 25].forEach((y) => {
      rm4.makeTranslation(-98, y, o[1]);
      rim.setMatrixAt(ri++, rm4);
    });
  });
  rim.castShadow = true;
  rim.instanceMatrix.needsUpdate = true;
  gGas.add(rim);

  const scrubPositions: [number, number][] = [
    [-84, -26],
    [-84, -8],
    [-84, 10],
    [-84, 28],
  ];
  scrubPositions.forEach((o, i) => {
    const ui = 3 - i;
    const tag = `P3-洗气塔-${ui + 1}#`;
    const gg = grp(tag, units[ui]);
    addCyl(gg, `${tag}-裙座`, mat.steel, o[0], 1.2, o[1], 3.5, 3.6, 2.4, 16);
    addCyl(gg, `${tag}-塔体`, mat.vesselLt, o[0], 9.4, o[1], 3.2, 3.2, 12.4, 16);
    addSph(gg, `${tag}-顶封头`, mat.vesselLt, o[0], 16.2, o[1], 3.2, 1, 0.45, 1);
    addCylX(gg, `${tag}-合成气出口加强短管`, mat.vesselLt, o[0], 17.4, o[1], 0.6, 1.2, 12);
    addTorusY(gg, `${tag}-除沫器段环带`, mat.steel, o[0], 15.4, o[1], 3.3, 0.18);
    [5.2, 7.2, 9.2, 11.2].forEach((y, k) => addTorusY(gg, `${tag}-塔板${k + 1}环带`, mat.steel, o[0], y, o[1], 3.28, 0.1));
    addTorusY(gg, `${tag}-平台1`, mat.steel, o[0], 7.9, o[1], 3.9, 0.12);
    addTorusY(gg, `${tag}-平台2`, mat.steel, o[0], 13.4, o[1], 3.9, 0.12);
    addLadderS(gg, `${tag}-直梯`, mat.steel, o[0] + 3.9, o[1], 0, 17);

    const vg = grp(`${tag}-文丘里`, gg);
    addCylX(vg, `${tag}-文丘里-进口直段`, mat.vesselLt, -92.6, 3.6, o[1], 0.6, 2.2, 12);
    addCylXTaper(vg, `${tag}-文丘里-收缩段`, mat.vesselLt, -91.0, 3.6, o[1], 0.38, 0.6, 1.2, 12);
    addCylX(vg, `${tag}-文丘里-喉管`, mat.vesselLt, -90.1, 3.6, o[1], 0.38, 0.6, 12);
    addCylXTaper(vg, `${tag}-文丘里-扩张段`, mat.vesselLt, -89.4, 3.6, o[1], 0.6, 0.38, 1.2, 12);
    addCyl(vg, `${tag}-文丘里-分离筒`, mat.vesselLt, -88.5, 3.4, o[1], 0.85, 0.85, 2.6, 14);
    addSph(vg, `${tag}-文丘里-分离筒顶封头`, mat.vesselLt, -88.5, 4.9, o[1], 0.85, 1, 0.45, 1);
    addBox(vg, `${tag}-文丘里-支腿1`, mat.steel, -88.5, 0.3, o[1] - 0.55, 0.14, 0.6, 0.14);
    addBox(vg, `${tag}-文丘里-支腿2`, mat.steel, -88.5, 0.3, o[1] + 0.55, 0.14, 0.6, 0.14);
    addCylX(vg, `${tag}-分离筒至塔接管`, mat.black, -87.3, 3.2, o[1], 0.4, 1.2, 10);
  });

  const cl = grp('P3-灰水澄清浓缩槽', gGas);
  [
    [-60, 34],
    [-46, 34],
  ].forEach((o, i) => {
    const tag = `P3-灰水澄清浓缩槽-0${i + 1}`;
    addCyl(cl, `${tag}-池壁`, mat.conc, o[0], 2.2, o[1], 6.5, 6.5, 4.4, 28, true);
    addCyl(cl, `${tag}-水面`, mat.water, o[0], 3.0, o[1], 6.1, 6.1, 0.12, 28);
    addBox(cl, `${tag}-中心传动`, mat.black, o[0], 5.2, o[1], 1.6, 1.4, 1.6);
    addTorusY(cl, `${tag}-顶缘走台`, mat.steel, o[0], 4.5, o[1], 6.7, 0.1);
  });

  const f1 = grp('P3-高压闪蒸罐', gGas);
  addCyl(f1, 'P3-高压闪蒸罐-罐体', mat.vessel, -60, 7, 14, 3, 3, 10, 16);
  addSph(f1, 'P3-高压闪蒸罐-顶封头', mat.vessel, -60, 12, 14, 3, 1, 0.45, 1);
  const f2 = grp('P3-低压闪蒸罐', gGas);
  addCyl(f2, 'P3-低压闪蒸罐-罐体', mat.vessel, -46, 6, 14, 2.5, 2.5, 8, 16);
  addSph(f2, 'P3-低压闪蒸罐-顶封头', mat.vessel, -46, 11.125, 14, 2.5, 1, 0.45, 1);

  pipeRun(pipeParent, 'PIPE-高压闪蒸罐至灰水澄清槽(灰水)', [[-60, 1.6, 15], [-60, 1.6, 27.5]], 0.3, mat.pipe, mat.black);
  pipeRun(pipeParent, 'PIPE-低压闪蒸罐至灰水澄清槽(灰水)', [[-46, 1.6, 14.5], [-46, 1.6, 27.5]], 0.3, mat.pipe, mat.black);
  pipeRun(pipeParent, 'PIPE-高压闪蒸罐至低压闪蒸罐(黑水串接)', [[-57, 6, 14], [-48.5, 6, 14]], 0.2, mat.pipe, mat.black);

  [
    [-115, 44],
    [-102, 44],
  ].forEach((o, i) => {
    const tag = `P3-球磨机-0${i + 1}`;
    const mm = grp(tag, gGas);
    addCylX(mm, `${tag}-筒体`, mat.vessel, o[0], 2.8, o[1], 2.1, 11, 22);
    addCylX(mm, `${tag}-主电机`, mat.black, o[0] + 6, 2.2, o[1] - 2, 0.9, 2.2, 12);
    addBox(mm, `${tag}-轴承座1`, mat.steel, o[0] - 5, 1.4, o[1], 1.2, 2.4, 2.0);
  });

  [
    [-90, 44],
    [-75, 44],
  ].forEach((o, i) => {
    const tag = `P3-煤浆储槽-0${i + 1}`;
    const st = grp(tag, gGas);
    addCyl(st, `${tag}-罐体`, mat.vessel, o[0], 5, o[1], 5, 5, 10, 22);
    addCyl(st, `${tag}-搅拌电机`, mat.black, o[0], 10.6, o[1], 0.6, 0.6, 1.2, 12);
  });

  [
    [-90, 38],
    [-75, 38],
  ].forEach((o, i) => {
    const tag = `P3-煤浆泵-0${i + 1}`;
    const pp = grp(tag, gGas);
    addBox(pp, `${tag}-底座`, mat.conc, o[0], 0.25, o[1], 3.0, 0.5, 1.6);
    addSph(pp, `${tag}-泵体`, mat.green, o[0] - 0.8, 0.95, o[1], 0.62);
    addCylX(pp, `${tag}-电机`, mat.black, o[0] + 1.0, 0.95, o[1], 0.45, 1.6, 12);
  });

  /* --- P3-C 变换装置 (归入 P3-气化装置) --- */
  const buildShiftTrain = (tz: number, T: string) => {
    const t = grp(`P3-气化装置-变换${T}`, gGas);
    const X1 = -62;
    const XH = -52;
    const X2 = -42;
    const P = `P3-变换${T}-`;
    const r1 = grp(`${P}变换炉-01`, t);
    addCyl(r1, `${P}变换炉-01-裙座`, mat.steel, X1, 1.3, tz, 3.5, 3.6, 2.6, 18);
    addSph(r1, `${P}变换炉-01-下封头`, mat.vessel, X1, 3.2, tz, 3.3, 1, 0.4, 1);
    addCyl(r1, `${P}变换炉-01-筒体`, mat.vessel, X1, 10.6, tz, 3.3, 3.3, 13.5, 18);
    addSph(r1, `${P}变换炉-01-上封头`, mat.vessel, X1, 17.7, tz, 3.3, 1, 0.45, 1);
    addTorusX(r1, `${P}变换炉-01-催化剂床层法兰上`, mat.black, X1, 13.2, tz, 3.35, 0.12);
    addTorusX(r1, `${P}变换炉-01-催化剂床层法兰下`, mat.black, X1, 7.6, tz, 3.35, 0.12);
    addCyl(r1, `${P}变换炉-01-催化剂装料口`, mat.black, X1, 19.3, tz, 0.4, 0.4, 0.9, 12);
    addLadderS(r1, `${P}变换炉-01-直梯`, mat.steel, X1 + 4.2, tz, 0, 12);
    [-1, 1].forEach((sn, k) => addCylX(r1, `${P}变换炉-01-合成气入口接管${k + 1}`, mat.black, X1 - 4.0, 12, tz + sn, 0.45, 1.4, 10));

    const hx = grp(`${P}换热器`, t);
    addCyl(hx, `${P}换热器-筒体`, mat.vessel, XH, 6.2, tz, 2.0, 2.0, 10, 16);
    addSph(hx, `${P}换热器-下封头`, mat.vessel, XH, 1.4, tz, 2.0, 1, 0.4, 1);
    addSph(hx, `${P}换热器-上封头`, mat.vessel, XH, 11.4, tz, 2.0, 1, 0.45, 1);
    addTorusY(hx, `${P}换热器-操作平台`, mat.steel, XH, 4.6, tz, 2.7, 0.14);
    addLadderS(hx, `${P}换热器-直梯`, mat.steel, XH + 2.6, tz, 0, 5.5);

    const r2 = grp(`${P}变换炉-02`, t);
    addCyl(r2, `${P}变换炉-02-裙座`, mat.steel, X2, 1.3, tz, 3.2, 3.3, 2.6, 18);
    addSph(r2, `${P}变换炉-02-下封头`, mat.vessel, X2, 3.0, tz, 3.0, 1, 0.4, 1);
    addCyl(r2, `${P}变换炉-02-筒体`, mat.vessel, X2, 9.9, tz, 3.0, 3.0, 12.5, 18);
    addSph(r2, `${P}变换炉-02-上封头`, mat.vessel, X2, 16.6, tz, 3.0, 1, 0.45, 1);
    addTorusX(r2, `${P}变换炉-02-催化剂床层法兰`, mat.black, X2, 8.9, tz, 3.05, 0.12);
    addLadderS(r2, `${P}变换炉-02-直梯`, mat.steel, X2 + 3.9, tz, 0, 11);
    addCylX(r2, `${P}变换炉-02-合成气出口接管`, mat.black, X2 + 3.7, T === 'T1' ? 12 : 14, tz, 0.5, 1.4, 10);
  };
  buildShiftTrain(-4, 'T1');
  buildShiftTrain(-22, 'T2');
}
