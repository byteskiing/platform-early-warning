import type { ActiveByUnit } from '../hazardSelection';
import { useCallback, useRef, useState } from 'react';
import type { AgentQaResponseDto } from '../../../contracts/data-source.contract';
import type { KeyPointConfig } from '../../../contracts/data-source.contract';
import type {
  GasificationUnitId,
  SceneTelemetryStats,
  TwinFocusLevel,
  TwinViewMode,
} from '../../../contracts/scene-controller.contract';
import { useTwinViewport } from './useTwinViewport';
import { EquipmentOpcDrawer } from './EquipmentOpcDrawer';
import { ModelAgentMarkers, type MarkerProjectorFn } from './ModelAgentMarkers';
import { GASIFICATION_UNITS } from '../units';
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
  activeByUnit: ActiveByUnit;
  onChangeLevel: (level: TwinFocusLevel) => void;
  onSelectPlant: () => void;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  onPickEquipment: (equipCode: string, unitId: GasificationUnitId) => void;
  onCloseEquipment: () => void;
  onStatsChange: (stats: SceneTelemetryStats) => void;
  onAskAgent?: (prompt: string, unitId: GasificationUnitId) => Promise<AgentQaResponseDto>;
}

export function CenterTwinStage({
  points,
  focusLevel,
  viewMode,
  selectedUnit,
  selectedEquipCode,
  activeByUnit,
  onChangeLevel,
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
  const projectorRef = useRef<MarkerProjectorFn | null>(null);
  const [failed, setFailed] = useState(false);

  const viewport = useTwinViewport(webglHostRef, {
    active: viewMode === '3d',
    level: focusLevel,
    unitId: selectedUnit,
    gasifierActive: activeByUnit.get('gas')?.some((warning) => warning.equipCode === 'R1201') ?? false,
    onMarkersProjected: (coords) => projectorRef.current?.(coords),
    onPickEquipment: (event) => onPickEquipment(event.equipCode, event.unitId),
    onSelectPlant: (plantId) => {
      if (plantId === 'gasification') onSelectPlant();
    },
    onSelectUnit,
    onStatsUpdate: (stats) => {
      window.__EW_SCENE_STATS__ = stats;
      onStatsChange(stats);
      const readout = fpsReadoutRef.current;
      const text = stats.paused || stats.fps === 0 ? '— FPS' : `${stats.fps} FPS`;
      if (readout && readout.textContent !== text) readout.textContent = text;
    },
    onRenderError: () => setFailed(true),
  });

  const registerProjector = useCallback((fn: MarkerProjectorFn) => {
    projectorRef.current = fn;
  }, []);

  const activeUnitName = GASIFICATION_UNITS.find((u) => u.id === selectedUnit)?.name ?? '气化';

  return (
    <section className="twin-panel">
      <div className="twin-stage" ref={stageRef}>
        <div
          ref={webglHostRef}
          className={`twin-webgl-host ${viewMode === '2d' ? 'is-hidden' : ''}`}
          aria-label="煤制烯烃全厂三维数字孪生画布"
        />
        {failed && viewMode === '3d' && <div role="alert">三维场景不可用，请切换到二维画面或重新加载</div>}
        <span ref={fpsReadoutRef} className="twin-fps" data-testid="twin-fps" hidden={viewMode !== '3d'} />

        {viewMode === '2d' ? (
          <Process2DMap
            focusLevel={focusLevel}
            selectedUnit={selectedUnit}
            activeByUnit={activeByUnit}
            onSelectPlant={onSelectPlant}
            onSelectUnit={onSelectUnit}
          />
        ) : focusLevel === 'unit' ? null : (
          <ModelAgentMarkers
            stageRef={stageRef}
            level={focusLevel}
            selectedUnit={selectedUnit}
            activeByUnit={activeByUnit}
            showDemoIndicators={Boolean(onAskAgent)}
            onRegisterProjector={registerProjector}
            onSelectPlant={onSelectPlant}
            onSelectUnit={onSelectUnit}
            onHoverTarget={(id) => viewport.current?.controller?.setHoveredTarget(id)}
          />
        )}

        <StageConsoleOverlay
          focusLevel={focusLevel}
          activeUnitName={activeUnitName}
          onChangeLevel={onChangeLevel}
        />

        <EquipmentOpcDrawer
          equipCode={selectedEquipCode}
          points={points}
          onClose={onCloseEquipment}
        />

        {onAskAgent && <QaFloatingPanel selectedUnit={selectedUnit} onAskAgent={onAskAgent} />}
      </div>
    </section>
  );
}
