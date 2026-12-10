import { Factory, Scale, TrendingUp } from 'lucide-react';
import type { GasificationUnitId, TwinFocusLevel } from '../../../contracts/scene-controller.contract';
import type { KeyPointConfig, WarningEventDto } from '../../../contracts/data-source.contract';
import { NeedleGauge, RingProgress, RollingNumber, TrendChart } from './CockpitCharts';
import { StatusPill } from './AgentAvatar';
import { PlantOperationsPanel } from './PlantOperationsPanel';
import { usePointHistory, useRuntimeReadings } from './runtimeReadings';

const hazardStates: Record<WarningEventDto['status'], string> = {
  active: '处理中', acknowledged: '已确认', recovered: '已恢复', inactive: '未触发', disabled: '停用',
};

export function LeftOperationsPanel({
  level, unitTitle, selectedUnit, onSelectUnit, alertActive, warnings, warningIssue, demoWarning, points,
}: {
  level: TwinFocusLevel;
  unitTitle: string;
  selectedUnit: GasificationUnitId;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  alertActive: boolean;
  warnings: WarningEventDto[];
  warningIssue?: string;
  demoWarning: boolean;
  points: KeyPointConfig[];
}) {
  const { read, pointForCard, cards } = useRuntimeReadings(points);
  const load = read(pointForCard('factory-total-load'));
  const health = read(pointForCard('factory-health-index'));
  const history = usePointHistory(level === 'factory' ? pointForCard('factory-total-load-trend') : undefined, '24h');
  const hazards = warnings.slice(0, 5);

  if (level === 'factory') {
    return (
      <section className="ew-shell factory-dashboard">
        <div className="ew-shell-header">
          <div className="ew-icon-tile"><Factory size={16} /></div>
          <div className="ew-shell-header-text"><h3>工厂运行总览</h3></div>
        </div>
        <div className="ew-panel factory-load-primary">
          <RingProgress value={load.value} className="factory-load-ring">
            <strong><RollingNumber value={load.display} /><small>{load.unit}</small></strong>
            <span>实时负荷</span>
          </RingProgress>
          <div className="factory-load-primary-copy">
            <span>工厂实时负荷 {load.mock && '· 演示'}</span>
            <strong>{load.status}</strong>
          </div>
        </div>
        <div className="ew-panel chart-panel">
          <div className="factory-section-title"><span>工厂负荷趋势</span><small>近 24 h {history.source}</small></div>
          {history.values.length > 1
            ? <TrendChart data={history.values} grid className="load-trend text-brand" />
            : <p role="status">{history.status}</p>}
        </div>
        <div className="ew-panel factory-units-panel">
          <div className="factory-section-title"><span>工厂健康指数 {health.mock && '· 演示'}</span></div>
          <div className="factory-health-summary">
            <NeedleGauge value={health.value} className="factory-health-gauge">
              <strong><RollingNumber value={health.display} /><small>{health.unit}</small></strong>
            </NeedleGauge>
            <div className="factory-health-summary-copy"><b>{health.status}</b></div>
          </div>
          <div className="factory-history-heading"><span>历史隐患预警 {demoWarning && '· 演示'}</span><small>最近 {hazards.length} 条</small></div>
          <div className="factory-hazard-list">
            {warningIssue && <p role="status">{warningIssue}</p>}
            {!warningIssue && hazards.length === 0 && <p role="status">暂无预警记录</p>}
            {hazards.map((hazard, index) => (
              <div className="factory-hazard-row" key={hazard.id}>
                <strong>{String(index + 1).padStart(2, '0')}</strong>
                <span>
                  {hazard.severity && <i className={`risk-dot risk-${hazard.severity.toLowerCase()}`} />}
                  {hazard.title}
                </span>
                <em className={hazard.status === 'recovered' ? 'is-recovered' : ''}>
                  {hazardStates[hazard.status]}
                </em>
                <time>{hazard.time}</time>
              </div>
            ))}
          </div>
        </div>
      </section>
    );
  }

  if (level === 'plant') {
    return <PlantOperationsPanel selectedUnit={selectedUnit} onSelectUnit={onSelectUnit} alertActive={alertActive} points={points} />;
  }

  const ratio = read(pointForCard('r1201-oxygen-coal-ratio'));
  const isOxyHigh = alertActive || (ratio.value !== null && ratio.value > 412);
  return (
    <section className="ew-shell process-dashboard unit-process-dashboard">
      <div className="ew-shell-header">
        <div className="ew-icon-tile"><TrendingUp size={16} /></div>
        <div className="ew-shell-header-text"><h3>{unitTitle}</h3></div>
      </div>
      <div className={`ew-panel process-primary ${isOxyHigh ? 'is-warning' : ''}`}>
        <div className="process-primary-head">
          <div>
            <div className="ew-icon-tile" data-tone={isOxyHigh ? 'amber' : undefined}><Scale size={15} /></div>
            <b>氧煤比 (R1201) {ratio.mock && '· 演示'}</b>
          </div>
          <StatusPill tone={ratio.value === null ? 'negative' : isOxyHigh ? 'warning' : 'positive'}>
            {ratio.value === null ? ratio.status : isOxyHigh ? '偏高' : '正常'}
          </StatusPill>
        </div>
        <div className="process-primary-value">
          <strong><RollingNumber value={ratio.display} /><small>{ratio.unit}</small></strong>
          {ratio.value !== null && <em>{ratio.status}</em>}
        </div>
      </div>
      <div className="ew-panel process-section unit-parameter-section">
        <div className="process-section-title"><span>关键运行参数</span></div>
        <div className="unit-parameter-list">
          {cards?.filter((card) => card.region === 'unit-parameters' && card.kind === 'number' && card.id !== 'r1201-oxygen-coal-ratio').map((card) => {
            const reading = read(pointForCard(card.id), card.fractionDigits ?? undefined);
            return (
              <div className={`ew-inset unit-parameter-row ${reading.value === null ? 'is-fault' : ''}`} key={card.id} data-testid={card.id}>
                <span>{reading.label ?? card.parameterKey}{reading.mock && ' · 演示'}</span>
                <strong>{reading.display}<small>{reading.unit}</small></strong>
                <em>{reading.status}</em>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
