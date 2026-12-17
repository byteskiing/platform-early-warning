import { useEffect, useState } from 'react';
import type { WarningConsequenceDto, WarningEventDto } from '../../../contracts/data-source.contract';
import { HazardEventRecords, type HazardEventContext } from './HazardEventRecords';

export interface HazardAnalysisCardProps {
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
  visibleStep: number;
  hazardEventContext?: HazardEventContext;
  warningIssue?: string;
  showRecovered: boolean;
  hideHeader?: boolean;
  onToggleRecovered: () => void;
}

export function formatHazardDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  if (safe < 60) return `持续 ${safe}秒`;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remSeconds = safe % 60;
  if (hours > 0) return `持续 ${hours}小时${minutes}分`;
  return `持续 ${minutes}分${remSeconds}秒`;
}

function formatConsequenceTag(item: WarningConsequenceDto): string | null {
  const parts: string[] = [];
  if (item.severity?.trim()) parts.push(item.severity.trim());
  const likelihood = item.likelihood?.trim();
  if (likelihood) {
    parts.push(likelihood.startsWith('可能性') ? likelihood : `可能性${likelihood}`);
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

function useLiveDurationSeconds(alertActive: boolean, lastTriggeredAt?: string | null, fallbackSec = 0): number {
  const compute = () => {
    if (!alertActive) return 0;
    if (lastTriggeredAt) {
      const parsed = Date.parse(lastTriggeredAt);
      if (Number.isFinite(parsed)) return Math.max(0, Math.floor((Date.now() - parsed) / 1000));
    }
    return fallbackSec;
  };

  const [seconds, setSeconds] = useState(compute);

  useEffect(() => {
    setSeconds(compute());
    if (!alertActive || !lastTriggeredAt) return undefined;
    const timer = window.setInterval(() => {
      setSeconds(compute());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [alertActive, lastTriggeredAt, fallbackSec]);

  return seconds;
}

export function HazardAnalysisCard({
  alertActive,
  activeWarning,
  visibleStep,
  hazardEventContext,
  warningIssue,
  showRecovered,
  hideHeader = false,
  onToggleRecovered,
}: HazardAnalysisCardProps) {
  const durationSeconds = useLiveDurationSeconds(
    alertActive,
    activeWarning?.lastTriggeredAt,
    activeWarning?.durationSec ?? 0,
  );

  if (!activeWarning) {
    return <div className="ew-panel warning-head" role="status">{warningIssue ?? '暂无预警记录'}</div>;
  }

  const { causes: [cause], consequences, actions, title, code, unitName, time } = activeWarning;
  const durationLabel = alertActive
    ? (activeWarning.lastTriggeredAt || durationSeconds > 0 ? formatHazardDuration(durationSeconds) : time)
    : '';

  return (
    <>
      {!hideHeader && (
        <div className={`ew-panel warning-head ${alertActive ? '' : 'is-recovered'}`}>
          {alertActive ? (
            <>
              <div className="warning-head-top">
                <span className="severity">工艺预警</span>
                {code ? <span className="warning-code">{code}</span> : null}
              </div>
              <div className="warning-head-main">
                <b><i />{title || '—'}</b>
                <div className="warning-head-unit-meta">
                  {unitName ? <span>{unitName}</span> : null}
                  {durationLabel ? <small>{durationLabel}</small> : null}
                </div>
              </div>
            </>
          ) : (
            <>
              <header>
                <b><i />{title || '—'}</b>
                <span className="severity">{hazardEventContext ? '历史预警' : '已恢复'}</span>
              </header>
              <small>{[unitName, time, code].map((v) => v || '—').join(' · ')}</small>
              <div className="warning-head-meta">
                <button type="button" className="analysis-record-button" onClick={onToggleRecovered}>
                  {showRecovered ? '收起分析记录' : '查看分析记录'}
                </button>
              </div>
            </>
          )}
        </div>
      )}

      <div className="alert-scroll">
        {warningIssue && <p role="status">{warningIssue}</p>}
        {hazardEventContext && showRecovered && !alertActive && (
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
              <em>按严重程度、可能性排序</em>
            </div>
            <ol className="consequence-list">
              {consequences.map((item, idx) => {
                const tag = formatConsequenceTag(item);
                return (
                  <li key={`${idx}-${item.text}`} className={item.severity === '严重' ? 'critical' : ''}>
                    <span>{idx + 1}</span>
                    <p>{item.text}</p>
                    {tag ? (
                      <em className={`csq-tag sev-${item.severity ?? 'neutral'}`}>
                        {tag}
                      </em>
                    ) : null}
                  </li>
                );
              })}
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
                <li key={`${idx}-${item}`}>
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
