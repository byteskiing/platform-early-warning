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
  addTorusX,
  addTorusY,
  grp,
  mk,
  qDir,
} from '../../core/geometryHelpers';
import { addFound, addLadderV, addPlatform, ringPlatform } from '../../core/structureHelpers';
import { UnitMaterials } from './gasificationMaterials';

export function buildCoalFlashShiftWater(
  scene: THREE.Scene,
  mat: UnitMaterials,
  makePump: (tag: string, cx: number, cz: number, mdx: number) => THREE.Group,
): { agit: THREE.Group; agit2: THREE.Group; rake: THREE.Group } {
  /* --- 六区地坪 --- */
  const zonePad = (tag: string, x: number, z: number, w: number, d: number) => {
    const g = grp(tag, scene);
    const slab = mk(new THREE.BoxGeometry(w, 0.12, d), mat.padSlab, `${tag}-地坪`);
    slab.position.set(x, 0.06, z);
    g.add(slab);
    const e1 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.02, d)), mat.padEdge1);
    e1.position.set(x, 0.15, z);
    e1.name = `${tag}-外框`;
    g.add(e1);
    const e2 = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w * 0.92, 0.02, d * 0.92)), mat.padEdge2);
    e2.position.set(x, 0.15, z);
    e2.name = `${tag}-内框`;
    g.add(e2);
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.52, d * 0.36), mat.padPlane);
    pl.rotation.x = -Math.PI / 2;
    pl.position.set(x, 0.17, z);
    pl.name = `${tag}-底光`;
    g.add(pl);
  };
  zonePad('ZONE-磨煤区', -33, 18, 32, 24);
  zonePad('ZONE-制浆区', -33, -16, 32, 22);
  // 气化区地坪向中心扩张（z -30..1）：覆盖锁斗/渣斗走廊，与 unitZoneIsolation 的 gas 包围盒一致
  zonePad('ZONE-气化区', 2, -14.5, 32, 31);
  zonePad('ZONE-闪蒸区', 2, 16, 30, 22);
  zonePad('ZONE-变换单元区', 34, -16, 28, 24);
  zonePad('ZONE-灰水区', 33, 18, 30, 26);

  /* --- ① 磨煤区 --- */
  const buildHopper = (tag: string, sx: number, sz: number) => {
    const g = grp(tag, scene);
    addFound(g, `${tag}-基础`, sx, sz, 6.2, 6.2, 0.3, mat.conc);
    [
      [-1.8, -1.8],
      [1.8, -1.8],
      [-1.8, 1.8],
      [1.8, 1.8],
    ].forEach((o, i) => addCyl(g, `${tag}-支腿${i + 1}`, mat.steel, sx + o[0], 1.4, sz + o[1], 0.18, 0.18, 2.5, 10));
    addBox(g, `${tag}-斗体`, mat.mid, sx, 4.25, sz, 4.6, 3.5, 4.6);
    addConeM(g, `${tag}-锥形斗`, mat.mid, sx, 1.7, sz, 3.3, 1.6, { flip: true, seg: 4, rotY: Math.PI / 4 });
    addCyl(g, `${tag}-出料口`, mat.black, sx, 0.7, sz, 0.42, 0.42, 0.4, 12);
    addBox(g, `${tag}-斗顶格栅`, mat.steel, sx, 6.1, sz, 4.6, 0.15, 4.6);
  };
  buildHopper('S-01A原煤斗', -44, 22);
  buildHopper('S-01B原煤斗', -36, 22);

  const conv = grp('CONV-01上煤皮带', scene);
  addInclBox(conv, 'CONV-01上煤皮带-桁架', mat.steel, V(-51, 0.9, 30.5), V(-44.5, 6.6, 20.9), 1.5, 0.8);
  addInclBox(conv, 'CONV-01上煤皮带-胶带', mat.black, V(-51, 1.42, 30.5), V(-44.5, 7.12, 20.9), 1.0, 0.1);
  addInclBox(conv, 'CONV-01上煤皮带-煤流', mat.coal, V(-50.2, 1.62, 29.8), V(-45.3, 6.92, 21.6), 0.7, 0.25);
  addCylX(conv, 'CONV-01上煤皮带-尾部滚筒', mat.black, -51, 1.35, 30.5, 0.35, 1.3);
  addCylX(conv, 'CONV-01上煤皮带-头部滚筒', mat.black, -44.5, 6.85, 20.9, 0.35, 1.3);
  addBox(conv, 'CONV-01上煤皮带-支架1', mat.steel, -48.7, 1.45, 27.1, 0.25, 2.9, 0.25);
  addBox(conv, 'CONV-01上煤皮带-支架2', mat.steel, -46.4, 2.45, 23.8, 0.25, 4.9, 0.25);

  const annex = grp('STRU-磨煤辅助用房', scene);
  addBox(annex, 'STRU-磨煤辅助用房-房体', mat.wall, -46, 2.25, 12, 8, 4.5, 6);
  addBox(annex, 'STRU-磨煤辅助用房-大门', mat.black, -42.6, 1.3, 12, 0.2, 2.6, 2.4);
  addBox(annex, 'STRU-磨煤辅助用房-屋顶', mat.steel, -46, 4.7, 12, 8.6, 0.35, 6.6);

  const mill = grp('M-01磨机', scene);
  addFound(mill, 'M-01磨机-基础', -27, 22, 13, 5, 0.4, mat.conc);
  addCylX(mill, 'M-01磨机-筒体', mat.mid, -27, 2.6, 22, 1.9, 9, 24);
  addDisc(mill, 'M-01磨机-端盖1', mat.black, -31.55, 2.6, 22, V(1, 0, 0), 1.95);
  addDisc(mill, 'M-01磨机-端盖2', mat.black, -22.45, 2.6, 22, V(1, 0, 0), 1.95);
  addTorusX(mill, 'M-01磨机-传动齿圈', mat.black, -25, 2.6, 22, 2.05, 0.13);
  [-29.5, -24.5].forEach((x, i) => {
    [-1.8, 1.8].forEach((dz, j) => {
      addBox(mill, `M-01磨机-托轮底座${i + 1}${j + 1}`, mat.steel, x, 0.6, 22 + dz, 1.0, 0.9, 1.0);
      addCylX(mill, `M-01磨机-托轮${i + 1}${j + 1}`, mat.black, x, 1.3, 22 + dz, 0.42, 1.1);
    });
  });
  addCylX(mill, 'M-01磨机-小齿轮轴', mat.black, -25, 1.2, 24.8, 0.3, 0.5);
  addBox(mill, 'M-01磨机-主电机', mat.black, -25, 1.1, 25.8, 1.2, 1.2, 1.2);
  addBox(mill, 'M-01磨机-减速机', mat.black, -26.2, 1.0, 24.8, 0.8, 0.8, 0.8);
  addBox(mill, 'M-01磨机-进料溜槽', mat.vessel, -32.6, 3.9, 22, 1.5, 1.4, 1.5);
  addBox(mill, 'M-01磨机-溜槽衬板', mat.black, -33.2, 4.4, 22, 0.15, 1.0, 1.2);
  addBox(mill, 'M-01磨机-出料罩', mat.vessel, -21.7, 3.2, 22, 1.3, 1.4, 1.3);

  const scr0 = grp('X-01安全筛', scene);
  const scrDir = V(1.3, -0.35, -4.0).normalize();
  const scrC = V(-20.6, 3.35, 18.6);
  const scrBarrel = mk(new THREE.CylinderGeometry(0.55, 0.55, 3.6, 18), mat.mid, 'X-01安全筛-筛筒');
  scrBarrel.quaternion.copy(qDir(scrDir));
  scrBarrel.position.copy(scrC);
  scr0.add(scrBarrel);
  const scrQz = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), scrDir);
  (
    [
      [1.8, '高端'],
      [-1.8, '低端'],
    ] as [number, string][]
  ).forEach(([off, lbl]) => {
    const ep = scrC.clone().addScaledVector(scrDir, off);
    const ring = mk(new THREE.TorusGeometry(0.62, 0.06, 10, 26), mat.black, `X-01安全筛-滚圈${lbl}`);
    ring.quaternion.copy(scrQz);
    ring.position.copy(ep);
    scr0.add(ring);
    addBox(scr0, `X-01安全筛-轴承支座${lbl}`, mat.steel, ep.x, ep.y - 1.0, ep.z, 0.5, 0.5, 0.8);
  });
  addConeM(scr0, 'X-01安全筛-杂铁收集斗', mat.black, -20.6, 2.3, 18.6, 0.5, 0.6, { flip: true });
  addCylX(scr0, 'X-01安全筛-驱动电机', mat.black, -21.6, 3.0, 19.6, 0.28, 0.8);
  addBox(scr0, 'X-01安全筛-电机底座', mat.steel, -21.6, 2.45, 19.6, 0.5, 0.6, 0.5);
  addBox(scr0, 'X-01安全筛-卸料溜槽', mat.steel, -20.0, 2.8, 16.4, 0.9, 0.5, 0.9);

  const scrSup = grp('STRU-安全筛支架', scene);
  [
    [-22.0, 19.9],
    [-22.0, 17.3],
    [-19.2, 19.9],
    [-19.2, 17.3],
  ].forEach((o, i) => addBox(scrSup, `STRU-安全筛支架-支腿${i + 1}`, mat.steel, o[0], 1.36, o[1], 0.18, 2.6, 0.18));
  addBox(scrSup, 'STRU-安全筛支架-横梁1', mat.steel, -20.6, 2.6, 17.3, 2.9, 0.18, 0.18);
  addBox(scrSup, 'STRU-安全筛支架-横梁2', mat.steel, -20.6, 2.6, 19.9, 2.9, 0.18, 0.18);

  const v00 = grp('V-00磨机出料槽', scene);
  addFound(v00, 'V-00磨机出料槽-基础', -19.5, 15, 4.6, 4.6, 0.3, mat.conc);
  [
    [-0.35, -0.35],
    [0.35, -0.35],
    [-0.35, 0.35],
    [0.35, 0.35],
  ].forEach((o, i) => addCyl(v00, `V-00磨机出料槽-支腿${i + 1}`, mat.steel, -19.5 + o[0], 0.9, 15 + o[1], 0.12, 0.12, 1.2, 10));
  addCyl(v00, 'V-00磨机出料槽-槽体', mat.vessel, -19.5, 1.7, 15, 2.0, 2.0, 2.4, 22);
  addTorusY(v00, 'V-00磨机出料槽-顶沿', mat.vessel, -19.5, 2.95, 15, 2.0, 0.08);
  addBox(v00, 'V-00磨机出料槽-顶桥架', mat.steel, -19.5, 3.05, 15, 0.3, 0.15, 4.0);
  addCyl(v00, 'V-00磨机出料槽-底部出料短管', mat.black, -19.5, 0.35, 15, 0.22, 0.22, 0.3, 12);
  addCyl(v00, 'V-00磨机出料槽-液位计', mat.water, -17.35, 1.7, 15, 0.05, 0.05, 2.2, 8);
  const agit2 = grp('V-00磨机出料槽-搅拌器', scene);
  agit2.position.set(-19.5, 0, 15);
  addCyl(agit2, 'V-00磨机出料槽-搅拌轴', mat.black, 0, 1.55, 0, 0.06, 0.06, 2.6, 8);
  addBox(agit2, 'V-00磨机出料槽-搅拌叶轮1', mat.black, 1.1, 1.1, 0, 2.2, 0.09, 0.3);
  addBox(agit2, 'V-00磨机出料槽-搅拌叶轮2', mat.black, 1.1, 2.2, 0, 2.2, 0.09, 0.3);
  addCyl(agit2, 'V-00磨机出料槽-搅拌减速机', mat.black, 0, 3.3, 0, 0.26, 0.26, 0.3, 12);
  addCyl(agit2, 'V-00磨机出料槽-搅拌电机', mat.black, 0, 3.62, 0, 0.3, 0.3, 0.5, 12);

  const p10f = grp('P-10低压煤浆泵-基础', scene);
  addFound(p10f, 'P-10低压煤浆泵-基础', -19.5, 11.5, 3.2, 1.6, 0.2, mat.conc);
  makePump('P-10低压煤浆泵', -19.5, 11.5, 1.15);

  /* --- ② 制浆区 --- */
  const tank = grp('V-01煤浆槽', scene);
  addFound(tank, 'V-01煤浆槽-基础', -30, -14, 8, 8, 0.3, mat.conc);
  addCyl(tank, 'V-01煤浆槽-裙座', mat.steel, -30, 0.65, -14, 3.3, 3.4, 0.9, 20);
  addCyl(tank, 'V-01煤浆槽-罐体', mat.vessel, -30, 4.5, -14, 3.2, 3.2, 7, 22);
  addTorusY(tank, 'V-01煤浆槽-顶沿', mat.vessel, -30, 8.05, -14, 3.2, 0.09);
  addTorusY(tank, 'V-01煤浆槽-顶栏杆', mat.steel, -30, 8.85, -14, 3.3, 0.05);
  addBox(tank, 'V-01煤浆槽-顶桥架', mat.steel, -30, 8.15, -14, 0.4, 0.2, 6.4);
  addCyl(tank, 'V-01煤浆槽-搅拌减速机', mat.black, -30, 8.35, -14, 0.3, 0.3, 0.3, 12);
  addCyl(tank, 'V-01煤浆槽-搅拌电机', mat.black, -30, 8.85, -14, 0.36, 0.36, 0.55, 12);
  addLadderV(tank, 'V-01煤浆槽-爬梯', mat.steel, -30, -10.65, 0, 8.0);
  const agit = grp('V-01煤浆槽-搅拌器', scene);
  agit.position.set(-30, 0, -14);
  addCyl(agit, 'V-01煤浆槽-搅拌轴', mat.black, 0, 4.5, 0, 0.07, 0.07, 6.2, 8);
  addBox(agit, 'V-01煤浆槽-搅拌叶轮1', mat.black, 1.1, 2.4, 0, 2.2, 0.09, 0.3);
  addBox(agit, 'V-01煤浆槽-搅拌叶轮2', mat.black, 1.1, 4.6, 0, 2.2, 0.09, 0.3);

  makePump('P1101A煤浆给料泵', -24, -10, 1.15);
  makePump('P1101B煤浆给料泵', -20.6, -10, 1.15);
  makePump('P1101C煤浆给料泵', -27.4, -10, 1.15);

  /* --- ④ 闪蒸区 --- */
  const flash1 = grp('V1303高压闪蒸罐', scene);
  addFound(flash1, 'V1303高压闪蒸罐-基础', 0, 14, 3.2, 3.2, 0.4, mat.conc);
  addSph(flash1, 'V1303高压闪蒸罐-下封头', mat.vessel, 0, 1.5, 14, 1.6, 1, 0.4, 1);
  addCyl(flash1, 'V1303高压闪蒸罐-罐体', mat.vessel, 0, 2.5, 14, 1.6, 1.6, 2.0, 18);
  addSph(flash1, 'V1303高压闪蒸罐-上封头', mat.vessel, 0, 3.5, 14, 1.6, 1, 0.4, 1);
  [
    [-1.2, 12.8],
    [1.2, 12.8],
    [-1.2, 15.2],
    [1.2, 15.2],
  ].forEach((o, i) => addBox(flash1, `V1303高压闪蒸罐-支腿${i + 1}`, mat.steel, o[0], 0.9, o[1], 0.22, 1.0, 0.22));
  addLadderV(flash1, 'V1303高压闪蒸罐-爬梯', mat.steel, 0, 12.25, 0, 4.0);

  const flash2 = grp('V1305真空闪蒸罐', scene);
  addFound(flash2, 'V1305真空闪蒸罐-基础', 7, 17, 2.8, 2.8, 0.35, mat.conc);
  addSph(flash2, 'V1305真空闪蒸罐-下封头', mat.vessel, 7, 1.3, 17, 1.3, 1, 0.4, 1);
  addCyl(flash2, 'V1305真空闪蒸罐-罐体', mat.vessel, 7, 2.15, 17, 1.3, 1.3, 1.7, 16);
  addSph(flash2, 'V1305真空闪蒸罐-上封头', mat.vessel, 7, 3.0, 17, 1.3, 1, 0.4, 1);
  [
    [-1.0, 15.9],
    [1.0, 15.9],
    [-1.0, 18.1],
    [1.0, 18.1],
  ].forEach((o, i) => addBox(flash2, `V1305真空闪蒸罐-支腿${i + 1}`, mat.steel, 7 + o[0], 0.82, o[1], 0.2, 0.95, 0.2));

  /* --- ⑤ 变换区 --- */
  const shift = grp('R-02变换炉', scene);
  addFound(shift, 'R-02变换炉-基础', 30, -16, 5, 5, 0.5, mat.conc);
  addCyl(shift, 'R-02变换炉-裙座', mat.steel, 30, 1.05, -16, 2.25, 2.25, 1.1, 18);
  addSph(shift, 'R-02变换炉-下封头', mat.vessel, 30, 1.8, -16, 2.2, 1, 0.4, 1);
  addCyl(shift, 'R-02变换炉-筒体', mat.vessel, 30, 6.2, -16, 2.2, 2.2, 7.6, 20);
  addSph(shift, 'R-02变换炉-上封头', mat.vessel, 30, 10, -16, 2.2, 1, 0.45, 1);
  addTorusX(shift, 'R-02变换炉-催化剂床层法兰上', mat.black, 30, 7.6, -16, 2.25, 0.09);
  addTorusX(shift, 'R-02变换炉-催化剂床层法兰下', mat.black, 30, 4.6, -16, 2.25, 0.09);
  addLadderV(shift, 'R-02变换炉-爬梯', mat.steel, 30, -12.85, 0, 4.1);
  addCyl(shift, 'R-02变换炉-催化剂装料口', mat.black, 30, 10.8, -16, 0.28, 0.28, 0.7, 12);
  addDisc(shift, 'R-02变换炉-装料口法兰', mat.black, 30, 11.2, -16, V(0, 1, 0), 0.4);

  const exch = grp('E-01换热器', scene);
  addFound(exch, 'E-01换热器-基础', 34.5, -16, 3.6, 3.6, 0.5, mat.conc);
  addSph(exch, 'E-01换热器-下封头', mat.vessel, 34.5, 0.95, -16, 1.3, 1, 0.4, 1);
  addCyl(exch, 'E-01换热器-筒体', mat.vessel, 34.5, 4.2, -16, 1.3, 1.3, 6.6, 18);
  addSph(exch, 'E-01换热器-上封头', mat.vessel, 34.5, 7.5, -16, 1.3, 1, 0.4, 1);
  addPlatform(exch, 'E-01换热器-操作平台', mat.steel, 34.5, 2.7, -16, 4.0, 4.0);
  addLadderV(exch, 'E-01换热器-爬梯', mat.steel, 34.5, -13.7, 0, 2.6);

  const shift2 = grp('R-03二变炉', scene);
  addFound(shift2, 'R-03二变炉-基础', 39, -16, 4.8, 4.8, 0.5, mat.conc);
  addCyl(shift2, 'R-03二变炉-裙座', mat.steel, 39, 1.05, -16, 2.1, 2.1, 1.1, 18);
  addSph(shift2, 'R-03二变炉-下封头', mat.vessel, 39, 1.8, -16, 2.05, 1, 0.4, 1);
  addCyl(shift2, 'R-03二变炉-筒体', mat.vessel, 39, 5.9, -16, 2.05, 2.05, 7.2, 20);
  addSph(shift2, 'R-03二变炉-上封头', mat.vessel, 39, 9.5, -16, 2.05, 1, 0.45, 1);
  addTorusX(shift2, 'R-03二变炉-催化剂床层法兰', mat.black, 39, 5.6, -16, 2.1, 0.09);
  addLadderV(shift2, 'R-03二变炉-爬梯', mat.steel, 39, -13.6, 0, 4.0);
  addCyl(shift2, 'R-03二变炉-催化剂装料口', mat.black, 39, 10.3, -16, 0.26, 0.26, 0.7, 12);
  addDisc(shift2, 'R-03二变炉-装料口法兰', mat.black, 39, 10.7, -16, V(0, 1, 0), 0.38);

  const shF = grp('STRU-变换框架', scene);
  [27.2, 32.3, 36.7, 41.8].forEach((x, i) => {
    [-13.0, -19.0].forEach((z, j) => {
      addBox(shF, `STRU-变换框架-立柱${i + 1}${j + 1}`, mat.beam, x, 6.25, z, 0.35, 12.5, 0.35);
      addBox(shF, `STRU-变换框架-柱脚基础短柱${i + 1}${j + 1}`, mat.conc, x, 0.3, z, 1.0, 0.6, 1.0);
    });
  });
  [27.2, 42.2].forEach((x, i) => {
    addBox(shF, `STRU-变换框架-吊梁中柱${i + 1}`, mat.beam, x, 6.25, -14.8, 0.35, 12.5, 0.35);
    addBox(shF, `STRU-变换框架-吊梁中柱基础${i + 1}`, mat.conc, x, 0.3, -14.8, 1.0, 0.6, 1.0);
  });
  [4.2, 7.6].forEach((y, li) => {
    const lv = `Lv${li + 1}`;
    [-13.0, -19.0].forEach((z) => addBox(shF, `STRU-变换框架-${lv}主梁X-z${z}`, mat.beam, 34.5, y, z, 15.0, 0.5, 0.35));
    [27.2, 41.8].forEach((x) => addBox(shF, `STRU-变换框架-${lv}主梁Z-x${x}`, mat.beam, x, y, -16, 0.35, 0.5, 6.35));
  });
  ringPlatform(shF, 'STRU-变换框架-Lv1平台一段', mat.grating, mat.beam, mat.steel, 30, 4.2, -16, 5.6, 6.0, 2.5);
  ringPlatform(shF, 'STRU-变换框架-Lv1平台二段', mat.grating, mat.beam, mat.steel, 34.5, 4.2, -16, 3.35, 6.0, 1.6);
  ringPlatform(shF, 'STRU-变换框架-Lv1平台三段', mat.grating, mat.beam, mat.steel, 39, 4.2, -16, 5.6, 6.0, 2.35);
  addBox(shF, 'STRU-变换框架-Lv1过桥板1', mat.grating, 32.8, 4.26, -16, 0.5, 0.1, 6.0);
  addBox(shF, 'STRU-变换框架-Lv1过桥板2', mat.grating, 36.19, 4.26, -16, 0.5, 0.1, 6.0);
  ringPlatform(shF, 'STRU-变换框架-Lv2催化剂装卸平台一段', mat.grating, mat.beam, mat.steel, 30, 7.6, -16, 5.6, 6.0, 2.5);
  ringPlatform(shF, 'STRU-变换框架-Lv2催化剂装卸平台二段', mat.grating, mat.beam, mat.steel, 34.5, 7.6, -16, 3.35, 6.0, 1.6);
  ringPlatform(shF, 'STRU-变换框架-Lv2催化剂装卸平台三段', mat.grating, mat.beam, mat.steel, 39, 7.6, -16, 5.6, 6.0, 2.35);
  addBox(shF, 'STRU-变换框架-Lv2过桥板1', mat.grating, 32.8, 7.66, -16, 0.5, 0.1, 6.0);
  addBox(shF, 'STRU-变换框架-Lv2过桥板2', mat.grating, 36.19, 7.66, -16, 0.5, 0.1, 6.0);
  [-13.0, -19.0].forEach((z, f) => {
    [
      [0, 4.2],
      [4.2, 7.6],
    ].forEach((lv, li) => {
      [
        [27.2, 32.3],
        [32.3, 36.7],
        [36.7, 41.8],
      ].forEach((bay, b) => {
        const mx = (bay[0] + bay[1]) / 2;
        addInclBox(shF, `STRU-变换框架-人字撑${f + 1}${li + 1}${b + 1}a`, mat.beam, V(bay[0], lv[0], z), V(mx, lv[1], z), 0.22, 0.22);
        addInclBox(shF, `STRU-变换框架-人字撑${f + 1}${li + 1}${b + 1}b`, mat.beam, V(bay[1], lv[0], z), V(mx, lv[1], z), 0.22, 0.22);
      });
    });
  });
  addBox(shF, 'STRU-变换框架-吊车梁-上翼缘', mat.beam, 34.5, 12.42, -14.8, 15.0, 0.06, 0.2);
  addBox(shF, 'STRU-变换框架-吊车梁-腹板', mat.beam, 34.5, 12.3, -14.8, 15.0, 0.24, 0.07);
  addBox(shF, 'STRU-变换框架-吊车梁-下翼缘', mat.beam, 34.5, 12.18, -14.8, 15.0, 0.06, 0.2);
  addBox(shF, 'STRU-变换框架-吊车小车', mat.black, 30, 11.85, -14.8, 0.5, 0.5, 0.5);
  addCyl(shF, 'STRU-变换框架-吊钩钢缆', mat.black, 30, 11.2, -14.8, 0.03, 0.03, 0.7, 6);
  [27.2, 42.2].forEach((x, i) => {
    addInclBox(shF, `STRU-变换框架-吊梁端斜撑${i + 1}a`, mat.beam, V(x, 10.6, -14.8), V(x, 12.1, -13.2), 0.2, 0.2);
    addInclBox(shF, `STRU-变换框架-吊梁端斜撑${i + 1}b`, mat.beam, V(x, 10.6, -14.8), V(x, 12.1, -16.4), 0.2, 0.2);
  });
  [
    [0, 4.2],
    [4.4, 7.6],
  ].forEach((s, i) => addLadderV(shF, `STRU-变换框架-贯通爬梯段${i + 1}`, mat.steel, 29.0, -19.45, s[0], s[1]));
  addBox(shF, 'STRU-变换框架-休息平台', mat.grating, 29.0, 4.2, -19.6, 1.2, 0.1, 1.2);

  /* --- ⑥ 灰水区 --- */
  const clar = grp('V1403澄清池', scene);
  addCyl(clar, 'V1403澄清池-基础环', mat.conc, 36, 0.275, 18, 6.9, 6.9, 0.55, 30, true);
  addCyl(clar, 'V1403澄清池-池体', mat.vessel, 36, 1.9, 18, 6.5, 6.5, 3.2, 30, true);
  addCyl(clar, 'V1403澄清池-水面', mat.water, 36, 2.45, 18, 6.2, 6.2, 0.1, 30);
  addTorusY(clar, 'V1403澄清池-溢流堰', mat.vessel, 36, 3.5, 18, 6.5, 0.14);
  addCyl(clar, 'V1403澄清池-中心柱', mat.steel, 36, 1.9, 18, 0.35, 0.35, 3.6, 10);
  addCyl(clar, 'V1403澄清池-进料井', mat.steel, 36, 3.35, 18, 0.95, 0.95, 1.9, 14);
  addBox(clar, 'V1403澄清池-中心传动装置', mat.black, 36, 4.55, 18, 0.9, 0.8, 0.9);
  addBox(clar, 'V1403澄清池-走桥铺板', mat.steel, 39.25, 3.8, 18, 6.5, 0.25, 1.1);
  addBox(clar, 'V1403澄清池-走桥栏杆N', mat.steel, 39.25, 4.4, 17.45, 6.5, 0.06, 0.06);
  addBox(clar, 'V1403澄清池-走桥栏杆S', mat.steel, 39.25, 4.4, 18.55, 6.5, 0.06, 0.06);
  addLadderV(clar, 'V1403澄清池-走桥爬梯', mat.steel, 42.6, 18, 0, 3.6);

  const rake = grp('V1403澄清池-耙式搅拌机', scene);
  rake.position.set(36, 0, 18);
  addCyl(rake, 'V1403澄清池-耙臂轴', mat.steel, 0, 2.2, 0, 0.12, 0.12, 2.8, 8);
  addBox(rake, 'V1403澄清池-耙臂1', mat.steel, 0, 0.75, 0, 12.4, 0.12, 0.35);
  const arm2 = addBox(rake, 'V1403澄清池-耙臂2', mat.steel, 0, 0.75, 0, 12.4, 0.12, 0.35);
  arm2.rotation.y = Math.PI / 2;

  const grey = grp('V1309灰水槽', scene);
  addFound(grey, 'V1309灰水槽-基础', 25, 25, 5, 5, 0.3, mat.conc);
  addCyl(grey, 'V1309灰水槽-裙座', mat.steel, 25, 0.5, 25, 2.0, 2.05, 0.5, 16);
  addCyl(grey, 'V1309灰水槽-罐体', mat.vessel, 25, 3.0, 25, 1.9, 1.9, 5, 18);
  addCyl(grey, 'V1309灰水槽-顶盖', mat.vessel, 25, 5.55, 25, 1.91, 1.91, 0.12, 18);
  addTorusY(grey, 'V1309灰水槽-顶沿', mat.vessel, 25, 5.62, 25, 1.93, 0.07);
  addLadderV(grey, 'V1309灰水槽-爬梯', mat.steel, 25, 22.95, 0, 5.5);

  makePump('P-04A灰水泵', 23.6, 29, 1.15);
  makePump('P-04B灰水泵', 26.4, 29, 1.15);
  makePump('P1303A高压灰水泵', 22.5, 21.5, 1.15);
  makePump('P1303B高压灰水泵', 24.9, 21.5, 1.15);

  return { agit, agit2, rake };
}
