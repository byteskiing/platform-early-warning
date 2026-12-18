import { ArrowUpRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import earlyWarningAgent from '../../../../assets/early-warning-agent.webp';
import type { AgentRunDto, KeyPointConfig, WarningEventDto } from '../../../contracts/data-source.contract';
import type { TwinFocusLevel } from '../../../contracts/scene-controller.contract';
import type { HazardEventContext } from './HazardEventRecords';
import { AgentAvatar, AgentStatusPanel, AgentThinking, StatusPill } from './AgentAvatar';
import { HazardAnalysisCard } from './HazardAnalysisCard';
import { FactoryRiskPanel, PlantOverviewPanel, UnitDiagnosisPanel } from './PlantAndUnitPanels';

interface RightAnalysisPanelProps {
  level: TwinFocusLevel;
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
  activeWarnings?: WarningEventDto[];
  activeWarningCount: number;
  warningIssue?: string;
  points: KeyPointConfig[];
  diagnosisWarning: WarningEventDto | null;
  recoveredWarnings?: WarningEventDto[];
  hazardEventContext?: HazardEventContext;
  agentRun: AgentRunDto;
  agentStatusRun?: AgentRunDto;
  visibleAnalysisStep: number;
  showRecoveredAnalysis: boolean;
  onStartDiagnosis?: () => void;
  onToggleRecovered: () => void;
}

function HybridModelPanel() {
  return (
    <div className="ew-panel hybrid-model-panel">
      <header>
        <span>工艺混合模型</span>
      </header>
      <div className="hybrid-model-graph" aria-label="实时工艺数据、机理约束与专家知识融合后进行因果推演和决策验证">
        <svg viewBox="0 0 320 150" preserveAspectRatio="none" aria-hidden="true">
          <path d="M58 30 C96 30 105 62 145 72" />
          <path d="M262 30 C224 30 215 62 175 72" />
          <path d="M58 120 C96 120 105 90 145 79" />
          <path d="M175 79 C215 90 224 120 262 120" />
        </svg>
        <span className="hybrid-node node-data">
          <b>实时工艺数据</b>
          <small>在线数据</small>
        </span>
        <span className="hybrid-node node-mechanism">
          <b>机理约束</b>
          <small>质量 · 能量</small>
        </span>
        <span className="hybrid-node node-knowledge">
          <b>专家知识链</b>
          <small>规则 · 案例</small>
        </span>
        <span className="hybrid-node node-output">
          <b>决策验证</b>
          <small>依据闭环</small>
        </span>
        <div className="hybrid-model-core">
          <i />
          <i />
          <span>
            <b>混合模型</b>
            <small>融合推演</small>
          </span>
        </div>
      </div>
      <div className="hybrid-model-flow" aria-label="模型处理阶段">
        {['数据感知', '机理约束', '因果推演', '决策验证'].map((step, index) => (
          <span key={step}>
            <i>{index + 1}</i>
            {step}
          </span>
        ))}
      </div>
    </div>
  );
}

function HazardSelectionList({
  warnings,
  selectedId,
  onSelect,
}: {
  warnings: WarningEventDto[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="ew-panel hazard-list-panel">
      <header className="hazard-list-head">
        <span>隐患列表</span>
        <small>{warnings.length} 条</small>
      </header>
      <div className="hazard-list-items" role="listbox" aria-label="隐患列表">
        {warnings.map((item, index) => {
          const isSelected = item.id === selectedId;
          const severity = item.severity?.toLowerCase();
          return (
            <button
              key={item.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`ew-inset hazard-list-item ${isSelected ? 'is-selected' : ''}`}
              onClick={() => onSelect(item.id)}
            >
              <span className="hazard-list-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="hazard-list-title">
                {severity ? <i className={`risk-dot risk-${severity}`} /> : null}
                {item.title || '—'}
              </span>
              <small className="hazard-list-meta">
                {[item.unitName, item.time].filter(Boolean).join(' · ') || '—'}
              </small>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function RightAnalysisPanel({
  level,
  alertActive,
  activeWarning,
  activeWarnings,
  activeWarningCount,
  warningIssue,
  points,
  diagnosisWarning,
  recoveredWarnings,
  hazardEventContext,
  agentRun,
  agentStatusRun,
  visibleAnalysisStep,
  showRecoveredAnalysis,
  onStartDiagnosis,
  onToggleRecovered,
}: RightAnalysisPanelProps) {
  const agentActive = agentRun.status === 'working' || agentRun.status === 'done';
  const hazardList = useMemo(
    () => (activeWarnings && activeWarnings.length > 0 ? activeWarnings : activeWarning ? [activeWarning] : []),
    [activeWarnings, activeWarning],
  );
  const [selectedWarningId, setSelectedWarningId] = useState<string | null>(activeWarning?.id ?? null);

  useEffect(() => {
    setSelectedWarningId(activeWarning?.id ?? hazardList[0]?.id ?? null);
  }, [activeWarning?.id]);

  useEffect(() => {
    if (selectedWarningId && !hazardList.some((w) => w.id === selectedWarningId)) {
      setSelectedWarningId(activeWarning?.id ?? hazardList[0]?.id ?? null);
    }
  }, [activeWarning?.id, hazardList, selectedWarningId]);

  const displayedWarning = hazardList.find((w) => w.id === selectedWarningId) ?? activeWarning;
  const showHazardList = (level === 'plant' || level === 'unit') && alertActive && hazardList.length > 0;

  return (
    <section className="ew-shell right-workspace">
      <div className={`ew-panel agent-hero ${alertActive ? 'is-alerting' : ''}`}>
        <button
          type="button"
          className="agent-avatar-button"
          disabled
          title="隐患状态"
          aria-label="隐患状态"
        >
          <AgentAvatar
            name="预警协同智能体"
            src={earlyWarningAgent}
            size="lg"
            status={alertActive ? 'warning' : 'working'}
          />
        </button>

        <div className="agent-copy" aria-live="polite">
          <span>预警协同智能体</span>
          <h3>
            {alertActive
              ? (displayedWarning
                ? `隐患播报：${displayedWarning.unitName || ''}${displayedWarning.title}`
                : agentRun.label)
              : '正在智能监测隐患'}{' '}
            {(!alertActive || agentActive) && <AgentThinking />}
          </h3>
          {alertActive
            ? (agentRun.detail && <p>{agentRun.detail}</p>)
            : <p>已调用 38 个专业智能体</p>}
        </div>

        {alertActive && onStartDiagnosis ? (
          <button type="button" className="agent-enter-analysis" onClick={onStartDiagnosis}>
            启动诊断
            <ArrowUpRight size={12} />
          </button>
        ) : alertActive ? (
          <StatusPill tone={agentActive ? "brand" : "neutral"}>{agentActive ? "运行中" : "待接入"}</StatusPill>
        ) : (
          <StatusPill tone="brand">运行中</StatusPill>
        )}
      </div>

      {showHazardList ? (
        <HazardSelectionList
          warnings={hazardList}
          selectedId={displayedWarning?.id ?? null}
          onSelect={setSelectedWarningId}
        />
      ) : (
        <HybridModelPanel />
      )}

      {(level === 'factory' || (level === 'plant' && !alertActive)) && (
        <div className="ew-panel tuff-status-wrap">
          <div className="tuff-label">
            <span>智能体协同状态</span>
            <em>实时协同轨迹</em>
          </div>
          <AgentStatusPanel
            data={agentStatusRun ?? agentRun}
            maxSteps={4}
          />
        </div>
      )}

      {level === 'factory' ? (
        <FactoryRiskPanel points={points} />
      ) : alertActive && displayedWarning ? (
        <HazardAnalysisCard
          hideHeader
          alertActive
          activeWarning={displayedWarning}
          warningIssue={warningIssue}
          hazardEventContext={hazardEventContext}
          visibleStep={visibleAnalysisStep}
          showRecovered={false}
          onToggleRecovered={onToggleRecovered}
        />
      ) : level === 'plant' ? (
        <>
          {warningIssue && <p role="status">{warningIssue}</p>}
          <PlantOverviewPanel
            alertActive={alertActive}
            activeWarning={activeWarning}
            activeWarningCount={activeWarningCount}
          />
        </>
      ) : (
        <UnitDiagnosisPanel
          alertActive={diagnosisWarning?.status === 'active'}
          activeWarning={diagnosisWarning}
          recoveredWarnings={recoveredWarnings}
          warningIssue={warningIssue}
          hazardEventContext={hazardEventContext}
          visibleStep={visibleAnalysisStep}
          showRecovered={showRecoveredAnalysis}
          onToggleRecovered={onToggleRecovered}
        />
      )}
    </section>
  );
}
