import { useEffect, useState } from 'react';
import type { KeyPointConfig, WarningEventDto } from '../../../contracts/data-source.contract';
import { HazardAnalysisCard } from './HazardAnalysisCard';
import { useRuntimeReadings } from './runtimeReadings';

// Hardcoded system launch timestamp until backend provides the real launch time.
export const SYSTEM_LAUNCH_AT_MS = Date.parse('2026-12-17T15:00:00+08:00');

export function computeMonitoringDuration(nowMs: number = Date.now()): { days: number; hours: number } {
  const elapsedHours = Math.max(0, Math.floor((nowMs - SYSTEM_LAUNCH_AT_MS) / 3_600_000));
  return {
    days: Math.floor(elapsedHours / 24),
    hours: elapsedHours % 24,
  };
}

export function FactoryRiskPanel({ points }: { points: KeyPointConfig[] }) {
  const { read, pointForCard } = useRuntimeReadings(points);
  const witness = read(pointForCard('factory-witness-total'));
  const [duration, setDuration] = useState(() => computeMonitoringDuration());

  useEffect(() => {
    setDuration(computeMonitoringDuration());
    const timer = window.setInterval(() => {
      setDuration(computeMonitoringDuration());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="factory-risks">
      <div className="ew-panel safety-duration-panel">
        <div className="safety-duration-head">
          <span>预警系统监控</span>
          <small>实时累计</small>
        </div>
        <div className="safety-duration-value">
          <strong>{duration.days}</strong>
          <span>天</span>
          <strong>{duration.hours}</strong>
          <span>小时</span>
        </div>
      </div>
      <div className="ew-panel monitor-points-panel">
        <div className="safety-duration-head"><span>预警平台监控点数</span></div>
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
