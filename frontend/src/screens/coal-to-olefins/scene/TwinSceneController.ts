import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { EquipmentInspectionMode, GasificationUnitId, ITwinSceneController, SceneLayerVisibility,
  SceneTelemetryStats, TwinFocusLevel, TwinSceneCallbacks } from '../../../contracts/scene-controller.contract';
import { PlantHighlightManager } from './core/plantHighlight';
import { UnitHighlightManager, applySceneEmphasis } from './core/sceneEmphasis';
import {
  HOME_DIST, HOME_TARGET, UNIT_FRUSTUM, applyCameraForFocus, applyUnitCameraPreset,
  createSceneCamerasAndControls, createSceneRenderer, nextIdleFrameDeadline,
  stepPlantSceneFrame, stepUnitSceneFrame, warmUnitOverview,
} from './core/sceneLoopAndCameras';
import { computeProjectedMarkers, equipmentAnchors } from './core/sceneMarkers';
import { resolveSceneClick, resolveSceneHover } from './core/scenePicking';
import { applySubSceneVisibility, disposeTwinResources, readSceneStats, syncCamerasViewport } from './core/sceneStateSync';
import { PlantSubScene, buildPlantSubScene } from './plant/plantZoneRegistry';
import { UNIT_CAMERA_PRESETS, UnitCameraPreset, UnitSubScene, buildUnitSubScene } from './units/gasification/gasificationPipesAndParticles';
import { UNIT_ZONE_CAMERAS } from './units/gasification/unitZoneIsolation';

export function createTwinSceneController(callbacks: TwinSceneCallbacks): ITwinSceneController {
  let container: HTMLElement | null = null;
  let renderer: THREE.WebGLRenderer | null = null;
  let controls: OrbitControls | null = null;
  let plantCamera: THREE.PerspectiveCamera | null = null;
  let unitCamera: THREE.OrthographicCamera | null = null;
  let plant: PlantSubScene | null = null;
  let unit: UnitSubScene | null = null;
  const plantHighlight = new PlantHighlightManager();
  const unitHighlight = new UnitHighlightManager();

  let equipment: Map<string, THREE.Vector3> | undefined;
  let rafId: number | null = null;

  let focusLevel: TwinFocusLevel = 'factory';
  let selectedUnit: GasificationUnitId = 'gas';
  let hazardActive = false;
  let userPaused = false;
  let disposed = false;
  let unitDetailLod = false;
  let warmupStage: 0 | 1 | 2 = 0;

  const layers: SceneLayerVisibility = {
    equipment: true,
    pipeline: true,
    steel: true,
    pads: false,
    flow: true,
    hazard: true,
  };

  let focusing = false;
  const goalTarget = HOME_TARGET.clone();
  let goalDist = HOME_DIST;

  let lastInteractionAt = 0;
  let lastRenderAt = 0;
  let idleFrameDeadline = 0;
  let lastStatsEmitAt = 0;
  let fpsFrameCount = 0;
  let fpsWindowStart: number | null = null;
  let currentFps = 0;
  let elapsed = 0;

  let hoveredTarget: string | null = null;
  let controlsInteracting = false;
  let hoverDirty = false;
  let anchorsDirty = true;
  let lastMarkerSig = '';
  let pointerDownXY: [number, number] | null = null;
  const hoverPointer = new THREE.Vector2();
  const mouseNDC = new THREE.Vector2(-2, -2);
  const raycaster = new THREE.Raycaster();

  let stats = readSceneStats(null, 0, false, false);
  const emitStats = () => {
    stats = readSceneStats(renderer, currentFps, userPaused || document.hidden, disposed);
    callbacks.onStatsUpdate?.({ ...stats });
  };

  const syncVisibility = () => {
    applySubSceneVisibility(plant, unit, layers, hazardActive, unitDetailLod, renderer, focusLevel === 'unit' ? selectedUnit : null);
  };

  const applyEmphasisForLevel = () => {
    applySceneEmphasis(plant, unit, plantHighlight, unitHighlight, focusLevel, hoveredTarget);
  };

  const projectMarkers = () => {
    if (!callbacks.onMarkersProjected) return;
    const activeCam = focusLevel === 'factory' ? plantCamera : unitCamera;
    if (!activeCam) return;
    const coords = computeProjectedMarkers(focusLevel, activeCam, equipment);
    const sig = JSON.stringify(coords);
    if (anchorsDirty || sig !== lastMarkerSig) {
      lastMarkerSig = sig;
      anchorsDirty = false;
      callbacks.onMarkersProjected(coords);
    }
  };

  const renderFrame = (now: number) => {
    try { drawFrame(now); } catch (error) {
      stopLoop();
      if (!callbacks.onRenderError) throw error;
      callbacks.onRenderError(error);
    }
  };
  const drawFrame = (now: number) => {
    if (disposed || userPaused || document.hidden) {
      rafId = null;
      return;
    }
    rafId = window.requestAnimationFrame(renderFrame);

    const isActive = focusing || now - lastInteractionAt < 400;
    const nextDeadline = nextIdleFrameDeadline(now, isActive ? 0 : idleFrameDeadline);
    if (nextDeadline === null) return;
    idleFrameDeadline = nextDeadline;

    const dt = lastRenderAt > 0 ? Math.min((now - lastRenderAt) / 1000, 0.1) : 0.016;
    lastRenderAt = now;
    elapsed += dt;

    if (hoverDirty && !controlsInteracting && renderer) {
      hoverDirty = false;
      updateMouseNDC(hoverPointer.x, hoverPointer.y);
      const res = resolveSceneHover(
        focusLevel, mouseNDC, raycaster, renderer, plant, unit, plantCamera, unitCamera, hoveredTarget,
      );
      if (res.hoveredTarget !== hoveredTarget) {
        hoveredTarget = res.hoveredTarget;
        if (res.emphasisChanged) applyEmphasisForLevel();
        callbacks.onHoverTarget?.(hoveredTarget);
      }
    }

    if (warmupStage === 1 && renderer && unit && unitCamera) {
      warmupStage = 2;
      if (focusLevel === 'factory') warmUnitOverview(renderer, unit.scene, unitCamera);
    }
    if (focusLevel === 'factory' && plant && plantCamera && controls && renderer) {
      focusing = stepPlantSceneFrame(plant, plantCamera, controls, goalTarget, goalDist, focusing, layers.flow, elapsed);
      projectMarkers();
      renderer.render(plant.scene, plantCamera);
      if (warmupStage === 0) warmupStage = 1;
    } else if (focusLevel !== 'factory' && unit && unitCamera && controls && renderer) {
      warmupStage = 2;
      // 装置层级（气化装置全貌）与单元层级（分区聚焦）均渲染气化装置3D图
      const gasZoneVisible = focusLevel !== 'unit' || selectedUnit === 'gas';
      unitDetailLod = stepUnitSceneFrame(
        unit, unitCamera, controls, dt, elapsed, layers.flow, layers.equipment, unitDetailLod, gasZoneVisible,
      );
      projectMarkers();
      renderer.render(unit.scene, unitCamera);
    }

    fpsWindowStart ??= now;
    const fpsElapsed = now - fpsWindowStart;
    if (fpsElapsed >= 500) {
      currentFps = Math.round((fpsFrameCount * 1000) / fpsElapsed);
      fpsFrameCount = 0;
      fpsWindowStart = now;
    }
    fpsFrameCount++;
    if (now - lastStatsEmitAt >= 500) {
      lastStatsEmitAt = now;
      emitStats();
    }
  };

  const ensureLoop = () => {
    if (disposed || userPaused || document.hidden || rafId !== null) return;
    lastRenderAt = 0;
    idleFrameDeadline = 0;
    fpsWindowStart = null;
    fpsFrameCount = 0;
    currentFps = 0;
    rafId = window.requestAnimationFrame(renderFrame);
  };

  const stopLoop = () => {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
  };

  const onVisibilityChange = () => {
    if (document.hidden) {
      stopLoop();
      emitStats();
    } else {
      anchorsDirty = true;
      lastMarkerSig = '';
      lastInteractionAt = performance.now();
      ensureLoop();
    }
  };

  const updateMouseNDC = (clientX: number, clientY: number) => {
    if (!renderer) return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouseNDC.set(
      ((clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1,
      -((clientY - rect.top) / Math.max(rect.height, 1)) * 2 + 1,
    );
  };

  const onPointerDown = (e: PointerEvent) => {
    lastInteractionAt = performance.now();
    if (e.button === 0) pointerDownXY = [e.clientX, e.clientY];
  };

  const onPointerMove = (e: PointerEvent) => {
    lastInteractionAt = performance.now();
    hoverPointer.set(e.clientX, e.clientY);
    hoverDirty = true;
  };

  const onPointerLeave = () => {
    hoverDirty = false;
    hoveredTarget = null;
    if (plant) plant.hoverBox.visible = false;
    if (renderer) renderer.domElement.style.cursor = '';
    applyEmphasisForLevel();
    callbacks.onHoverTarget?.(null);
  };

  const onPointerUp = (e: PointerEvent) => {
    lastInteractionAt = performance.now();
    if (!pointerDownXY || e.button !== 0 || !renderer) return;
    const dx = e.clientX - pointerDownXY[0];
    const dy = e.clientY - pointerDownXY[1];
    pointerDownXY = null;
    if (dx * dx + dy * dy > 25) return;

    updateMouseNDC(e.clientX, e.clientY);
    const action = resolveSceneClick(
      e.clientX, e.clientY, focusLevel, mouseNDC, raycaster, plant, unit, plantCamera, unitCamera,
    );
    if (action.kind === 'enter-plant') {
      callbacks.onSelectPlant?.('gasification');
    } else if (action.kind === 'focus-zone' && action.zoneName && plant) {
      const box = plant.zoneBoxes.get(action.zoneName);
      if (box) {
        const c = box.getCenter(new THREE.Vector3());
        goalTarget.set(c.x, Math.max(c.y * 0.5, 8), c.z);
        goalDist = 170;
        focusing = true;
      }
      callbacks.onSelectPlant?.(action.zoneName);
    } else if (action.kind === 'enter-unit' && action.unitId) {
      callbacks.onSelectUnit?.(action.unitId);
    } else if (action.kind === 'pick-equipment' && action.equipment) {
      callbacks.onPickEquipment?.(action.equipment);
    } else if (action.kind === 'reset') {
      controller.resetView();
    }
  };

  const onControlsChange = () => {
    lastInteractionAt = performance.now();
    anchorsDirty = true;
  };
  const onControlsStart = () => { controlsInteracting = true; };
  const onControlsEnd = () => { controlsInteracting = false; };
  // Keep Ctrl/Meta+wheel (and trackpad pinch) for browser zoom instead of OrbitControls.
  const onWheelCapture = (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) e.stopPropagation();
  };

  const controller: ITwinSceneController = {
    mount(host: HTMLElement) {
      if (disposed || container === host) return;
      container = host;
      const w = Math.max(host.clientWidth, 1);
      const h = Math.max(host.clientHeight, 1);

      host.addEventListener?.('wheel', onWheelCapture, { capture: true, passive: true });
      renderer = createSceneRenderer(host);
      const setup = createSceneCamerasAndControls(w, h, renderer.domElement);
      plantCamera = setup.plantCamera;
      unitCamera = setup.unitCamera;
      controls = setup.controls;
      controls.addEventListener('change', onControlsChange);
      controls.addEventListener('start', onControlsStart);
      controls.addEventListener('end', onControlsEnd);

      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointermove', onPointerMove);
      renderer.domElement.addEventListener('pointerleave', onPointerLeave);
      renderer.domElement.addEventListener('pointerup', onPointerUp);
      document.addEventListener('visibilitychange', onVisibilityChange);

      plant = buildPlantSubScene();
      unit = buildUnitSubScene();
      controller.setFocus(focusLevel, selectedUnit);
      ensureLoop();
    },

    setFocus(level: TwinFocusLevel, unitId?: GasificationUnitId) {
      if (disposed) return;
      focusLevel = level;
      if (unitId) selectedUnit = unitId;
      if (!renderer) return;
      if (level === 'unit' && callbacks.projectEquipment && unit) equipment ??= equipmentAnchors(unit.scene);
      hoveredTarget = null;
      anchorsDirty = true;
      lastInteractionAt = performance.now();

      const camState = applyCameraForFocus(level, controls, plantCamera, unitCamera, goalTarget, selectedUnit);
      goalDist = camState.goalDist;
      focusing = camState.focusing;

      if (plant) plant.hoverBox.visible = false;
      applyEmphasisForLevel();
      syncVisibility();
      emitStats();
    },

    setHoveredTarget(targetId: string | null) {
      if (disposed) return;
      hoveredTarget = targetId;
      applyEmphasisForLevel();
      lastInteractionAt = performance.now();
    },

    setHazardActive(active: boolean) {
      if (disposed || hazardActive === active) return;
      hazardActive = active;
      if (!renderer) return;
      syncVisibility();
      lastInteractionAt = performance.now();
    },

    setPaused(paused: boolean) {
      if (disposed) return;
      userPaused = paused;
      if (paused) stopLoop();
      else {
        anchorsDirty = true;
        lastMarkerSig = '';
        lastInteractionAt = performance.now();
        ensureLoop();
      }
      emitStats();
    },

    setLayerVisibility(layer: keyof SceneLayerVisibility, visible: boolean) {
      if (disposed || layers[layer] === visible) return;
      layers[layer] = visible;
      syncVisibility();
      applyEmphasisForLevel();
      lastInteractionAt = performance.now();
    },

    setEquipmentInspection(equipCode: 'R1201' | 'T1301' | 'X1301', mode: EquipmentInspectionMode, clipZ?: number) {
      if (disposed || !unit) return;
      const d = unit.devs[equipCode];
      d.state = mode;
      if (typeof clipZ === 'number') d.clip = clipZ;
      unit.refreshInspection(unitDetailLod, layers.equipment, focusLevel !== 'unit' || selectedUnit === 'gas');
      unit.intPtsGroup.visible = unit.devs.R1201.state === 'interior' && layers.flow;
      if (renderer) renderer.shadowMap.needsUpdate = true;
      lastInteractionAt = performance.now();
    },

    focusCameraPreset(preset: UnitCameraPreset) {
      if (disposed || !unitCamera || !controls) return;
      if (focusLevel !== 'unit') controller.setFocus('unit', selectedUnit);
      if (!unit) return;
      applyUnitCameraPreset(preset, unit, unitCamera, controls, unitDetailLod, layers.equipment, layers.flow);
      anchorsDirty = true;
      lastInteractionAt = performance.now();
    },

    resetView() {
      if (disposed) return;
      if (focusLevel !== 'factory' && unit && unitCamera && controls) {
        // 装置层级复位为气化装置全貌，单元层级复位为当前单元分区聚焦视角
        applyUnitCameraPreset(
          'overview',
          unit,
          unitCamera,
          controls,
          unitDetailLod,
          layers.equipment,
          layers.flow,
          focusLevel === 'unit' ? UNIT_ZONE_CAMERAS[selectedUnit] : UNIT_CAMERA_PRESETS.overview,
        );
      } else {
        goalTarget.copy(HOME_TARGET);
        goalDist = HOME_DIST;
        focusing = true;
      }
      lastInteractionAt = performance.now();
    },

    resize() {
      if (disposed) return;
      if (!syncCamerasViewport(container, renderer, plantCamera, unitCamera, UNIT_FRUSTUM)) return;
      anchorsDirty = true;
      lastInteractionAt = performance.now();
      idleFrameDeadline = 0;
      // Redraw synchronously before paint because resizing clears the WebGL drawing buffer.
      if (!userPaused && !document.hidden && renderer && !renderer.getContext?.()?.isContextLost?.()) {
        projectMarkers();
        if (focusLevel === 'factory' && plant && plantCamera) renderer.render(plant.scene, plantCamera);
        else if (focusLevel !== 'factory' && unit && unitCamera) renderer.render(unit.scene, unitCamera);
      }
    },

    getStats(): SceneTelemetryStats {
      return { ...stats };
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      userPaused = true;
      stopLoop();
      equipment = undefined;
      document.removeEventListener('visibilitychange', onVisibilityChange);
      container?.removeEventListener?.('wheel', onWheelCapture, true);
      if (renderer) {
        renderer.domElement.removeEventListener('pointerdown', onPointerDown);
        renderer.domElement.removeEventListener('pointermove', onPointerMove);
        renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
        renderer.domElement.removeEventListener('pointerup', onPointerUp);
      }
      controls?.removeEventListener('change', onControlsChange);
      controls?.removeEventListener('start', onControlsStart);
      controls?.removeEventListener('end', onControlsEnd);
      unitHighlight.dispose();
      disposeTwinResources(renderer, controls, plantHighlight, plant, unit);
      controls = null;
      plant = null;
      unit = null;
      renderer = null;
      container = null;
      plantCamera = null;
      unitCamera = null;
      stats = readSceneStats(null, 0, true, true);
      callbacks.onStatsUpdate?.({ ...stats });
    },
  };

  return controller;
}
