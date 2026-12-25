import { useLayoutEffect, useRef, type RefObject } from 'react';
import type {
  CreateTwinSceneController,
  GasificationUnitId,
  ITwinSceneController,
  TwinFocusLevel,
  TwinSceneCallbacks,
} from '../../../contracts/scene-controller.contract';
import { createTwinSceneController } from '../scene/TwinSceneController';

interface ViewportOptions extends TwinSceneCallbacks {
  active: boolean;
  level: TwinFocusLevel;
  unitId?: GasificationUnitId;
  hazardActive: boolean;
  onReady?: () => void;
}

export const CONTEXT_RESTORE_TIMEOUT_MS = 3000;

/** Keep a single controller for the lifetime of the host, including hidden tabs and zero-sized panels. */
export function bindTwinViewport(
  host: HTMLElement,
  initial: ViewportOptions,
  create: CreateTwinSceneController = createTwinSceneController,
) {
  let current = initial;
  let applied: ViewportOptions | undefined;
  let controller: ITwinSceneController | undefined;
  let paused = false;
  let contextLost = false;
  let contextLostTimer: ReturnType<typeof setTimeout> | undefined;
  let measured = false;
  let disposed = false;

  const clearContextTimer = () => {
    if (contextLostTimer !== undefined) {
      clearTimeout(contextLostTimer);
      contextLostTimer = undefined;
    }
  };

  const release = () => {
    if (disposed) return;
    disposed = true;
    clearContextTimer();
    observer.disconnect();
    host.removeEventListener('webglcontextlost', onContextLost, true);
    host.removeEventListener('webglcontextrestored', onContextRestored, true);
    controller?.dispose();
    controller = undefined;
  };

  const fail = (error: unknown) => {
    if (disposed) return;
    release();
    if (!current.onRenderError) throw error;
    current.onRenderError(error);
  };
  const onContextLost = (event: Event) => {
    if (disposed) return;
    event.preventDefault();
    contextLost = true;
    if (controller && !paused) {
      paused = true;
      controller.setPaused(true);
    }
    clearContextTimer();
    contextLostTimer = setTimeout(() => {
      fail(new Error('WebGL 上下文已丢失，请重新加载场景'));
    }, CONTEXT_RESTORE_TIMEOUT_MS);
  };
  const onContextRestored = () => {
    if (disposed) return;
    clearContextTimer();
    contextLost = false;
    sync(true);
  };

  const sync = (resize: boolean) => {
    if (disposed || !measured || contextLost) return;
    try {
      if (!current.active || !host.clientWidth || !host.clientHeight) {
        if (controller && !paused) {
          paused = true;
          controller.setPaused(true);
        }
        return;
      }
      if (!controller) {
        controller = create({
          projectEquipment: current.projectEquipment,
          onMarkersProjected: (coords) => current.onMarkersProjected?.(coords),
          onSelectPlant: (id) => current.onSelectPlant?.(id),
          onSelectUnit: (id) => current.onSelectUnit?.(id),
          onPickEquipment: (event) => current.onPickEquipment?.(event),
          onStatsUpdate: (stats) => current.onStatsUpdate?.(stats),
          onRenderError: fail,
        });
      } else if (resize || paused) {
        controller.resize();
      }
      if (current.level !== applied?.level || current.unitId !== applied?.unitId) {
        controller.setFocus(current.level, current.unitId);
      }
      if (current.hazardActive !== applied?.hazardActive) {
        controller.setHazardActive(current.hazardActive);
      }
      // Apply initial inputs before mounting to avoid a second camera and visibility update.
      if (!applied) controller.mount(host);
      if (paused) {
        paused = false;
        controller.setPaused(false);
      }
      const firstFrame = !applied;
      applied = current;
      if (firstFrame) current.onReady?.();
    } catch (error) {
      fail(error);
    }
  };

  const observer = new ResizeObserver(() => {
    measured = true;
    sync(true);
  });
  observer.observe(host);
  host.addEventListener('webglcontextlost', onContextLost, true);
  host.addEventListener('webglcontextrestored', onContextRestored, true);
  return {
    get controller() { return paused ? undefined : controller; },
    update(next: ViewportOptions) {
      const changed = current.active !== next.active || current.level !== next.level ||
        current.unitId !== next.unitId || current.hazardActive !== next.hazardActive;
      current = next;
      if (changed) sync(false);
    },
    release,
  };
}

export function useTwinViewport(host: RefObject<HTMLDivElement | null>, options: ViewportOptions) {
  const binding = useRef<ReturnType<typeof bindTwinViewport> | null>(null);
  useLayoutEffect(() => {
    if (host.current && !binding.current) binding.current = bindTwinViewport(host.current, options);
    else binding.current?.update(options);
  });
  useLayoutEffect(() => () => {
    binding.current?.release();
    binding.current = null;
  }, []);
  return binding;
}
