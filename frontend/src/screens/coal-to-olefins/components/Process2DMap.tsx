import type { GasificationUnitId, TwinFocusLevel } from '../../../contracts/scene-controller.contract';
import { GASIFICATION_UNITS } from './PlantAndUnitPanels';

interface Process2DMapProps {
  focusLevel: TwinFocusLevel;
  selectedUnit: GasificationUnitId;
  alertActive: boolean;
  showDemoIndicators: boolean;
  onSelectPlant: () => void;
  onSelectUnit: (unitId: GasificationUnitId) => void;
}

const FACTORY_PLANTS = [
  { id: 'air', name: '空分装置', status: '稳态运行', health: 96.4, warning: false },
  { id: 'gasification', name: '气化装置', status: '核心监控', health: 84.2, warning: true },
  { id: 'purification', name: '净化装置', status: '稳态运行', health: 93.1, warning: false },
  { id: 'synthesis', name: '合成装置', status: '升负荷', health: 82.7, warning: false },
  { id: 'sulfur', name: '硫回收装置', status: '引酸气', health: 76.5, warning: false },
];

export function Process2DMap({
  focusLevel,
  selectedUnit,
  alertActive,
  showDemoIndicators,
  onSelectPlant,
  onSelectUnit,
}: Process2DMapProps) {
  if (focusLevel === 'factory') {
    return (
      <div className="process-map" data-testid="process-2d-map" aria-label="全厂二维工艺流程拓扑">
        <div className="map-grid" />
        <svg className="flow-network" viewBox="0 0 1000 620" preserveAspectRatio="none" aria-hidden="true">
          <path className="flow oxygen" d="M210 175 C320 175 370 175 460 175" />
          <path className="flow gas" d="M540 175 C650 175 720 175 815 175" />
          <path className="flow water" d="M815 205 C760 320 620 400 350 445" />
          <path className="flow return" d="M510 210 C560 310 620 390 715 445" />
        </svg>

        {FACTORY_PLANTS.map((plant) => {
          const isGasification = plant.id === 'gasification';
          const showWarn = isGasification && alertActive;
          return (
            <button
              key={plant.id}
              type="button"
              className={`map-node map-plant-${plant.id} ${showWarn ? 'warning' : ''} ${isGasification ? 'selected' : ''}`}
              onClick={() => {
                if (isGasification) onSelectPlant();
              }}
            >
              <span className="map-symbol" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="map-copy">
                <b>{plant.name}</b>
                {showDemoIndicators && <small>{showWarn ? '气化氧煤比预警' : `健康指数 ${plant.health}%`}</small>}
              </span>
              {showDemoIndicators && <em>{showWarn ? '预警' : plant.status}</em>}
            </button>
          );
        })}

        <div className="map-caption">
          <span>全厂二维工艺拓扑</span>
          <small>空分 → 气化 → 净化 → 合成 / 硫回收（点击气化装置可下钻）</small>
        </div>
      </div>
    );
  }

  return (
    <div className="process-map" data-testid="process-2d-map" aria-label="气化装置二维工艺流程图">
      <div className="map-grid" />
      <svg className="flow-network" viewBox="0 0 1000 620" preserveAspectRatio="none" aria-hidden="true">
        <path className="flow oxygen" d="M165 465 C205 390 230 250 285 185 S425 110 500 160" />
        <path className="flow gas" d="M500 160 C625 120 700 140 810 185" />
        <path className="flow water" d="M500 190 C485 300 500 390 500 455 S690 520 810 465" />
        <path className="flow return" d="M810 465 C730 560 305 560 165 465" />
        {[
          ['165', '465'],
          ['285', '185'],
          ['500', '160'],
          ['810', '185'],
          ['500', '455'],
          ['810', '465'],
        ].map(([cx, cy]) => (
          <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="5" />
        ))}
      </svg>

      {GASIFICATION_UNITS.map((unit) => {
        const isWarn = alertActive && unit.id === 'gas';
        return (
          <button
            key={unit.id}
            type="button"
            className={`map-node map-${unit.id} ${isWarn ? 'warning' : ''} ${selectedUnit === unit.id ? 'selected' : ''}`}
            onClick={() => onSelectUnit(unit.id)}
          >
            <span className="map-symbol" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            <span className="map-copy">
              <b>{unit.name}单元</b>
              {showDemoIndicators && <small>
                {isWarn ? '氧煤比偏高' : `健康指数 ${unit.health}`} · 智能体 {unit.agents}
              </small>}
            </span>
            {showDemoIndicators && <em>{isWarn ? '预警' : unit.state}</em>}
          </button>
        );
      })}

      <div className="map-caption">
        <span>气化装置二维工艺拓扑</span>
        <small>介质流向与 6 大单元关联关系</small>
      </div>
    </div>
  );
}
