import type { ActiveByUnit } from '../hazardSelection';
import { Factory } from 'lucide-react';
import type { GasificationUnitId } from '../../../contracts/scene-controller.contract';
import type { KeyPointConfig } from '../../../contracts/data-source.contract';
import { RollingNumber } from './CockpitCharts';
import { GASIFICATION_UNITS } from '../units';
import { useRuntimeReadings } from './runtimeReadings';

// Preserve all four positions while some devices are still awaiting commissioning.
const operationRows = [
  ['plant-gsf-state', '装置运行状态'],
  ['plant-gsf-sly', '煤浆处理量'],
  ['plant-gsf-oxg', '氧气消耗量'],
  ['plant-gsf-gas', '有效气产量'],
  ['plant-carbon-conversion', '碳转化率'],
  ['plant-raw-coal-consumption', '装置耗煤量'],
] as const;

export function PlantOperationsPanel({
  selectedUnit, onSelectUnit, activeByUnit, points,
}: {
  selectedUnit: GasificationUnitId;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  activeByUnit: ActiveByUnit;
  points: KeyPointConfig[];
}) {
  const { read, pointForCard, cards } = useRuntimeReadings(points);
  const load = read(pointForCard('plant-total-load'));
  const health = read(pointForCard('plant-health-index'));

  return (
    <section className="ew-shell process-dashboard plant-operations">
      <div className="ew-shell-header">
        <div className="ew-icon-tile"><Factory size={16} /></div>
        <div className="ew-shell-header-text"><h3>气化装置运行数据</h3></div>
      </div>
      <div className="ew-panel plant-operation-summary">
        <div>
          <span>当前装置负荷 {load.mock && '· 演示'}</span>
          <strong><RollingNumber value={load.display} />{load.unit && <small>{load.unit}</small>}</strong>
        </div>
        <span>{load.status}</span>
        {load.value !== null && <div className="plant-load-track"><i style={{ width: `${Math.min(100, load.value)}%` }} /></div>}
      </div>
      <div className="ew-panel plant-health-panel">
        <div><span>当前装置健康指数 {health.mock && '· 演示'}</span><span>{health.status}</span></div>
        <strong><RollingNumber value={health.display} />{health.unit && <small>{health.unit}</small>}</strong>
        {health.value !== null && <div className="plant-health-track"><i style={{ width: `${Math.min(100, health.value)}%` }} /></div>}
      </div>
      <div className="ew-panel plant-unit-health-panel">
        <div className="process-section-title"><span>单元健康指数</span></div>
        <div className="plant-ov-tabs" role="tablist" aria-label="装置单元健康指数">
          {GASIFICATION_UNITS.map((unit) => {
            const isAlert = activeByUnit.has(unit.id);
            const reading = read(pointForCard(`plant-${unit.id}-health-index`), 0);
            return (
              <button key={unit.id} type="button" role="tab" aria-selected={unit.id === selectedUnit}
                className={`plant-ov-tab ${unit.id === selectedUnit ? 'is-selected' : ''} ${isAlert ? 'is-alert' : ''}`}
                onClick={() => onSelectUnit(unit.id)}>
                <span><i /><b>{unit.name}</b></span>
                <small title={reading.status}>{reading.display}{reading.unit}{reading.mock && ' · 演示'}</small>
              </button>
            );
          })}
        </div>
      </div>
      <div className="ew-panel plant-operation-list">
        {operationRows.map(([id, label]) => {
          const card = cards?.find((item) => item.id === id);
          const reading = read(pointForCard(id), card?.fractionDigits ?? undefined);
          return (
            <div className={`plant-operation-row ${reading.value === null ? 'is-fault' : ''}`} key={id} data-testid={id} title={reading.status}>
              <span>{reading.label ?? label}{reading.mock && ' · 演示'}</span>
              <strong>{reading.display}{reading.unit && <small>{reading.unit}</small>}</strong>
            </div>
          );
        })}
      </div>
    </section>
  );
}
