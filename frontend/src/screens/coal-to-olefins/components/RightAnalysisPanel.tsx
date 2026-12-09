import { ArrowUpRight } from 'lucide-react';
import type { AgentRunDto, WarningEventDto } from '../../../contracts/data-source.contract';
import type { GasificationUnitId, TwinFocusLevel } from '../../../contracts/scene-controller.contract';
import { AgentAvatar, AgentStatusPanel, AgentThinking, StatusPill } from './AgentAvatar';
import { GASIFICATION_UNITS, PlantOverviewPanel, UnitDiagnosisPanel } from './PlantAndUnitPanels';

interface RightAnalysisPanelProps {
  level: TwinFocusLevel;
  selectedUnit: GasificationUnitId;
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
  agentRun: AgentRunDto;
  visibleAnalysisStep: number;
  showRecoveredAnalysis: boolean;
  onReportHazard: () => void;
  onStartDiagnosis: () => void;
  onSelectPlantTab: (unitId: GasificationUnitId) => void;
  onEnterUnit: (unitId: GasificationUnitId) => void;
  onToggleRecovered: () => void;
}

function HybridModelPanel() {
  return (
    <div className="ew-panel hybrid-model-panel">
      <header>
        <span>工艺混合模型</span>
      </header>
      <div className="hybrid-model-graph">
        <svg viewBox="0 0 320 140" preserveAspectRatio="none" aria-hidden="true">
          <path d="M58 28 C96 28 105 58 145 68" />
          <path d="M262 28 C224 28 215 58 175 68" />
          <path d="M58 112 C96 112 105 84 145 75" />
          <path d="M175 75 C215 84 224 112 262 112" />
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
          <span>
            <b>混合模型</b>
            <small>融合推演</small>
          </span>
        </div>
      </div>
      <div className="hybrid-model-flow">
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

function FactoryRiskPanel() {
  return (
    <div className="factory-risks">
      <div className="ew-panel safety-duration-panel">
        <div className="safety-duration-head">
          <span>预警系统监控</span>
          <small>实时累计</small>
        </div>
        <div className="safety-duration-value">
          <strong>186</strong>
          <span>天</span>
          <strong>14</strong>
          <span>小时</span>
        </div>
      </div>
      <div className="ew-panel monitor-points-panel">
        <div className="safety-duration-head">
          <span>监测点位</span>
          <small>实时接入</small>
        </div>
        <div className="safety-duration-value">
          <strong>386</strong>
          <span>点</span>
        </div>
      </div>
    </div>
  );
}

export function RightAnalysisPanel({
  level,
  selectedUnit,
  alertActive,
  activeWarning,
  agentRun,
  visibleAnalysisStep,
  showRecoveredAnalysis,
  onReportHazard,
  onStartDiagnosis,
  onSelectPlantTab,
  onEnterUnit,
  onToggleRecovered,
}: RightAnalysisPanelProps) {
  const unitMeta = GASIFICATION_UNITS.find((u) => u.id === selectedUnit) ?? GASIFICATION_UNITS[2];
  const agentCount = level === 'factory' ? 38 : level === 'plant' ? 6 : unitMeta.agents;

  return (
    <section className="ew-shell right-workspace">
      <div className={`ew-panel agent-hero ${alertActive ? 'is-alerting' : ''}`}>
        <button
          type="button"
          className="agent-orbit"
          onClick={onReportHazard}
          title={alertActive ? '点击恢复正常工况' : '点击智能体，模拟播报气化单元隐患'}
          aria-label="点击智能体触发或恢复隐患播报"
        >
          <i />
          <AgentAvatar name="预警协同智能体" size="lg" status={alertActive ? 'warning' : 'working'} />
        </button>

        <div className="agent-copy" aria-live="polite">
          <span>预警协同智能体</span>
          {alertActive ? (
            <>
              <h3>隐患播报：气化单元氧煤比偏高</h3>
              <p>已调用 {agentCount} 个专业智能体</p>
            </>
          ) : (
            <>
              <h3>
                正在智能监测隐患 <AgentThinking />
              </h3>
              <p>已调用 {agentCount} 个专业智能体</p>
            </>
          )}
        </div>

        {alertActive ? (
          <button type="button" className="agent-enter-analysis" onClick={onStartDiagnosis}>
            启动诊断
            <ArrowUpRight size={12} />
          </button>
        ) : (
          <StatusPill tone="brand">运行中</StatusPill>
        )}
      </div>

      {level === 'factory' && <HybridModelPanel />}

      <div className="ew-panel tuff-status-wrap">
        <div className="tuff-label">
          <span>智能体协同状态</span>
          <span>{agentCount} 个智能体协同分析</span>
        </div>
        <AgentStatusPanel
          data={agentRun}
          maxSteps={level === 'factory' ? 6 : level === 'plant' ? 5 : 4}
        />
      </div>

      {level === 'factory' ? (
        <FactoryRiskPanel />
      ) : level === 'plant' ? (
        <PlantOverviewPanel
          selectedUnit={selectedUnit}
          alertActive={alertActive}
          onSelectTab={onSelectPlantTab}
          onEnterUnit={onEnterUnit}
        />
      ) : (
        <UnitDiagnosisPanel
          alertActive={alertActive}
          activeWarning={activeWarning}
          visibleStep={visibleAnalysisStep}
          showRecovered={showRecoveredAnalysis}
          onToggleRecovered={onToggleRecovered}
        />
      )}
    </section>
  );
}
