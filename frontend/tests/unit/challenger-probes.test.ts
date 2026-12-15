import { describe, expect, it, vi } from 'vitest';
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

import { CompositeDataProvider } from '@/providers/compositeDataProvider';
import type { IDataSourceProvider } from '@/contracts/data-source.contract';
import { buildPlantSubScene } from '@/screens/coal-to-olefins/scene/plant/plantZoneRegistry';
import {
  buildUnitSubScene,
  resolveUnitPickInfo,
} from '@/screens/coal-to-olefins/scene/units/gasification/gasificationPipesAndParticles';
import { PlantHighlightManager } from '@/screens/coal-to-olefins/scene/core/plantHighlight';
import { disposeObject3D } from '@/screens/coal-to-olefins/scene/core/geometryHelpers';
import { createTwinSceneController } from '@/screens/coal-to-olefins/scene/TwinSceneController';
import * as loop from '@/screens/coal-to-olefins/scene/core/sceneLoopAndCameras';
import * as markers from '@/screens/coal-to-olefins/scene/core/sceneMarkers';
import * as factory from '@/screens/coal-to-olefins/scene/plant/plantZoneRegistry';
import * as gasification from '@/screens/coal-to-olefins/scene/units/gasification/gasificationPipesAndParticles';

describe('Challenger Empirical Regression Probes', () => {
  it.each(['factory', 'plant'] as const)('prepares both models on %s mount and reuses them across pages', (initial) => {
    vi.stubGlobal('document', Object.assign(new EventTarget(), { createElement: document.createElement }));
    let frame!: FrameRequestCallback;
    vi.stubGlobal('window', {
      requestAnimationFrame(callback: FrameRequestCallback) { frame = callback; return 1; },
      cancelAnimationFrame: vi.fn(),
    });
    const draws: [THREE.Camera, boolean][] = [];
    let scissored = false;
    vi.spyOn(loop, 'createSceneRenderer').mockReturnValue({
      domElement: new EventTarget(), shadowMap: {}, info: { render: {}, memory: {} }, dispose: vi.fn(),
      getScissor: () => new THREE.Vector4(0, 0, 640, 480), setScissor: vi.fn(),
      getScissorTest: () => scissored, setScissorTest: (value: boolean) => { scissored = value; },
      render: (_scene: THREE.Scene, camera: THREE.Camera) => draws.push([camera, scissored]),
    } as unknown as THREE.WebGLRenderer);
    const plantCamera = new THREE.PerspectiveCamera();
    const unitCamera = new THREE.OrthographicCamera();
    vi.spyOn(loop, 'createSceneCamerasAndControls').mockReturnValue({
      plantCamera, unitCamera,
      controls: Object.assign(new EventTarget(), { target: new THREE.Vector3(), update: vi.fn(), dispose: vi.fn() }),
    } as unknown as ReturnType<typeof loop.createSceneCamerasAndControls>);
    const buildFactory = vi.spyOn(factory, 'buildPlantSubScene');
    const buildPlant = vi.spyOn(gasification, 'buildUnitSubScene');
    const anchors = vi.spyOn(markers, 'equipmentAnchors');
    const controller = createTwinSceneController({ projectEquipment: true });
    try {
      controller.setFocus(initial);
      controller.mount({ clientWidth: 640, clientHeight: 480 } as HTMLElement);
      expect(buildFactory).toHaveBeenCalledOnce();
      expect(buildPlant).toHaveBeenCalledOnce();
      expect(anchors).not.toHaveBeenCalled();
      frame(100);
      frame(200);
      expect(draws).toEqual(initial === 'factory'
        ? [[unitCamera, true], [plantCamera, false], [plantCamera, false]]
        : [[unitCamera, false], [unitCamera, false]]);
      controller.setFocus('unit', 'gas');
      controller.setFocus('factory');
      controller.setFocus('plant');
      controller.setFocus('unit', 'flash');
      expect(buildFactory).toHaveBeenCalledOnce();
      expect(buildPlant).toHaveBeenCalledOnce();
      expect(anchors).toHaveBeenCalledOnce();
    } finally {
      controller.dispose();
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });

  it('StrictMode mount -> unmount-before-resolve -> remount must keep remounted OPC stream alive', async () => {
    const activeConnections = new Set<number>();
    let seq = 0;
    const mockProv: IDataSourceProvider = {
      kind: 'mock',
      async subscribeOpc() {
        const id = ++seq;
        await new Promise((r) => setTimeout(r, 20));
        activeConnections.add(id);
        return async () => {
          activeConnections.delete(id);
        };
      },
      queryHistory: vi.fn(),
      fetchWarnings: vi.fn(),
      triggerWarning: vi.fn(),
      recoverWarnings: vi.fn(),
      fetchAgentRun: vi.fn(),
      askAgent: vi.fn(),
    };
    const composite = new CompositeDataProvider({ mock: mockProv, real: mockProv });

    let mounted1 = true;
    let stop1: (() => Promise<void>) | null = null;
    const p1 = composite.startOpcStream([302], [1001]).then((stop) => {
      if (mounted1) stop1 = stop;
      else return stop();
    });

    mounted1 = false;
    if (stop1) await (stop1 as () => Promise<void>)();

    let mounted2 = true;
    let stop2: (() => Promise<void>) | null = null;
    const p2 = composite.startOpcStream([302], [1001]).then((stop) => {
      if (mounted2) stop2 = stop;
      else return stop();
    });

    await Promise.all([p1, p2]);
    await new Promise((r) => setTimeout(r, 30));

    try {
      expect(activeConnections.size).toBe(1);
    } finally {
      if (stop2) await (stop2 as () => Promise<void>)();
    }
  });

  it('mock-server opcSimulator.getSnapshot with explicit empty subscription filters returns 0 tags', async () => {
    const { createFaultInjector } = await import('../../../mock-server/faultInjector.mjs');
    const { createOpcSimulator } = await import('../../../mock-server/opcSimulator.mjs');
    const sim = createOpcSimulator(createFaultInjector());

    const all = sim.getSnapshot({});
    expect(all.values.length).toBeGreaterThan(0);

    const emptySub = sim.getSnapshot({ assetIds: [], tagIds: [] });
    expect(emptySub.values).toHaveLength(0);
  });

  it('R1201 internal cutaway range must overlap the unit Z bounds (~ -12.6 to -7.4)', () => {
    const unit = buildUnitSubScene();
    const r1201Obj = unit.scene.getObjectByName('R1201-SHELL外壳')!;
    const r1201Box = new THREE.Box3().setFromObject(r1201Obj);
    const { clip: defaultVal, slider: [min, max] } = unit.devs.R1201;
    disposeObject3D(unit.scene);
    unit.dispose();

    // Plane is (0, 0, -1) => clips z > clipZ, so defaultVal must fall inside R1201 Z bounds
    expect(defaultVal).toBeGreaterThan(r1201Box.min.z);
    expect(defaultVal).toBeLessThan(r1201Box.max.z);
    expect(min).toBeLessThanOrEqual(r1201Box.min.z + 1);
    expect(max).toBeGreaterThanOrEqual(r1201Box.max.z - 1);
  });

  it('Plant & Unit scenes stay within <=150 factory drawables, preserve R1201/T1301/X1301 picking, and dispose cleanly', () => {
    const plant = buildPlantSubScene();
    let visibleDrawables = 0;
    const visiblePickableEquips = new Set<string>();

    const isAncestorVisible = (obj: THREE.Object3D): boolean => {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    plant.scene.traverse((o) => {
      if (!isAncestorVisible(o)) return;
      if ((o as THREE.InstancedMesh).isInstancedMesh || (o as THREE.LineSegments).isLineSegments) {
        visibleDrawables++;
      } else if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        if (m.material && !(m.material as THREE.Material).visible) return;
        visibleDrawables++;
      }
    });

    for (const p of plant.plantPickables) {
      if (p.userData.eoEquipCode) {
        visiblePickableEquips.add(String(p.userData.eoEquipCode));
      }
    }

    const hl = new PlantHighlightManager();
    hl.emphasize(plant, 'plant');
    hl.emphasize(plant, 'gas');
    hl.clear(plant);
    hl.dispose();

    disposeObject3D(plant.scene);
    plant.dispose();

    expect(visibleDrawables).toBeLessThanOrEqual(150);
    expect(visiblePickableEquips.has('R1201')).toBe(true);
    expect(visiblePickableEquips.has('T1301')).toBe(true);
    expect(visiblePickableEquips.has('X1301')).toBe(true);

    const unit = buildUnitSubScene();
    const unitEquips = new Set<string>();
    unit.scene.traverse((o) => {
      if ((o as THREE.Mesh).isMesh || (o as THREE.InstancedMesh).isInstancedMesh) {
        const info = resolveUnitPickInfo(o, unit.scene);
        if (info) unitEquips.add(info.equipCode);
      }
    });

    disposeObject3D(unit.scene);
    unit.dispose();

    expect(unitEquips.has('R1201')).toBe(true);
    expect(unitEquips.has('T1301')).toBe(true);
    expect(unitEquips.has('X1301')).toBe(true);
  });
});
