import { useCallback, useEffect, useRef, useState } from 'react';
import type { AgentQaResponseDto } from '../../../contracts/data-source.contract';
import type { KeyPointConfig } from '../../../contracts/data-source.contract';
import type {
  EquipmentInspectionMode,
  GasificationUnitId,
  ITwinSceneController,
  ProjectedMarkerCoord,
  SceneLayerVisibility,
  SceneTelemetryStats,
  TwinFocusLevel,
  TwinViewMode,
} from '../../../contracts/scene-controller.contract';
import { createTwinSceneController } from '../scene/TwinSceneController';
import { EquipmentOpcDrawer } from './EquipmentOpcDrawer';
import { ModelAgentMarkers, type MarkerProjectorFn } from './ModelAgentMarkers';
import { GASIFICATION_UNITS } from './PlantAndUnitPanels';
import { Process2DMap } from './Process2DMap';
import { QaFloatingPanel } from './QaFloatingPanel';
import { StageConsoleOverlay } from './StageConsoleOverlay';

declare global {
  interface Window {
    __EW_SCENE_STATS__?: SceneTelemetryStats;
  }
}

interface CenterTwinStageProps {
  /** Runtime-resolved point table forwarded to the equipment drawer. */
  points?: KeyPointConfig[];
  focusLevel: TwinFocusLevel;
  viewMode: TwinViewMode;
  selectedUnit: GasificationUnitId;
  selectedEquipCode: string | null;
  alertActive: boolean;
  onChangeLevel: (level: TwinFocusLevel) => void;
  onChangeViewMode: (mode: TwinViewMode) => void;
  onSelectPlant: () => void;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  onPickEquipment: (equipCode: string, unitId: GasificationUnitId) => void;
  onCloseEquipment: () => void;
  onStatsChange: (stats: SceneTelemetryStats) => void;
  onAskAgent?: (prompt: string, unitId: GasificationUnitId) => Promise<AgentQaResponseDto>;
}

export function CenterTwinStage({  points,
  focusLevel,
  viewMode,
  selectedUnit,
  selectedEquipCode,
  alertActive,
  onChangeLevel,
  onChangeViewMode,
  onSelectPlant,
  onSelectUnit,
  onPickEquipment,
  onCloseEquipment,
  onStatsChange,
  onAskAgent,
}: CenterTwinStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const webglHostRef = useRef<HTMLDivElement>(null);
  const fpsReadoutRef = useRef<HTMLSpanElement>(null);
  const controllerRef = useRef<ITwinSceneController | null>(null);
  const projectorRef = useRef<MarkerProjectorFn | null>(null);

  const [layers, setLayers] = useState<SceneLayerVisibility>({
    equipment: true,
    pipeline: true,
    pads: false,
    flow: true,
    hazard: true,
  });
  const initialLayersRef = useRef(layers);

  const callbacksRef = useRef({ onSelectPlant, onSelectUnit, onPickEquipment, onStatsChange });
  callbacksRef.current = { onSelectPlant, onSelectUnit, onPickEquipment, onStatsChange };

  const publishStats = useCallback((stats: SceneTelemetryStats) => {
    window.__EW_SCENE_STATS__ = stats;
    callbacksRef.current.onStatsChange(stats);
    const readout = fpsReadoutRef.current;
    const text = stats.paused || stats.fps === 0 ? '— FPS' : `${stats.fps} FPS`;
    if (readout && readout.textContent !== text) readout.textContent = text;
  }, []);

  useEffect(() => {
    const host = webglHostRef.current;
    if (!host) return;

    const controller = createTwinSceneController({
      onMarkersProjected: (coords: ProjectedMarkerCoord[]) => {
        projectorRef.current?.(coords);
      },
      onPickEquipment: (event) => {
        callbacksRef.current.onPickEquipment(event.equipCode, event.unitId);
      },
      onSelectPlant: (plantId) => {
        if (plantId === 'gasification') callbacksRef.current.onSelectPlant();
      },
      onSelectUnit: (unitId) => {
        callbacksRef.current.onSelectUnit(unitId);
      },
      onStatsUpdate: (stats) => {
        publishStats(stats);
      },
    });

    controllerRef.current = controller;
    controller.mount(host);
    (Object.keys(initialLayersRef.current) as Array<keyof SceneLayerVisibility>).forEach((layerKey) => {
      controller.setLayerVisibility(layerKey, initialLayersRef.current[layerKey]);
    });
    publishStats(controller.getStats());

    const observer = new ResizeObserver(() => controller.resize());
    if (stageRef.current) observer.observe(stageRef.current);

    return () => {
      observer.disconnect();
      controller.dispose();
      publishStats({ ...controller.getStats(), paused: true, disposed: true });
      controllerRef.current = null;
    };
  }, [publishStats]);

  useEffect(() => {
    controllerRef.current?.setFocus(focusLevel, selectedUnit);
  }, [focusLevel, selectedUnit]);

  useEffect(() => {
    controllerRef.current?.setHazardActive(alertActive);
  }, [alertActive]);

  useEffect(() => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    const shouldPause = viewMode === '2d';
    ctrl.setPaused(shouldPause);
    publishStats({ ...ctrl.getStats(), paused: shouldPause });
  }, [viewMode, publishStats]);

  const registerProjector = useCallback((fn: MarkerProjectorFn) => {
    projectorRef.current = fn;
  }, []);

  const handleToggleLayer = (layer: keyof SceneLayerVisibility) => {
    const next = !layers[layer];
    setLayers((prev) => ({ ...prev, [layer]: next }));
    controllerRef.current?.setLayerVisibility(layer, next);
  };

  const handleInspection = (
    equipCode: 'R1201' | 'T1301' | 'X1301',
    mode: EquipmentInspectionMode,
    clipZ?: number,
  ) => {
    controllerRef.current?.setEquipmentInspection(equipCode, mode, clipZ);
  };

  const activeUnitName = GASIFICATION_UNITS.find((u) => u.id === selectedUnit)?.name ?? '气化';

  return (
    <section className="twin-panel">
      <div className="twin-stage" ref={stageRef}>
        <div
          ref={webglHostRef}
          className={`twin-webgl-host ${viewMode === '2d' ? 'is-hidden' : ''}`}
          aria-label="煤制烯烃全厂三维数字孪生画布"
        />
        <span ref={fpsReadoutRef} className="twin-fps" data-testid="twin-fps" hidden={viewMode !== '3d'} />

        {viewMode === '2d' ? (
          <Process2DMap
            focusLevel={focusLevel}
            selectedUnit={selectedUnit}
            alertActive={alertActive}
            onSelectPlant={onSelectPlant}
            onSelectUnit={onSelectUnit}
          />
        ) : (
          <ModelAgentMarkers
            stageRef={stageRef}
            level={focusLevel}
            selectedUnit={selectedUnit}
            alertActive={alertActive}
            showDemoIndicators={Boolean(onAskAgent)}
            onRegisterProjector={registerProjector}
            onSelectPlant={onSelectPlant}
            onSelectUnit={onSelectUnit}
            onHoverTarget={(id) => controllerRef.current?.setHoveredTarget(id)}
          />
        )}

        <StageConsoleOverlay
          focusLevel={focusLevel}
          viewMode={viewMode}
          activeUnitName={activeUnitName}
          layers={layers}
          onChangeLevel={onChangeLevel}
          onChangeViewMode={onChangeViewMode}
          onToggleLayer={handleToggleLayer}
          onResetView={() => controllerRef.current?.resetView()}
          onFocusGasifier={() => controllerRef.current?.focusCameraPreset('gasifier')}
        />

        {onAskAgent && (
          <>
            <EquipmentOpcDrawer
              equipCode={selectedEquipCode}
              focusLevel={focusLevel}
              points={points}
              onClose={onCloseEquipment}
              onEnterUnitView={() => onChangeLevel('unit')}
              onSetInspection={handleInspection}
            />
            <QaFloatingPanel selectedUnit={selectedUnit} onAskAgent={onAskAgent} />
          </>
        )}
      </div>
    </section>
  );
}
