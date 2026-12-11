import type { ActiveByUnit } from '../hazardSelection';
import { useCallback, useEffect, useId, useRef, type RefObject } from 'react';
import type {
  GasificationUnitId,
  ProjectedMarkerCoord,
  TwinFocusLevel,
} from '../../../contracts/scene-controller.contract';
import { AgentAvatar } from './AgentAvatar';
import { GASIFICATION_UNITS } from './PlantAndUnitPanels';

const FACTORY_PLANTS = [
  { id: 'air', name: '空分装置', warning: false },
  { id: 'synthesis', name: '合成装置', warning: false },
  { id: 'gasification', name: '气化装置', warning: false },
  { id: 'sulfur', name: '硫回收装置', warning: false },
  { id: 'purification', name: '净化装置', warning: false },
];

export type MarkerProjectorFn = (coords: ProjectedMarkerCoord[]) => void;

interface ModelAgentMarkersProps {
  stageRef: RefObject<HTMLDivElement | null>;
  level: TwinFocusLevel;
  selectedUnit: GasificationUnitId;
  activeByUnit: ActiveByUnit;
  showDemoIndicators: boolean;
  onRegisterProjector: (fn: MarkerProjectorFn) => void;
  onSelectPlant: () => void;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  onHoverTarget: (targetId: string | null) => void;
}

function MarkerBeaconSvg({ warning, uid }: { warning: boolean; uid: string }) {
  const haloId = `${uid}-halo`;
  const warnId = `${uid}-halo-warn`;
  const strokeTone = warning ? '#ff7a32' : '#32c8ed';
  return (
    <svg viewBox="0 0 64 96" fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={haloId}>
          <stop offset="0" stopColor="#d9f7ff" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#32c8ed" stopOpacity="0.55" />
          <stop offset="1" stopColor="#32c8ed" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={warnId}>
          <stop offset="0" stopColor="#ffe2cc" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#ff7a32" stopOpacity="0.62" />
          <stop offset="1" stopColor="#ff7a32" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="32" cy="90" rx="28" ry="7" fill={`url(#${warning ? warnId : haloId})`} />
      <ellipse cx="32" cy="90" rx="11" ry="3" fill={warning ? '#ffe2cc' : '#d9f7ff'} opacity="0.85" />
      <path d="M32 24V90" stroke={strokeTone} strokeWidth="2.2" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

export function ModelAgentMarkers({
  stageRef,
  level,
  selectedUnit,
  activeByUnit,
  showDemoIndicators,
  onRegisterProjector,
  onSelectPlant,
  onSelectUnit,
  onHoverTarget,
}: ModelAgentMarkersProps) {
  const uid = useId().replace(/:/g, '');
  const markerNodesRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingCoordsRef = useRef<ProjectedMarkerCoord[] | null>(null);
  const rafRef = useRef<number | null>(null);

  const setMarkerNode = useCallback((markerId: string, node: HTMLDivElement | null) => {
    if (node) {
      markerNodesRef.current.set(markerId, node);
    } else {
      markerNodesRef.current.delete(markerId);
    }
  }, []);

  const applyCoords = useCallback(
    (coords: ProjectedMarkerCoord[]) => {
      const stage = stageRef.current;
      if (!stage) return;
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      if (!width || !height) return;

      for (const coord of coords) {
        const el = markerNodesRef.current.get(coord.id);
        if (!el) continue;
        const inBounds =
          coord.visible &&
          coord.xRatio >= -0.05 &&
          coord.xRatio <= 1.05 &&
          coord.yRatio >= -0.05 &&
          coord.yRatio <= 1.05;
        if (!inBounds) {
          el.style.opacity = '0';
          el.style.pointerEvents = 'none';
          continue;
        }
        const xPx = Math.round(coord.xRatio * width);
        const yPx = Math.round(coord.yRatio * height);
        el.style.opacity = '1';
        el.style.pointerEvents = 'auto';
        el.style.transform = `translate3d(${xPx}px, ${yPx}px, 0)`;
        el.style.setProperty('--marker-space-left', `${xPx}px`);
        el.style.setProperty('--marker-space-right', `${width - xPx}px`);
      }
    },
    [stageRef],
  );

  const scheduleApply = useCallback(
    (coords: ProjectedMarkerCoord[]) => {
      pendingCoordsRef.current = coords;
      if (rafRef.current !== null) return;
      rafRef.current = window.requestAnimationFrame(() => {
        rafRef.current = null;
        if (pendingCoordsRef.current) {
          applyCoords(pendingCoordsRef.current);
        }
      });
    },
    [applyCoords],
  );

  useEffect(() => {
    onRegisterProjector(scheduleApply);
  }, [onRegisterProjector, scheduleApply]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
    },
    [],
  );

  if (level === 'factory') {
    return (
      <div className="model-anchor-layer">
        {FACTORY_PLANTS.map((plant) => {
          const markerId = `plant-${plant.id}`;
          const isGasification = plant.id === 'gasification';
          const hazardCount = isGasification
            ? Array.from(activeByUnit.values()).reduce((count, group) => count + group.length, 0)
            : 0;
          const isWarning = hazardCount > 0;

          return (
            <div
              key={markerId}
              ref={(node) => setMarkerNode(markerId, node)}
              className="model-anchor"
              style={{ opacity: 0 }}
              onMouseEnter={() => isGasification && onHoverTarget('P3-气化装置')}
              onMouseLeave={() => isGasification && onHoverTarget(null)}
            >
              <button
                type="button"
                className={`model-agent-beacon ${isWarning ? 'is-warning' : ''}`}
                onClick={() => isGasification && onSelectPlant()}
                tabIndex={isGasification ? 0 : -1}
                aria-label={`${plant.name}${isGasification ? '，点击进入装置三维视图' : ''}`}
              >
                <MarkerBeaconSvg warning={isWarning} uid={`${uid}-${plant.id}`} />
              </button>
              <button
                type="button"
                className={`unit-tag ${isWarning ? 'warning' : ''}`}
                onClick={() => isGasification && onSelectPlant()}
                tabIndex={isGasification ? 0 : -1}
              >
                <span className="unit-name">
                  {plant.name}
                  {hazardCount > 0 && <b>{hazardCount}</b>}
                </span>
                {showDemoIndicators && <span className="agent-mini">
                  <AgentAvatar
                    name={`${plant.name}预警智能体`}
                    size="sm"
                    status={isWarning ? 'warning' : 'working'}
                  />
                </span>}
              </button>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div className="model-anchor-layer">
      {GASIFICATION_UNITS.map((unit) => {
        if (level === 'unit' && unit.id !== selectedUnit) return null;
        const hazardCount = activeByUnit.get(unit.id)?.length ?? 0;
        const isWarning = hazardCount > 0;

        return (
          <div
            key={unit.id}
            ref={(node) => setMarkerNode(unit.id, node)}
            className="model-anchor"
            style={{ opacity: 0 }}
            onMouseEnter={() => onHoverTarget(unit.id)}
            onMouseLeave={() => onHoverTarget(null)}
          >
            <button
              type="button"
              className={`model-agent-beacon ${isWarning ? 'is-warning' : ''}`}
              onClick={() => onSelectUnit(unit.id)}
              aria-label={`${unit.name}单元，点击聚焦`}
            >
              <MarkerBeaconSvg warning={isWarning} uid={`${uid}-${unit.id}`} />
            </button>
            {level !== 'unit' && (
              <button
                type="button"
                className={`unit-tag ${isWarning ? 'warning' : ''} ${selectedUnit === unit.id ? 'selected' : ''}`}
                onClick={() => onSelectUnit(unit.id)}
              >
                <span className="unit-name">
                  {unit.name}
                  {hazardCount > 0 && <b>{hazardCount}</b>}
                </span>
                {showDemoIndicators && <span className="agent-mini">
                  <AgentAvatar
                    name={`${unit.name}预警智能体`}
                    size="sm"
                    status={isWarning ? 'warning' : 'working'}
                  />
                </span>}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
