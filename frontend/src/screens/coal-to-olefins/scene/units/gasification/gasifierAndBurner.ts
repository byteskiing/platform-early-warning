import * as THREE from 'three';
import {
  V,
  addBox,
  addConeM,
  addCyl,
  addCylX,
  addDisc,
  addInclBox,
  addSph,
  addTorusY,
  grp,
  mk,
  pipeRun,
  qDir,
} from '../../core/geometryHelpers';
import { addBoltRing, addFound, addLadderV, addRailRect, ringPlatform } from '../../core/structureHelpers';
import { UnitMaterials } from './gasificationMaterials';

export function buildGasifierAndBurner(
  scene: THREE.Scene,
  mat: UnitMaterials,
): { hoist: THREE.Group; makePump: (tag: string, cx: number, cz: number, mdx: number) => THREE.Group } {
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(138, 98), mat.groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.04;
  ground.receiveShadow = true;
  ground.name = 'GROUND-厂区地坪';
  scene.add(ground);

  const plinth = new THREE.Mesh(new THREE.BoxGeometry(128, 0.9, 90), mat.plinthMat);
  plinth.position.set(-1.5, -0.45, 0.5);
  plinth.receiveShadow = true;
  plinth.name = 'GROUND-装置基础平台';
  scene.add(plinth);

  const makePump = (tag: string, cx: number, cz: number, mdx: number): THREE.Group => {
    const g = grp(tag, scene);
    addBox(g, `${tag}-底座`, mat.steel, cx + mdx * 0.3, 0.15, cz, 2.6, 0.3, 1.1);
    addSph(g, `${tag}-泵体`, mat.pumpBody, cx, 0.9, cz, 0.55);
    addCylX(g, `${tag}-电机`, mat.black, cx + mdx, 0.9, cz, 0.42, 1.3);
    addCyl(g, `${tag}-出口接管`, mat.black, cx, 1.45, cz, 0.2, 0.2, 0.3, 12);
    return g;
  };

  /* --- STRU-气化框架 --- */
  const frame = grp('STRU-气化框架', scene);
  [
    [4.5, -14.5],
    [-4.5, -14.5],
    [4.5, -5.5],
    [-4.5, -5.5],
  ].forEach((o, i) => {
    addBox(frame, `STRU-气化框架-立柱${i + 1}`, mat.beam, o[0], 14.6, o[1], 0.45, 29.2, 0.45);
    addBox(frame, `STRU-气化框架-柱脚基础短柱${i + 1}`, mat.conc, o[0], 0.3, o[1], 1.0, 0.6, 1.0);
  });
  [2.2, 4.3].forEach((y, j) => {
    addBox(frame, `STRU-气化框架-横梁X${j + 1}a`, mat.steel, 0, y, -14.5, 9.6, 0.4, 0.4);
    addBox(frame, `STRU-气化框架-横梁X${j + 1}b`, mat.steel, 0, y, -5.5, 9.6, 0.4, 0.4);
    addBox(frame, `STRU-气化框架-横梁Z${j + 1}a`, mat.steel, -4.5, y, -10, 0.4, 0.4, 9.6);
    addBox(frame, `STRU-气化框架-横梁Z${j + 1}b`, mat.steel, 4.5, y, -10, 0.4, 0.4, 9.6);
  });
  addBox(frame, 'STRU-气化框架-操作平台', mat.steel, 0, 4.5, -10, 9.8, 0.3, 9.8);
  addRailRect(frame, 'STRU-气化框架-平台栏杆', mat.steel, 0, 5.0, -10, 9.4, 9.4);
  const br1 = addBox(frame, 'STRU-气化框架-斜撑1', mat.steel, 0, 2.25, -14.5, 11.2, 0.3, 0.3);
  br1.rotation.z = Math.atan2(4.5, 9);
  const br2 = addBox(frame, 'STRU-气化框架-斜撑2', mat.steel, 0, 2.25, -5.5, 11.2, 0.3, 0.3);
  br2.rotation.z = Math.atan2(4.5, 9);
  addBox(frame, 'STRU-气化框架-炉体支撑梁1', mat.steel, 0, 4.28, -8.6, 5.6, 0.45, 0.45);
  addBox(frame, 'STRU-气化框架-炉体支撑梁2', mat.steel, 0, 4.28, -11.4, 5.6, 0.45, 0.45);
  addLadderV(frame, 'STRU-气化框架-爬梯', mat.steel, 4.9, -10, 0, 4.4);

  [
    [9.8, 3.15],
    [14.5, 2.55],
    [19.5, 2.55],
    [24.3, 2.55],
  ].forEach(([y, holeR], li) => {
    const lv = `Lv${li + 2}`;
    [-14.5, -5.5].forEach((z) => addBox(frame, `STRU-气化框架-${lv}主梁X-z${z}`, mat.beam, 0, y - 0.25, z, 9.4, 0.5, 0.35));
    [-4.5, 4.5].forEach((x) => addBox(frame, `STRU-气化框架-${lv}主梁Z-x${x}`, mat.beam, x, y - 0.25, -10, 0.35, 0.5, 9.4));
    ringPlatform(frame, `STRU-气化框架-${lv}平台`, mat.grating, mat.beam, mat.steel, 0, y, -10, 9.4, 9.4, holeR);
  });
  [
    [4.5, -5.5],
    [4.5, -14.5],
    [-4.5, -5.5],
    [-4.5, -14.5],
  ].forEach((o, i) =>
    addInclBox(frame, `STRU-气化框架-烧嘴层托撑${i + 1}`, mat.beam, V(o[0], 27.5, o[1]), V(o[0] * 0.82, 28.08, o[1] * 0.66), 0.25, 0.25),
  );
  ringPlatform(frame, 'STRU-气化框架-Lv6烧嘴层平台', mat.grating, mat.beam, mat.steel, 0, 28.2, -10, 7.5, 7.5, 2.55);

  [
    [4.7, 9.6],
    [10.0, 14.3],
  ].forEach((lv, bi) => {
    [-14.5, -5.5].forEach((z, f) => {
      addInclBox(frame, `STRU-气化框架-人字撑${bi + 1}N${f + 1}a`, mat.beam, V(-4.5, lv[0], z), V(0, lv[1], z), 0.25, 0.25);
      addInclBox(frame, `STRU-气化框架-人字撑${bi + 1}N${f + 1}b`, mat.beam, V(4.5, lv[0], z), V(0, lv[1], z), 0.25, 0.25);
    });
    [-4.5, 4.5].forEach((x, f) => {
      addInclBox(frame, `STRU-气化框架-人字撑${bi + 1}E${f + 1}a`, mat.beam, V(x, lv[0], -14.5), V(x, lv[1], -10), 0.25, 0.25);
      addInclBox(frame, `STRU-气化框架-人字撑${bi + 1}E${f + 1}b`, mat.beam, V(x, lv[0], -5.5), V(x, lv[1], -10), 0.25, 0.25);
    });
  });

  [
    [0, 9.8],
    [10.0, 14.5],
    [14.7, 19.5],
    [19.7, 24.3],
    [24.5, 28.2],
  ].forEach((s, i) => addLadderV(frame, `STRU-气化框架-贯通爬梯段${i + 1}`, mat.steel, 4.9, -7.4, s[0], s[1]));
  [9.8, 14.5, 19.5, 24.3].forEach((y, i) => {
    addBox(frame, `STRU-气化框架-休息平台${i + 1}`, mat.grating, 4.9, y, -7.4, 1.2, 0.1, 1.2);
    addBox(frame, `STRU-气化框架-休息平台栏${i + 1}`, mat.beam, 4.9, y + 0.4, -6.85, 1.2, 0.5, 0.05);
  });

  [
    [4.5, 29.8, -14.5],
    [4.5, 29.8, -5.5],
    [-4.5, 29.8, -14.5],
    [-4.5, 29.8, -5.5],
  ].forEach((o, i) => addBox(frame, `STRU-气化框架-柱顶短柱${i + 1}`, mat.beam, o[0], o[1], o[2], 0.4, 1.2, 0.4));
  [-4.5, 4.5].forEach((x, i) => addBox(frame, `STRU-气化框架-顶层纵梁${i + 1}`, mat.beam, x, 30.4, -10, 0.35, 0.5, 9.4));
  addBox(frame, 'STRU-气化框架-吊车梁托架', mat.beam, 2.75, 30.4, -10, 3.5, 0.3, 0.3);
  [4.5, 1.0].forEach((x, i) => addBox(frame, `STRU-气化框架-吊车梁支墩${i + 1}`, mat.beam, x, 31.55, -10, 0.35, 2.1, 0.35));
  addBox(frame, 'STRU-气化框架-炉顶吊车梁-上翼缘', mat.beam, 0.25, 32.72, -10, 12.5, 0.06, 0.2);
  addBox(frame, 'STRU-气化框架-炉顶吊车梁-腹板', mat.beam, 0.25, 32.6, -10, 12.5, 0.24, 0.07);
  addBox(frame, 'STRU-气化框架-炉顶吊车梁-下翼缘', mat.beam, 0.25, 32.48, -10, 12.5, 0.06, 0.2);

  const hoist = grp('STRU-气化框架-电动葫芦小车', scene);
  hoist.position.set(2.5, 32.1, -10);
  addBox(hoist, 'STRU-气化框架-葫芦车体', mat.black, 0, 0, 0, 0.6, 0.6, 0.6);
  addCyl(hoist, 'STRU-气化框架-葫芦卷筒', mat.black, 0, 0.38, 0, 0.18, 0.18, 0.5, 10);
  addCyl(hoist, 'STRU-气化框架-吊钩钢缆', mat.black, 0, -0.85, 0, 0.03, 0.03, 1.1, 6);
  addBox(hoist, 'STRU-气化框架-吊钩滑轮组', mat.black, 0, -1.45, 0, 0.25, 0.3, 0.25);

  /* --- R1201-SHELL 外壳 --- */
  const gas = grp('R1201-SHELL外壳', scene);
  addCyl(gas, 'R1201气化炉-支承环座', mat.steel, 0, 4.62, -10, 2.4, 2.4, 0.35, 22);
  addSph(gas, 'R1201气化炉-激冷室下封头', mat.jacket, 0, 5.9, -10, 2.25, 1, 0.5, 1);
  addCyl(gas, 'R1201气化炉-激冷室(筒体)', mat.jacket, 0, 7.85, -10, 2.25, 2.25, 2.7, 22);
  addTorusY(gas, 'R1201气化炉-衔接法兰焊缝环', mat.black, 0, 9.28, -10, 2.34, 0.16);
  addCyl(gas, 'R1201气化炉-衔接锥段(上粗下细)', mat.firebrick, 0, 10.3, -10, 2.55, 2.25, 2.0, 22);
  addCyl(gas, 'R1201气化炉-筒体(燃烧室)', mat.firebrick, 0, 18.9, -10, 2.55, 2.55, 15.2, 22);
  addSph(gas, 'R1201气化炉-上球形封头', mat.firebrick, 0, 27, -10, 2.55, 1, 0.5, 1);
  addTorusY(gas, 'R1201气化炉-炉顶大法兰环', mat.steel, 0, 28.0, -10, 1.1, 0.12);
  addCylX(gas, 'R1201气化炉-人孔1(燃烧室)', mat.black, -2.6, 16, -10, 0.42, 0.5);
  addDisc(gas, 'R1201气化炉-人孔1法兰', mat.black, -2.9, 16, -10, V(-1, 0, 0), 0.62);
  addCylX(gas, 'R1201气化炉-人孔2(激冷室)', mat.black, 2.3, 7.3, -8.6, 0.36, 0.45);
  addCyl(gas, 'R1201气化炉-冷凝液冲洗管', mat.green, 1.7, 9.0, -10.9, 0.08, 0.08, 2.2, 8);
  addCylX(gas, 'R1201气化炉-冷凝液冲洗短接', mat.green, 2.2, 8.2, -10, 0.08, 0.7);
  addTorusY(gas, 'R1201气化炉-激冷水接管法兰环', mat.pipe, 0, 10.5, -10, 2.5, 0.12);
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2 + Math.PI / 4;
    const nx = Math.cos(ang);
    const nz = Math.sin(ang);
    const noz = mk(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 8), mat.black, `R1201气化炉-激冷水喷嘴${k + 1}`);
    noz.quaternion.copy(qDir(V(-nx, 0, -nz)));
    noz.position.set(nx * 2.5, 10.5, -10 + nz * 2.5);
    gas.add(noz);
  }
  addCylX(gas, 'R1201气化炉-粗合成气出口接管', mat.jacket, 2.9, 8.5, -10, 0.42, 0.6);
  addCyl(gas, 'R1201气化炉-激冷黑水出口接管', mat.green, 0, 4.35, -10, 0.3, 0.3, 0.5, 12);
  for (let k = 0; k < 4; k++) {
    const ang = (k * Math.PI) / 2;
    const nx = Math.cos(ang);
    const nz = Math.sin(ang);
    const tw = mk(new THREE.CylinderGeometry(0.08, 0.08, 0.6, 8), mat.black, `R1201气化炉-测温接管${k + 1}`);
    tw.quaternion.copy(qDir(V(nx, 0, nz)));
    tw.position.set(nx * 2.6, 20, -10 + nz * 2.6);
    gas.add(tw);
    addBox(gas, `R1201气化炉-测温接线盒${k + 1}`, mat.black, nx * 3.0, 20, -10 + nz * 3.0, 0.22, 0.3, 0.22);
  }

  /* --- GASIFIER-INLET 激冷室内件 --- */
  const gInlet = grp('GASIFIER-INLET', scene);
  gInlet.visible = false;
  addTorusY(gInlet, 'R1201气化炉-激冷水分配环', mat.pipe, 0, 10.6, -10, 1.0, 0.18);
  for (let k = 0; k < 6; k++) {
    const ang = (k * Math.PI) / 3 + Math.PI / 6;
    const nx = Math.cos(ang);
    const nz = Math.sin(ang);
    const noz = mk(new THREE.ConeGeometry(0.09, 0.42, 10), mat.black, `R1201气化炉-分配环螺旋喷嘴${k + 1}`);
    noz.quaternion.copy(qDir(V(-nx * 0.5, -1, -nz * 0.5).normalize()));
    noz.position.set(nx * 1.0, 10.45, -10 + nz * 1.0);
    gInlet.add(noz);
  }
  addCyl(gInlet, 'R1201气化炉-下降管', mat.mid, 0, 8.55, -10, 0.7, 0.7, 4.5, 16);
  addCyl(gInlet, 'R1201气化炉-下降管管口扩口段', mat.mid, 0, 6.05, -10, 0.7, 0.95, 0.5, 16);
  for (let k = 0; k < 3; k++) {
    const ang = (k * Math.PI * 2) / 3;
    const bx = mk(new THREE.BoxGeometry(0.55, 0.12, 0.12), mat.steel, `R1201气化炉-下降管径向支撑梁${k + 1}`);
    bx.rotation.y = -ang;
    bx.position.set(Math.cos(ang) * 0.95, 8.0, -10 + Math.sin(ang) * 0.95);
    gInlet.add(bx);
  }
  addCyl(gInlet, 'R1201气化炉-导气管', mat.mid, 0, 8.3, -10, 1.2, 1.2, 2.6, 16, true);
  addDisc(gInlet, 'R1201气化炉-激冷水浴液面', mat.bath, 0, 6.05, -10, V(0, 1, 0), 1.9);
  addCyl(gInlet, 'R1201气化炉-水浴下层淡色水体', mat.bathSub, 0, 5.62, -10, 1.9, 1.9, 0.8, 20);
  addBox(gInlet, 'R1201气化炉-破渣机箱体', mat.black, 0, 4.95, -10, 1.7, 0.9, 1.7);
  [-0.35, 0.35].forEach((dz, i) => {
    addCylX(gInlet, `R1201气化炉-破碎辊${i + 1}`, mat.mid, 0, 4.95, -10 + dz, 0.18, 1.5, 12);
    [-0.5, 0, 0.5].forEach((dx, j) => {
      const tooth = mk(new THREE.TorusGeometry(0.24, 0.05, 6, 12), mat.black, `R1201气化炉-破碎辊${i + 1}齿环${j + 1}`);
      tooth.rotation.y = Math.PI / 2;
      tooth.position.set(dx, 4.95, -10 + dz);
      gInlet.add(tooth);
    });
  });
  addConeM(gInlet, 'R1201气化炉-黑水出口集料斗', mat.black, 0, 4.42, -10, 0.55, 0.4, { flip: true });
  addCyl(gInlet, 'R1201气化炉-液位计LI1201', mat.water, 2.1, 6.4, -10, 0.05, 0.05, 3.4, 8);

  /* --- R1201-REFRACTORY 衬里 --- */
  const gRefr = grp('R1201-REFRACTORY衬里', scene);
  gRefr.visible = false;
  addCyl(gRefr, 'R1201气化炉-耐火砖衬里筒(y11.5~26)', mat.refr, 0, 18.75, -10, 2.25, 2.25, 14.5, 22, true);
  addCyl(gRefr, 'R1201气化炉-向火面浇注料层(r2.1)', mat.refrFace, 0, 18.75, -10, 2.1, 2.1, 14.5, 22, true);

  /* --- DETAIL-R1201SHELL --- */
  const gDetR = grp('DETAIL-R1201SHELL', scene);
  [13, 16.5, 20, 23.5].forEach((y, i) => addTorusY(gDetR, `R1201气化炉-环形加强筋${i + 1}`, mat.steel, 0, y, -10, 2.62, 0.09));
  [13.4, 17.8, 22.2, 25.6].forEach((y, i) => addTorusY(gDetR, `R1201气化炉-分段焊缝环${i + 1}`, mat.black, 0, y, -10, 2.6, 0.05));
  addDisc(gDetR, 'R1201气化炉-人孔1法兰盖', mat.black, -2.95, 16, -10, V(-1, 0, 0), 0.62);
  addBoltRing(gDetR, 'R1201气化炉-人孔1法兰盖螺栓8', V(-2.98, 16, -10), V(-1, 0, 0), 0.5, 8, 0.045, 0.12, mat.steel);
  addCylX(gDetR, 'R1201气化炉-压力测点15m短接', mat.black, 2.7, 15, -10, 0.06, 0.4);
  addDisc(gDetR, 'R1201气化炉-压力测点15m表盘', mat.black, 2.92, 15, -10, V(1, 0, 0), 0.14);
  addCylX(gDetR, 'R1201气化炉-压力测点24m短接', mat.black, -2.7, 24, -10, 0.06, 0.4);
  addDisc(gDetR, 'R1201气化炉-压力测点24m表盘', mat.black, -2.92, 24, -10, V(-1, 0, 0), 0.14);
  addBox(gDetR, 'R1201气化炉-设备铭牌', mat.wall, 2.27, 6.0, -10, 0.06, 0.5, 0.72);
  addCylX(gDetR, 'R1201气化炉-氮气吹扫口短接', mat.pipe, -2.6, 12.5, -10, 0.06, 0.4);

  /* --- BURNER-烧嘴总成 --- */
  const gBurn = grp('BURNER-烧嘴总成', scene);
  addCyl(gBurn, '烧嘴-炉顶大法兰座', mat.silver, 0, 28.12, -10, 0.95, 0.95, 0.24, 16);
  addDisc(gBurn, '烧嘴-安装法兰', mat.silver, 0, 28.36, -10, V(0, 1, 0), 0.75);
  addBoltRing(gBurn, '烧嘴-安装法兰螺栓16', V(0, 28.44, -10), V(0, 1, 0), 0.62, 16, 0.045, 0.1, mat.steel);
  addCyl(gBurn, '烧嘴-外壳体', mat.silver, 0, 29.2, -10, 0.42, 0.42, 2.0, 16);
  addCyl(gBurn, '烧嘴-中心管(氧r0.12)', mat.black, 0, 30.28, -10, 0.12, 0.12, 0.16, 12);
  addCyl(gBurn, '烧嘴-内环隙管(煤浆r0.2~0.28)', mat.orange, 0, 30.26, -10, 0.28, 0.28, 0.12, 12, true);
  addCyl(gBurn, '烧嘴-外环隙管(氧r0.32~0.42)', mat.black, 0, 30.24, -10, 0.42, 0.42, 0.08, 12, true);
  addCyl(gBurn, '烧嘴-顶部法兰盘', mat.silver, 0, 30.15, -10, 0.58, 0.58, 0.14, 16);
  addCyl(gBurn, '烧嘴-煤浆接管座', mat.silver, -0.4, 30.16, -10, 0.2, 0.2, 0.4, 12);
  addCyl(gBurn, '烧嘴-氧气接管座', mat.silver, 0.55, 30.16, -10, 0.2, 0.2, 0.4, 12);
  addTorusY(gBurn, '烧嘴-水夹套环腔', mat.coolW, 0, 29.85, -10, 0.45, 0.08);
  addDisc(gBurn, '烧嘴-端面喷口小盘', mat.black, 0, 28.18, -10, V(0, 1, 0), 0.28);
  addCylX(gBurn, '烧嘴-冷却水进口短接(接XV1223)', mat.coolW, -0.54, 29.4, -10, 0.1, 0.28);
  addCylX(gBurn, '烧嘴-冷却水出口短接(接XV1224)', mat.coolW, 0.54, 29.4, -10, 0.1, 0.28);
  const n2stub = mk(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 8), mat.pipe, '烧嘴-氮气密封短接');
  n2stub.quaternion.copy(qDir(V(-0.42, 0, 0.4).normalize()));
  n2stub.position.set(-0.36, 29.3, -9.73);
  gBurn.add(n2stub);

  /* --- 锁斗 + 渣斗 + 冲洗水系统 --- */
  const buildLockPot = (tag: string, x: number, z: number) => {
    const g = grp(tag, scene);
    addFound(g, `${tag}-基础`, x, z, 2.4, 2.4, 0.4, mat.conc);
    addSph(g, `${tag}-下封头`, mat.vessel, x, 0.75, z, 0.7, 1, 0.4, 1);
    addCyl(g, `${tag}-罐体`, mat.vessel, x, 1.65, z, 0.7, 0.7, 1.8, 16);
    addSph(g, `${tag}-上封头`, mat.vessel, x, 2.55, z, 0.7, 1, 0.4, 1);
  };
  buildLockPot('V1207A锁斗', 2.5, -2.8);
  buildLockPot('V1207B锁斗', 4.9, -2.8);

  const v1206g = grp('V1206锁斗冲洗水罐', scene);
  addFound(v1206g, 'V1206锁斗冲洗水罐-基础', 7.3, -2.8, 2.0, 2.0, 0.3, mat.conc);
  addCyl(v1206g, 'V1206锁斗冲洗水罐-罐体', mat.vessel, 7.3, 1.6, -2.8, 0.7, 0.7, 2.0, 14);
  addSph(v1206g, 'V1206锁斗冲洗水罐-顶封头', mat.vessel, 7.3, 2.6, -2.8, 0.7, 1, 0.5, 1);
  addSph(v1206g, 'V1206锁斗冲洗水罐-底封头', mat.vessel, 7.3, 0.6, -2.8, 0.7, 1, 0.5, 1);
  makePump('P1202锁斗循环泵', 6.0, -4.6, 1.15);
  addDisc(v1206g, 'P1202接口法兰', mat.black, 1.65, 5.35, -8.9, V(0.6, 0, -0.8).normalize(), 0.2);

  const buildSlagPot = (tag: string, x: number, z: number) => {
    const g = grp(tag, scene);
    [
      [-0.55, -0.55],
      [0.55, -0.55],
      [-0.55, 0.55],
      [0.55, 0.55],
    ].forEach((o, i) => addCyl(g, `${tag}-支腿${i + 1}`, mat.steel, x + o[0], 0.3, z + o[1], 0.07, 0.07, 0.6, 8));
    addConeM(g, `${tag}-锥斗`, mat.mid, x, 0.42, z, 0.85, 0.6, { flip: true, seg: 14 });
  };
  buildSlagPot('V1208A渣斗', 2.5, -1.0);
  buildSlagPot('V1208B渣斗', 4.9, -1.0);

  makePump('P1307低压灰水泵', 29.0, 23.0, 1.15);
  const e1202 = grp('E1202锁斗冲洗水冷却器', scene);
  addBox(e1202, 'E1202-鞍座1', mat.steel, 13.3, 0.75, 20, 0.25, 0.8, 0.8);
  addBox(e1202, 'E1202-鞍座2', mat.steel, 14.7, 0.75, 20, 0.25, 0.8, 0.8);
  addCylX(e1202, 'E1202-筒体', mat.vessel, 14, 1.4, 20, 0.4, 1.8, 12);
  addSph(e1202, 'E1202-封头W', mat.vessel, 12.85, 1.4, 20, 0.4, 1, 0.55, 1);
  addSph(e1202, 'E1202-封头E', mat.vessel, 15.15, 1.4, 20, 0.4, 1, 0.55, 1);

  pipeRun(scene, 'PIPE-炉体氮气吹扫', [[-2.8, 12.5, -10], [-6.2, 12.5, -10], [-6.2, 12.5, -7.8]], 0.05, mat.pipe, mat.black);

  return { hoist, makePump };
}
