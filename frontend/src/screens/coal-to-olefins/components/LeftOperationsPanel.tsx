import { Factory, Scale, TrendingUp } from 'lucide-react';
import type { TwinFocusLevel } from '../../../contracts/scene-controller.contract';
import type { WarningEventDto } from '../../../contracts/data-source.contract';
import { useEarlyWarningStore } from '../../../stores/earlyWarningStore';
import { NeedleGauge, RingProgress, RollingNumber, TrendChart } from './CockpitCharts';
import { StatusPill } from './AgentAvatar';

const FACTORY_LOAD_SERIES = [
  71, 72, 70, 73, 75, 74, 76, 78, 77, 79, 78, 80, 79, 81, 80, 78, 79, 77, 78, 79, 78, 80, 79, 78.6,
];
const OXYGEN_NORMAL_SERIES = [411.6, 411.7, 411.7, 411.8, 411.7, 411.8, 411.8, 411.7, 411.8, 411.9, 411.8, 411.8];
const OXYGEN_ALERT_SERIES = [411.6, 411.7, 411.7, 411.8, 411.8, 411.9, 412, 414, 416.5, 418.5, 420.5, 422];

function readNumericTag(
  resolveTagHealth: ReturnType<typeof useEarlyWarningStore.getState>['resolveTagHealth'],
  tagId: number,
  fallback: number,
) {
  const { tag, isHealthy, reason } = resolveTagHealth(tagId);
  const num = typeof tag?.value === 'number' ? tag.value : Number(tag?.value);
  return {
    value: Number.isFinite(num) ? num : fallback,
    isHealthy,
    reason,
  };
}

export function LeftOperationsPanel({
  level,
  unitTitle,
  alertActive,
  warnings,
}: {
  level: TwinFocusLevel;
  unitTitle: string;
  alertActive: boolean;
  warnings: WarningEventDto[];
}) {
  const tagsById = useEarlyWarningStore((s) => s.tagsById);
  const serverStatesById = useEarlyWarningStore((s) => s.serverStatesById);
  const resolveTagHealth = useEarlyWarningStore((s) => s.resolveTagHealth);
  void tagsById;
  void serverStatesById;

  if (level === 'factory') {
    const loadTag = readNumericTag(resolveTagHealth, 3001, 78.6);
    const healthTag = readNumericTag(resolveTagHealth, 3002, 87.0);
    const hazardRows =
      warnings.length > 0
        ? warnings.slice(0, 5)
        : [
            { id: 'h-1', severity: 'P2' as const, title: '尾气 H₂S/SO₂ 比值偏离', status: 'recovered' as const, time: '09:15' },
            { id: 'h-2', severity: 'P1' as const, title: '酸气烃类含量超标', status: 'recovered' as const, time: '08:58' },
            { id: 'h-3', severity: 'P2' as const, title: '气化炉渣口压差持续上升', status: 'recovered' as const, time: '08:20' },
          ];

    return (
      <section className="ew-shell factory-dashboard">
        <div className="ew-shell-header">
          <div className="ew-icon-tile">
            <Factory size={16} />
          </div>
          <div className="ew-shell-header-text">
            <h3>工厂运行总览</h3>
          </div>
          <div className="ew-shell-header-aside">
            <span className="process-live">
              <i />
              实时
            </span>
          </div>
        </div>

        <div className="ew-panel factory-load-primary">
          <RingProgress value={loadTag.value} className="factory-load-ring">
            <strong>
              <RollingNumber value={loadTag.value.toFixed(1)} />
              <small>%</small>
            </strong>
            <span>实时负荷</span>
          </RingProgress>
          <div className="factory-load-primary-copy">
            <span>工厂实时负荷</span>
            <strong>{loadTag.isHealthy ? '稳态运行' : `测点异常 (${loadTag.reason})`}</strong>
          </div>
        </div>

        <div className="ew-panel chart-panel">
          <div className="factory-section-title">
            <span>工厂负荷趋势</span>
            <small>近 24 h</small>
          </div>
          <TrendChart data={[...FACTORY_LOAD_SERIES.slice(0, -1), loadTag.value]} grid className="load-trend text-brand" />
          <div className="chart-axis">
            <span>00:00</span>
            <span>12:00</span>
            <span>现在</span>
          </div>
        </div>

        <div className="ew-panel factory-units-panel">
          <div className="factory-section-title">
            <span>工厂健康指数</span>
          </div>
          <div className="factory-health-summary">
            <NeedleGauge value={healthTag.value} className="factory-health-gauge">
              <strong>
                <RollingNumber value={healthTag.value.toFixed(1)} />
                <small>%</small>
              </strong>
            </NeedleGauge>
            <div className="factory-health-summary-copy">
              <b>{healthTag.isHealthy ? '总体运行良好' : '点位质量降级'}</b>
              <span>5 套装置在线</span>
            </div>
          </div>
          <div className="factory-history-heading">
            <span>历史隐患预警</span>
            <small>最近 {hazardRows.length} 条</small>
          </div>
          <div className="factory-hazard-list">
            {hazardRows.map((hazard, index) => (
              <div className="factory-hazard-row" key={hazard.id}>
                <strong>{String(index + 1).padStart(2, '0')}</strong>
                <span>
                  <i className={`risk-dot risk-${hazard.severity.toLowerCase()}`} />
                  {hazard.title}
                </span>
                <em className={hazard.status === 'recovered' ? 'is-recovered' : ''}>
                  {hazard.status === 'recovered' ? '已恢复' : '处理中'}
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

  const oxyRatio = readNumericTag(resolveTagHealth, 1001, alertActive ? 422 : 411.8);
  const gasTemp = readNumericTag(resolveTagHealth, 1002, 1348);
  const slurryConc = readNumericTag(resolveTagHealth, 1006, 59.2);
  const carbonConv = readNumericTag(resolveTagHealth, 1007, 98.3);
  const syngasOut = readNumericTag(resolveTagHealth, 1008, 159800);
  const isOxyHigh = alertActive || oxyRatio.value > 412;

  return (
    <section className="ew-shell process-dashboard">
      <div className="ew-shell-header">
        <div className="ew-icon-tile">
          <TrendingUp size={16} />
        </div>
        <div className="ew-shell-header-text">
          <h3>{unitTitle}</h3>
        </div>
        <div className="ew-shell-header-aside">
          <span className="process-live">
            <i />
            实时
          </span>
        </div>
      </div>

      <div className={`ew-panel process-primary ${isOxyHigh ? 'is-warning' : ''}`}>
        <div className="process-primary-head">
          <div>
            <div className="ew-icon-tile" data-tone={isOxyHigh ? 'amber' : undefined}>
              <Scale size={15} />
            </div>
            <b>氧煤比 (R1201)</b>
          </div>
          <StatusPill tone={!oxyRatio.isHealthy ? 'negative' : isOxyHigh ? 'warning' : 'positive'}>
            {!oxyRatio.isHealthy ? '质量异常' : isOxyHigh ? '偏高' : '正常'}
          </StatusPill>
        </div>
        <div className="process-primary-value">
          <strong>
            <RollingNumber value={oxyRatio.isHealthy ? oxyRatio.value.toFixed(1) : 'Bad'} />
            <small>Nm³/m³</small>
          </strong>
          <em className={isOxyHigh ? '' : 'is-stable'}>{isOxyHigh ? '↑ 2.48%' : '稳定'}</em>
        </div>
        <TrendChart
          data={isOxyHigh ? OXYGEN_ALERT_SERIES : OXYGEN_NORMAL_SERIES}
          target={412}
          grid
          className={`process-primary-chart ${isOxyHigh ? 'text-warning' : 'text-brand'}`}
        />
        <div className="chart-axis">
          <span>-2h</span>
          <span>-1h</span>
          <span>现在</span>
        </div>
        <div className="process-primary-foot">
          <span className="process-target-label">正常值</span>
          <b>411.8</b>
        </div>
      </div>

      <div className="ew-panel process-section">
        <div className="process-section-title">
          <span>关键运行参数</span>
          <small>实时值 / 参考值</small>
        </div>
        <div className="unit-parameter-list">
          <div className={`ew-inset unit-parameter-row ${!gasTemp.isHealthy ? 'is-fault' : ''}`}>
            <span>气化炉温度</span>
            <strong>
              {gasTemp.isHealthy ? gasTemp.value.toFixed(0) : 'Bad'}
              <small>°C</small>
            </strong>
            <em>{gasTemp.isHealthy ? '正常 · 1,300–1,380' : gasTemp.reason || '测点质量异常'}</em>
            <div className="unit-parameter-bar">
              <i style={{ left: '40%', width: '32%' }} />
              <b style={{ left: '59%' }} />
            </div>
          </div>
          <div className={`ew-inset unit-parameter-row is-attention ${!slurryConc.isHealthy ? 'is-fault' : ''}`}>
            <span>煤浆浓度</span>
            <strong>
              {slurryConc.isHealthy ? slurryConc.value.toFixed(1) : 'Bad'}
              <small>%</small>
            </strong>
            <em>{slurryConc.isHealthy ? '目标 60.0%' : slurryConc.reason || '测点质量异常'}</em>
            <div className="unit-parameter-bar">
              <i style={{ left: '45%', width: '10%' }} />
              <b style={{ left: '42%' }} />
            </div>
          </div>
          <div className={`ew-inset unit-parameter-row ${!carbonConv.isHealthy ? 'is-fault' : ''}`}>
            <span>碳转化率</span>
            <strong>
              {carbonConv.isHealthy ? carbonConv.value.toFixed(1) : 'Bad'}
              <small>%</small>
            </strong>
            <em>目标 ≥ 98.0%</em>
            <div className="unit-parameter-bar">
              <i style={{ left: '60%', width: '40%' }} />
              <b style={{ left: '66%' }} />
            </div>
          </div>
          <div className={`ew-inset unit-parameter-row ${!syngasOut.isHealthy ? 'is-fault' : ''}`}>
            <span>有效气产量</span>
            <strong>
              {syngasOut.isHealthy ? syngasOut.value.toLocaleString('en-US', { maximumFractionDigits: 0 }) : 'Bad'}
              <small>Nm³/h</small>
            </strong>
            <em>参考 155,000–165,000</em>
            <div className="unit-parameter-bar">
              <i style={{ left: '25%', width: '50%' }} />
              <b style={{ left: '49%' }} />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
