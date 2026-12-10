import { useEarlyWarningStore } from '@/stores/earlyWarningStore';
import type { GasificationUnitId } from '../../../contracts/scene-controller.contract';
import type { WarningEventDto } from '../../../contracts/data-source.contract';
import { HazardEventRecords, type HazardEventContext } from './HazardEventRecords';

export interface UnitMetaItem {
  id: GasificationUnitId;
  name: string;
  description: string;
}

export const GASIFICATION_UNITS: UnitMetaItem[] = [
  {
    id: 'coal',
    name: '磨煤',
    description: '负责原煤破碎、磨制与粉煤输送，保障后续制浆系统的连续稳定供料。',
  },
  {
    id: 'slurry',
    name: '制浆',
    description: '负责煤浆配制、浓度调节与储存输送，是气化炉进料质量的关键环节。',
  },
  {
    id: 'gas',
    name: '气化',
    description: '负责气化炉本体、激冷与排渣系统的温度、压力和进口监测与预警，是气化装置的核心单元。',
  },
  {
    id: 'flash',
    name: '闪蒸',
    description: '负责高温黑水闪蒸降压与热量回收，维持系统水平衡与能耗稳定。',
  },
  {
    id: 'water',
    name: '灰水',
    description: '负责灰水收集、沉降与循环利用，保障系统水质及排放合规。',
  },
  {
    id: 'shift',
    name: '变换',
    description: '负责合成气一氧化碳变换反应与温度控制，调节氢碳比满足下游需求。',
  },
];

export function FactoryRiskPanel({ activeAlerts, warningIssue }: { activeAlerts: number; warningIssue?: string }) {
  const monitoredPoints = useEarlyWarningStore((state) => state.runtimeConfig?.points.length ?? 0);
  const count = warningIssue ? (activeAlerts ? `≥${activeAlerts}` : '—') : activeAlerts;
  return (
    <div className="factory-risks">
      <div className="ew-panel safety-duration-panel">
        <div className="safety-duration-head"><span>当前隐患</span></div>
        <div className="safety-duration-value"><strong>{count}</strong><span>条</span></div>
      </div>
      <div className="ew-panel monitor-points-panel">
        <div className="safety-duration-head"><span>监测点位</span></div>
        <div className="safety-duration-value"><strong>{monitoredPoints}</strong><span>点</span></div>
      </div>
    </div>
  );
}

export function PlantOverviewPanel({
  selectedUnit,
  alertActive,
  activeWarning,
}: {
  selectedUnit: GasificationUnitId;
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
}) {
  if (!activeWarning || !alertActive || selectedUnit !== 'gas') return null;

  return (
    <div className="plant-ov">
      <div className="plant-ov-active-hazards">
        <div className="plant-ov-label">
          <span>当前隐患 · 1</span>
        </div>
        <div className="ew-inset plant-ov-hazard plant-ov-warning">
          <header>
            <b>
              <i />
              {activeWarning.title}
            </b>
            <em>预警</em>
          </header>
          <small>{activeWarning.unitName} · {activeWarning.time}</small>
          <p>{activeWarning.riskStatement}</p>
        </div>
      </div>
    </div>
  );
}

export function UnitDiagnosisPanel({
  alertActive,
  activeWarning,
  visibleStep,
  hazardEventContext,
  warningIssue,
  showRecovered,
  onToggleRecovered,
}: {
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
  visibleStep: number;
  hazardEventContext?: HazardEventContext;
  warningIssue?: string;
  showRecovered: boolean;
  onToggleRecovered: () => void;
}) {
  if (!activeWarning) return <div className="ew-panel warning-head" role="status">{warningIssue ?? '暂无预警记录'}</div>;
  const { causes, consequences, actions, title, code } = activeWarning;

  return (
    <>
      <div className={`ew-panel warning-head ${alertActive ? '' : 'is-recovered'}`}>
        <div>
          <span className="severity">{alertActive ? '工艺预警' : hazardEventContext ? '历史预警' : '已恢复'}</span>
          <h2>{title}</h2>
        </div>
        <div className="warning-head-meta">
          <div>{code}</div>
          <div>{activeWarning.unitName}</div>
          {!alertActive && (
            <button type="button" className="analysis-record-button" onClick={onToggleRecovered}>
              {showRecovered ? '收起分析记录' : '查看分析记录'}
            </button>
          )}
        </div>
      </div>

      <div className="alert-scroll">
        {warningIssue && <p role="status">{warningIssue}</p>}
        {hazardEventContext && showRecovered && (
          <HazardEventRecords {...hazardEventContext} hazardId={activeWarning.id} />
        )}
        {!hazardEventContext && !alertActive && visibleStep === 0 && (
          <div className="ew-inset" style={{ padding: 14 }}>
            <span style={{ color: '#16c7a5', fontSize: 12 }}>分析记录已归档</span>
            <p style={{ margin: '6px 0 0', color: '#7f91a1', fontSize: 12 }}>
              点击上方“查看分析记录”查看本次隐患诊断结果。
            </p>
          </div>
        )}
        {visibleStep >= 1 && !(hazardEventContext && showRecovered) && activeWarning.riskStatement && (
          <div className="ew-inset risk-box">
            <h4>潜在风险</h4>
            <p>{activeWarning.riskStatement}</p>
          </div>
        )}
        {visibleStep >= 2 && causes.length > 0 && (
          <section className="detail-section">
            <div className="section-title">
              <span>发生原因</span>
            </div>
            <div className="cause-row">
              {causes.map((item, idx) => (
                <span key={item}>
                  <b style={{ color: '#32c8ed' }}>{String(idx + 1).padStart(2, '0')}</b>
                  <span>{item}</span>
                </span>
              ))}
            </div>
          </section>
        )}
        {visibleStep >= 3 && consequences.length > 0 && (
          <section className="detail-section">
            <div className="section-title">
              <span>可能后果</span>
              <em>按严重程度排序</em>
            </div>
            <ol className="consequence-list">
              {consequences.map((item, idx) => (
                <li key={item.text} className={item.severity === '严重' ? 'critical' : ''}>
                  <span>{idx + 1}</span>
                  <p>{item.text}</p>
                  <em className={`csq-tag sev-${item.severity}`}>
                    {item.severity} · {item.likelihood}
                  </em>
                </li>
              ))}
            </ol>
          </section>
        )}
        {visibleStep >= 4 && actions.length > 0 && (
          <section className="detail-section actions">
            <div className="section-title">
              <span>行动建议</span>
              <em>按优先级排序</em>
            </div>
            <ol>
              {actions.map((item, idx) => (
                <li key={item}>
                  <span>{idx + 1}</span>
                  <p>{item}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  );
}
