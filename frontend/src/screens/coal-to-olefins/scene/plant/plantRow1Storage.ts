import * as THREE from 'three';
import { addBldg, addBox, addCyl, addCylX, addCylZ, addSph, addTorusY, grp } from '../core/geometryHelpers';
import { PlantMaterials } from '../core/materials';
import { addDike, addHort } from '../core/structureHelpers';

export function buildPlantRow1Storage(scene: THREE.Scene, mat: PlantMaterials): THREE.Group {
  const P1 = grp('P1-储运', scene);

  /* P1-A 槽车装卸臂区 */
  const gRail = grp('P1-铁路装卸', P1);
  addBox(gRail, 'P1-装卸站台', mat.conc, -194, 0.5, -125, 6, 1, 46);
  addBox(gRail, 'P1-装卸站台-栈桥', mat.steel, -197.5, 1.6, -125, 1.4, 0.3, 46);
  for (let i = 0; i < 8; i++) {
    const z = -145 + i * 5.6;
    const tag = `P1-装卸臂棚-0${i + 1}`;
    addBox(gRail, `${tag}-雨棚`, mat.steel, -199, 6.5, z, 6, 0.4, 4.4);
    [
      [-201.5, z],
      [-196.5, z],
    ].forEach((o, j) => addCyl(gRail, `${tag}-立柱${j + 1}`, mat.steel, o[0], 3.2, o[1], 0.22, 0.22, 6.4, 8));
    addCyl(gRail, `${tag}-装车臂立管`, mat.vessel, -199.5, 4.4, z, 0.3, 0.3, 7.6, 10);
    addCylX(gRail, `${tag}-装车臂横管`, mat.vessel, -197.8, 5.6, z, 0.22, 3.2, 10);
  }
  addCylZ(gRail, 'P1-装卸汇管', mat.pipe, -199.5, 7.6, -125, 0.3, 46, 12);
  addBox(gRail, 'P1-缓冲空地坪', mat.conc, -172, 0.06, -125, 34, 0.12, 46);

  /* P1-B 球罐区 */
  const gSphere = grp('P1-球罐区', P1);
  addDike(gSphere, 'P1-乙烯球罐围堰', -112, -125, 50, 50, mat.conc, mat.poolShadow);
  [
    [-124, -136],
    [-100, -136],
    [-124, -114],
    [-100, -114],
  ].forEach((o, i) => {
    const nm = `P1-乙烯球罐-0${i + 1}`;
    addHort(grp(nm, gSphere), nm, o[0], o[1], 7.5, mat.vesselLt, mat.steel);
  });

  addDike(gSphere, 'P1-丙烯球罐围堰', -54, -125, 50, 50, mat.conc, mat.poolShadow);
  [
    [-66, -136],
    [-42, -136],
    [-66, -114],
    [-42, -114],
  ].forEach((o, i) => {
    const nm = `P1-丙烯球罐-0${i + 1}`;
    addHort(grp(nm, gSphere), nm, o[0], o[1], 7.5, mat.vesselLt, mat.steel);
  });

  addDike(gSphere, 'P1-液氨球罐围堰', -8, -125, 26, 44, mat.conc, mat.poolShadow);
  [
    [-8, -137],
    [-8, -113],
  ].forEach((o, i) => {
    const nm = `P1-液氨球罐-0${i + 1}`;
    addHort(grp(nm, gSphere), nm, o[0], o[1], 5.5, mat.vesselLt, mat.steel);
  });

  /* P1-B2 大甲醇罐区 */
  const gMeoh = grp('P1-大甲醇罐区', P1);
  addDike(gMeoh, 'P1-大甲醇罐围堰', 48, -125, 64, 56, mat.conc, mat.poolShadow);
  [
    [33, -140],
    [63, -140],
    [33, -110],
    [63, -110],
  ].forEach((o, i) => {
    const tag = `P1-甲醇储罐(2万方)-0${i + 1}`;
    const tg = grp(tag, gMeoh);
    addCyl(tg, `${tag}-罐体`, mat.vesselLt, o[0], 9.5, o[1], 11, 11, 17, 26);
    addSph(tg, `${tag}-圆顶`, mat.vesselLt, o[0], 18, o[1], 11, 1, 0.4, 1);
    addTorusY(tg, `${tag}-罐顶栏杆`, mat.steel, o[0], 17.6, o[1], 11.1, 0.08);
    addTorusY(tg, `${tag}-中腰环带`, mat.accentB, o[0], 9.5, o[1], 11.08, 0.14);
  });
  const g2p = grp('P1-罐区泵撬', gMeoh);
  addBox(g2p, 'P1-罐区泵撬-底盘', mat.accentD, 84, 0.5, -120, 5, 0.8, 8);
  [-122, -119, -116].forEach((z, i) => {
    addBox(g2p, `P1-甲醇泵-${i + 1}`, mat.accentB, 84, 1.8, z, 1.8, 2.2, 2.2);
  });

  /* P1-C 污水处理站 */
  const gWtp = grp('P1-污水', P1);
  [115, 140, 165].forEach((x, i) => {
    const tag = `P1-曝气池-0${i + 1}`;
    addBox(gWtp, `${tag}-堰墙N`, mat.conc, x, 1.3, -131.1, 21, 2.6, 0.8);
    addBox(gWtp, `${tag}-堰墙S`, mat.conc, x, 1.3, -118.9, 21, 2.6, 0.8);
    addBox(gWtp, `${tag}-堰墙W`, mat.conc, x - 10.1, 1.3, -125, 0.8, 2.6, 12.2);
    addBox(gWtp, `${tag}-堰墙E`, mat.conc, x + 10.1, 1.3, -125, 0.8, 2.6, 12.2);
    addBox(gWtp, `${tag}-水面`, mat.green, x, 1.9, -125, 19, 0.12, 11.4);
    [-5, 0, 5].forEach((dx, j) => addBox(gWtp, `${tag}-曝气机-${j + 1}`, mat.black, x + dx, 3.2, -125, 1.6, 1.6, 1.6));
    [-6, 0, 6].forEach((dx, j) => addBox(gWtp, `${tag}-廊道隔墙-${j + 1}`, mat.conc, x + dx, 1.5, -125, 0.5, 3, 11.4));
    addBox(gWtp, `${tag}-走桥`, mat.steel, x, 3.0, -119, 2.2, 0.3, 10);
  });
  addBox(gWtp, 'P1-沉淀池-堰墙N', mat.conc, 195, 1.3, -133.8, 24, 2.6, 0.8);
  addBox(gWtp, 'P1-沉淀池-堰墙S', mat.conc, 195, 1.3, -116.2, 24, 2.6, 0.8);
  addBox(gWtp, 'P1-沉淀池-堰墙W', mat.conc, 183.8, 1.3, -125, 0.8, 2.6, 16.8);
  addBox(gWtp, 'P1-沉淀池-堰墙E', mat.conc, 206.2, 1.3, -125, 0.8, 2.6, 16.8);
  addBox(gWtp, 'P1-沉淀池-水面', mat.green, 195, 1.9, -125, 22, 0.12, 15);
  addBldg(gWtp, 'P1-污水泵房', 112, -105, 12, 5, 8, mat.wallLt, mat.roof, mat.black);

  return P1;
}
