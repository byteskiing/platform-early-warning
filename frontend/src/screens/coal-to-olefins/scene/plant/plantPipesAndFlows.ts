import * as THREE from 'three';
import { V, addBox, addCylX, addEdges, grp, mk, pipeRun } from '../core/geometryHelpers';
import { PlantFlowMaterials, PlantMaterials } from '../core/materials';

export function buildPlantPipesAndFlows(
  scene: THREE.Scene,
  P3: THREE.Group,
  mat: PlantMaterials,
  flow: PlantFlowMaterials,
): { pipeGrp: THREE.Group; flowsGrp: THREE.Group } {
  const PIPEz = grp('PIPE-管廊', scene);

  const buildRack = (tag: string, zC: number, x0: number, x1: number) => {
    const g = grp(tag, PIPEz);
    const xs: number[] = [];
    for (let x = x0; x <= x1; x += 33) xs.push(x);
    const pim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 13, 0.4), mat.steel, xs.length * 2);
    pim.name = `${tag}-立柱(实例化)`;
    const pm = new THREE.Matrix4();
    let pi = 0;
    xs.forEach((x) => {
      pm.makeTranslation(x, 6.5, zC - 2.5);
      pim.setMatrixAt(pi++, pm);
      pm.makeTranslation(x, 6.5, zC + 2.5);
      pim.setMatrixAt(pi++, pm);
    });
    pim.castShadow = true;
    pim.instanceMatrix.needsUpdate = true;
    g.add(pim);
    addBox(g, `${tag}-下层横梁`, mat.steel, (x0 + x1) / 2, 9.8, zC, x1 - x0, 0.5, 0.5);
    addBox(g, `${tag}-中层横梁`, mat.steel, (x0 + x1) / 2, 11.4, zC, x1 - x0, 0.4, 0.4);
    addBox(g, `${tag}-上层横梁`, mat.steel, (x0 + x1) / 2, 12.8, zC, x1 - x0, 0.5, 0.5);
    addCylX(g, `${tag}-上层合成气蒸汽管`, mat.vesselLt, (x0 + x1) / 2, 13.2, zC - 0.6, 0.42, x1 - x0 - 6, 14);
    addCylX(g, `${tag}-下层水管`, mat.accentB, (x0 + x1) / 2, 10.4, zC + 0.6, 0.38, x1 - x0 - 6, 14);
  };

  buildRack('PIPE-R1横向管廊', -103, -200, 200);
  buildRack('PIPE-R2横向管廊', -46, -200, 200);
  buildRack('PIPE-R3横向管廊', 58, -200, 200);

  const pr = (name: string, pts: [number, number, number][], r: number, m: THREE.Material) =>
    pipeRun(PIPEz, name, pts, r, m, mat.black);

  pr('PIPE-气化至变换T1-1#分支', [[-80.8, 12, 28], [-76.3, 12, 28], [-76.3, 12, -3], [-65.3, 12, -3]], 0.3, mat.vesselLt);
  pr('PIPE-气化至变换T1-2#分支', [[-80.8, 12, 10], [-77.5, 12, 10], [-77.5, 12, -5], [-65.3, 12, -5]], 0.3, mat.vesselLt);
  pr('PIPE-气化至变换T2-3#分支', [[-80.8, 12, -8], [-76.3, 12, -8], [-76.3, 12, -21], [-65.3, 12, -21]], 0.3, mat.vesselLt);
  pr('PIPE-气化至变换T2-4#分支', [[-80.8, 12, -26], [-77.5, 12, -26], [-77.5, 12, -23], [-65.3, 12, -23]], 0.3, mat.vesselLt);

  const gGas = P3.getObjectByName('P3-气化装置') || P3;
  const fg = grp('P3-分支管架', gGas);
  const zs = [-28, -22, -16, -4, 8, 20];
  const m4 = new THREE.Matrix4();
  const bpim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.45, 12.8, 0.45), mat.steel, zs.length * 2);
  bpim.name = 'P3-分支管架-立柱(实例化)';
  let bi = 0;
  zs.forEach((z) => {
    m4.makeTranslation(-78.6, 6.4, z);
    bpim.setMatrixAt(bi++, m4);
    m4.makeTranslation(-73.4, 6.4, z);
    bpim.setMatrixAt(bi++, m4);
  });
  bpim.castShadow = true;
  bpim.instanceMatrix.needsUpdate = true;
  fg.add(bpim);
  const bbim = new THREE.InstancedMesh(new THREE.BoxGeometry(5.6, 0.3, 0.4), mat.steel, zs.length);
  bbim.name = 'P3-分支管架-横梁(实例化)';
  zs.forEach((z, k) => {
    m4.makeTranslation(-76, 11.55, z);
    bbim.setMatrixAt(k, m4);
  });
  bbim.castShadow = true;
  bbim.instanceMatrix.needsUpdate = true;
  fg.add(bbim);
  addEdges(fg, 'P3-分支管架-电蓝描边', 6.2, 13.6, 60, -76, 6.8, 0, mat.blueEdge);

  pr('PIPE-变换T1至净化T2', [[-37.6, 12, -4], [-24, 12, -4], [-24, 12, 8], [-24, 18.6, 8], [-14.5, 18.6, 8]], 0.35, mat.vesselLt);
  pr('PIPE-变换T2至净化T1', [[-37.6, 14, -22], [-30, 14, -22], [-30, 14, -28], [-30, 18.6, -28], [-22.5, 18.6, -28]], 0.35, mat.vesselLt);
  pr('PIPE-净化至合成-1', [[-17.5, 58.4, -28], [-17.5, 59.6, -28], [-13, 59.6, -28], [-13, 5, -28], [-13, 5, -26], [-6, 5, -26], [-6, 8.6, -26], [6, 8.6, -26], [6, 5, -26], [44, 5, -26], [44, 5, -20], [44, 9.8, -20], [44.4, 9.8, -20]], 0.35, mat.vesselLt);
  pr('PIPE-净化至合成-2', [[-9.5, 58.4, 8], [-9.5, 59.6, 8], [-5, 59.6, 8], [-5, 8.6, 8], [6, 8.6, 8], [6, 5, 8], [44, 5, 8], [44, 5, 2], [44, 9.8, 2], [44.4, 9.8, 2]], 0.35, mat.vesselLt);

  const ga = grp('PIPE-净化至合成-附属', PIPEz);
  [
    [-13.7, -28],
    [-5.7, 8],
  ].forEach((o) => [50, 38, 26, 14].forEach((y) => addBox(ga, '贴塔导向管卡', mat.steel, o[0], y, o[1], 1.2, 0.4, 0.3)));
  [
    [-8, -26],
    [16, -26],
    [28, -26],
    [40, -26],
    [10, 8],
    [22, 8],
    [34, 8],
    [42, 8],
  ].forEach((o) => addBox(ga, '低位管墩', mat.conc, o[0], 2.325, o[1], 1.2, 4.65, 1.2));
  const gantry = (x: number, z: number) => {
    [
      [x, z - 1.6],
      [x, z + 1.6],
    ].forEach((o, i) => addBox(ga, `跨路门架立柱${i + 1}`, mat.steel, o[0], 4.0, o[1], 0.4, 8.0, 0.4));
    addBox(ga, '跨路门架横梁', mat.steel, x, 8.0, z, 0.4, 0.4, 3.6);
    addEdges(ga, '跨路门架描边', 0.6, 8.6, 4.2, x, 4.3, z, mat.blueEdge);
  };
  gantry(-5, -26);
  gantry(5, -26);
  gantry(5, 8);

  pr('PIPE-粗甲醇缓冲罐至精馏预塔', [[90, 9, 16.2], [90, 9, 27], [97, 9, 27], [97, 9, -18.7]], 0.26, mat.methanol);
  pr('PIPE-精馏至PSA', [[100, 9, 19], [121, 9, 19], [121, 9, -30], [120, 9, -30]], 0.3, mat.vesselLt);
  pr('PIPE-PSA经V2至MTO(甲醇)', [[123, 9.4, 38], [132, 9.4, 38], [132, 9.4, -44], [104, 9.4, -44], [104, 9.4, -54], [100, 9.4, -54]], 0.3, mat.methanol);
  pr('PIPE-甲醇至MTO反应器', [[100, 9.4, -54], [88.8, 9.4, -54]], 0.3, mat.methanol);
  pr('PIPE-小罐区接MTO(甲醇)', [[140, 7, -54], [99, 7, -54], [99, 10, -54]], 0.26, mat.methanol);
  pr('PIPE-MTO分离至R1(烯烃)', [[10, 20, -80], [10, 11, -80], [10, 11, -90], [10, 11, -96]], 0.3, mat.olefin);
  pr('PIPE-MTO分离至R1廊连接', [[10, 11, -96], [10, 11, -102], [10, 11.6, -102]], 0.3, mat.olefin);
  pr('PIPE-粗烯烃-反应器至急冷塔', [[99.2, 12.4, -54], [99.2, 12.4, -58], [77.7, 12.4, -58]], 0.3, mat.olefin);
  pr('PIPE-粗烯烃-水洗塔至压缩', [[70.8, 12.4, -72], [70.8, 12.4, -66], [65, 12.4, -66]], 0.3, mat.olefin);
  pr('PIPE-粗烯烃-压缩至冷箱', [[51, 12.4, -66], [51, 12.4, -78], [50, 12.4, -78]], 0.3, mat.olefin);
  pr('PIPE-粗烯烃-冷箱至精馏塔', [[38, 12.4, -78], [38, 12.4, -76], [32.5, 12.4, -76]], 0.3, mat.olefin);

  addCylX(PIPEz, 'PIPE-R1烯烃干线', mat.olefin, -15, 11.6, -102, 0.3, 230, 14);
  addCylX(PIPEz, 'PIPE-R2烯烃干线', mat.olefin, -10.5, 11.6, -45, 0.3, 291, 14);
  pr('PIPE-乙烯球罐至R1(烯烃)', [[-112, 8, -100], [-112, 8, -102], [-112, 11.6, -102]], 0.26, mat.olefin);
  pr('PIPE-丙烯球罐至R1(烯烃)', [[-54, 8, -100], [-54, 8, -102], [-54, 11.6, -102]], 0.26, mat.olefin);
  pr('PIPE-R2至PE支管(烯烃)', [[-42, 11.6, -45], [-42, 11.6, -56]], 0.26, mat.olefin);
  pr('PIPE-R2至PP支管(烯烃)', [[-116, 11.6, -45], [-116, 11.6, -56]], 0.26, mat.olefin);

  pr('PIPE-氧气ASU至气化(氧气)', [[-30, 12, 92], [-30, 12, 58], [-96, 12, 58], [-96, 12, -8]], 0.34, mat.oxygen);
  pr('PIPE-锅炉蒸汽至R3', [[-64, 13, 92], [-56, 13, 92], [-56, 13, 58]], 0.32, mat.vesselLt);
  pr('PIPE-PSA解吸气至锅炉(燃料气)', [[123, 10.5, 38], [132, 10.5, 38], [132, 10.5, 58], [-44, 10.5, 58], [-44, 10.5, 96], [-50.8, 10.5, 96]], 0.22, mat.pipe);
  pr('PIPE-燃料气至锅炉燃烧器', [[-53.2, 10.5, 96], [-64, 10.5, 96]], 0.22, mat.pipe);

  pr('PIPE-灰水澄清槽至污水站(灰水)', [[-39.2, 2, 34], [-24, 2, 34], [-24, 2, 64], [171.5, 2, 64], [171.5, 2, -96], [171.5, 2, -108]], 0.26, mat.pipe);
  pr('PIPE-澄清槽滤液返回激冷(灰水)', [[-46, 2, 40.5], [-46, 2, 58], [-104, 2, 58], [-104, 2, 10], [-104, 9.2, 10], [-103, 9.2, 10]], 0.2, mat.pipe);
  pr('PIPE-闪蒸塔-04至酸性气分液罐(酸性气)', [[15, 4, -25.8], [15, 4, -22.8]], 0.18, mat.acid);
  pr('PIPE-净化T2-闪蒸塔至酸性气分液罐', [[23, 4, 10.2], [23, 4, 17.2]], 0.18, mat.acid);
  pr('PIPE-净化T2-酸性气入总管', [[20, 3.9, 18], [20, 4.1, 18], [18, 4.1, 18], [18, 4.1, -22], [18, 3, -22]], 0.18, mat.acid);
  pr('PIPE-净化至硫回收(酸性气)', [[15, 3, -22], [18, 3, -22], [18, 3, -30], [18, 8, -30], [18, 8, -42], [24, 8, -42], [24, 8, -46], [24, 11.4, -46], [182, 11.4, -46], [182, 11.4, -58], [182, 11.4, -66], [182, 8, -66]], 0.24, mat.acid);
  pr('PIPE-酸性气分液罐凝液至污水站', [[12, 2.3, -18.4], [12, 2.3, -8], [16, 2.3, -8], [16, 2.3, 60], [16, 2.8, 60], [16, 2.8, 66], [171.5, 2.8, 66]], 0.15, mat.pipe);
  pr('PIPE-硫回收至火炬(酸性气)', [[182, 8, -56], [182, 8, 13], [184.6, 8, 13]], 0.24, mat.acid);

  pr('PIPE-精馏至罐区(甲醇)', [[100, 8.4, 19], [100, 8.4, 20.8], [128, 8.4, 20.8], [128, 8.4, 64], [144, 8.4, 64], [144, 8.4, -92], [144, 8.4, -94.5], [144, 9.4, -94.5]], 0.3, mat.methanol);
  addCylX(PIPEz, 'PIPE-R1甲醇发货干线', mat.methanol, -16, 9.4, -94.5, 0.3, 352, 14);
  pr('PIPE-大罐区接发货干线(甲醇)', [[63, 9, -112], [63, 9, -97], [63, 9.4, -97], [63, 9.4, -94.5]], 0.26, mat.methanol);

  const sxs: number[] = [];
  for (let x = -190; x <= 154; x += 32) sxs.push(x);
  const spim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 9.4, 0.35), mat.steel, sxs.length * 2);
  spim.name = 'PIPE-发货干线支架-立柱(实例化)';
  let si = 0;
  sxs.forEach((x) => {
    m4.makeTranslation(x, 4.7, -96.5);
    spim.setMatrixAt(si++, m4);
    m4.makeTranslation(x, 4.7, -92.5);
    spim.setMatrixAt(si++, m4);
  });
  spim.castShadow = true;
  spim.instanceMatrix.needsUpdate = true;
  PIPEz.add(spim);
  const sbim = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 0.3, 4.4), mat.steel, sxs.length);
  sbim.name = 'PIPE-发货干线支架-横梁(实例化)';
  sxs.forEach((x, k) => {
    m4.makeTranslation(x, 9.0, -94.5);
    sbim.setMatrixAt(k, m4);
  });
  sbim.castShadow = true;
  sbim.instanceMatrix.needsUpdate = true;
  PIPEz.add(sbim);

  pr('PIPE-装卸臂接发货干线(甲醇)', [[-192, 9.4, -118], [-192, 9.4, -94.5]], 0.26, mat.methanol);
  pr('PIPE-煤浆储槽-01至煤浆泵-01', [[-90.8, 1.2, 39.4], [-90.8, 1.2, 38]], 0.3, mat.slurry);
  pr('PIPE-煤浆储槽-02至煤浆泵-02', [[-75.8, 1.2, 39.4], [-75.8, 1.2, 38]], 0.3, mat.slurry);
  pr('PIPE-煤浆泵-01至气化炉汇流管', [[-90.2, 0.95, 38], [-90.2, 0.95, 34], [-90.2, 2.2, 34], [-102, 2.2, 34], [-102, 8, 34], [-104.4, 8, 34], [-104.4, 8, 28]], 0.3, mat.slurry);
  pr('PIPE-煤浆泵-02至汇流管', [[-75.2, 0.95, 38], [-75.2, 0.95, 36], [-75.2, 2.2, 36], [-90.2, 2.2, 36], [-90.2, 2.2, 34]], 0.3, mat.slurry);
  pr('PIPE-煤浆汇流管至气化炉-2#(煤浆)', [[-104.4, 8, 28], [-104.4, 8, 10]], 0.3, mat.slurry);
  pr('PIPE-煤浆汇流管至气化炉-1#接管', [[-103.2, 8, 28], [-104.4, 8, 28]], 0.3, mat.slurry);
  pr('PIPE-煤浆汇流管至气化炉-2#接管', [[-103.2, 8, 10], [-104.4, 8, 10]], 0.3, mat.slurry);

  [-21, -1].forEach((pz, i) => pr(`PIPE-塔间-精馏-${i + 1}`, [[102, 6, pz], [102, 14, pz], [102, 14, pz + 18], [102, 6, pz + 18]], 0.14, mat.vesselLt));
  [-26, -8, 10, 28].forEach((z, i) => pr(`PIPE-气化上升管-${i + 1}`, [[-78, 2, z], [-78, 28, z]], 0.15, mat.vesselLt));
  [-4, -22].forEach((tz, i) => pr(`PIPE-塔间-变换T${i + 1}`, [[-67, 6, tz - 5], [-67, 16, tz - 5], [-67, 16, tz + 5], [-67, 6, tz + 5]], 0.15, mat.vesselLt));

  /* --- FLOW 流向箭头 --- */
  const flowsGrp = grp('FLOW-流向箭头', scene);
  const up = V(0, 1, 0);
  const addFlow = (name: string, x: number, y: number, z: number, dir: [number, number, number], fmat: THREE.Material, r = 0.55) => {
    const rr = r * (r >= 0.42 ? 1.2 : 0.85);
    const m = mk(new THREE.ConeGeometry(rr, 1.7, 12), fmat, name);
    m.quaternion.setFromUnitVectors(up, V(dir[0], dir[1], dir[2]).normalize());
    m.position.set(x, y, z);
    flowsGrp.add(m);
  };

  [-140, -125, -110, -95, -80, -65, -50, -35, -20, -5, 10, 25].forEach((z) =>
    addFlow(`FLOW-铁路煤流-${z}`, -205, 1.2, z, [0, 0, 1], flow.coal, 0.45),
  );
  addFlow('FLOW-卸煤-1', -205, 2.4, -2, [0, 0, 1], flow.coal, 0.4);
  addFlow('FLOW-卸煤-2', -205, 2.4, 10, [0, 0, 1], flow.coal, 0.4);
  addFlow('FLOW-皮带煤流-1', -194, 9, 5, [1, 0, 0.4], flow.coal, 0.4);
  addFlow('FLOW-皮带煤流-2', -181, 15, 4.5, [1, 0, 0.4], flow.coal, 0.4);
  addFlow('FLOW-仓顶煤流-1', -175, 23.4, 3, [1, 0, 0], flow.coal, 0.4);
  addFlow('FLOW-仓顶煤流-2', -151, 23.4, 3, [1, 0, 0], flow.coal, 0.4);
  addFlow('FLOW-磨煤煤流-1', -122, 4, 25, [1, 0, 0.2], flow.coal, 0.4);
  addFlow('FLOW-煤浆-1', -82, 2.6, 36, [-1, 0, 0], flow.coal, 0.35);
  addFlow('FLOW-煤浆-2', -97, 2.6, 34, [-1, 0, 0], flow.coal, 0.35);
  addFlow('FLOW-煤浆-3', -102, 5.2, 34, [0, 1, 0], flow.coal, 0.35);
  addFlow('FLOW-煤浆-4', -104.4, 8.4, 19, [0, 0, -1], flow.coal, 0.35);

  addFlow('FLOW-氧气-1', -30, 12.4, 80, [0, 0, -1], flow.oxy, 0.4);
  addFlow('FLOW-氧气-2', -30, 12.4, 66, [0, 0, -1], flow.oxy, 0.4);
  addFlow('FLOW-氧气-3', -60, 12.4, 58, [-1, 0, 0], flow.oxy, 0.4);
  addFlow('FLOW-氧气-4', -85, 12.4, 58, [-1, 0, 0], flow.oxy, 0.4);
  addFlow('FLOW-氧气-5', -96, 12.4, 44, [0, 0, -1], flow.oxy, 0.4);
  addFlow('FLOW-氧气-6', -96, 12.4, 4, [0, 0, -1], flow.oxy, 0.4);

  addFlow('FLOW-合成气-气化变换T1-1#', -79.3, 12.4, 28, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-气化变换T1-2#', -79.3, 12.4, 10, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-气化变换T2-3#', -79.3, 12.4, -8, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-气化变换T2-4#', -79.3, 12.4, -26, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-变换分支汇流-1', -76.3, 12.4, 16, [0, 0, -1], flow.gas, 0.35);
  addFlow('FLOW-合成气-变换分支汇流-2', -76.3, 12.4, -14, [0, 0, -1], flow.gas, 0.35);
  addFlow('FLOW-合成气-入变换T1', -75, 12.4, -3, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-入变换T2', -75, 12.4, -21, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-变换净化T1', -24, 12.4, 2, [0, 0, 1], flow.gas, 0.45);
  addFlow('FLOW-合成气-变换净化T2', -30, 14.4, -25, [0, 0, -1], flow.gas, 0.45);
  addFlow('FLOW-合成气-净化T1入口', -26, 19, -28, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-净化T2入口', -19, 19, 8, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-合成气-净化合成-1', 0, 9.0, -26, [1, 0, 0], flow.gas, 0.45);
  addFlow('FLOW-合成气-净化合成-2', 0, 9.0, 8, [1, 0, 0], flow.gas, 0.45);
  addFlow('FLOW-合成气-净化塔下降-1', -13, 30, -28, [0, -1, 0], flow.gas, 0.45);
  addFlow('FLOW-合成气-净化塔下降-2', -5, 30, 8, [0, -1, 0], flow.gas, 0.45);
  addFlow('FLOW-合成气-净化低位-1', 20, 5.4, -26, [1, 0, 0], flow.gas, 0.45);
  addFlow('FLOW-合成气-净化低位-2', 20, 5.4, 8, [1, 0, 0], flow.gas, 0.45);

  addFlow('FLOW-甲醇-底部去闪蒸-1', 82, 1.9, -14, [0, 0, 1], flow.meoh, 0.3);
  addFlow('FLOW-甲醇-底部去闪蒸-2', 82, 1.9, -4, [0, 0, -1], flow.meoh, 0.3);
  addFlow('FLOW-甲醇-闪蒸至粗甲醇罐', 86, 1.9, 6, [0, 0, 1], flow.meoh, 0.3);
  addFlow('FLOW-甲醇-缓冲罐至预塔', 97, 9.4, 2, [0, 0, -1], flow.meoh, 0.35);
  addFlow('FLOW-甲醇-精馏PSA-1', 110, 9.4, 19, [1, 0, 0], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-精馏PSA-2', 121, 9.4, 8, [0, 0, -1], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-精馏PSA-3', 121, 9.4, -14, [0, 0, -1], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-精馏PSA-4', 121, 9.4, -26, [0, 0, -1], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-北上MTO-1', 132, 9.8, -16, [0, 0, -1], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-至MTO-1', 132, 9.8, -36, [0, 0, -1], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-至MTO-2', 114, 9.8, -44, [-1, 0, 0], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-至MTO-3', 96, 9.8, -54, [-1, 0, 0], flow.meoh, 0.45);
  addFlow('FLOW-甲醇-小罐至MTO', 114, 7.4, -54, [-1, 0, 0], flow.meoh, 0.4);

  addFlow('FLOW-粗烯烃-MTO至急冷-1', 90, 12.8, -58, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-粗烯烃-MTO至急冷-2', 80, 12.8, -58, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-粗烯烃-急冷至压缩', 68, 12.8, -66, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-粗烯烃-压缩至冷箱', 51, 12.8, -72, [0, 0, -1], flow.olef, 0.45);
  addFlow('FLOW-粗烯烃-冷箱至分离', 38, 12.8, -77, [0, 0, 1], flow.olef, 0.45);
  addFlow('FLOW-烯烃-分离至R1-1', 10, 11.4, -86, [0, 0, -1], flow.olef, 0.45);
  addFlow('FLOW-烯烃-分离至R1-2', 10, 11.4, -92, [0, 0, -1], flow.olef, 0.45);
  addFlow('FLOW-烯烃-R1西行-1', 60, 11.6, -102, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-烯烃-R1西行-2', 20, 11.6, -102, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-烯烃-R1西行-3', -20, 11.6, -102, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-烯烃-R2西行-1', 60, 11.6, -45, [-1, 0, 0], flow.olef, 0.45);
  addFlow('FLOW-烯烃-至PE-1', -42, 11.6, -50, [0, 0, -1], flow.olef, 0.4);
  addFlow('FLOW-烯烃-至PP-1', -116, 11.6, -50, [0, 0, -1], flow.olef, 0.4);
  addFlow('FLOW-乙烯球罐外送-1', -112, 8.4, -101, [0, 0, -1], flow.olef, 0.4);
  addFlow('FLOW-乙烯球罐外送-2', -112, 10.4, -102, [0, 1, 0], flow.olef, 0.4);
  addFlow('FLOW-丙烯球罐外送-1', -54, 8.4, -101, [0, 0, -1], flow.olef, 0.4);
  addFlow('FLOW-丙烯球罐外送-2', -54, 10.4, -102, [0, 1, 0], flow.olef, 0.4);

  addFlow('FLOW-甲醇-精馏至罐区-1', 134, 8.8, 64, [1, 0, 0], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-精馏至罐区-2', 144, 8.8, 20, [0, 0, -1], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-精馏至罐区-3', 144, 8.8, -40, [0, 0, -1], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-入罐区-1', 63, 9.4, -97, [0, 0, -1], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-发货-1', 100, 9.4, -94.5, [-1, 0, 0], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-发货-2', -80, 9.4, -94.5, [-1, 0, 0], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-发货-4', -170, 9.4, -94.5, [-1, 0, 0], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-装车-1', -192, 9.4, -110, [0, 0, -1], flow.meoh, 0.4);
  addFlow('FLOW-甲醇-装车-2', -192, 9.4, -116, [0, 0, -1], flow.meoh, 0.4);

  addFlow('FLOW-酸性气-净化出-1', 18, 3.4, -26, [0, 0, -1], flow.flare, 0.35);
  addFlow('FLOW-酸性气-净化出-2', 18, 8.4, -34, [0, 0, -1], flow.flare, 0.35);
  addFlow('FLOW-酸性气-东行-1', 80, 11.8, -46, [1, 0, 0], flow.flare, 0.35);
  addFlow('FLOW-酸性气-东行-2', 120, 11.8, -46, [1, 0, 0], flow.flare, 0.35);
  addFlow('FLOW-酸性气-入回收', 150, 11.8, -46, [1, 0, 0], flow.flare, 0.35);
  addFlow('FLOW-酸性气-至火炬-1', 182, 8.4, -40, [0, 0, 1], flow.flare, 0.35);
  addFlow('FLOW-酸性气-至火炬-2', 182, 8.4, -6, [0, 0, 1], flow.flare, 0.35);
  addFlow('FLOW-酸性气-至火炬-3', 182, 8.4, 8, [0, 0, 1], flow.flare, 0.35);
  addFlow('FLOW-酸性气-至火炬-4', 184, 8.4, 13, [1, 0, 0], flow.flare, 0.35);

  addFlow('FLOW-循环水-1', -170, 10.4, 58, [1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-循环水-2', -100, 10.4, 58, [1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-循环水-3', -40, 10.4, 58, [1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-循环水-4', -100, 10.4, -103, [1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-蒸汽-1', -30, 13.2, 58, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-蒸汽-2', 90, 13.2, 58, [1, 0, 0], flow.gas, 0.4);
  addFlow('FLOW-蒸汽-4', -120, 13.2, 58, [-1, 0, 0], flow.gas, 0.4);

  addFlow('FLOW-灰水至污水-1', -20, 2.4, 64, [1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-灰水至污水-2', 100, 2.4, 64, [1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-灰水至污水-3', 171.5, 2.4, -20, [0, 0, -1], flow.water, 0.4);
  addFlow('FLOW-灰水返激冷-1', -80, 2.4, 58, [-1, 0, 0], flow.water, 0.4);
  addFlow('FLOW-灰水返激冷-2', -104, 2.4, 34, [0, 0, -1], flow.water, 0.4);

  addFlow('FLOW-解吸气至锅炉-1', 132, 10.9, 50, [0, 0, 1], flow.flare, 0.35);
  addFlow('FLOW-解吸气至锅炉-2', 100, 10.9, 58, [-1, 0, 0], flow.flare, 0.35);
  addFlow('FLOW-解吸气至锅炉-3', -44, 10.9, 80, [0, 0, 1], flow.flare, 0.35);
  addFlow('FLOW-燃料气入锅炉-1', -58, 10.9, 96, [-1, 0, 0], flow.flare, 0.3);
  addFlow('FLOW-黑水串接-1', -53, 6.4, 14, [1, 0, 0], flow.water, 0.3);
  addFlow('FLOW-凝液至污水站-1', 16, 2.7, 30, [0, 0, 1], flow.water, 0.3);
  addFlow('FLOW-凝液至污水站-2', 90, 3.1, 66, [1, 0, 0], flow.water, 0.3);

  addFlow('FLOW-PP颗粒-1', -96, 3.4, -78, [1, 0, 0], flow.pellet, 0.4);
  addFlow('FLOW-PP颗粒-2', -90, 3.4, -78, [1, 0, 0], flow.pellet, 0.4);
  addFlow('FLOW-PE颗粒-1', -46, 3.4, -78, [1, 0, 0], flow.pellet, 0.4);
  addFlow('FLOW-PE颗粒-2', -40, 3.4, -78, [1, 0, 0], flow.pellet, 0.4);

  return { pipeGrp: PIPEz, flowsGrp };
}
