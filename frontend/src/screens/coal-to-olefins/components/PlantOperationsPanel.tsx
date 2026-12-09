import { Factory } from 'lucide-react';
import type { GasificationUnitId } from '../../../contracts/scene-controller.contract';
import { useEarlyWarningStore } from '../../../stores/earlyWarningStore';
import { RollingNumber } from './CockpitCharts';
import { StatusPill } from './AgentAvatar';
import { GASIFICATION_UNITS } from './PlantAndUnitPanels';
import { readNumericTag } from './readNumericTag';

export function PlantOperationsPanel({
  selectedUnit,
  onSelectUnit,
  alertActive,
}: {
  selectedUnit: GasificationUnitId;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  alertActive: boolean;
}) {
  const resolveTagHealth = useEarlyWarningStore((s) => s.resolveTagHealth);

  const tempTag = readNumericTag(resolveTagHealth, 1002, 1348);
  const syngasTag = readNumericTag(resolveTagHealth, 1008, 159800);
  const carbonTag = readNumericTag(resolveTagHealth, 1007, 98.3);
  const millTag = readNumericTag(resolveTagHealth, 2004, 284);

  const plantRows = [
    { label: '气化炉运行状态', value: '2#炉停车检修', unit: '', tone: 'attention' as const, healthy: true },
    { label: 'R1201 炉膛温度', value: tempTag.value.toFixed(0), unit: '°C', healthy: tempTag.isHealthy },
    { label: '有效气产量', value: syngasTag.value.toLocaleString('en-US', { maximumFractionDigits: 0 }), unit: 'Nm³/h', healthy: syngasTag.isHealthy },
    { label: '碳转化率', value: carbonTag.value.toFixed(1), unit: '%', meter: carbonTag.value, healthy: carbonTag.isHealthy },
    { label: '磨煤机电流 (S2)', value: millTag.value.toFixed(1), unit: 'A', healthy: millTag.isHealthy },
  ];

  return (
    <section className="ew-shell process-dashboard plant-operations">
      <div className="ew-shell-header">
        <div className="ew-icon-tile">
          <Factory size={16} />
        </div>
        <div className="ew-shell-header-text">
          <h3>气化装置运行数据</h3>
        </div>
        <div className="ew-shell-header-aside">
          <span className="process-live">
            <i />
            实时
          </span>
        </div>
      </div>

      <div className="ew-panel plant-operation-summary">
        <div>
          <span>当前装置负荷</span>
          <strong>
            <RollingNumber value="80" />
            <small>%</small>
          </strong>
        </div>
        <StatusPill tone="positive">运行中</StatusPill>
        <div className="plant-load-track">
          <i style={{ width: '80%' }} />
        </div>
      </div>

      <div className="ew-panel plant-health-panel">
        <div>
          <span>当前装置健康指数</span>
          <StatusPill tone="positive">总体良好</StatusPill>
        </div>
        <strong>
          <RollingNumber value="84.2" />
          <small>%</small>
        </strong>
        <div className="plant-health-track" aria-label="当前装置健康指数 84.2%">
          <i style={{ width: '84.2%' }} />
        </div>
      </div>

      <div className="ew-panel plant-unit-health-panel">
        <div className="process-section-title">
          <span>单元健康指数</span>
          <small>实时</small>
        </div>
        <div className="plant-ov-tabs" role="tablist" aria-label="装置单元健康指数">
          {GASIFICATION_UNITS.map((unit) => {
            const isAlert = alertActive && unit.id === 'gas';
            return (
              <button
                key={unit.id}
                type="button"
                role="tab"
                aria-selected={unit.id === selectedUnit}
                className={`plant-ov-tab ${unit.id === selectedUnit ? 'is-selected' : ''} ${isAlert ? 'is-alert' : ''}`}
                onClick={() => onSelectUnit(unit.id)}
              >
                <span>
                  <i />
                  <b>{unit.name}</b>
                  {isAlert && <em>1</em>}
                </span>
                <small>{unit.health}%</small>
              </button>
            );
          })}
        </div>
      </div>

      <div className="ew-panel plant-operation-list">
        {plantRows.map((item) => (
          <div
            className={`plant-operation-row ${item.tone ? `is-${item.tone}` : ''} ${!item.healthy ? 'is-fault' : ''}`}
            key={item.label}
          >
            <span>{item.label}</span>
            <strong>
              {item.healthy ? item.value : 'Bad'}
              {item.unit && item.healthy && <small>{item.unit}</small>}
            </strong>
            {item.meter !== undefined && (
              <div className="plant-operation-meter" aria-hidden="true">
                <i style={{ width: `${Math.min(100, item.meter)}%` }} />
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
