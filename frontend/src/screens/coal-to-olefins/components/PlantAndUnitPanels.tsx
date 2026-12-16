import type { KeyPointConfig, WarningEventDto } from '../../../contracts/data-source.contract';
import { HazardEventRecords, type HazardEventContext } from './HazardEventRecords';
import { useRuntimeReadings } from './runtimeReadings';

export function FactoryRiskPanel({ activeAlerts, warningIssue, points }: { activeAlerts: number; warningIssue?: string; points: KeyPointConfig[] }) {
  const { read, pointForCard } = useRuntimeReadings(points);
  const witness = read(pointForCard('factory-witness-total'));
  const count = warningIssue ? (activeAlerts ? `≥${activeAlerts}` : '—') : activeAlerts;
  return (
    <div className="factory-risks">
      <div className="ew-panel safety-duration-panel">
        <div className="safety-duration-head"><span>当前隐患</span></div>
        <div className="safety-duration-value"><strong>{count}</strong><span>条</span></div>
      </div>
      <div className="ew-panel monitor-points-panel">
        <div className="safety-duration-head"><span>预警平台监控点数 {witness.mock && '· 演示'}</span></div>
        <div className="safety-duration-value"><strong>{witness.display}</strong><span>个</span></div>
      </div>
    </div>
  );
}

export function PlantOverviewPanel({
  alertActive,
  activeWarning,
  activeWarningCount,
}: {
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
  activeWarningCount: number;
}) {
  if (!activeWarning || !alertActive) return null;

  return (
    <div className="plant-ov">
      <div className="plant-ov-active-hazards">
        <div className="plant-ov-label">
          <span>当前隐患 · {activeWarningCount}</span>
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
  const { causes: [cause], consequences, actions, title, code } = activeWarning;

  return (
    <>
      <div className={`ew-panel warning-head ${alertActive ? '' : 'is-recovered'}`}>
        <header>
          <b><i />{title || '—'}</b>
          <span className="severity">{alertActive ? '工艺预警' : hazardEventContext ? '历史预警' : '已恢复'}</span>
        </header>
        <small>{[activeWarning.unitName, activeWarning.time, code].map((v) => v || '—').join(' · ')}</small>
        {!alertActive && (
          <div className="warning-head-meta">
            <button type="button" className="analysis-record-button" onClick={onToggleRecovered}>
              {showRecovered ? '收起分析记录' : '查看分析记录'}
            </button>
          </div>
        )}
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
        {visibleStep >= 2 && cause && (
          <section className="detail-section">
            <div className="section-title">
              <span>发生原因</span>
            </div>
            <div className="cause-row">
              <span>
                <b style={{ color: '#32c8ed' }}>01</b>
                <span>{cause}</span>
              </span>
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
