import * as THREE from 'three';

export const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

const UP = new THREE.Vector3(0, 1, 0);
const X_AXIS = new THREE.Vector3(1, 0, 0);

export function qDir(d: THREE.Vector3): THREE.Quaternion {
  if (d.y > 0.999) return new THREE.Quaternion();
  if (d.y < -0.999) return new THREE.Quaternion().setFromAxisAngle(X_AXIS, Math.PI);
  return new THREE.Quaternion().setFromUnitVectors(UP, d);
}

export function mk(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

export function grp(name: string, parent: THREE.Object3D): THREE.Group {
  const g = new THREE.Group();
  g.name = name;
  parent.add(g);
  return g;
}

export function addBox(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
): THREE.Mesh {
  const m = mk(new THREE.BoxGeometry(w, h, d), mat, name);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addCyl(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rT: number,
  rB: number,
  h: number,
  seg = 16,
  open = false,
): THREE.Mesh {
  const m = mk(new THREE.CylinderGeometry(rT, rB, h, seg, 1, open), mat, name);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addCylX(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  seg = 16,
): THREE.Mesh {
  const m = mk(new THREE.CylinderGeometry(r, r, h, seg), mat, name);
  m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addCylXTaper(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  rT: number,
  rB: number,
  h: number,
  seg = 12,
): THREE.Mesh {
  const m = mk(new THREE.CylinderGeometry(rT, rB, h, seg), mat, name);
  m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addCylZ(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  seg = 16,
): THREE.Mesh {
  const m = mk(new THREE.CylinderGeometry(r, r, h, seg), mat, name);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addSph(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  sx = 1,
  sy = 1,
  sz = 1,
): THREE.Mesh {
  const m = mk(new THREE.SphereGeometry(r, 18, 14), mat, name);
  m.scale.set(sx, sy, sz);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addCone(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  flip = false,
): THREE.Mesh {
  const geo = new THREE.ConeGeometry(r, h, 16);
  if (flip) geo.rotateX(Math.PI);
  const m = mk(geo, mat, name);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addConeM(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  r: number,
  h: number,
  opt?: { seg?: number; rotY?: number; flip?: boolean },
): THREE.Mesh {
  const geo = new THREE.ConeGeometry(r, h, opt?.seg ?? 16);
  if (opt?.rotY) geo.rotateY(opt.rotY);
  if (opt?.flip) geo.rotateX(Math.PI);
  const m = mk(geo, mat, name);
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addTorusY(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  R: number,
  t: number,
): THREE.Mesh {
  const m = mk(new THREE.TorusGeometry(R, t, 10, 28), mat, name);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addTorusX(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  R: number,
  t: number,
): THREE.Mesh {
  const m = mk(new THREE.TorusGeometry(R, t, 10, 28), mat, name);
  m.rotation.y = Math.PI / 2;
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addDisc(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  x: number,
  y: number,
  z: number,
  dir: THREE.Vector3,
  R: number,
): THREE.Mesh {
  const m = mk(new THREE.CylinderGeometry(R, R, 0.14, 16), mat, name);
  m.quaternion.copy(qDir(dir));
  m.position.set(x, y, z);
  p.add(m);
  return m;
}

export function addInclBox(
  p: THREE.Object3D,
  name: string,
  mat: THREE.Material,
  A: THREE.Vector3,
  B: THREE.Vector3,
  w: number,
  h: number,
): THREE.Mesh {
  const dir = B.clone().sub(A);
  const len = dir.length();
  dir.normalize();
  const m = mk(new THREE.BoxGeometry(len, h, w), mat, name);
  m.quaternion.setFromUnitVectors(X_AXIS, dir);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  p.add(m);
  return m;
}

export function addEdges(
  p: THREE.Object3D,
  name: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat?: THREE.LineBasicMaterial,
): THREE.LineSegments {
  const lineMat = mat ?? new THREE.LineBasicMaterial({ color: 0x5fd8ff, transparent: true, opacity: 0.6 });
  const e = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d)), lineMat);
  e.name = name;
  e.position.set(x, y, z);
  p.add(e);
  return e;
}

export function addBldg(
  p: THREE.Object3D,
  name: string,
  x: number,
  z: number,
  w: number,
  h: number,
  d: number,
  wallMat: THREE.Material,
  roofMat: THREE.Material,
  blackMat: THREE.Material,
): void {
  addBox(p, `${name}-墙体`, wallMat, x, h / 2, z, w, h, d);
  addBox(p, `${name}-屋顶`, roofMat, x, h + 0.3, z, w + 1.2, 0.6, d + 1.2);
  const py = h + 0.85;
  const hw = (w + 1.2) / 2;
  const hd = (d + 1.2) / 2;
  addBox(p, `${name}-女儿墙N`, roofMat, x, py, z - hd + 0.15, w + 1.2, 0.5, 0.3);
  addBox(p, `${name}-女儿墙S`, roofMat, x, py, z + hd - 0.15, w + 1.2, 0.5, 0.3);
  addBox(p, `${name}-女儿墙W`, roofMat, x - hw + 0.15, py, z, 0.3, 0.5, d + 0.3);
  addBox(p, `${name}-女儿墙E`, roofMat, x + hw - 0.15, py, z, 0.3, 0.5, d + 0.3);
  addBox(p, `${name}-天窗条`, blackMat, x, py + 0.12, z, w * 0.4, 0.28, Math.min(d * 0.3, 3));
  addBox(p, `${name}-大门`, blackMat, x - w * 0.2, h * 0.18, z + d / 2 + 0.05, w * 0.14, h * 0.36, 0.12);
}

export function addHTank(
  p: THREE.Object3D,
  name: string,
  x: number,
  z: number,
  r: number,
  len: number,
  mat: THREE.Material,
  steelMat: THREE.Material,
  axis: 'x' | 'z' = 'x',
  y?: number,
): void {
  const cy = y ?? 0.7 + r;
  if (axis === 'z') {
    addCylZ(p, `${name}-罐体`, mat, x, cy, z, r, len, 18);
    addBox(p, `${name}-鞍座1`, steelMat, x, 0.7, z - len * 0.28, r * 0.7, 1.4, 0.5);
    addBox(p, `${name}-鞍座2`, steelMat, x, 0.7, z + len * 0.28, r * 0.7, 1.4, 0.5);
  } else {
    addCylX(p, `${name}-罐体`, mat, x, cy, z, r, len, 18);
    addBox(p, `${name}-鞍座1`, steelMat, x - len * 0.28, 0.7, z, 0.5, 1.4, r * 0.7);
    addBox(p, `${name}-鞍座2`, steelMat, x + len * 0.28, 0.7, z, 0.5, 1.4, r * 0.7);
  }
}

export interface PipeRunOptions {
  rings?: boolean;
  ringMat?: THREE.Material;
  flangeMat?: THREE.Material;
  radialSegs?: number;
}

export function pipeRun(
  parent: THREE.Object3D,
  name: string,
  pts: [number, number, number][],
  r: number,
  mat: THREE.Material,
  flangeMat: THREE.Material,
  opt?: PipeRunOptions,
): THREE.Group {
  const g = grp(name, parent);
  const P = pts.map((p) => V(p[0], p[1], p[2]));
  const n = P.length;
  const segs = opt?.radialSegs ?? 10;

  const bend = P.map((p, i) => {
    if (i === 0 || i === n - 1) return 0;
    let b = Math.min(r * 2.2, P[i - 1].distanceTo(p) * 0.45, p.distanceTo(P[i + 1]) * 0.45);
    if (b < r * 1.1) b = 0;
    return b;
  });

  for (let i = 0; i < n - 1; i++) {
    const A = P[i];
    const B = P[i + 1];
    const dir = B.clone().sub(A).normalize();
    const s = A.clone().addScaledVector(dir, bend[i]);
    const e = B.clone().addScaledVector(dir, -bend[i + 1]);
    const len = Math.max(s.distanceTo(e), 0.02);
    const seg = mk(new THREE.CylinderGeometry(r, r, len, segs), mat, `${name}-段${i + 1}`);
    seg.quaternion.copy(qDir(dir));
    seg.position.copy(s).add(e).multiplyScalar(0.5);
    g.add(seg);

    if (opt?.rings && opt.ringMat && len > 6) {
      const nR = Math.floor(len / 6);
      for (let k = 1; k <= nR; k++) {
        const rp = s.clone().addScaledVector(dir, (len * k) / (nR + 1));
        const rm = mk(new THREE.TorusGeometry(r + 0.03, 0.045, 6, 12), opt.ringMat, `${name}-环带${i + 1}-${k}`);
        rm.quaternion.copy(qDir(dir));
        rm.position.copy(rp);
        g.add(rm);
      }
    }

    if (i > 0 && bend[i] > 0.001) {
      const d1 = P[i].clone().sub(P[i - 1]).normalize();
      const d2 = P[i + 1].clone().sub(P[i]).normalize();
      const ax = d2.clone().negate();
      const ay = d1.clone();
      const az = new THREE.Vector3().crossVectors(ax, ay);
      if (az.lengthSq() > 1e-4 && Math.abs(d1.dot(d2)) < 0.95) {
        const el = mk(new THREE.TorusGeometry(bend[i], r, 8, 10, Math.PI / 2), mat, `${name}-弯头${i}`);
        el.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(ax, ay, az));
        el.position.copy(P[i]).addScaledVector(d1, -bend[i]).addScaledVector(d2, bend[i]);
        g.add(el);
      }
    }
  }

  const d0 = P[1].clone().sub(P[0]).normalize();
  addDisc(g, `${name}-法兰进口`, flangeMat, P[0].x, P[0].y, P[0].z, d0, r * 1.85);
  const dL = P[n - 1].clone().sub(P[n - 2]).normalize();
  addDisc(g, `${name}-法兰出口`, flangeMat, P[n - 1].x, P[n - 1].y, P[n - 1].z, dL, r * 1.85);
  return g;
}

export function disposeObject3D(root: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  root.traverse((obj) => {
    const anyObj = obj as THREE.Mesh & THREE.Line & THREE.Points & THREE.Sprite;
    if (anyObj.geometry) {
      geometries.add(anyObj.geometry);
    }
    const mats = Array.isArray(anyObj.material) ? anyObj.material : anyObj.material ? [anyObj.material] : [];
    for (const m of mats) {
      materials.add(m);
      for (const val of Object.values(m as unknown as Record<string, unknown>)) {
        if (val && typeof val === 'object' && (val as THREE.Texture).isTexture) {
          textures.add(val as THREE.Texture);
        }
      }
    }
  });

  textures.forEach((t) => t.dispose());
  materials.forEach((m) => m.dispose());
  geometries.forEach((g) => g.dispose());
}
