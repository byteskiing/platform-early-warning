import * as THREE from 'three';
import {
  V,
  addBox,
  addCyl,
  addCylX,
  addDisc,
  addInclBox,
  addSph,
  addTorusY,
  grp,
  mk,
  qDir,
} from '../../core/geometryHelpers';
import { addBoltRing, addFound, addLadderV, ringPlatform } from '../../core/structureHelpers';
import { UnitMaterials } from './gasificationMaterials';

export function buildScrubberAndVenturi(
  scene: THREE.Scene,
  mat: UnitMaterials,
  makePump: (tag: string, cx: number, cz: number, mdx: number) => THREE.Group,
): void {
  /* --- X1301 文丘里洗涤器 --- */
  const gVent = grp('X1301-PROFILE本体', scene);
  addCyl(gVent, 'X1301-进口直段(r0.5,y5.0~5.8)', mat.vessel, 9.5, 5.4, -7.8, 0.5, 0.5, 0.8, 14);
  addCyl(gVent, 'X1301-收缩段(0.5→0.28)', mat.vessel, 9.5, 4.7, -7.8, 0.5, 0.28, 0.6, 14);
  addCyl(gVent, 'X1301-喉管(r0.28,y3.6~4.4)', mat.vessel, 9.5, 4.0, -7.8, 0.28, 0.28, 0.8, 14);
  addCyl(gVent, 'X1301-扩张段(0.28→0.6)', mat.vessel, 9.5, 3.2, -7.8, 0.28, 0.6, 0.8, 14);
  addCyl(gVent, 'X1301-分离筒体(r0.85,y0.8~2.8)', mat.vessel, 9.5, 1.8, -7.8, 0.85, 0.85, 2.0, 16);
  addCyl(gVent, 'X1301-分离筒顶盖板', mat.vessel, 9.5, 2.84, -7.8, 0.85, 0.85, 0.1, 16);
  addSph(gVent, 'X1301-分离筒底封头', mat.vessel, 9.5, 0.8, -7.8, 0.85, 1, 0.4, 1);
  addCylX(gVent, 'X1301-气液混合物出口接管(去塔)', mat.vessel, 10.42, 2.4, -7.8, 0.26, 0.35);
  addDisc(gVent, 'X1301-出口接管法兰', mat.black, 10.63, 2.4, -7.8, V(1, 0, 0), 0.34);
  addCylX(gVent, 'X1301-合成气进口短接(对接西侧粗合成气管)', mat.vessel, 8.86, 5.3, -7.8, 0.26, 0.55);
  addTorusY(gVent, 'X1301-激冷水环形喷淋管', mat.green, 9.5, 4.8, -7.8, 0.42, 0.07);
  for (let k = 0; k < 6; k++) {
    const ang = (k * Math.PI) / 3;
    const nx = Math.cos(ang);
    const nz = Math.sin(ang);
    const noz = mk(new THREE.ConeGeometry(0.05, 0.2, 8), mat.black, `X1301-向心喷嘴${k + 1}`);
    noz.quaternion.copy(qDir(V(-nx, 0, -nz)));
    noz.position.set(9.5 + nx * 0.42, 4.8, -7.8 + nz * 0.42);
    gVent.add(noz);
  }

  const vent = grp('X1301文丘里洗涤器', scene);
  addFound(vent, 'X1301文丘里洗涤器-基础', 9.5, -7.8, 2.2, 2.2, 0.35, mat.conc);
  [
    [8.7, -7.0],
    [10.3, -7.0],
    [9.5, -8.6],
  ].forEach((o, i) => addCyl(vent, `X1301文丘里洗涤器-支腿${i + 1}`, mat.steel, o[0], 0.25, o[1], 0.09, 0.09, 0.5, 8));

  /* --- T1301 洗涤塔 --- */
  const scrub = grp('T1301洗涤塔', scene);
  addFound(scrub, 'T1301洗涤塔-基础', 13.5, -12, 5, 5, 0.3, mat.conc);
  addLadderV(scrub, 'T1301洗涤塔-爬梯', mat.steel, 13.5, -9.75, 0, 5.2);

  const gTsh = grp('T1301-SHELL外壳', scene);
  addCyl(gTsh, 'T1301洗涤塔-裙座', mat.steel, 13.5, 0.8, -12, 1.75, 1.75, 1, 18);
  addCyl(gTsh, 'T1301洗涤塔-塔体', mat.greyPaint, 13.5, 6.35, -12, 1.7, 1.7, 10.3, 20);
  addSph(gTsh, 'T1301洗涤塔-顶封头', mat.greyPaint, 13.5, 11.5, -12, 1.7, 1, 0.5, 1);

  const inDir = V(-0.55, 0, 1.6).normalize();
  const vin = mk(new THREE.CylinderGeometry(0.26, 0.26, 0.5, 12), mat.greyPaint, 'T1301洗涤塔-粗合成气入口接管');
  vin.quaternion.copy(qDir(inDir));
  vin.position.set(12.83, 3.2, -10.28);
  gTsh.add(vin);
  addDisc(gTsh, 'T1301洗涤塔-粗合成气入口法兰', mat.black, 12.66, 3.2, -10.11, inDir, 0.34);
  addCyl(gTsh, 'T1301洗涤塔-合成气出口加强短管', mat.greyPaint, 13.5, 12.4, -12, 0.4, 0.4, 0.5, 12);
  addTorusY(gTsh, 'T1301洗涤塔-合成气出口加固法兰', mat.black, 13.5, 12.62, -12, 0.5, 0.09);
  addCylX(gTsh, 'T1301洗涤塔-高压灰水补水接管', mat.green, 15.3, 8.6, -12, 0.14, 0.4);
  addDisc(gTsh, 'T1301洗涤塔-高压灰水补水法兰', mat.black, 15.52, 8.6, -12, V(1, 0, 0), 0.22);
  addCylX(gTsh, 'T1301洗涤塔-激冷水抽口法兰', mat.black, 15.38, 4.5, -12, 0.24, 0.1);
  addCylX(gTsh, 'T1301洗涤塔-放空口接管(接PSV-01)', mat.pipe, 12.1, 10, -12, 0.14, 0.5);
  addCyl(gTsh, 'T1301洗涤塔-塔底黑水出口加强环', mat.black, 13.5, 0.32, -12, 0.45, 0.45, 0.14, 14, true);
  addCylX(gTsh, 'T1301洗涤塔-人孔1(y5.5东)', mat.black, 15.0, 5.5, -12, 0.36, 0.4);
  addDisc(gTsh, 'T1301洗涤塔-人孔1法兰盖', mat.black, 15.24, 5.5, -12, V(1, 0, 0), 0.5);
  addCyl(gTsh, 'T1301洗涤塔-人孔2(y9.2北)', mat.black, 13.5, 9.2, -13.35, 0.36, 0.36, 0.4, 12);
  addDisc(gTsh, 'T1301洗涤塔-人孔2法兰盖', mat.black, 13.5, 9.2, -13.58, V(0, 0, -1), 0.5);

  const gDetT = grp('DETAIL-T1301SHELL', scene);
  [4.4, 7.0, 9.6, 10.8].forEach((y, i) => addTorusY(gDetT, `T1301洗涤塔-筒节焊缝环${i + 1}`, mat.black, 13.5, y, -12, 1.75, 0.05));
  [6.0, 9.0].forEach((y, i) => addTorusY(gDetT, `T1301洗涤塔-加强圈${i + 1}`, mat.steel, 13.5, y, -12, 1.78, 0.08));
  addBox(gDetT, 'T1301洗涤塔-裙座检修孔', mat.black, 13.5, 0.75, -10.32, 0.9, 1.0, 0.12);
  addBoltRing(gDetT, 'T1301洗涤塔-裙座地脚螺栓16', V(13.5, 0.38, -12), V(0, 1, 0), 1.88, 16, 0.05, 0.22, mat.steel);

  const gTtray = grp('T1301-TRAYS塔板', scene);
  gTtray.visible = false;
  const GAP0 = Math.PI * 1.5 - 0.4;
  const GAPLEN = Math.PI * 2 - 0.8;
  const m4 = new THREE.Matrix4();
  const qq = new THREE.Quaternion();
  const ax = new THREE.Vector3(0, 1, 0);
  const one = V(1, 1, 1);
  for (let i = 0; i < 4; i++) {
    const ty = 3.2 + i * 1.7;
    const disc = mk(new THREE.CylinderGeometry(1.55, 1.55, 0.08, 18, 1, false, GAP0, GAPLEN), mat.black, `T1301洗涤塔-塔板${i + 1}主盘`);
    disc.position.set(13.5, ty, -12);
    gTtray.add(disc);
    addTorusY(gTtray, `T1301洗涤塔-塔板${i + 1}支撑圈`, mat.steel, 13.5, ty, -12, 1.55, 0.07);
    addBox(gTtray, `T1301洗涤塔-塔板${i + 1}支撑梁A`, mat.steel, 14.1, ty + 0.12, -12, 0.12, 0.1, 3.0);
    addBox(gTtray, `T1301洗涤塔-塔板${i + 1}支撑梁B`, mat.steel, 12.9, ty + 0.12, -12, 0.12, 0.1, 3.0);
    const chIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.3, 0.34), mat.mid, 8);
    const bfIM = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.06, 0.3), mat.black, 8);
    chIM.name = `T1301洗涤塔-塔板${i + 1}冲击通道`;
    bfIM.name = `T1301洗涤塔-塔板${i + 1}斜顶挡板`;
    chIM.castShadow = bfIM.castShadow = true;
    [10, 50, 90, 130, 170, 210, 250, 290].forEach((deg, k) => {
      const rad = (deg * Math.PI) / 180;
      qq.setFromAxisAngle(ax, -rad);
      m4.compose(V(13.5 + Math.cos(rad) * 0.95, ty + 0.2, -12 + Math.sin(rad) * 0.95), qq, one);
      chIM.setMatrixAt(k, m4);
      const q2 = new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), 0.5).multiply(qq);
      m4.compose(V(13.5 + Math.cos(rad) * 0.95, ty + 0.42, -12 + Math.sin(rad) * 0.95), q2, one);
      bfIM.setMatrixAt(k, m4);
    });
    chIM.instanceMatrix.needsUpdate = bfIM.instanceMatrix.needsUpdate = true;
    gTtray.add(chIM);
    gTtray.add(bfIM);
  }

  const gTdem = grp('T1301-DEMOISTER除沫器', scene);
  gTdem.visible = false;
  [11.3, 11.5, 11.7].forEach((y, i) => {
    const d = mk(new THREE.CylinderGeometry(1.45, 1.45, 0.06, 18), mat.meshWire, `T1301洗涤塔-丝网除沫器叠层${i + 1}`);
    d.position.set(13.5, y, -12);
    gTdem.add(d);
  });
  const dg = mk(new THREE.CylinderGeometry(1.45, 1.45, 0.08, 18), mat.grating, 'T1301洗涤塔-除沫器上压紧格栅盘');
  dg.position.set(13.5, 11.9, -12);
  gTdem.add(dg);
  const demBeams = new THREE.InstancedMesh(new THREE.BoxGeometry(1.4, 0.08, 0.12), mat.steel, 8);
  demBeams.name = 'T1301洗涤塔-除沫器下支撑梁';
  demBeams.castShadow = true;
  for (let k = 0; k < 8; k++) {
    const rad = (k * Math.PI) / 4;
    qq.setFromAxisAngle(ax, -rad);
    m4.compose(V(13.5 + Math.cos(rad) * 0.7, 11.22, -12 + Math.sin(rad) * 0.7), qq, one);
    demBeams.setMatrixAt(k, m4);
  }
  demBeams.instanceMatrix.needsUpdate = true;
  gTdem.add(demBeams);
  addTorusY(gTdem, 'T1301洗涤塔-除沫器壁面固定圈', mat.steel, 13.5, 11.5, -12, 1.5, 0.08);

  const gTint = grp('T1301-INTERNALS内件', scene);
  gTint.visible = false;
  addDisc(gTint, 'T1301洗涤塔-塔底水浴液面', mat.bath, 13.5, 2.05, -12, V(0, 1, 0), 1.5);
  addCyl(gTint, 'T1301洗涤塔-水浴下层淡色水体', mat.bathSub, 13.5, 1.72, -12, 1.5, 1.5, 0.7, 18);
  addCyl(gTint, 'T1301洗涤塔-塔内下降管', mat.mid, 12.6, 2.6, -12, 0.45, 0.45, 1.3, 14);
  addCyl(gTint, 'T1301洗涤塔-液位计LICA1301', mat.water, 15.25, 4.0, -12, 0.05, 0.05, 4.6, 8);

  /* --- STRU-洗涤塔架 --- */
  const twrF = grp('STRU-洗涤塔架', scene);
  [
    [10.6, -14.9],
    [16.4, -14.9],
    [10.6, -9.1],
    [16.4, -9.1],
  ].forEach((o, i) => {
    addBox(twrF, `STRU-洗涤塔架-立柱${i + 1}`, mat.beam, o[0], 6.4, o[1], 0.35, 12.8, 0.35);
    addBox(twrF, `STRU-洗涤塔架-柱脚基础短柱${i + 1}`, mat.conc, o[0], 0.3, o[1], 1.0, 0.6, 1.0);
  });
  [5.05, 8.95, 12.05].forEach((y, li) => {
    const lv = `Lv${li + 1}`;
    [-14.9, -9.1].forEach((z) => addBox(twrF, `STRU-洗涤塔架-${lv}主梁X-z${z}`, mat.beam, 13.5, y, z, 6.15, 0.5, 0.3));
    [-2.9, 2.9].forEach((dx) => addBox(twrF, `STRU-洗涤塔架-${lv}主梁Z-x${13.5 + dx}`, mat.beam, 13.5 + dx, y, -12, 0.3, 0.5, 6.15));
  });
  ringPlatform(twrF, 'STRU-洗涤塔架-Lv1平台', mat.grating, mat.beam, mat.steel, 13.5, 5.3, -12, 5.8, 5.8, 2.0);
  ringPlatform(twrF, 'STRU-洗涤塔架-Lv2平台', mat.grating, mat.beam, mat.steel, 13.5, 9.2, -12, 5.8, 5.8, 2.0);
  ringPlatform(twrF, 'STRU-洗涤塔架-Lv3塔顶平台', mat.grating, mat.beam, mat.steel, 13.5, 12.3, -12, 5.8, 5.8, 2.0);
  [-14.9, -9.1].forEach((z, f) => {
    [
      [0, 3.2],
      [3.2, 6.4],
      [6.4, 9.6],
      [9.6, 12.8],
    ].forEach((pn, pi) => {
      addInclBox(twrF, `STRU-洗涤塔架-斜撑${f + 1}${pi + 1}a`, mat.beam, V(10.6, pn[0], z), V(16.4, pn[1], z), 0.22, 0.22);
      addInclBox(twrF, `STRU-洗涤塔架-斜撑${f + 1}${pi + 1}b`, mat.beam, V(16.4, pn[0], z), V(10.6, pn[1], z), 0.22, 0.22);
    });
  });
  [
    [0, 5.3],
    [5.5, 9.2],
    [9.4, 12.3],
  ].forEach((s, i) => addLadderV(twrF, `STRU-洗涤塔架-贯通爬梯段${i + 1}`, mat.steel, 13.5, -15.35, s[0], s[1]));
  [5.3, 9.2].forEach((y, i) => addBox(twrF, `STRU-洗涤塔架-休息平台${i + 1}`, mat.grating, 13.5, y, -15.5, 1.2, 0.1, 1.2));
  [11.0, 16.0].forEach((x, i) => addBox(twrF, `STRU-洗涤塔架-吊梁短柱${i + 1}`, mat.beam, x, 12.95, -12, 0.25, 1.3, 0.25));
  addBox(twrF, 'STRU-洗涤塔架-塔顶小吊梁', mat.beam, 13.5, 13.6, -12, 5.2, 0.3, 0.22);
  addBox(twrF, 'STRU-洗涤塔架-吊梁小车', mat.black, 13.5, 13.25, -12, 0.4, 0.4, 0.4);

  /* --- 激冷水泵 + 过滤器 --- */
  makePump('P1301A激冷水泵', 17.6, -9.6, 1.15);
  makePump('P1301B激冷水泵', 17.6, -12.2, 1.15);
  const buildFilter = (tag: string, x: number, z: number) => {
    const g = grp(tag, scene);
    addBox(g, `${tag}-鞍座1`, mat.steel, x - 0.8, 0.85, z, 0.3, 1.0, 0.9);
    addBox(g, `${tag}-鞍座2`, mat.steel, x + 0.8, 0.85, z, 0.3, 1.0, 0.9);
    addCylX(g, `${tag}-滤筒`, mat.vessel, x, 1.6, z, 0.45, 2.0, 14);
    addSph(g, `${tag}-封头W`, mat.vessel, x - 1.05, 1.6, z, 0.45, 1, 0.55, 1);
    addSph(g, `${tag}-封头E`, mat.vessel, x + 1.05, 1.6, z, 0.45, 1, 0.55, 1);
  };
  buildFilter('V1204A激冷水过滤器', 21.5, -9.6);
  buildFilter('V1204B激冷水过滤器', 21.5, -12.2);
}
