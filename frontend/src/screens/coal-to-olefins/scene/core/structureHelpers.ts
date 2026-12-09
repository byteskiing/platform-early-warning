import * as THREE from 'three';
import {
  V,
  addBox,
  addCone,
  addCyl,
  addInclBox,
  addSph,
  addTorusY,
  grp,
  mk,
} from './geometryHelpers';

export const BAND_FS = [0.24, 0.318, 0.396, 0.474, 0.552, 0.63, 0.708, 0.786];

export function addFound(
  p: THREE.Object3D,
  name: string,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  concMat: THREE.Material,
): THREE.Mesh {
  return addBox(p, name, concMat, x, h / 2, z, w, h, d);
}

export function addLadderS(
  p: THREE.Object3D,
  name: string,
  steelMat: THREE.Material,
  x: number,
  z: number,
  y0: number,
  y1: number,
): THREE.Mesh {
  return addBox(p, name, steelMat, x, (y0 + y1) / 2, z, 0.55, y1 - y0, 0.14);
}

export function addLadderV(
  p: THREE.Object3D,
  name: string,
  steelMat: THREE.Material,
  x: number,
  z: number,
  y0: number,
  y1: number,
): void {
  const h = y1 - y0;
  addCyl(p, `${name}-梯轨1`, steelMat, x - 0.22, y0 + h / 2, z, 0.04, 0.04, h, 8);
  addCyl(p, `${name}-梯轨2`, steelMat, x + 0.22, y0 + h / 2, z, 0.04, 0.04, h, 8);
  const n = Math.max(3, Math.round(h / 0.5));
  for (let i = 1; i <= n; i++) {
    addBox(p, `${name}-踏步${i}`, steelMat, x, y0 + (h * i) / (n + 1), z, 0.46, 0.05, 0.05);
  }
}

export function addHort(
  p: THREE.Object3D,
  name: string,
  x: number,
  z: number,
  r: number,
  vesselLtMat: THREE.Material,
  steelMat: THREE.Material,
): void {
  const cy = r + 3;
  addSph(p, `${name}-球体`, vesselLtMat, x, cy, z, r);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    addCyl(
      p,
      `${name}-支柱${k + 1}`,
      steelMat,
      x + Math.cos(a) * r * 0.72,
      cy / 2,
      z + Math.sin(a) * r * 0.72,
      0.28,
      0.28,
      cy - 0.6,
      8,
    );
  }
  for (let k = 0; k < 2; k++) {
    const a1 = (k * Math.PI) / 3;
    const a2 = a1 + Math.PI / 3;
    const p1 = [x + Math.cos(a1) * r * 0.72, z + Math.sin(a1) * r * 0.72];
    const p2 = [x + Math.cos(a2) * r * 0.72, z + Math.sin(a2) * r * 0.72];
    addInclBox(p, `${name}-拉杆斜撑${k + 1}a`, steelMat, V(p1[0], 0.6, p1[1]), V(p2[0], cy - 1.0, p2[1]), 0.09, 0.09);
    addInclBox(p, `${name}-拉杆斜撑${k + 1}b`, steelMat, V(p2[0], 0.6, p2[1]), V(p1[0], cy - 1.0, p1[1]), 0.09, 0.09);
  }
  addTorusY(p, `${name}-赤道环`, steelMat, x, cy, z, r * 1.01, 0.14);
}

export function addDike(
  p: THREE.Object3D,
  name: string,
  x: number,
  z: number,
  w: number,
  d: number,
  concMat: THREE.Material,
  poolShadowMat: THREE.Material,
): void {
  const t = 0.9;
  const h = 1.8;
  const hw = w / 2;
  const hd = d / 2;
  addBox(p, `${name}-堰墙N`, concMat, x, h / 2, z - hd, w, h, t);
  addBox(p, `${name}-堰墙S`, concMat, x, h / 2, z + hd, w, h, t);
  addBox(p, `${name}-堰墙W`, concMat, x - hw + t / 2, h / 2, z, t, h, d - 2 * t);
  addBox(p, `${name}-堰墙E`, concMat, x + hw - t / 2, h / 2, z, t, h, d - 2 * t);
  const pr = Math.min(w, d) * 0.3;
  const pool = mk(new THREE.CylinderGeometry(pr, pr, 0.08, 20), poolShadowMat, `${name}-液池阴影`);
  pool.position.set(x, 0.2, z);
  p.add(pool);
}

export function addRingBand(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  yB: number,
  H: number,
  z: number,
  R: number,
  t: number,
  fs: number[],
): void {
  fs.forEach((f, k) => {
    addTorusY(p, `${name}-${k + 1}`, mat, x, yB + H * f, z, R, t);
  });
}

export function addBoltRing(
  p: THREE.Object3D,
  name: string,
  center: THREE.Vector3,
  axisVec: THREE.Vector3,
  R: number,
  count: number,
  rad: number,
  h: number,
  mat: THREE.Material,
): THREE.InstancedMesh {
  const a = axisVec.clone().normalize();
  const u = Math.abs(a.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
  const u2 = new THREE.Vector3().crossVectors(a, u).normalize();
  const u3 = new THREE.Vector3().crossVectors(a, u2).normalize();
  const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(rad, rad, h, 6), mat, count);
  im.name = name;
  im.castShadow = true;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), a);
  const one = V(1, 1, 1);
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2;
    const pos = center.clone().addScaledVector(u2, Math.cos(ang) * R).addScaledVector(u3, Math.sin(ang) * R);
    m4.compose(pos, q, one);
    im.setMatrixAt(i, m4);
  }
  im.instanceMatrix.needsUpdate = true;
  p.add(im);
  return im;
}

export function addRailRect(
  p: THREE.Object3D,
  name: string,
  steelMat: THREE.Material,
  cx: number,
  y: number,
  cz: number,
  w: number,
  d: number,
): void {
  const hw = w / 2;
  const hd = d / 2;
  addBox(p, `${name}-横杆N`, steelMat, cx, y, cz - hd, w, 0.06, 0.06);
  addBox(p, `${name}-横杆S`, steelMat, cx, y, cz + hd, w, 0.06, 0.06);
  addBox(p, `${name}-横杆W`, steelMat, cx - hw, y, cz, 0.06, 0.06, d);
  addBox(p, `${name}-横杆E`, steelMat, cx + hw, y, cz, 0.06, 0.06, d);
  const posts: [number, number][] = [
    [-hw, -hd], [hw, -hd], [-hw, hd], [hw, hd],
    [0, -hd], [0, hd], [-hw, 0], [hw, 0],
  ];
  posts.forEach((o, i) => {
    addBox(p, `${name}-栏杆立柱${i + 1}`, steelMat, cx + o[0], y - 0.45, cz + o[1], 0.05, 0.95, 0.05);
  });
}

export function addPlatform(
  p: THREE.Object3D,
  name: string,
  steelMat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
): void {
  addBox(p, `${name}-铺板`, steelMat, x, y, z, w, 0.12, d);
  addRailRect(p, `${name}-栏杆`, steelMat, x, y + 0.5, z, w, d);
}

export function ringPlatform(
  p: THREE.Object3D,
  name: string,
  gratingMat: THREE.Material,
  beamMat: THREE.Material,
  steelMat: THREE.Material,
  cx: number,
  cy: number,
  cz: number,
  w: number,
  d: number,
  holeR: number,
): void {
  const hw = w / 2;
  const hd = d / 2;
  addBox(p, `${name}-格栅板N`, gratingMat, cx, cy, cz - (hd + holeR) / 2, w, 0.1, hd - holeR);
  addBox(p, `${name}-格栅板S`, gratingMat, cx, cy, cz + (hd + holeR) / 2, w, 0.1, hd - holeR);
  addBox(p, `${name}-格栅板W`, gratingMat, cx - (hw + holeR) / 2, cy, cz, hw - holeR, 0.1, holeR * 2);
  addBox(p, `${name}-格栅板E`, gratingMat, cx + (hw + holeR) / 2, cy, cz, hw - holeR, 0.1, holeR * 2);
  addBox(p, `${name}-内护栏N`, beamMat, cx, cy + 0.3, cz - holeR, holeR * 2 + 0.1, 0.5, 0.05);
  addBox(p, `${name}-内护栏S`, beamMat, cx, cy + 0.3, cz + holeR, holeR * 2 + 0.1, 0.5, 0.05);
  addBox(p, `${name}-内护栏W`, beamMat, cx - holeR, cy + 0.3, cz, 0.05, 0.5, holeR * 2 + 0.1);
  addBox(p, `${name}-内护栏E`, beamMat, cx + holeR, cy + 0.3, cz, 0.05, 0.5, holeR * 2 + 0.1);
  addRailRect(p, `${name}-外栏`, steelMat, cx, cy + 0.55, cz, w, d);
}

export function createSimpleRackGroup(
  parent: THREE.Object3D,
  name: string,
  steelMat: THREE.Material,
  x: number,
  z: number,
  beamY: number,
  halfZ: number,
  height: number,
  beamW = 0.3,
  cw = 0.28,
): THREE.Group {
  const g = grp(name, parent);
  addBox(g, `${name}-立柱1`, steelMat, x, height / 2, z - halfZ, cw, height, cw);
  addBox(g, `${name}-立柱2`, steelMat, x, height / 2, z + halfZ, cw, height, cw);
  addBox(g, `${name}-横梁`, steelMat, x, beamY, z, 0.3, beamW, halfZ * 2 + 0.4);
  return g;
}

export { addCone };
