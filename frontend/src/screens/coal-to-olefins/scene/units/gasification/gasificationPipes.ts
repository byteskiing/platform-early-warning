import * as THREE from 'three';
import {
  V,
  addBox,
  addCyl,
  addInclBox,
  grp,
  mk,
  pipeRun,
  qDir,
} from '../../core/geometryHelpers';
import { addFound, createSimpleRackGroup } from '../../core/structureHelpers';
import { UnitFlowMaterials, UnitMaterials } from './gasificationMaterials';

export function buildGasificationPipesAndValves(
  scene: THREE.Scene,
  mat: UnitMaterials,
  flow: UnitFlowMaterials,
): void {
  const pr = (name: string, pts: [number, number, number][], r: number, m: THREE.Material, rings = false) =>
    pipeRun(scene, name, pts, r, m, mat.black, rings ? { rings: true, ringMat: mat.ring } : undefined);

  const addValve = (name: string, px: number, py: number, pz: number, axis: [number, number, number]) => {
    const g = grp(name, scene);
    const a = V(axis[0], axis[1], axis[2]);
    const body = mk(new THREE.SphereGeometry(0.32, 14, 12), mat.black, `${name}-阀体`);
    body.position.set(px, py, pz);
    g.add(body);
    const stem = mk(new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8), mat.black, `${name}-阀杆`);
    stem.quaternion.copy(qDir(a));
    stem.position.set(px, py, pz).addScaledVector(a, 0.28);
    g.add(stem);
    const wh = mk(new THREE.TorusGeometry(0.19, 0.04, 8, 16), mat.red, `${name}-手轮`);
    wh.quaternion.setFromUnitVectors(V(0, 0, 1), a);
    wh.position.set(px, py, pz).addScaledVector(a, 0.5);
    g.add(wh);
    g.userData.body = body;
    g.userData.wh = wh;
    g.userData.axis = a.clone();
    g.userData.open = true;
    return g;
  };

  const addArrowX = (parent: THREE.Object3D, x: number, y: number, z: number, r = 0.45) => {
    const geo = new THREE.ConeGeometry(r, 1.0, 12);
    geo.rotateZ(-Math.PI / 2);
    const m = mk(geo, mat.pipe, '外送方向箭头');
    m.position.set(x, y, z);
    parent.add(m);
  };

  const addFlow = (name: string, x: number, y: number, z: number, dir: [number, number, number], fmat: THREE.Material, r = 0.3) => {
    const m = mk(new THREE.ConeGeometry(r, 1.1, 12), fmat, name);
    m.quaternion.copy(qDir(V(dir[0], dir[1], dir[2]).normalize()));
    m.position.set(x, y, z);
    scene.add(m);
  };

  const rackEW = (tag: string, x: number, z1: number, z2: number, height: number, beamYs: number[]) => {
    const g = grp(tag, scene);
    addBox(g, `${tag}-立柱1`, mat.steel, x, height / 2, z1, 0.3, height, 0.3);
    addBox(g, `${tag}-立柱2`, mat.steel, x, height / 2, z2, 0.3, height, 0.3);
    beamYs.forEach((y, i) => addBox(g, `${tag}-横梁${i + 1}`, mat.steel, x, y, (z1 + z2) / 2, 0.3, 0.3, z2 - z1));
  };

  /* 煤浆给料泵管线 */
  pr('PIPE-煤浆给料泵吸入总管', [[-27.15, 0.5, -14], [-26.0, 0.5, -14], [-26.0, 0.5, -11.4], [-20.6, 0.5, -11.4]], 0.2, mat.pipe);
  pr('PIPE-泵A吸入支管', [[-24.0, 0.5, -11.4], [-24.0, 0.5, -10.6]], 0.14, mat.pipe);
  pr('PIPE-泵B吸入支管', [[-20.6, 0.5, -11.4], [-20.6, 0.5, -10.6]], 0.14, mat.pipe);
  pr('PIPE-泵C吸入支管', [[-26.0, 0.5, -11.4], [-27.4, 0.5, -11.4], [-27.4, 0.5, -10.6]], 0.14, mat.pipe);
  pr('PIPE-泵B出口汇管', [[-20.6, 1.6, -10], [-20.6, 2.2, -10], [-24.0, 2.2, -10], [-24.0, 1.9, -10]], 0.14, mat.pipe);
  pr('PIPE-泵C出口汇管', [[-27.4, 1.6, -10], [-27.4, 2.2, -10], [-24.0, 2.2, -10]], 0.14, mat.pipe);

  /* 锁斗/渣水/冲洗水 */
  pr('PIPE-锁斗抽水至P1202', [[4.9, 2.85, -2.8], [4.9, 1.2, -2.8], [4.9, 1.2, -4.6], [5.45, 1.2, -4.6]], 0.12, mat.green);
  pr('PIPE-P1202回流激冷室', [[6.0, 1.75, -4.6], [6.0, 2.2, -4.6], [6.0, 2.2, -6.8], [6.0, 5.35, -6.8], [1.65, 5.35, -6.8], [1.65, 5.35, -8.9]], 0.12, mat.green);
  pr('PIPE-锁斗泄压', [[2.5, 2.85, -2.8], [2.5, 3.4, -2.8], [7.3, 3.4, -2.8], [7.3, 3.15, -2.8]], 0.1, mat.green);
  addValve('VALVE-XV1235锁斗泄压阀', 4.6, 3.4, -2.8, [0, 1, 0]);
  pr('PIPE-锁斗A排渣', [[2.5, 0.55, -2.75], [2.5, 0.6, -1.8], [2.5, 0.66, -1.05]], 0.18, mat.black);
  pr('PIPE-锁斗B排渣', [[4.9, 0.55, -2.75], [4.9, 0.6, -1.8], [4.9, 0.66, -1.05]], 0.18, mat.black);
  const slagDitch = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([V(4.9, 0.15, -0.4), V(8, 0.15, 2), V(16, 0.15, 8), V(16, 0.15, 21), V(28, 0.15, 21)]),
    mat.slagLineMat,
  );
  slagDitch.name = 'FLOW-渣沟流向澄清';
  scene.add(slagDitch);
  addFlow('FLOW-渣沟-1', 8.5, 0.35, 3, [0.55, 0, 0.83], flow.g, 0.2);
  addFlow('FLOW-渣沟-2', 16, 0.35, 15, [0, 0, 1], flow.g, 0.2);
  addFlow('FLOW-渣沟-3', 24, 0.35, 21, [1, 0, 0], flow.g, 0.2);
  pr('PIPE-P1307吸入', [[26.35, 0.6, 23.66], [28.0, 0.6, 23.0], [28.45, 0.6, 23.0]], 0.12, mat.green);
  pr('PIPE-P1307至E1202', [[29.0, 1.6, 23.0], [29.0, 2.2, 23.0], [29.0, 2.2, 20.0], [15.5, 2.2, 20.0], [15.5, 1.4, 20.0]], 0.12, mat.green);
  pr('PIPE-E1202至V1206', [[12.45, 1.4, 20], [8.5, 1.4, 20], [8.5, 1.4, -2.8], [8.02, 1.4, -2.8]], 0.12, mat.green);
  addFlow('FLOW-冲洗水', 11, 1.4, 20, [-1, 0, 0], flow.g, 0.22);

  /* 高压灰水 */
  pr('PIPE-P1303吸入总管', [[25.0, 0.6, 23.1], [25.0, 0.6, 22.2], [21.95, 0.6, 22.2], [21.95, 0.6, 21.5]], 0.14, mat.green);
  pr('PIPE-P1303B吸入支管', [[24.35, 0.6, 22.2], [24.35, 0.6, 21.5]], 0.11, mat.green);
  pr('PIPE-P1303A出口汇管', [[22.5, 1.6, 21.5], [22.5, 2.4, 21.5], [22.5, 2.4, 20.5]], 0.12, mat.green);
  pr('PIPE-P1303B出口汇管', [[24.9, 1.6, 21.5], [24.9, 2.4, 21.5], [24.9, 2.4, 20.5], [22.5, 2.4, 20.5]], 0.12, mat.green);
  pr('PIPE-高压灰水去洗涤塔', [[22.5, 2.4, 20.5], [22.5, 2.4, -8], [22.5, 8.6, -8], [22.5, 8.6, -12], [15.25, 8.6, -12]], 0.14, mat.green);
  addValve('VALVE-FV1302洗涤塔补水阀', 22.5, 8.6, -10, [0, 1, 0]);
  pr('PIPE-锁斗充压支路', [[22.5, 2.4, 0], [22.5, 2.4, -1.4], [5.62, 2.4, -1.4], [5.62, 2.4, -2.8]], 0.1, mat.green);
  addValve('VALVE-XV1237锁斗充压阀', 12, 2.4, -1.4, [0, 1, 0]);
  addFlow('FLOW-高压灰水', 22.5, 2.4, 8, [0, 0, -1], flow.g, 0.26);

  /* 工艺主线 */
  pr('PIPE-高压煤浆线', [[-24, 1.5, -10], [-24, 32, -10], [-2, 32, -10], [-2, 30.4, -10], [-0.4, 30.4, -10], [-0.4, 30.0, -10]], 0.16, mat.orange);
  addValve('VALVE-XV1202煤浆切断阀', -1.2, 30.4, -10, [0, 1, 0]);
  pr('PIPE-煤浆循环支管', [[-24, 18, -10], [-24, 18, -13], [-26.8, 18, -13], [-26.8, 8.9, -13], [-27.5, 8.9, -13], [-27.5, 8.45, -13]], 0.1, mat.orange);
  addValve('VALVE-XV1203煤浆循环阀', -24, 18, -11.5, [0, 1, 0]);
  pr('PIPE-高压氮密封线', [[-58, 2.0, -4], [-46, 2.0, -4], [-46, 2.0, -7.8], [-6.2, 2.0, -7.8], [-6.2, 29.4, -7.8], [-6.2, 29.4, -9.5], [-0.42, 29.4, -9.5], [-0.42, 29.3, -9.6]], 0.06, mat.pipe);
  addValve('VALVE-XV1208氮气密封阀', -36, 2.0, -7.8, [0, 1, 0]);
  pr('PIPE-氧气线', [[-47.55, 3.4, -2], [-46.4, 3.4, -2], [-46.4, 0.9, -2], [-46.4, 0.9, -0.6], [-42.0, 0.9, -0.6], [-42.0, 20, -0.6], [8.5, 20, -0.6], [8.5, 30.2, -0.6], [8.5, 30.2, -10], [0.55, 30.2, -10], [0.55, 30.0, -10]], 0.2, mat.oxygen);
  pr('PIPE-氧气放空至消音器', [[-45.4, 0.9, -0.6], [-45.4, 0.9, 0.8], [-44.92, 1.0, 0.8]], 0.09, mat.oxygen);
  addValve('VALVE-XV1205氧气上游切断阀', -46.4, 0.9, -1.5, [0, 1, 0]);
  addValve('VALVE-FV1205氧气调节阀', -46.4, 0.9, -1.0, [0, 1, 0]);
  addValve('VALVE-XV1206氧气下游切断阀', -45.6, 0.9, -0.6, [0, 1, 0]);
  addValve('VALVE-HV1240氧气手动阀', -43.6, 0.9, -0.6, [0, 1, 0]);
  addValve('VALVE-XV1207氧气放空阀', -45.4, 0.9, 0.1, [0, 1, 0]);

  pr('PIPE-粗合成气', [[2.85, 8.5, -10], [7.5, 8.5, -10], [7.5, 5.3, -10], [7.5, 5.3, -7.8], [8.55, 5.3, -7.8]], 0.26, mat.jacket, true);
  pr('PIPE-文丘里至洗涤塔', [[10.63, 2.4, -7.8], [12.95, 2.4, -7.8], [12.95, 2.4, -9.9], [12.83, 3.2, -10.28]], 0.26, mat.jacket, true);
  pr('PIPE-合成气去变换', [[13.5, 12.5, -12], [13.5, 16, -12], [30, 16, -12], [30, 16, -14], [30, 11.3, -14]], 0.36, mat.jacket, true);
  pr('PIPE-一变至换热器', [[30, 1.0, -16], [33.15, 1.0, -16]], 0.26, mat.silver);
  pr('PIPE-换热器至二变', [[35.75, 5.5, -16], [36.9, 5.5, -16]], 0.26, mat.silver);
  pr('PIPE-二变至废锅', [[39, 1.0, -16], [39, 1.0, -8], [28.3, 1.0, -8], [28.3, 1.9, -8]], 0.3, mat.silver);
  pr('PIPE-废锅至分离罐', [[22.5, 2.4, -8], [19.75, 2.4, -8]], 0.3, mat.silver);
  const pShiftGas = pr('PIPE-变换气外送', [[19, 4.9, -8], [19, 14, -8], [54, 14, -8]], 0.32, mat.silver);
  addArrowX(pShiftGas, 54.7, 14, -8, 0.42);

  pr('PIPE-激冷黑水重力流', [[0, 4.25, -10], [-4, 4.0, -10], [-4, 3.3, 14], [-1.75, 3.3, 14]], 0.3, mat.green);
  pr('PIPE-锁斗进料', [[1.0, 4.3, -10], [1.0, 1.2, -10], [1.0, 1.2, -2.8], [2.45, 1.2, -2.8]], 0.2, mat.green);
  pr('PIPE-锁斗连通', [[3.25, 1.2, -2.8], [4.85, 1.2, -2.8]], 0.16, mat.green);
  pr('PIPE-真空闪蒸进料', [[0, 0.95, 14], [0, 0.95, 17], [5.35, 0.95, 17]], 0.22, mat.green);
  pr('PIPE-闪蒸底送去澄清', [[7, 0.85, 17], [7, 0.85, 27], [36, 0.85, 27], [36, 4.2, 27], [36, 4.2, 18], [36, 3.5, 18]], 0.26, mat.green);
  pr('PIPE-高压闪蒸汽入E-02', [[0, 4.2, 14], [0, 6.4, 14], [9.5, 6.4, 14], [9.5, 6.4, 16], [9.5, 3.4, 16]], 0.26, mat.silver);
  pr('PIPE-真空闪蒸汽入E-02', [[7, 3.5, 17], [7, 5.2, 17], [12, 5.2, 17], [12, 5.2, 16], [12, 3.4, 16]], 0.2, mat.silver);
  const pHP = pr('PIPE-高压闪蒸汽外送', [[14.9, 2.9, 16], [16.2, 2.9, 16], [16.2, 12, 16], [16.2, 12, 28], [50, 12, 28]], 0.26, mat.silver);
  addArrowX(pHP, 50.8, 12, 28, 0.4);
  const pVP = pr('PIPE-真空闪蒸汽外送', [[14.9, 1.9, 16], [15.6, 1.9, 16], [15.6, 10.5, 16], [15.6, 10.5, 28], [46, 10.5, 28]], 0.2, mat.silver);
  addArrowX(pVP, 46.8, 10.5, 28, 0.36);
  pr('PIPE-澄清溢流', [[36, 3.6, 24.4], [26.95, 3.6, 25]], 0.26, mat.green);
  pr('PIPE-灰水泵吸入', [[25, 0.45, 26.9], [25, 0.45, 28.2]], 0.24, mat.green);
  pr('PIPE-灰水回用闭环', [[29.5, 0.45, 28.5], [29.5, 1.8, 28.5], [29.5, 1.8, 31], [-16, 1.8, 31], [-16, 1.8, -2], [-16, 4.6, -2], [-16, 4.6, -11.7], [-27.75, 4.6, -11.7], [-27.75, 4.4, -11.7]], 0.24, mat.green);

  /* 激冷水循环 */
  pr('PIPE-激冷水塔抽口至泵', [[15.35, 4.5, -12], [16.6, 4.5, -12], [16.6, 1.5, -12], [16.6, 1.5, -10.9]], 0.16, mat.green);
  pr('PIPE-激冷水泵A吸入支管', [[16.6, 1.5, -10.9], [16.6, 1.5, -9.6], [17.05, 1.5, -9.6]], 0.13, mat.green);
  pr('PIPE-激冷水泵B吸入支管', [[16.6, 1.5, -10.9], [16.6, 1.5, -12.2], [17.05, 1.5, -12.2]], 0.13, mat.green);
  pr('PIPE-激冷水泵A至过滤器A', [[17.6, 1.75, -9.6], [17.6, 2.3, -9.6], [19.0, 2.3, -9.6], [19.0, 1.6, -9.6], [20.0, 1.6, -9.6]], 0.14, mat.green);
  pr('PIPE-激冷水泵B至过滤器B', [[17.6, 1.75, -12.2], [17.6, 2.3, -12.2], [19.0, 2.3, -12.2], [19.0, 1.6, -12.2], [20.0, 1.6, -12.2]], 0.14, mat.green);
  pr('PIPE-激冷水过滤器出口汇管', [[23.0, 1.6, -9.6], [24.2, 1.6, -9.6], [24.2, 1.6, -12.2], [23.0, 1.6, -12.2]], 0.14, mat.green);
  pr('PIPE-激冷水去气化炉', [[24.2, 1.6, -12.2], [24.2, 1.6, -16], [7.5, 1.6, -16], [7.5, 11.5, -16], [3.0, 11.5, -16], [3.0, 11.5, -10], [2.52, 10.5, -10]], 0.16, mat.green);
  pr('PIPE-激冷水去文丘里', [[24.2, 1.6, -9.6], [24.2, 1.6, -6.0], [11.2, 1.6, -6.0], [11.2, 1.0, -6.0], [11.2, 1.0, -7.8], [10.75, 1.0, -7.8]], 0.13, mat.green);
  pr('PIPE-激冷水接文丘里喷淋环', [[10.75, 1.0, -7.8], [10.75, 4.8, -7.8], [9.95, 4.8, -7.8]], 0.1, mat.green);

  const jlsR = grp('STRU-激冷水管架', scene);
  [12, 18].forEach((x, i) => {
    addBox(jlsR, `STRU-激冷水管架-立柱${i + 1}a`, mat.steel, x, 0.7, -16.7, 0.18, 1.4, 0.18);
    addBox(jlsR, `STRU-激冷水管架-立柱${i + 1}b`, mat.steel, x, 0.7, -15.3, 0.18, 1.4, 0.18);
    addBox(jlsR, `STRU-激冷水管架-横梁${i + 1}`, mat.steel, x, 1.1, -16, 0.18, 0.18, 1.55);
  });
  addBox(jlsR, 'STRU-激冷水管架-门型柱a', mat.steel, 7.15, 5.85, -16, 0.18, 11.7, 0.18);
  addBox(jlsR, 'STRU-激冷水管架-门型柱b', mat.steel, 7.85, 5.85, -16, 0.18, 11.7, 0.18);
  addBox(jlsR, 'STRU-激冷水管架-门型底梁', mat.steel, 7.5, 1.3, -16, 0.8, 0.16, 0.16);
  addBox(jlsR, 'STRU-激冷水管架-门型顶梁', mat.steel, 7.5, 11.15, -16, 0.8, 0.16, 0.16);
  [14, 20].forEach((x, i) => {
    addBox(jlsR, `STRU-激冷水管架-文丘里支线柱${i + 1}a`, mat.steel, x, 0.7, -6.7, 0.18, 1.4, 0.18);
    addBox(jlsR, `STRU-激冷水管架-文丘里支线柱${i + 1}b`, mat.steel, x, 0.7, -5.3, 0.18, 1.4, 0.18);
    addBox(jlsR, `STRU-激冷水管架-文丘里支线梁${i + 1}`, mat.steel, x, 1.1, -6.0, 0.18, 0.18, 1.55);
  });

  /* 塔底黑水 & 界区煤浆 */
  pr('PIPE-洗涤塔黑水去闪蒸', [[13.5, 0.6, -12], [13.5, 0.6, -15.2], [6.5, 0.6, -15.2], [6.5, 0.6, 11.9], [0, 0.6, 11.9], [0, 3.7, 11.9], [0, 3.7, 12.45]], 0.24, mat.green);
  addValve('VALVE-FV1305减压阀', 6.5, 0.95, -8, [0, 1, 0]);
  const hsR = grp('STRU-塔底黑水管架', scene);
  [11, 2].forEach((x, i) => {
    addBox(hsR, `STRU-塔底黑水管架-立柱${i + 1}a`, mat.steel, x, 0.3, -15.9, 0.16, 0.6, 0.16);
    addBox(hsR, `STRU-塔底黑水管架-立柱${i + 1}b`, mat.steel, x, 0.3, -14.5, 0.16, 0.6, 0.16);
    addBox(hsR, `STRU-塔底黑水管架-横梁${i + 1}`, mat.steel, x, 0.42, -15.2, 0.16, 0.16, 1.55);
  });
  [0, -2, 6].forEach((z, i) => {
    addBox(hsR, `STRU-塔底黑水管架-纵段支架${i + 1}a`, mat.steel, 6.05, 0.32, z, 0.14, 0.64, 0.14);
    addBox(hsR, `STRU-塔底黑水管架-纵段支架${i + 1}b`, mat.steel, 6.95, 0.32, z, 0.14, 0.64, 0.14);
  });

  pr('PIPE-原煤下料', [[-35.5, 0.75, 22], [-33.5, 0.75, 22], [-33.5, 4.4, 22], [-32.4, 4.4, 22]], 0.3, mat.pipe);
  pr('PIPE-磨机出料', [[-21.7, 3.3, 21.35], [-21.15, 3.42, 20.42]], 0.24, mat.pipe);
  pr('PIPE-出料槽底流', [[-19.5, 0.35, 15], [-19.5, 0.35, 11.5]], 0.2, mat.pipe);
  pr('PIPE-低压煤浆去煤浆槽', [[-19.5, 1.45, 11.5], [-19.5, 8.8, 11.5], [-19.5, 8.8, -6], [-27.5, 8.8, -6], [-27.5, 9.6, -6], [-27.5, 9.6, -14], [-27.5, 8.3, -14]], 0.22, mat.orange);
  pr('PIPE-澄清排渣', [[42.45, 0.5, 18], [42.45, 0.5, 23.6], [40.5, 0.5, 23.6], [40.5, 1.4, 23.9]], 0.3, mat.green);

  /* 烧嘴冷却水回路 + 旁通 */
  pr('PIPE-烧嘴冷却水吸入总管', [[-13.2, 0.6, -7.5], [-13.2, 0.6, -11.8]], 0.12, mat.coolW);
  pr('PIPE-P1201A吸入支管', [[-13.2, 0.6, -11.8], [-12.55, 0.6, -11.8]], 0.1, mat.coolW);
  pr('PIPE-P1201B吸入支管', [[-13.2, 0.6, -10.2], [-12.55, 0.6, -10.2]], 0.1, mat.coolW);
  pr('PIPE-P1201出口汇管', [[-12.0, 1.6, -11.6], [-12.0, 2.5, -11.6], [-12.0, 2.5, -10.2], [-12.0, 1.6, -10.2]], 0.11, mat.coolW);
  pr('PIPE-P1201至E1201', [[-12.0, 2.5, -10.2], [-12.0, 2.5, -9], [-11.4, 2.5, -9], [-11.4, 1.5, -9], [-11.5, 1.5, -9]], 0.12, mat.coolW);
  pr('PIPE-烧嘴冷却水去烧嘴', [[-8.45, 1.5, -9], [-8.45, 2.0, -9], [-8.45, 2.0, -7.8], [-5.6, 2.0, -7.8], [-5.6, 29.3, -7.8], [-5.6, 29.3, -10], [-0.62, 29.3, -10]], 0.12, mat.coolW);
  addValve('VALVE-XV1223盘管进口阀', -5.6, 27.5, -7.8, [0, 1, 0]);
  pr('PIPE-烧嘴盘管进口短接', [[-0.62, 29.3, -10], [-0.62, 29.5, -10]], 0.12, mat.coolW);
  pr('PIPE-烧嘴盘管出口短接', [[0.62, 29.5, -10], [0.62, 29.3, -10], [0.62, 29.3, -8.6], [-5.0, 29.3, -8.6]], 0.12, mat.coolW);
  addValve('VALVE-XV1224盘管出口阀', 0.62, 29.3, -9.3, [0, 1, 0]);
  pr('PIPE-烧嘴冷却水回V1202', [[-5.0, 29.3, -8.6], [-5.0, 2.2, -8.6], [-5.0, 2.2, -11], [-5.9, 2.2, -11]], 0.12, mat.coolW);
  pr('PIPE-V1202重力回V1201', [[-6.5, 0.55, -11], [-6.5, 0.55, -7.5], [-12.32, 0.55, -7.5]], 0.12, mat.coolW);

  const bwRk = grp('STRU-烧嘴冷却水管架', scene);
  [
    [-5.6, -8.2],
    [-5.6, -7.4],
  ].forEach((o, i) => {
    addBox(bwRk, `STRU-烧嘴冷却水管架-立柱${i + 1}`, mat.steel, o[0], 14.9, o[1], 0.24, 29.8, 0.24);
    addBox(bwRk, `STRU-烧嘴冷却水管架-柱脚基础${i + 1}`, mat.conc, o[0], 0.3, o[1], 0.8, 0.6, 0.8);
  });
  [6, 14, 22, 28.6].forEach((y, i) => addBox(bwRk, `STRU-烧嘴冷却水管架-横撑${i + 1}`, mat.steel, -5.6, y, -7.8, 0.2, 0.2, 0.95));

  addValve('VALVE-FV1212冷凝液冲洗调节阀', 1.7, 9.6, -10.9, [0, 1, 0]);
  pr('PIPE-FV1212旁通', [[1.7, 8.9, -10.9], [2.15, 8.9, -10.9], [2.15, 9.6, -10.9], [2.15, 10.3, -10.9], [1.7, 10.3, -10.9]], 0.05, mat.green);
  pr('PIPE-FV1305旁通', [[6.5, 0.6, -8.6], [7.05, 0.6, -8.6], [7.05, 0.6, -7.4], [6.5, 0.6, -7.4]], 0.08, mat.green);
  addValve('VALVE-FV1305B旁通阀', 7.05, 0.9, -8, [0, 1, 0]);
  const fvBp = grp('STRU-FV1305旁通支架', scene);
  addBox(fvBp, 'STRU-FV1305旁通支架-立柱1', mat.steel, 7.05, 0.3, -8.6, 0.1, 0.6, 0.1);
  addBox(fvBp, 'STRU-FV1305旁通支架-立柱2', mat.steel, 7.05, 0.3, -7.4, 0.1, 0.6, 0.1);

  /* 其余阀门 */
  addValve('VALVE-高压煤浆调节阀', -24, 12, -10, [0, 1, 0]);
  addValve('VALVE-氧气切断阀', 8.5, 24, -0.6, [0, 1, 0]);
  addValve('VALVE-黑水重力流切断阀', -4, 3.7, -4, [0, 1, 0]);
  addValve('VALVE-XV1232锁斗进料阀', 1.0, 2.5, -10, [0, 1, 0]);
  addValve('VALVE-合成气去变换阀', 22, 16, -12, [0, 1, 0]);
  addValve('VALVE-变换气外送阀', 40, 14, -8, [1, 0, 0]);
  addValve('VALVE-真空闪蒸汽阀', 7, 7, 17, [0, 1, 0]);
  addValve('VALVE-灰水回用调节阀', -16, 1.8, 12, [0, 1, 0]);
  addValve('VALVE-澄清排渣阀', 42.45, 0.5, 21, [0, 0, 1]);
  addValve('VALVE-煤浆槽底流阀', -26.6, 0.5, -14, [1, 0, 0]);
  addValve('VALVE-出料槽底流阀', -19.5, 0.8, 13.5, [0, 1, 0]);

  /* 空分来氧 + 变换汽包 + 放空 + 真空泵 + 脱氧 */
  pr('PIPE-空分界区来氧', [[-58, 6, -2], [-48.5, 6, -2], [-48.5, 5.0, -2]], 0.2, mat.oxygen);
  pr('PIPE-汽包蒸汽外送', [[34.5, 14.1, -16], [34.5, 12.9, -16], [34.5, 12.9, 28], [54, 12.9, 28]], 0.2, mat.silver);
  addValve('VALVE-汽包蒸汽外送阀', 34.5, 12.9, 6, [0, 0, 1]);
  pr('PIPE-废锅上升管', [[24.5, 3.1, -8], [24.5, 15.3, -8], [24.5, 15.3, -16], [32.5, 15.3, -16], [32.5, 14.0, -16]], 0.16, mat.silver);
  pr('PIPE-汽包下降管', [[36, 12.4, -16], [36, 3.4, -16], [36, 3.4, -8], [27, 3.4, -8], [27, 3.0, -8]], 0.16, mat.silver);
  pr('PIPE-真空泵吸入', [[7, 1.6, 18.5], [7, 1.6, 20.3], [8.8, 1.6, 20.3]], 0.16, mat.green);
  pr('PIPE-真空泵返气', [[11.2, 1.5, 20.3], [11.2, 2.6, 20.3], [11.2, 2.6, 17], [8.4, 2.6, 17]], 0.14, mat.green);
  pr('PIPE-灰水至脱氧塔', [[25.2, 1.6, 29.5], [25.2, 1.6, 30.8], [29.5, 1.6, 30.8], [29.5, 8.3, 30.8], [29.5, 8.3, 28.5], [29.5, 7.5, 28.5]], 0.2, mat.green);
  pr('PIPE-放空总管', [[0, 8, -6], [52.5, 8, -6], [52.5, 4.2, -6]], 0.24, mat.pipe);
  pr('PIPE-放空支管-洗涤塔', [[12.3, 10, -12], [12.3, 8, -12], [12.3, 8, -6]], 0.14, mat.pipe);
  pr('PIPE-放空支管-一变炉', [[30, 10.6, -16], [30, 8, -16], [30, 8, -6]], 0.14, mat.pipe);
  pr('PIPE-放空支管-二变炉', [[39, 10.1, -16], [39, 8, -16], [39, 8, -6]], 0.14, mat.pipe);
  pr('PIPE-放空支管-高压闪蒸罐', [[0, 3.9, 14], [0, 8, 14], [0, 8, -6]], 0.14, mat.pipe);

  /* 管架与围栏 */
  rackEW('STRU-煤浆管架A', -16, -11.2, -8.8, 32.4, [31.55]);
  rackEW('STRU-煤浆管架B', -8, -11.2, -8.8, 32.4, [31.55]);
  const oxyT = grp('STRU-氧气塔架', scene);
  addBox(oxyT, 'STRU-氧气塔架-立柱1', mat.steel, 8.5, 16.6, -9.2, 0.3, 33.2, 0.3);
  addBox(oxyT, 'STRU-氧气塔架-立柱2', mat.steel, 8.5, 16.6, -10.8, 0.3, 33.2, 0.3);
  [6, 14, 22, 29.2].forEach((y, i) => addBox(oxyT, `STRU-氧气塔架-横撑${i + 1}`, mat.steel, 8.5, y, -10, 0.22, 0.22, 2.0));
  addFound(oxyT, 'STRU-氧气塔架-基础', 8.5, -10, 3, 4, 0.4, mat.conc);

  createSimpleRackGroup(scene, 'STRU-合成气管架A', mat.steel, 20, -12, 15.3, 1.2, 16.2, 0.3, 0.26);
  createSimpleRackGroup(scene, 'STRU-合成气管架B', mat.steel, 26, -12, 15.3, 1.2, 16.2, 0.3, 0.26);
  createSimpleRackGroup(scene, 'STRU-变换气管架', mat.steel, 46, -16, 13.8, 1.0, 14.2, 0.26, 0.24);
  rackEW('STRU-南侧管廊架A', 4, 24.5, 32.5, 13.6, [1.6, 9.95, 11.45]);
  rackEW('STRU-南侧管廊架B', 20, 24.5, 32.5, 13.6, [1.6, 9.95, 11.45]);
  rackEW('STRU-南侧管廊架C', 32, 24.5, 32.5, 13.6, [1.6, 9.95, 11.45]);
  rackEW('STRU-南侧管廊架D', 44, 24.5, 32.5, 13.6, [1.6, 9.95, 11.45]);

  const bwR = grp('STRU-黑水重力流管架', scene);
  addBox(bwR, 'STRU-黑水重力流管架-立柱1', mat.steel, -4, 1.9, -6, 0.2, 3.8, 0.2);
  addBox(bwR, 'STRU-黑水重力流管架-立柱2', mat.steel, -4, 1.8, 4, 0.2, 3.6, 0.2);
  addBox(bwR, 'STRU-黑水重力流管架-立柱3', mat.steel, -4, 1.75, 10, 0.2, 3.5, 0.2);

  const slurrySup = grp('STRU-低压煤浆管支架', scene);
  [6, 0, -5].forEach((z, i) => {
    addBox(slurrySup, `STRU-低压煤浆管支架-立柱${i + 1}`, mat.steel, -19.5, 4.22, z, 0.22, 8.44, 0.22);
    addBox(slurrySup, `STRU-低压煤浆管支架-横梁${i + 1}`, mat.steel, -19.5, 8.3, z, 1.4, 0.18, 0.18);
  });
  addBox(slurrySup, 'STRU-低压煤浆管支架-立柱4', mat.steel, -27.5, 4.6, -10, 0.22, 9.2, 0.22);
  addBox(slurrySup, 'STRU-低压煤浆管支架-横梁4', mat.steel, -27.5, 9.1, -10, 0.18, 0.18, 1.4);
  addBox(slurrySup, 'STRU-低压煤浆管支架-立柱5', mat.steel, -22.5, 4.17, -6, 0.22, 8.34, 0.22);
  addBox(slurrySup, 'STRU-低压煤浆管支架-横梁5', mat.steel, -22.5, 8.3, -6, 1.4, 0.18, 0.18);
  addBox(slurrySup, 'STRU-低压煤浆管支架-立柱6', mat.steel, -25.5, 4.17, -6, 0.22, 8.34, 0.22);
  addBox(slurrySup, 'STRU-低压煤浆管支架-横梁6', mat.steel, -25.5, 8.3, -6, 1.4, 0.18, 0.18);

  const gwR = grp('STRU-灰水回用管架', scene);
  addBox(gwR, 'STRU-灰水回用管架-立柱1', mat.steel, -16, 0.85, 20, 0.18, 1.7, 0.18);
  addBox(gwR, 'STRU-灰水回用管架-立柱2', mat.steel, -16, 0.85, 6, 0.18, 1.7, 0.18);
  addBox(gwR, 'STRU-灰水回用管架-立柱3', mat.steel, -16, 2.4, -6, 0.18, 4.8, 0.18);

  const o2rk = grp('STRU-空分来氧管架', scene);
  [
    [-56, 1],
    [-51.5, 2],
  ].forEach((o, i) => {
    addBox(o2rk, `STRU-空分来氧管架-立柱${i + 1}E`, mat.steel, o[0], 2.9, -2.5, 0.24, 5.8, 0.24);
    addBox(o2rk, `STRU-空分来氧管架-立柱${i + 1}W`, mat.steel, o[0], 2.9, -1.5, 0.24, 5.8, 0.24);
    addBox(o2rk, `STRU-空分来氧管架-横梁${i + 1}`, mat.steel, o[0], 5.72, -2, 0.2, 0.18, 1.15);
    addInclBox(o2rk, `STRU-空分来氧管架-斜撑${i + 1}A`, mat.steel, V(o[0], 0.1, -1.5), V(o[0], 3.6, -2.5), 0.14, 0.14);
    addInclBox(o2rk, `STRU-空分来氧管架-斜撑${i + 1}B`, mat.steel, V(o[0], 0.1, -2.5), V(o[0], 3.6, -1.5), 0.14, 0.14);
  });

  const o2fen = grp('STRU-界区围栏-西侧', scene);
  let fenN = 0;
  for (let z = -9; z <= 6; z += 3) {
    fenN++;
    addCyl(o2fen, `STRU-界区围栏-西立柱${fenN}`, mat.steel, -58, 0.9, z, 0.07, 0.07, 1.8, 8);
  }
  for (let x = -58; x <= -48; x += 2.5) {
    fenN++;
    addCyl(o2fen, `STRU-界区围栏-南立柱${fenN}`, mat.steel, x, 0.9, 7, 0.07, 0.07, 1.8, 8);
  }
  addBox(o2fen, 'STRU-界区围栏-西栏网1', mat.steel, -58, 1.6, -1.5, 0.04, 0.08, 15);
  addBox(o2fen, 'STRU-界区围栏-西栏网2', mat.steel, -58, 0.5, -1.5, 0.04, 0.08, 15);
  addBox(o2fen, 'STRU-界区围栏-西上横梁', mat.steel, -58, 1.78, -1.5, 0.06, 0.08, 15);
  addBox(o2fen, 'STRU-界区围栏-南下横梁', mat.steel, -53, 0.5, 7, 10, 0.08, 0.04);
  addBox(o2fen, 'STRU-界区围栏-南上横梁', mat.steel, -53, 1.78, 7, 10, 0.08, 0.06);

  const stRk = grp('STRU-蒸汽外送管架', scene);
  [0, 16].forEach((z, i) => {
    addBox(stRk, `STRU-蒸汽外送管架-立柱${i + 1}`, mat.steel, 34.5, 6.45, z, 0.26, 12.9, 0.26);
    addBox(stRk, `STRU-蒸汽外送管架-横梁${i + 1}`, mat.steel, 34.5, 12.4, z, 1.2, 0.18, 0.2);
  });
  const sgRk = grp('STRU-变换气外送管架', scene);
  [28, 42].forEach((x, i) => {
    addBox(sgRk, `STRU-变换气外送管架-立柱${i + 1}`, mat.steel, x, 6.7, -8, 0.26, 13.4, 0.26);
    addBox(sgRk, `STRU-变换气外送管架-横梁${i + 1}`, mat.steel, x, 13.3, -8, 0.2, 0.18, 1.2);
  });

  createSimpleRackGroup(scene, 'STRU-氧气线管架A', mat.steel, -30, -0.6, 19.4, 1.1, 20, 0.26, 0.22);
  createSimpleRackGroup(scene, 'STRU-氧气线管架B', mat.steel, -8, -0.6, 19.4, 1.1, 20, 0.26, 0.22);
  createSimpleRackGroup(scene, 'STRU-氧气线管架C', mat.steel, 2, -0.6, 29.75, 1.1, 30.1, 0.26, 0.22);
  createSimpleRackGroup(scene, 'STRU-氧气线管架D', mat.steel, -44.5, -0.6, 0.6, 1.1, 1.0, 0.26, 0.22);

  const bwAdd = grp('STRU-黑水管架补强', scene);
  addBox(bwAdd, 'STRU-黑水管架补强-立柱1', mat.steel, -4, 1.65, 0, 0.2, 3.3, 0.2);
  addBox(bwAdd, 'STRU-黑水管架补强-横梁1', mat.steel, -4, 3.14, 0, 1.3, 0.18, 0.18);
  addBox(bwAdd, 'STRU-黑水管架补强-立柱2', mat.steel, -2, 2.0, -10, 0.2, 4.0, 0.2);
  addBox(bwAdd, 'STRU-黑水管架补强-横梁2', mat.steel, -2, 3.86, -10, 1.3, 0.18, 0.18);
  addBox(bwAdd, 'STRU-黑水管架补强-立柱3', mat.steel, -2.8, 1.65, 14, 0.2, 3.3, 0.2);
  addBox(bwAdd, 'STRU-黑水管架补强-横梁3', mat.steel, -2.8, 2.8, 14, 1.3, 0.18, 0.18);

  createSimpleRackGroup(scene, 'STRU-放空总管架A', mat.steel, 22, -6, 7.4, 1.0, 8, 0.26, 0.2);
  createSimpleRackGroup(scene, 'STRU-放空总管架B', mat.steel, 36, -6, 7.4, 1.0, 8, 0.26, 0.2);

  /* 流向箭头 */
  addFlow('FLOW-高压煤浆-1', -12, 32, -10, [1, 0, 0], flow.o, 0.3);
  addFlow('FLOW-高压煤浆-2', -24, 16, -10, [0, 1, 0], flow.o, 0.26);
  addFlow('FLOW-磨机出料', -20.6, 3.3, 18.6, [0, -0.15, -1], flow.o, 0.24);
  addFlow('FLOW-低压煤浆-2', -23, 8.8, -6, [-1, 0, 0], flow.o, 0.26);
  addFlow('FLOW-氧气-1', 8.5, 26, -2, [0, 1, 0], flow.o2, 0.28);
  addFlow('FLOW-氧气-2', -20, 20, -2, [1, 0, 0], flow.o2, 0.26);
  addFlow('FLOW-激冷黑水', -4, 3.7, 6, [0, 0, 1], flow.g, 0.28);
  addFlow('FLOW-黑水去澄清', 20, 0.85, 27, [1, 0, 0], flow.g, 0.3);
  addFlow('FLOW-灰水回用-1', 5, 1.8, 31, [-1, 0, 0], flow.g, 0.3);
  addFlow('FLOW-灰水回用-2', -16, 1.8, 14, [0, 0, -1], flow.g, 0.26);
  addFlow('FLOW-灰水回用-3', -22, 4.6, -11.7, [-1, 0, 0], flow.g, 0.26);
  addFlow('FLOW-合成气', 21, 16, -12, [1, 0, 0], flow.b, 0.34);
  addFlow('FLOW-变换气外送', 46, 14, -8, [1, 0, 0], flow.b, 0.3);
  addFlow('FLOW-高压闪蒸汽', 26, 12, 28, [1, 0, 0], flow.b, 0.3);
  addFlow('FLOW-真空闪蒸汽', 26, 10.5, 28, [1, 0, 0], flow.b, 0.26);
  addFlow('FLOW-激冷水-1', 14, 1.6, -16, [-1, 0, 0], flow.g, 0.26);
  addFlow('FLOW-激冷水-2', 7.5, 6, -16, [0, 1, 0], flow.g, 0.24);
  addFlow('FLOW-激冷水-3', 17, 1.6, -6, [-1, 0, 0], flow.g, 0.24);
  addFlow('FLOW-激冷水-4', 19, 1.6, -9.6, [-1, 0, 0], flow.g, 0.22);
  addFlow('FLOW-塔底黑水', 6.5, 0.85, 3, [0, 0, 1], flow.g, 0.26);
  addFlow('FLOW-锁斗泄压', 4.6, 3.4, -2.8, [1, 0, 0], flow.g, 0.2);
  addFlow('FLOW-氧气-上塔', 8.5, 25, -0.6, [0, 1, 0], flow.o2, 0.28);
  addFlow('FLOW-烧嘴冷却水-1', -10.5, 1.5, -3.2, [-1, 0, 0], flow.c, 0.24);
  addFlow('FLOW-烧嘴冷却水-2', -5.6, 20, -7.8, [0, 1, 0], flow.c, 0.24);
  addFlow('FLOW-烧嘴冷却水-3', -6.5, 0.55, -9.5, [-1, 0, 0], flow.c, 0.22);
  addFlow('FLOW-空分来氧', -54, 6, -2, [1, 0, 0], flow.o2, 0.24);
  addFlow('FLOW-汽包蒸汽', 34.5, 12.9, 12, [0, 0, 1], flow.b, 0.26);
  addFlow('FLOW-蒸汽外送', 44, 12.9, 28, [1, 0, 0], flow.b, 0.3);
  addFlow('FLOW-变换气-废锅', 33, 1.0, -8, [-1, 0, 0], flow.b, 0.26);
  addFlow('FLOW-灰水至脱氧塔', 27.4, 1.6, 30.8, [1, 0, 0], flow.g, 0.24);
  addFlow('FLOW-澄清排渣', 42.45, 0.5, 20.5, [0, 0, 1], flow.g, 0.26);
  addFlow('FLOW-放空总管', 36, 8, -6, [1, 0, 0], flow.w, 0.26);
  addFlow('FLOW-氧气-界区', -36, 20, -0.6, [1, 0, 0], flow.o2, 0.3);
}
