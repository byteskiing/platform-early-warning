import { factoryHazardList, type ActiveByUnit } from '../hazardSelection';
import { Factory, Scale, TrendingUp } from 'lucide-react';
import type { GasificationUnitId, TwinFocusLevel } from '../../../contracts/scene-controller.contract';
import type { KeyPointConfig, WarningEventDto } from '../../../contracts/data-source.contract';
import { NeedleGauge, RingProgress, RollingNumber, TrendChart } from './CockpitCharts';
import { StatusPill } from './AgentAvatar';
import { PlantOperationsPanel } from './PlantOperationsPanel';
import { FACTORY_PLANTS } from '../units';
import { usePointHistory, useRuntimeReadings } from './runtimeReadings';

const FACTORY_HEALTH_NORMAL_THRESHOLD = 95;

const hazardStates: Record<WarningEventDto['status'], string> = {
  active: '激活', acknowledged: '已确认', recovered: '已恢复', inactive: '未触发', disabled: '停用',
};

const unitMeasurements = {
  coal: ['mill-load-current', '磨机电流'],
  slurry: ['slurry-concentration', '煤浆浓度'],
  gas: ['gasifier-oxygen-coal-ratio', '氧煤比'],
  flash: ['flash-hp-pressure', '高压闪蒸压力'],
  water: ['clarifier-turbidity', '澄清槽浊度'],
  shift: ['shift-bed-temperature', '变换炉床层温度'],
} as const satisfies Record<GasificationUnitId, readonly [string, string]>;

type UnitRow = {
  cardId: string; title: string;
  band?: string; bandLeft?: string; bandWidth?: string; dotLeft?: string;
};

/** Shared Y range for the gasification oxygen/coal ratio live and forecast trend. */
export const OXYGEN_COAL_RATIO_TREND_DOMAIN: readonly [number, number] = [405, 425];

/** Band rows of the gasification unit overview; band text mirrors the mapped workbook limits. */
const unitBandRows: readonly UnitRow[] = [
  { cardId: 'gasifier-temperature', title: '气化炉温度', band: '正常 ·1,250-1,400', bandLeft: '18%', bandWidth: '64%', dotLeft: '56%' },
  { cardId: 'slurry-concentration', title: '煤浆浓度', band: '参考 59.8-61.5%', bandLeft: '38%', bandWidth: '26%', dotLeft: '40%' },
  { cardId: 'gasifier-carbon-conversion', title: '碳转化率', band: '目标 ≥ 98.0%', bandLeft: '52%', bandWidth: '40%', dotLeft: '74%' },
  { cardId: 'scrubber-syngas-output', title: '有效气产量', band: '参考 222,680-254,845', bandLeft: '30%', bandWidth: '44%', dotLeft: '52%' },
] as const;

export function LeftOperationsPanel({
  level, unitTitle, selectedUnit, onSelectUnit, activeByUnit, warnings, warningIssue, points,
}: {
  level: TwinFocusLevel;
  unitTitle: string;
  selectedUnit: GasificationUnitId;
  onSelectUnit: (unitId: GasificationUnitId) => void;
  activeByUnit: ActiveByUnit;
  warnings: WarningEventDto[];
  warningIssue?: string;
  points: KeyPointConfig[];
}) {
  const { read, pointForCard, cards } = useRuntimeReadings(points);
  const load = read(pointForCard('factory-total-load'), undefined, { showTime: false });
  const health = read(pointForCard('factory-health-index'), undefined, { showTime: false });
  const history = usePointHistory(level === 'factory' ? pointForCard('factory-total-load-trend') : undefined, '24h');
  const hazards = factoryHazardList(warnings);
  // Unit-level hooks stay unconditional: early returns below must not change hook counts.
  const gasification = selectedUnit === 'gas';
  const [primaryCard, primaryLabel] = unitMeasurements[selectedUnit];
  const primaryPoint = level === 'unit' ? pointForCard(primaryCard) : undefined;
  const forecastPoint = level === 'unit' && gasification ? pointForCard('gasifier-oxygen-coal-ratio-forecast') : undefined;
  const primary = read(primaryPoint);
  const forecast = read(forecastPoint);
  const primaryHistory = usePointHistory(primaryPoint, '2h');
  const forecastHistory = usePointHistory(forecastPoint, '2h');

  if (level === 'factory') {
    const isHealthNormal = health.value !== null && health.value >= FACTORY_HEALTH_NORMAL_THRESHOLD;
    const isHealthLow = health.value !== null && health.value < FACTORY_HEALTH_NORMAL_THRESHOLD;
    const healthStatusText = health.value === null
      ? health.status
      : isHealthNormal
        ? '总体运行正常'
        : '低于健康线';

    return (
      <section className="ew-shell factory-dashboard">
        <div className="ew-shell-header">
          <div className="ew-icon-tile"><Factory size={16} /></div>
          <div className="ew-shell-header-text"><h3>工厂运行总览</h3></div>
          <div className="ew-shell-header-aside"><span className="process-live"><i />实时</span></div>
        </div>
        <div className="ew-panel factory-load-primary">
          <RingProgress value={load.value} className="factory-load-ring">
            <strong><RollingNumber value={load.display} />{load.unit && <small>{load.unit}</small>}</strong>
            <span>实时负荷</span>
          </RingProgress>
          {load.value === null && <p role="status" className="factory-load-status">{load.status}</p>}
        </div>
        <div className="ew-panel chart-panel">
          <div className="factory-section-title">
            <span>工厂负荷趋势</span>
            <small>近 24 h{history.source ? ` ${history.source}` : ''}</small>
          </div>
          {history.values.length > 1
            ? <TrendChart data={history.values} grid className="load-trend text-brand" />
            : <p role="status" className="factory-trend-status">{history.status}</p>}
          <div className="chart-axis"><span>00:00</span><span>12:00</span><span>现在</span></div>
        </div>
        <div className="ew-panel factory-units-panel">
          <div className="factory-section-title">
            <span>工厂健康指数</span>
            <small>健康线 ≥ {FACTORY_HEALTH_NORMAL_THRESHOLD}%</small>
          </div>
          <div className="ew-inset factory-health-summary">
            <NeedleGauge value={health.value} threshold={FACTORY_HEALTH_NORMAL_THRESHOLD} className="factory-health-gauge">
              <strong><RollingNumber value={health.display} />{health.unit && <small>{health.unit}</small>}</strong>
            </NeedleGauge>
            <div className={`factory-health-summary-copy ${isHealthLow ? 'is-warning' : health.value === null ? 'is-fault' : ''}`}>
              <b>{healthStatusText}</b>
              <span>{FACTORY_PLANTS.length} 套装置稳定在线</span>
            </div>
          </div>
          <div className="factory-history-heading"><span>历史隐患预警</span><small>最近 {hazards.length} 条</small></div>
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
    return <PlantOperationsPanel selectedUnit={selectedUnit} onSelectUnit={onSelectUnit} activeByUnit={activeByUnit} points={points} />;
  }

  const rows: readonly UnitRow[] = gasification ? unitBandRows
    : [{ cardId: `plant-${selectedUnit}-health-index`, title: '单元健康指数' }];
  const isOxyHigh = gasification && primary.value !== null && primary.value > 412;
  const deviation = primary.value !== null && forecast.value !== null
    ? `${forecast.value >= primary.value ? '↗' : '↘'}${Math.abs(forecast.value - primary.value).toFixed(1)}`
    : '—';
  const liveTrend = primaryHistory.samples.length > 1;
  const forecastTrend = forecastHistory.samples.length > 1;
  const trendDomain = gasification ? OXYGEN_COAL_RATIO_TREND_DOMAIN : undefined;
  const trendStatus = primaryPoint || !forecastPoint ? primaryHistory.status : forecastHistory.status;
  return (
    <section className="ew-shell process-dashboard unit-process-dashboard">
      <div className="ew-shell-header">
        <div className="ew-icon-tile"><TrendingUp size={16} /></div>
        <div className="ew-shell-header-text"><h3>{unitTitle}</h3></div>
        <div className="ew-shell-header-aside"><StatusPill tone="positive">实时</StatusPill></div>
      </div>
      <div className={`ew-panel process-primary ${isOxyHigh ? 'is-warning' : ''}`}>
        <div className="process-primary-head">
          <div>
            <div className="ew-icon-tile" data-tone={isOxyHigh ? 'amber' : undefined}><Scale size={15} /></div>
            <b>{primaryLabel}</b>
          </div>
          <StatusPill tone={primary.value === null ? 'negative' : isOxyHigh ? 'warning' : 'positive'}>
            {primary.value === null ? primary.status : !gasification ? '实时' : isOxyHigh ? '偏高' : '正常'}
          </StatusPill>
        </div>
        <div className="process-primary-value">
          <strong><RollingNumber value={primary.display} />{primary.unit && <small>{primary.unit}</small>}</strong>
        </div>
        <div className="process-primary-foot">
          <span>预测 <b>{forecast.value !== null ? forecast.display : '—'}{forecast.unit ?? ''}</b></span>
          <span>偏差 <b className={isOxyHigh ? 'is-high' : 'is-up'}>{deviation}</b></span>
        </div>
        <div className="process-primary-chart-head">
          <span>历史趋势</span>
          <small>近 2 小时</small>
          <span className={gasification ? 'process-primary-chart-legend is-green' : 'process-primary-chart-legend'}>
            <i className="is-live" />实时
            {forecastTrend && <><i className="is-forecast" />预测</>}
          </span>
        </div>
        {liveTrend || forecastTrend
          ? (
            <div className="process-primary-chart">
              {liveTrend
                ? <TrendChart
                    data={primaryHistory.samples}
                    compare={forecastTrend ? forecastHistory.samples : undefined}
                    domain={trendDomain}
                    grid
                    className={gasification ? 'text-success' : 'text-brand'}
                  />
                : <TrendChart
                    data={forecastHistory.samples}
                    domain={trendDomain}
                    grid
                    className="trend-compare-only text-brand"
                  />}
            </div>
          )
          : <p role="status" className="process-primary-chart-status">{trendStatus}</p>}
        <div className="chart-axis"><span>-2h</span><span>-1h</span><span>现在</span></div>
      </div>
      <div className="ew-panel process-section unit-parameter-section">
        <div className="process-section-title"><span>关键运行参数</span><small>实时值 / 参考值</small></div>
        <div className="unit-parameter-list">
          {rows.map(({ cardId, title, band, bandLeft, bandWidth, dotLeft }) => {
            const card = cards?.find((item) => item.id === cardId);
            const reading = read(pointForCard(cardId), card?.fractionDigits ?? undefined);
            return (
              <div className={`ew-inset unit-parameter-row ${reading.value === null ? 'is-fault' : ''}`} key={cardId} data-testid={cardId}>
                <span>{title}</span>
                <strong>{reading.display}{reading.unit && <small>{reading.unit}</small>}</strong>
                <em>{reading.value === null ? reading.status : band ?? reading.status}</em>
                {band && reading.value !== null && (
                  <div className="unit-parameter-bar">
                    <i style={{ left: bandLeft, width: bandWidth }} />
                    <b style={{ left: dotLeft }} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
