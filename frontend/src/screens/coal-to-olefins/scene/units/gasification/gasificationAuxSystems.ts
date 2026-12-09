import * as THREE from 'three';
import {
  V,
  addBox,
  addConeM,
  addCyl,
  addCylX,
  addDisc,
  addSph,
  addTorusY,
  grp,
  mk,
} from '../../core/geometryHelpers';
import { addFound, addLadderV } from '../../core/structureHelpers';
import { UnitMaterials } from './gasificationMaterials';

export function buildGasificationAuxSystems(
  scene: THREE.Scene,
  mat: UnitMaterials,
  makePump: (tag: string, cx: number, cz: number, mdx: number) => THREE.Group,
): void {
  /* --- BW 烧嘴冷却水系统 --- */
  const bw = grp('BW-烧嘴冷却水系统', scene);
  addFound(bw, 'V1201烧嘴冷却水槽-基础', -13.2, -7.5, 2.2, 2.2, 0.3, mat.conc);
  addCyl(bw, 'V1201烧嘴冷却水槽-罐体', mat.vessel, -13.2, 2.0, -7.5, 0.85, 0.85, 3.0, 16);
  addSph(bw, 'V1201烧嘴冷却水槽-顶封头', mat.vessel, -13.2, 3.5, -7.5, 0.85, 1, 0.5, 1);
  addCyl(bw, 'V1201烧嘴冷却水槽-底出口短管', mat.coolW, -13.2, 0.5, -7.5, 0.12, 0.12, 0.3, 10);
  makePump('P1201A烧嘴冷却水泵', -12.0, -11.6, 1.15);
  makePump('P1201B烧嘴冷却水泵', -12.0, -10.2, 1.15);
  addBox(bw, 'E1201烧嘴冷却水冷却器-鞍座1', mat.steel, -10.8, 0.8, -9, 0.3, 0.9, 0.9);
  addBox(bw, 'E1201烧嘴冷却水冷却器-鞍座2', mat.steel, -9.2, 0.8, -9, 0.3, 0.9, 0.9);
  addCylX(bw, 'E1201烧嘴冷却水冷却器-筒体', mat.vessel, -10, 1.5, -9, 0.5, 2.0, 14);
  addSph(bw, 'E1201烧嘴冷却水冷却器-封头W', mat.vessel, -11.05, 1.5, -9, 0.5, 1, 0.55, 1);
  addSph(bw, 'E1201烧嘴冷却水冷却器-封头E', mat.vessel, -8.95, 1.5, -9, 0.5, 1, 0.55, 1);
  addFound(bw, 'V1202烧嘴冷却水分离罐-基础', -6.5, -11, 1.8, 1.8, 0.3, mat.conc);
  addCyl(bw, 'V1202烧嘴冷却水分离罐-罐体', mat.vessel, -6.5, 1.5, -11, 0.6, 0.6, 2.0, 14);
  addSph(bw, 'V1202烧嘴冷却水分离罐-顶封头', mat.vessel, -6.5, 2.5, -11, 0.6, 1, 0.5, 1);
  addCyl(bw, 'V1202分离罐-氮气管', mat.pipe, -6.3, 3.4, -11, 0.07, 0.07, 0.8, 8);
  addCyl(bw, 'V1202分离罐-放空管', mat.ventGrey, -6.7, 3.4, -11, 0.07, 0.07, 0.8, 8);
  addTorusY(bw, 'R1201气化炉-烧嘴冷却盘管', mat.coolW, 0, 29.55, -10, 0.62, 0.12);

  /* --- EQUIPAUX-仪表深化 --- */
  const gAux7 = grp('EQUIPAUX-仪表深化', scene);
  const addGaugeDisc = (name: string, x: number, y: number, z: number) => {
    const d = mk(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), mat.black, `${name}-表盘`);
    d.position.set(x, y, z);
    gAux7.add(d);
  };
  const addFTRing = (name: string, x: number, y: number, z: number, axis: 'x' | 'y' | 'z') => {
    const r = mk(new THREE.TorusGeometry(0.2, 0.045, 6, 14), mat.black, `${name}-流量计环`);
    if (axis === 'x') r.rotation.y = Math.PI / 2;
    else if (axis === 'y') r.rotation.x = Math.PI / 2;
    r.position.set(x, y, z);
    gAux7.add(r);
  };
  addGaugeDisc('仪表-TI1220-E1201出口温度', -8.5, 2.0, -9);
  addGaugeDisc('仪表-PI1225-P1201出口压力', -11.6, 2.15, -11.6);
  addFTRing('仪表-FT烧嘴冷却水供水', -7.0, 2.0, -7.8, 'x');
  addFTRing('仪表-FT烧嘴冷却水回水', -9.5, 0.55, -7.5, 'x');
  addFTRing('仪表-FIA1204氧气流量', -40.8, 0.9, -0.6, 'x');
  addGaugeDisc('仪表-PIA1230氧气压力', -39.5, 1.25, -0.6);
  addFTRing('仪表-FIA1202煤浆流量', -1.8, 30.4, -10, 'x');
  addGaugeDisc('仪表-PIA煤浆压力', -2.6, 30.4, -10);
  addFTRing('仪表-FT1204激冷水流量', 24.2, 1.6, -10.9, 'z');

  /* --- 氧气缓冲罐 + 消音器 --- */
  const buf = grp('V1210氧气缓冲罐', scene);
  addFound(buf, 'V1210-基础', -48.5, -2, 3, 3, 0.35, mat.conc);
  addSph(buf, 'V1210-底封头', mat.oxygen, -48.5, 1.0, -2, 0.95, 1, 0.4, 1);
  addCyl(buf, 'V1210-罐体', mat.oxygen, -48.5, 2.6, -2, 0.95, 0.95, 3.2, 18);
  addSph(buf, 'V1210-顶封头', mat.oxygen, -48.5, 4.2, -2, 0.95, 1, 0.5, 1);
  addCyl(buf, 'V1210-裙座', mat.steel, -48.5, 0.45, -2, 0.9, 0.95, 0.5, 16);

  const mute = grp('X1201氧气消音器', scene);
  addFound(mute, 'X1201-基础', -44.6, 0.8, 1.2, 1.2, 0.3, mat.conc);
  addCyl(mute, 'X1201-筒体', mat.vessel, -44.6, 1.3, 0.8, 0.35, 0.35, 1.6, 14);
  addDisc(mute, 'X1201-顶法兰', mat.black, -44.6, 2.12, 0.8, V(0, 1, 0), 0.45);

  /* --- 变换余热回收 --- */
  const whb = grp('SH-E-02-变换气废锅', scene);
  addFound(whb, 'SH-E-02-基础', 25, -8, 7, 3.6, 0.4, mat.conc);
  addBox(whb, 'SH-E-02-鞍座1', mat.steel, 23.2, 1.0, -8, 0.5, 1.2, 2.4);
  addBox(whb, 'SH-E-02-鞍座2', mat.steel, 26.8, 1.0, -8, 0.5, 1.2, 2.4);
  addCylX(whb, 'SH-E-02-筒体', mat.vessel, 25, 1.9, -8, 1.05, 5.0, 18);
  addSph(whb, 'SH-E-02-封头W', mat.vessel, 22.5, 1.9, -8, 1.05, 1, 0.6, 1);
  addSph(whb, 'SH-E-02-封头E', mat.vessel, 27.5, 1.9, -8, 1.05, 1, 0.6, 1);

  const drumFr = grp('STRU-汽包钢架', scene);
  [
    [31.5, -13.9],
    [31.5, -18.1],
    [37.5, -13.9],
    [37.5, -18.1],
  ].forEach((o, i) => addBox(drumFr, `STRU-汽包钢架-立柱${i + 1}`, mat.steel, o[0], 6.5, o[1], 0.4, 13, 0.4));
  [6.5, 12.4].forEach((y, j) => {
    addBox(drumFr, `STRU-汽包钢架-横梁N${j + 1}`, mat.steel, 34.5, y, -13.9, 6.8, 0.35, 0.35);
    addBox(drumFr, `STRU-汽包钢架-横梁S${j + 1}`, mat.steel, 34.5, y, -18.1, 6.8, 0.35, 0.35);
    addBox(drumFr, `STRU-汽包钢架-横梁W${j + 1}`, mat.steel, 31.5, y, -16, 0.35, 0.35, 4.6);
    addBox(drumFr, `STRU-汽包钢架-横梁E${j + 1}`, mat.steel, 37.5, y, -16, 0.35, 0.35, 4.6);
  });

  const drum = grp('SH-B-01-蒸汽汽包', scene);
  addCylX(drum, 'SH-B-01-汽包筒体', mat.vessel, 34.5, 13.2, -16, 0.8, 6.0, 18);
  addSph(drum, 'SH-B-01-封头W', mat.vessel, 31.5, 13.2, -16, 0.8);
  addSph(drum, 'SH-B-01-封头E', mat.vessel, 37.5, 13.2, -16, 0.8);
  addLadderV(drum, 'SH-B-01-爬梯', mat.steel, 34.5, -14.1, 0, 12.3);

  const sep = grp('SH-V-09-变换气分离罐', scene);
  addFound(sep, 'SH-V-09-基础', 19, -8, 2.4, 2.4, 0.35, mat.conc);
  [
    [17.9, -6.9],
    [20.1, -6.9],
    [17.9, -9.1],
    [20.1, -9.1],
  ].forEach((o, i) => addCyl(sep, `SH-V-09-支腿${i + 1}`, mat.steel, o[0], 0.85, o[1], 0.1, 0.1, 1.2, 8));
  addSph(sep, 'SH-V-09-下封头', mat.vessel, 19, 1.9, -8, 0.75, 1, 0.45, 1);
  addCyl(sep, 'SH-V-09-筒体', mat.vessel, 19, 3.1, -8, 0.75, 0.75, 2.2, 16);
  addSph(sep, 'SH-V-09-顶封头', mat.vessel, 19, 4.2, -8, 0.75, 1, 0.45, 1);

  /* --- E-02 灰水加热器 + 真空泵 + 脱氧塔 + 压滤机房 --- */
  const gwhe = grp('GW-E-02-灰水加热器', scene);
  addFound(gwhe, 'GW-E-02-基础', 12, 16, 6.6, 3.0, 0.4, mat.conc);
  addBox(gwhe, 'GW-E-02-鞍座1', mat.steel, 10.3, 1.1, 16, 0.5, 1.4, 2.2);
  addBox(gwhe, 'GW-E-02-鞍座2', mat.steel, 13.7, 1.1, 16, 0.5, 1.4, 2.2);
  addCylX(gwhe, 'GW-E-02-筒体', mat.vessel, 12, 2.4, 16, 0.9, 5.0, 18);
  addSph(gwhe, 'GW-E-02-封头W', mat.vessel, 9.5, 2.4, 16, 0.9, 1, 0.55, 1);
  addSph(gwhe, 'GW-E-02-封头E', mat.vessel, 14.5, 2.4, 16, 0.9, 1, 0.55, 1);
  makePump('GW-P-05A-水环真空泵', 10, 20.3, 1.15);
  makePump('GW-P-05B-水环真空泵', 12.6, 20.3, 1.15);

  const dea = grp('GW-V-11-脱氧塔', scene);
  addFound(dea, 'GW-V-11-基础', 29.5, 28.5, 2.6, 2.6, 0.35, mat.conc);
  addCyl(dea, 'GW-V-11-裙座', mat.steel, 29.5, 0.85, 28.5, 0.7, 0.75, 1.0, 16);
  addCyl(dea, 'GW-V-11-塔体', mat.vessel, 29.5, 4.5, 28.5, 0.75, 0.75, 6.0, 18);
  addSph(dea, 'GW-V-11-顶封头', mat.vessel, 29.5, 7.5, 28.5, 0.75, 1, 0.5, 1);
  addCyl(dea, 'GW-V-11-填料层1', mat.black, 29.5, 3.2, 28.5, 0.68, 0.68, 0.5, 16);
  addCyl(dea, 'GW-V-11-填料层2', mat.black, 29.5, 5.0, 28.5, 0.68, 0.68, 0.5, 16);
  addLadderV(dea, 'GW-V-11-爬梯', mat.steel, 29.5, 27.7, 0, 7.4);

  const pf = grp('GW-STR-01-压滤机房', scene);
  addBox(pf, 'GW-STR-01-房体', mat.conc, 42, 2.0, 27, 8, 4.0, 6);
  addBox(pf, 'GW-STR-01-屋顶', mat.steel, 42, 4.2, 27, 8.6, 0.4, 6.6);
  addBox(pf, 'GW-STR-01-大门', mat.black, 46.05, 1.4, 27, 0.2, 2.8, 2.4);
  for (let i = 0; i < 4; i++) addBox(pf, `GW-STR-01-滤板箱${i + 1}`, mat.black, 37.85, 2.0, 25.2 + i * 1.2, 0.3, 1.8, 1.0);
  addBox(pf, 'GW-STR-01-装渣车位', mat.roadMat, 43, 0.07, 31.5, 6, 0.14, 3);

  const buildSlagHopper = (tag: string, x: number, z: number) => {
    const g = grp(tag, scene);
    [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ].forEach((o, i) => addCyl(g, `${tag}-支腿${i + 1}`, mat.steel, x + o[0], 1.0, z + o[1], 0.09, 0.09, 2.0, 8));
    addBox(g, `${tag}-斗体`, mat.mid, x, 2.6, z, 2.0, 1.2, 2.0);
    addConeM(g, `${tag}-锥斗`, mat.mid, x, 1.6, z, 1.5, 1.0, { flip: true, seg: 4, rotY: Math.PI / 4 });
  };
  buildSlagHopper('GW-S-02A-渣斗', 48.6, 25.3);
  buildSlagHopper('GW-S-02B-渣斗', 48.6, 28.7);

  /* --- 放空分液罐 + 安全阀 --- */
  const kod = grp('FLR-V-01-火炬分液罐', scene);
  addFound(kod, 'FLR-V-01-基础', 52.5, -6, 2.6, 2.6, 0.4, mat.conc);
  addSph(kod, 'FLR-V-01-下封头', mat.vessel, 52.5, 0.9, -6, 0.8, 1, 0.5, 1);
  addCyl(kod, 'FLR-V-01-罐体', mat.vessel, 52.5, 2.2, -6, 0.8, 0.8, 2.6, 16);
  addSph(kod, 'FLR-V-01-顶封头', mat.vessel, 52.5, 3.5, -6, 0.8, 1, 0.5, 1);
  addCyl(kod, 'FLR-V-01-支腿1', mat.steel, 51.6, 0.7, -6, 0.09, 0.09, 1.0, 8);
  addCyl(kod, 'FLR-V-01-支腿2', mat.steel, 53.4, 0.7, -6, 0.09, 0.09, 1.0, 8);

  const addPSV = (tag: string, x: number, y: number, z: number) => {
    const g = grp(tag, scene);
    addCyl(g, `${tag}-入口短管`, mat.black, x, y + 0.35, z, 0.1, 0.1, 0.7, 8);
    addSph(g, `${tag}-阀体`, mat.black, x, y + 0.85, z, 0.2);
  };
  addPSV('PSV-01-安全阀-洗涤塔', 12.3, 10, -12);
  addPSV('PSV-02-安全阀-一变炉', 30, 10.6, -16);
  addPSV('PSV-03-安全阀-二变炉', 39, 10.1, -16);
  addPSV('PSV-04-安全阀-高压闪蒸罐', 0, 3.9, 14);

  /* --- 消防炮 + 变电所 + 高杆灯 + 环形道路 + 卡车 --- */
  const hyd = grp('UF-FM-01-消防炮', scene);
  [
    [-58.5, -20],
    [-58.5, 16],
    [55.5, -20],
    [55.5, 16],
    [-20, -38.5],
    [20, -38.5],
    [-20, 38.5],
    [20, 38.5],
  ].forEach((o, i) => {
    const len = Math.hypot(o[0], o[1]);
    const out = [(o[0] / len) * 1.4, (o[1] / len) * 1.4];
    const tag = `UF-FM-${i + 1}`;
    addBox(hyd, `${tag}-底座`, mat.conc, o[0], 0.1, o[1], 0.9, 0.2, 0.9);
    addCyl(hyd, `${tag}-立柱`, mat.fireRed, o[0], 0.5, o[1], 0.09, 0.11, 0.6, 10);
    addBox(hyd, `${tag}-炮头`, mat.fireRed, o[0], 0.9, o[1], 0.28, 0.24, 0.34);
    const yaw = Math.atan2(out[0], out[1]);
    const bar = mk(new THREE.CylinderGeometry(0.06, 0.09, 0.7, 10), mat.black, `${tag}-炮管`);
    bar.rotation.order = 'YXZ';
    bar.rotation.y = yaw;
    bar.rotation.x = Math.PI / 2 - 0.55;
    bar.position.set(o[0] + Math.sin(yaw) * 0.32, 1.18, o[1] + Math.cos(yaw) * 0.32);
    hyd.add(bar);
  });

  const sub = grp('UF-STR-03-变电所', scene);
  addBox(sub, 'UF-STR-03-楼体', mat.wall, -12.5, 2.0, 20, 5, 4.0, 4);
  addBox(sub, 'UF-STR-03-屋顶', mat.steel, -12.5, 4.2, 20, 5.5, 0.35, 4.5);
  addBox(sub, 'UF-STR-03-大门', mat.black, -10.05, 1.2, 20, 0.2, 2.4, 2.0);
  addBox(sub, 'UF-STR-03-散热格栅', mat.black, -12.5, 1.6, 17.95, 3.4, 1.4, 0.12);

  (
    [
      ['UF-L-01A-高杆灯', -59, -37],
      ['UF-L-01B-高杆灯', 55, -37],
      ['UF-L-01C-高杆灯', -59, 38],
      ['UF-L-01D-高杆灯', 55, 38],
    ] as [string, number, number][]
  ).forEach(([nm, x, z]) => {
    const g = grp(nm, scene);
    addFound(g, `${nm}-基础`, x, z, 1.4, 1.4, 0.4, mat.conc);
    addCyl(g, `${nm}-灯杆`, mat.steel, x, 6, z, 0.12, 0.18, 11.5, 10);
    addBox(g, `${nm}-灯臂`, mat.steel, x, 11.6, z, 2.0, 0.1, 0.1);
    addDisc(g, `${nm}-灯具`, mat.lampMat, x + 0.8, 11.9, z, V(0, -1, 0), 0.35);
  });

  const road = grp('UF-ROAD-01-环形道路', scene);
  const roadSeg = (tag: string, x: number, z: number, w: number, d: number) => {
    const m = mk(new THREE.BoxGeometry(w, 0.1, d), mat.roadMat, tag);
    m.position.set(x, 0.05, z);
    road.add(m);
  };
  roadSeg('UF-ROAD-01-西段', -56.5, -1, 3.5, 70);
  roadSeg('UF-ROAD-01-东段', 52, -1, 3.5, 70);
  roadSeg('UF-ROAD-01-北段', -2.25, -35, 112, 3.5);
  roadSeg('UF-ROAD-01-南段', -2.25, 35, 112, 3.5);
  let di = 1;
  for (let x = -55; x <= 51; x += 4, di++) {
    addBox(road, `UF-ROAD-01-车道虚线北${di}`, mat.laneMat, x, 0.13, -35, 1.8, 0.04, 0.16);
    addBox(road, `UF-ROAD-01-车道虚线南${di}`, mat.laneMat, x, 0.13, 35, 1.8, 0.04, 0.16);
  }
  di = 100;
  for (let z = -33; z <= 33; z += 4, di++) {
    addBox(road, `UF-ROAD-01-车道虚线西${di}`, mat.laneMat, -56.5, 0.13, z, 0.16, 0.04, 1.8);
    addBox(road, `UF-ROAD-01-车道虚线东${di}`, mat.laneMat, 52, 0.13, z, 0.16, 0.04, 1.8);
  }

  const buildTruck = (tag: string, x: number, z: number, rotY: number) => {
    const g = grp(tag, scene);
    const body = new THREE.Group();
    body.position.set(x, 0, z);
    body.rotation.y = rotY;
    g.add(body);
    addBox(body, `${tag}-底盘`, mat.black, 0, 0.75, 0, 4.6, 0.3, 1.7);
    addBox(body, `${tag}-驾驶室`, mat.mid, 1.8, 1.5, 0, 1.3, 1.3, 1.7);
    addBox(body, `${tag}-货箱`, mat.steel, -1.0, 1.5, 0, 2.6, 1.1, 1.7);
    addBox(body, `${tag}-货物`, mat.coal, -1.0, 2.15, 0, 2.4, 0.25, 1.5);
    [
      [1.9, -0.85],
      [1.9, 0.85],
      [0.2, -0.85],
      [0.2, 0.85],
      [-1.6, -0.85],
      [-1.6, 0.85],
    ].forEach((o, i) => addCylX(body, `${tag}-车轮${i + 1}`, mat.black, o[0], 0.42, o[1], 0.42, 0.3, 12));
  };
  buildTruck('UF-TR-01-运渣卡车', 43, 31.5, Math.PI / 2);
  buildTruck('UF-TR-02-运煤卡车', -44, 32, Math.PI / 2);
}
