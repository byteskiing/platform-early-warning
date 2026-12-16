import type { KeyPointConfig, WarningEventDto } from '../../../contracts/data-source.contract';
import { HazardAnalysisCard } from './HazardAnalysisCard';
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

export { HazardAnalysisCard as UnitDiagnosisPanel };
