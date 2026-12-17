import { ArrowUpRight } from 'lucide-react';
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
  activeWarningCount: number;
  warningIssue?: string;
  points: KeyPointConfig[];
  diagnosisWarning: WarningEventDto | null;
  hazardEventContext?: HazardEventContext;
  agentRun: AgentRunDto;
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

export function RightAnalysisPanel({
  level,
  alertActive,
  activeWarning,
  activeWarningCount,
  warningIssue,
  points,
  diagnosisWarning,
  hazardEventContext,
  agentRun,
  visibleAnalysisStep,
  showRecoveredAnalysis,
  onStartDiagnosis,
  onToggleRecovered,
}: RightAnalysisPanelProps) {
  const agentActive = agentRun.status === 'working' || agentRun.status === 'done';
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
            status={alertActive ? 'warning' : agentActive ? 'working' : 'idle'}
          />
        </button>

        <div className="agent-copy" aria-live="polite">
          <span>预警协同智能体</span>
          <h3>
            {alertActive && activeWarning
              ? `隐患播报：${activeWarning.unitName || ''}${activeWarning.title}`
              : agentRun.label}{' '}
            {agentActive && <AgentThinking />}
          </h3>
          {agentRun.detail && <p>{agentRun.detail}</p>}
        </div>

        {alertActive && onStartDiagnosis ? (
          <button type="button" className="agent-enter-analysis" onClick={onStartDiagnosis}>
            启动诊断
            <ArrowUpRight size={12} />
          </button>
        ) : (
          <StatusPill tone={agentActive ? "brand" : "neutral"}>{agentActive ? "运行中" : "待接入"}</StatusPill>
        )}
      </div>

      <HybridModelPanel />

      {level !== 'unit' && !alertActive && (
        <div className="ew-panel tuff-status-wrap">
          <div className="tuff-label">
            <span>智能体协同状态</span>
            <em>实时协同轨迹</em>
          </div>
          <AgentStatusPanel
            data={agentRun}
            maxSteps={4}
          />
        </div>
      )}

      {alertActive && activeWarning ? (
        <HazardAnalysisCard
          alertActive
          activeWarning={activeWarning}
          warningIssue={warningIssue}
          hazardEventContext={hazardEventContext}
          visibleStep={visibleAnalysisStep}
          showRecovered={false}
          onToggleRecovered={onToggleRecovered}
        />
      ) : level === 'factory' ? (
        <FactoryRiskPanel activeAlerts={activeWarningCount} warningIssue={warningIssue} points={points} />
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
