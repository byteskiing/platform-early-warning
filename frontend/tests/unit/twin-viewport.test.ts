import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ITwinSceneController, TwinSceneCallbacks } from '@/contracts/scene-controller.contract';
import { bindTwinViewport, CONTEXT_RESTORE_TIMEOUT_MS } from '@/screens/coal-to-olefins/components/useTwinViewport';
import { isMarkerInBounds } from '@/screens/coal-to-olefins/components/markerProjection';
import { MAX_BACKING_DIM, resolveSafePixelRatio, syncCamerasViewport } from '@/screens/coal-to-olefins/scene/core/sceneStateSync';

it('keeps edge labels in a tall viewport but hides distant or occluded anchors', () => {
  const sulfur = { id: 'plant-sulfur', xRatio: 1.015, yRatio: 0.6, visible: true };
  expect(isMarkerInBounds(sulfur)).toBe(true);
  expect(isMarkerInBounds({ ...sulfur, xRatio: -0.04 })).toBe(true);
  expect(isMarkerInBounds({ ...sulfur, xRatio: 1.06 })).toBe(false);
  expect(isMarkerInBounds({ ...sulfur, visible: false })).toBe(false);
  expect(isMarkerInBounds(undefined)).toBe(false);
});

function setup(width = 600) {
  const host = Object.assign(new EventTarget(), { clientWidth: width, clientHeight: 400 });
  let measure!: () => void;
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { measure = callback; }
    observe() {}
    disconnect = disconnect;
  });
  const controller = {
    mount: vi.fn(), dispose: vi.fn(), resize: vi.fn(), setPaused: vi.fn(), setFocus: vi.fn(),
    setHazardActive: vi.fn(), setHoveredTarget: vi.fn(), setEquipmentInspection: vi.fn(),
    focusCameraPreset: vi.fn(), setLayerVisibility: vi.fn(), resetView: vi.fn(), getStats: vi.fn(),
  } satisfies ITwinSceneController;
  const create = vi.fn((_events: TwinSceneCallbacks) => controller);
  const options = {
    active: true, level: 'factory' as const, hazardActive: false,
    onSelectUnit: vi.fn(), onReady: vi.fn(), onRenderError: vi.fn(),
  };
  const binding = bindTwinViewport(host as HTMLElement, options, create);
  return { host, measure, disconnect, controller, create, options, binding };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('TwinScene viewport', () => {
  it('applies only the last input before ready and keeps one controller for resize and parent updates', () => {
    const { host, measure, disconnect, controller, create, options, binding } = setup(0);
    measure();
    const unit = { ...options, level: 'unit', unitId: 'flash', onSelectUnit: vi.fn() } as const;
    binding.update({ ...unit, unitId: 'gas' });
    binding.update(unit);
    expect(create).not.toHaveBeenCalled();
    host.clientWidth = 800;
    measure();
    measure();
    expect(controller.setFocus).toHaveBeenCalledBefore(controller.mount);
    expect(controller.setHazardActive).toHaveBeenCalledBefore(controller.mount);
    expect(controller.mount).toHaveBeenCalledOnce();
    expect(controller.resize).toHaveBeenCalledOnce();
    expect(options.onReady).toHaveBeenCalledOnce();
    expect(controller.setFocus).toHaveBeenCalledExactlyOnceWith('unit', 'flash');
    binding.update({ ...unit, hazardActive: true });
    create.mock.calls[0][0].onSelectUnit?.('water');
    expect(unit.onSelectUnit).toHaveBeenCalledWith('water');
    expect(options.onSelectUnit).not.toHaveBeenCalled();
    expect(controller.setFocus).toHaveBeenCalledOnce();
    expect(controller.setHazardActive).toHaveBeenLastCalledWith(true);
    binding.release();
    binding.release();
    measure();
    expect(disconnect).toHaveBeenCalledOnce();
    expect(controller.dispose).toHaveBeenCalledOnce();
    expect(create).toHaveBeenCalledOnce();
  });

  it('does not lose updates while paused or collapsed, and resumes without replaying commands', () => {
    const { host, controller, measure, binding, options } = setup();
    measure();
    host.clientHeight = 0;
    measure();
    binding.update({ ...options, active: false });
    expect(controller.setPaused).toHaveBeenCalledExactlyOnceWith(true);
    expect(binding.controller).toBeUndefined();
    host.clientHeight = 200;
    measure();
    binding.update({ ...options, level: 'plant', active: false });
    expect(controller.setFocus).toHaveBeenCalledOnce();
    binding.update({ ...options, level: 'plant' });
    expect(controller.setFocus).toHaveBeenLastCalledWith('plant', undefined);
    expect(controller.setPaused).toHaveBeenLastCalledWith(false);
    expect(controller.resetView).not.toHaveBeenCalled();
    expect(controller.mount).toHaveBeenCalledOnce();
    expect(options.onReady).toHaveBeenCalledOnce();
    binding.release();
  });

  it.each(['mount', 'frame', 'context'])('releases resources and reports a %s failure once', (kind) => {
    vi.useFakeTimers();
    const { host, controller, create, options, measure, binding } = setup();
    if (kind === 'mount') controller.mount.mockImplementation(() => { throw new Error('WebGL unavailable'); });
    measure();
    if (kind === 'frame') create.mock.calls[0][0].onRenderError?.(new Error('Render failed'));
    const lost = new Event('webglcontextlost', { cancelable: true });
    host.dispatchEvent(lost);
    if (kind === 'context') {
      expect(lost.defaultPrevented).toBe(true);
      expect(controller.setPaused).toHaveBeenCalledWith(true);
      vi.advanceTimersByTime(CONTEXT_RESTORE_TIMEOUT_MS);
    }
    binding.release();
    measure();
    expect(controller.dispose).toHaveBeenCalledOnce();
    expect(options.onRenderError).toHaveBeenCalledOnce();
    expect(options.onReady).toHaveBeenCalledTimes(kind === 'mount' ? 0 : 1);
    expect(binding.controller).toBeUndefined();
  });

  it('pauses on webglcontextlost and resumes without error on webglcontextrestored', () => {
    vi.useFakeTimers();
    const { host, controller, options, measure, binding } = setup();
    measure();
    const lost = new Event('webglcontextlost', { cancelable: true });
    host.dispatchEvent(lost);
    expect(lost.defaultPrevented).toBe(true);
    expect(controller.setPaused).toHaveBeenLastCalledWith(true);
    expect(options.onRenderError).not.toHaveBeenCalled();

    host.dispatchEvent(new Event('webglcontextrestored'));
    vi.advanceTimersByTime(CONTEXT_RESTORE_TIMEOUT_MS * 2);
    expect(controller.resize).toHaveBeenCalled();
    expect(controller.setPaused).toHaveBeenLastCalledWith(false);
    expect(controller.dispose).not.toHaveBeenCalled();
    expect(options.onRenderError).not.toHaveBeenCalled();
    binding.release();
  });

  it('updates renderer pixelRatio on resize and skips redundant buffer-clearing resizes', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    const container = { clientWidth: 1400, clientHeight: 900 } as HTMLElement;
    let currentDpr = 1;
    const domElement = { width: 1400, height: 900 };
    const setPixelRatio = vi.fn((dpr: number) => { currentDpr = dpr; });
    const setSize = vi.fn((w: number, h: number) => {
      domElement.width = Math.floor(w * currentDpr);
      domElement.height = Math.floor(h * currentDpr);
    });
    const renderer = {
      domElement,
      getPixelRatio: () => currentDpr,
      setPixelRatio,
      setSize,
    } as unknown as THREE.WebGLRenderer;
    const plantCamera = new THREE.PerspectiveCamera(38, 1, 10, 3000);
    const unitCamera = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 900);

    expect(syncCamerasViewport(container, renderer, plantCamera, unitCamera, 108)).toBe(true);
    expect(setPixelRatio).toHaveBeenCalledExactlyOnceWith(1.5);
    expect(setPixelRatio).toHaveBeenCalledBefore(setSize);
    expect(setSize).toHaveBeenCalledExactlyOnceWith(1400, 900, false);
    expect(plantCamera.aspect).toBeCloseTo(1400 / 900);

    expect(syncCamerasViewport(container, renderer, plantCamera, unitCamera, 108)).toBe(false);
    expect(setPixelRatio).toHaveBeenCalledOnce();
    expect(setSize).toHaveBeenCalledOnce();
  });

  it('clamps oversized backing buffers and skips resize while WebGL context is lost', () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    expect(resolveSafePixelRatio(5000, 2000)).toBeCloseTo(MAX_BACKING_DIM / 5000);

    const setPixelRatio = vi.fn();
    const setSize = vi.fn();
    const lostRenderer = {
      domElement: { width: 800, height: 600 },
      getPixelRatio: () => 1,
      setPixelRatio,
      setSize,
      getContext: () => ({ isContextLost: () => true, MAX_RENDERBUFFER_SIZE: 0x84e8, getParameter: () => 2048 }),
    } as unknown as THREE.WebGLRenderer;
    const container = { clientWidth: 1000, clientHeight: 800 } as HTMLElement;
    const plantCamera = new THREE.PerspectiveCamera(38, 1, 10, 3000);
    const unitCamera = new THREE.OrthographicCamera(-50, 50, 50, -50, 1, 900);

    expect(syncCamerasViewport(container, lostRenderer, plantCamera, unitCamera, 108)).toBe(false);
    expect(setPixelRatio).not.toHaveBeenCalled();
    expect(setSize).not.toHaveBeenCalled();
  });
});
