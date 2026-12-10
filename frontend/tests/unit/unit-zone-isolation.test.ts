import { describe, expect, it } from 'vitest';
import * as THREE from 'three';

if (typeof document === 'undefined') {
  (globalThis as unknown as Record<string, unknown>).document = {
    createElement(tag: string) {
      if (tag === 'canvas') {
        return {
          width: 64,
          height: 64,
          getContext() {
            return {
              createLinearGradient: () => ({ addColorStop: () => undefined }),
              createRadialGradient: () => ({ addColorStop: () => undefined }),
              fillRect: () => undefined,
              clearRect: () => undefined,
              fillStyle: '',
            };
          },
        };
      }
      return {};
    },
  };
}

import { buildUnitSubScene } from '@/screens/coal-to-olefins/scene/units/gasification/gasificationPipesAndParticles';
import { UNIT_ZONE_CAMERAS } from '@/screens/coal-to-olefins/scene/units/gasification/unitZoneIsolation';
import { UNIT_ISO_DIR } from '@/screens/coal-to-olefins/scene/core/sceneLoopAndCameras';
import { applySubSceneVisibility } from '@/screens/coal-to-olefins/scene/core/sceneStateSync';
import { disposeObject3D } from '@/screens/coal-to-olefins/scene/core/geometryHelpers';
import type { SceneLayerVisibility } from '@/contracts/scene-controller.contract';

const ALL_LAYERS: SceneLayerVisibility = {
  equipment: true,
  pipeline: true,
  steel: true,
  pads: true,
  flow: true,
  hazard: true,
};

function visibleByName(unit: ReturnType<typeof buildUnitSubScene>, name: string): boolean | undefined {
  const obj = unit.scene.getObjectByName(name);
  if (!obj) return undefined;
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (!cur.visible) return false;
    cur = cur.parent;
  }
  return true;
}

describe('Gasification unit zone isolation', () => {
  it('tags every scene-level group with a zone following the six-zone layout', () => {
    const unit = buildUnitSubScene();
    try {
      const expected: Record<string, string> = {
        'R1201-SHELL外壳': 'gas',
        'T1301-SHELL外壳': 'gas',
        'V1303高压闪蒸罐': 'flash',
        'M-01磨机': 'coal',
        'V-01煤浆槽': 'slurry',
        'R-02变换炉': 'shift',
        'V1403澄清池': 'water',
        'ZONE-气化区': 'gas',
        'ZONE-闪蒸区': 'flash',
        'V1206锁斗冲洗水罐': 'gas',
        'V1207A锁斗': 'gas',
        'V1208A渣斗': 'gas',
        'PIPE-氧气线': 'gas',
        'V1210氧气缓冲罐': 'common',
        'UF-ROAD-01-环形道路': 'common',
      };
      for (const [name, zone] of Object.entries(expected)) {
        const obj = unit.scene.getObjectByName(name);
        expect(obj, name).toBeTruthy();
        expect(obj!.userData.eoZone, name).toBe(zone);
      }
      // 合并容器内的网格必须携带分区标记，否则无法按分区隐藏
      const pipeZones = new Set(
        unit.binPipe.children.map((m) => m.userData.eoZone as string),
      );
      expect(pipeZones.size).toBeGreaterThan(1);
      unit.scene.children.forEach((child) => {
        expect(typeof child.userData.eoZone, child.name).toBe('string');
      });
    } finally {
      disposeObject3D(unit.scene);
      unit.dispose();
    }
  });

  it('entering the gasification unit shows only the gas zone (R1201+T1301) and hides surrounding zones', () => {
    const unit = buildUnitSubScene();
    try {
      applySubSceneVisibility(null, unit, ALL_LAYERS, false, false, null, 'gas');
      expect(visibleByName(unit, 'R1201-SHELL外壳')).toBe(true);
      expect(visibleByName(unit, 'T1301-SHELL外壳')).toBe(true);
      // 锁斗/渣斗走廊已并入气化分区（分区向中心扩张）
      expect(visibleByName(unit, 'V1207A锁斗')).toBe(true);
      expect(visibleByName(unit, 'V1206锁斗冲洗水罐')).toBe(true);
      expect(visibleByName(unit, 'ZONE-气化区')).toBe(true);
      // 周围其他单元（分区）隐藏
      expect(visibleByName(unit, 'V1303高压闪蒸罐')).toBe(false);
      expect(visibleByName(unit, 'M-01磨机')).toBe(false);
      expect(visibleByName(unit, 'V-01煤浆槽')).toBe(false);
      expect(visibleByName(unit, 'R-02变换炉')).toBe(false);
      expect(visibleByName(unit, 'V1403澄清池')).toBe(false);
      expect(visibleByName(unit, 'ZONE-闪蒸区')).toBe(false);
      // 除气化分区外，其他地面设备（common）不保留
      expect(visibleByName(unit, 'V1210氧气缓冲罐')).toBe(false);
      expect(visibleByName(unit, 'X1201氧气消音器')).toBe(false);
      // 场景设施（地坪/道路/界区围栏等）保持可见
      expect(visibleByName(unit, 'UF-ROAD-01-环形道路')).not.toBe(false);
      // 灯光不参与分区过滤，避免场景失去光照
      unit.scene.children.forEach((child) => {
        if ((child as THREE.Light).isLight) expect(child.visible, child.type).toBe(true);
      });
    } finally {
      disposeObject3D(unit.scene);
      unit.dispose();
    }
  });

  it('steel layer off hides steel frames/racks but keeps equipment and pipelines visible', () => {
    const unit = buildUnitSubScene();
    try {
      applySubSceneVisibility(null, unit, { ...ALL_LAYERS, steel: false }, false, false, null, 'gas');
      // 设备与管线保留
      expect(visibleByName(unit, 'R1201-SHELL外壳')).toBe(true);
      const gasPipe = unit.binPipe.children.find((m) => m.userData.eoZone === 'gas') as THREE.Mesh;
      expect(gasPipe).toBeTruthy();
      expect(gasPipe.visible).toBe(true);
      // 钢架（气化框架/管架合并网格）隐藏
      const steelMesh = unit.binSteel.children.find((m) => m.userData.eoZone === 'gas') as THREE.Mesh;
      expect(steelMesh).toBeTruthy();
      expect(steelMesh.visible).toBe(false);
      // 界区围栏等场景设施（站点分桶）不受钢架图层影响
      const siteMesh = unit.binStru.children.find((m) => m.userData.eoZone === 'common') as THREE.Mesh;
      expect(siteMesh).toBeTruthy();
      expect(siteMesh.visible).toBe(true);
      // 恢复钢架图层后重新可见
      applySubSceneVisibility(null, unit, ALL_LAYERS, false, false, null, 'gas');
      expect(steelMesh.visible).toBe(true);
    } finally {
      disposeObject3D(unit.scene);
      unit.dispose();
    }
  });

  it('plant level (no isolation) keeps all six zones visible', () => {
    const unit = buildUnitSubScene();
    try {
      applySubSceneVisibility(null, unit, ALL_LAYERS, false, false, null, null);
      expect(visibleByName(unit, 'V1303高压闪蒸罐')).toBe(true);
      expect(visibleByName(unit, 'M-01磨机')).toBe(true);
      expect(visibleByName(unit, 'R-02变换炉')).toBe(true);
      expect(visibleByName(unit, 'V1403澄清池')).toBe(true);
      expect(visibleByName(unit, 'ZONE-磨煤区')).toBe(true);
    } finally {
      disposeObject3D(unit.scene);
      unit.dispose();
    }
  });

  it('zone isolation clips zone materials to the zone prism but keeps common materials unclipped', () => {
    const unit = buildUnitSubScene();
    try {
      applySubSceneVisibility(null, unit, ALL_LAYERS, false, false, null, 'gas');
      // 气化分区合并网格的材质应携带 4 个分区包围盒裁剪平面（超界管线在边界截断）
      const gasPipe = unit.binPipe.children.find((m) => m.userData.eoZone === 'gas') as THREE.Mesh;
      expect(gasPipe).toBeTruthy();
      expect(gasPipe.material.clippingPlanes).toHaveLength(4);
      // 公共跨区管线同样截断到分区棱柱内
      const commonPipe = unit.binPipe.children.find((m) => m.userData.eoZone === 'common') as THREE.Mesh;
      expect(commonPipe).toBeTruthy();
      expect(commonPipe.material.clippingPlanes).toHaveLength(4);
      // 公共钢构/地坪（SITE 设施）不被裁剪
      const commonMesh = [...unit.binStru.children, ...unit.binPipe.children].find(
        (m) => m.userData.eoZone === 'common' && !/^PIPE/.test(m.name),
      ) as THREE.Mesh | undefined;
      expect(commonMesh).toBeTruthy();
      const commonMat = Array.isArray(commonMesh!.material) ? commonMesh!.material[0] : commonMesh!.material;
      expect(commonMat.clippingPlanes).toBeNull();
      // 退出隔离后全部还原
      applySubSceneVisibility(null, unit, ALL_LAYERS, false, false, null, null);
      expect(gasPipe.material.clippingPlanes).toBeNull();
    } finally {
      disposeObject3D(unit.scene);
      unit.dispose();
    }
  });

  it('zone cameras frame their zone content inside the orthographic frustum', () => {
    const aspect = 16 / 9;
    const FRUSTUM = 108;
    const anchors: Record<keyof typeof UNIT_ZONE_CAMERAS, [number, number, number]> = {
      gas: [0, 30, -10],
      slurry: [-30, 5, -14],
      coal: [-27, 4, 22],
      flash: [0, 3, 14],
      shift: [30, 7, -16],
      water: [36, 3, 18],
    };
    (Object.keys(UNIT_ZONE_CAMERAS) as Array<keyof typeof UNIT_ZONE_CAMERAS>).forEach((id) => {
      const cam = UNIT_ZONE_CAMERAS[id];
      const camera = new THREE.OrthographicCamera(
        (-FRUSTUM * aspect) / 2,
        (FRUSTUM * aspect) / 2,
        FRUSTUM / 2,
        -FRUSTUM / 2,
        1,
        900,
      );
      const target = new THREE.Vector3(...cam.target);
      camera.position.copy(target).addScaledVector(UNIT_ISO_DIR, cam.dist);
      camera.zoom = cam.zoom;
      camera.lookAt(target);
      camera.updateMatrixWorld();
      camera.updateProjectionMatrix();
      const p = new THREE.Vector3(...anchors[id]).project(camera);
      expect(Math.abs(p.x), `${id} x`).toBeLessThanOrEqual(1);
      expect(Math.abs(p.y), `${id} y`).toBeLessThanOrEqual(1);
    });
  });
});
