import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { WarningEventDto } from '../../src/contracts/data-source.contract';
import { AgentAvatar, AgentStatusPanel } from '../../src/screens/coal-to-olefins/components/AgentAvatar';
import { computeMonitoringDuration, FactoryRiskPanel, SYSTEM_LAUNCH_AT_MS, UnitDiagnosisPanel } from '../../src/screens/coal-to-olefins/components/PlantAndUnitPanels';
import { RightAnalysisPanel } from '../../src/screens/coal-to-olefins/components/RightAnalysisPanel';
import { StageConsoleOverlay } from '../../src/screens/coal-to-olefins/components/StageConsoleOverlay';

const warning: WarningEventDto = {
  id: 'diagnosis-test',
  code: 'TEST-001',
  severity: 'P1',
  title: 'Test warning',
  status: 'active',
  unitId: 'gas',
  unitName: 'Gasification',
  time: '10:00',
  durationSec: 60,
  summary: 'Test summary',
  riskStatement: 'Test risk',
  causes: ['Primary cause', 'Secondary cause', 'Third cause'],
  consequences: [
    { text: 'First consequence', severity: '严重', likelihood: '高' },
    { text: 'Second consequence', severity: '一般', likelihood: '低' },
  ],
  actions: ['First action', 'Second action'],
};

function renderDiagnosis(props: Partial<ComponentProps<typeof UnitDiagnosisPanel>> = {}) {
  return renderToStaticMarkup(
    <UnitDiagnosisPanel
      alertActive
      activeWarning={warning}
      visibleStep={4}
      showRecovered={false}
      onToggleRecovered={() => {}}
      {...props}
    />,
  );
}

describe('cockpit controls', () => {
  it('uses the collaboration robot on the warning card and keeps the small agent icons', () => {
    const card = renderToStaticMarkup(
      <RightAnalysisPanel
        level="factory"
        alertActive
        activeWarning={warning}
        activeWarningCount={1}
        diagnosisWarning={null}
        agentRun={{ status: 'working', label: '分析中', startedAt: 0, steps: [] }}
        visibleAnalysisStep={0}
        showRecoveredAnalysis={false}
        onStartDiagnosis={() => {}}
        onToggleRecovered={() => {}}
      />,
    );

    expect(card).toMatch(/<button [^>]*class="agent-avatar-button"[^>]*><span class="agent-avatar"/);
    expect(card).toMatch(/<img [^>]*src="[^"]*early-warning-agent\.webp"/);
    expect(card).toContain('aria-label="预警协同智能体，预警"');
    expect(card).toContain('class="agent-state warning"');
    expect(card).toContain('启动诊断');

    const marker = renderToStaticMarkup(<AgentAvatar name="气化预警智能体" size="sm" />);
    expect(marker).toContain('<svg');
    expect(marker).not.toContain('<img');
  });

  it('offers no simulated diagnosis or hazard drill to a field session', () => {
    const card = renderToStaticMarkup(
      <RightAnalysisPanel
        level="factory"
        alertActive
        activeWarning={warning}
        activeWarningCount={1}
        diagnosisWarning={warning}
        agentRun={{ status: 'stopped', label: '智能体未配置', startedAt: 0, steps: [] }}
        visibleAnalysisStep={4}
        showRecoveredAnalysis={false}
        onToggleRecovered={() => {}}
      />,
    );

    expect(card).not.toContain('启动诊断');
    expect(card).not.toContain('演示');
    expect(card).not.toContain('class="agent-enter-analysis"');
    expect(card).toContain(warning.title);
  });

  it.each(['factory', 'plant', 'unit'] as const)(
    'omits 3D/2D buttons at the %s level while preserving scene controls',
    (focusLevel) => {
      const markup = renderToStaticMarkup(
        <StageConsoleOverlay
          focusLevel={focusLevel}
          onChangeLevel={() => {}}
        />,
      );

      expect(markup).not.toContain('view-switch');
      expect(markup).not.toMatch(/>\s*[23]D\s*<\/button>/);
      expect(markup).toContain('level-factory');
      expect(markup).toContain('level-plant');
      expect(markup).toContain('level-unit');
      expect(markup).not.toContain('复位当前视角');
      expect(markup).not.toContain('聚焦气化炉');
      expect(markup).not.toContain('layer-toggles');
      expect(markup).not.toContain('layer-divider');
      expect(markup).not.toContain('工艺设备');
      expect(markup).not.toContain('工艺管线');
      expect(markup).not.toContain('装置地坪');
      expect(markup).not.toContain('流向粒子');
      expect(markup).not.toContain('预警环');
      expect(markup).toContain('>工厂总览<');
      expect(markup).toContain('>气化装置<');
      expect(markup).toContain('>气化单元<');
      expect(markup).not.toContain('聚焦');
    },
  );

  it('shows the monitoring duration and platform monitored-point total at factory level', () => {
    const markup = renderToStaticMarkup(<FactoryRiskPanel points={[]} />);

    expect(markup).toContain('预警系统监控');
    expect(markup).toContain('实时累计');
    expect(markup).toContain('天');
    expect(markup).toContain('小时');
    expect(markup).not.toContain('当前隐患');
    expect(markup).toContain('预警平台监控点数');
    expect(markup).not.toContain('监测点位');
    expect(computeMonitoringDuration(SYSTEM_LAUNCH_AT_MS)).toEqual({ days: 0, hours: 0 });
    expect(computeMonitoringDuration(SYSTEM_LAUNCH_AT_MS + (38 * 3_600_000))).toEqual({ days: 1, hours: 14 });
  });
});

describe('single-cause diagnosis', () => {
  it.each(['active', 'recovered'] as const)(
    'renders only the first supplied cause for %s results',
    (status) => {
      const markup = renderDiagnosis({
        alertActive: status === 'active',
        activeWarning: { ...warning, status },
        showRecovered: status === 'recovered',
      });

      expect(markup).toContain('Primary cause');
      expect(markup).not.toContain('Secondary cause');
      expect(markup).not.toContain('Third cause');
      expect(markup.match(/class="cause-row"/g)).toHaveLength(1);
      expect(markup).toContain('Test risk');
      for (const consequence of warning.consequences) {
        expect(markup).toContain(consequence.text);
      }
      for (const action of warning.actions) {
        expect(markup).toContain(action);
      }
    },
  );

  it('preserves a result that already has one cause', () => {
    const markup = renderDiagnosis({ activeWarning: { ...warning, causes: ['Only cause'] } });
    expect(markup).toContain('Only cause');
    expect(markup.match(/class="cause-row"/g)).toHaveLength(1);
  });

  it.each([null, { ...warning, causes: [] }])(
    'omits the cause section when no cause data is available (%j)',
    (activeWarning) => {
      const markup = renderDiagnosis({ activeWarning });
      expect(markup).not.toContain('氧气流量偏高');
      expect(markup).not.toContain('cause-row');
    },
  );

  it.each([0, 1])('hides the cause before diagnosis step 2 (step %i)', (visibleStep) => {
    const markup = renderDiagnosis({ visibleStep });
    expect(markup).not.toContain('cause-row');
    expect(markup).not.toContain('Primary cause');
  });

  it('keeps factory overview cards and agent status while showing only the latest hazard in the agent hero', () => {
    const realWarning: WarningEventDto = {
      ...warning,
      title: '氧煤比偏高',
      unitName: '气化单元',
      riskStatement: '气化炉氧化气氛过强，炉温超限，耐火材料损伤风险增加',
      causes: ['氧气流量控制阀卡涩偏开'],
      consequences: [{ text: '严重时引发联锁停车', severity: '严重', likelihood: '低' }],
      actions: ['核查氧气流量、煤浆流量及煤浆浓度数据'],
    };

    const markup = renderToStaticMarkup(
      <RightAnalysisPanel
        level="factory"
        alertActive
        activeWarning={realWarning}
        activeWarningCount={1}
        diagnosisWarning={realWarning}
        agentRun={{ status: 'stopped', label: '智能体未配置', startedAt: 0, steps: [] }}
        diagnosisActive={false}
        visibleAnalysisStep={4}
        showRecoveredAnalysis={false}
        demoAgent={false}
        onStartDiagnosis={() => {}}
        onToggleRecovered={() => {}}
        points={[]}
      />,
    );

    expect(markup).toContain('隐患播报：气化单元氧煤比偏高');
    expect(markup).toContain('tuff-status-wrap');
    expect(markup).toContain('智能体协同状态');
    expect(markup).toContain('预警系统监控');
    expect(markup).toContain('实时累计');
    expect(markup).toContain('预警平台监控点数');
    expect(markup).not.toContain('当前隐患');
    expect(markup).not.toContain('工艺预警');
    expect(markup).not.toContain('潜在风险');
  });

  it.each(['plant', 'unit'] as const)(
    'renders the full active hazard card across %s level when a real hazard is active and omits empty consequence tags',
    (level) => {
      const realWarning: WarningEventDto = {
        ...warning,
        title: '氧煤比偏高',
        unitName: '气化单元',
        riskStatement: '气化炉氧化气氛过强，炉温超限，耐火材料损伤风险增加',
        causes: ['氧气流量控制阀卡涩偏开'],
        consequences: [
          { text: '严重时引发联锁停车', severity: '严重', likelihood: '低' },
          { text: '纯文本后果' },
        ],
        actions: ['核查氧气流量、煤浆流量及煤浆浓度数据', '校验氧气流量计和煤浆流量计'],
      };

      const markup = renderToStaticMarkup(
        <RightAnalysisPanel
          level={level}
          alertActive
          activeWarning={realWarning}
          activeWarningCount={1}
          diagnosisWarning={realWarning}
          agentRun={{ status: 'stopped', label: '智能体未配置', startedAt: 0, steps: [] }}
          visibleAnalysisStep={4}
          showRecoveredAnalysis={false}
          onStartDiagnosis={() => {}}
          onToggleRecovered={() => {}}
        />,
      );

      expect(markup).toContain('隐患播报：气化单元氧煤比偏高');
      expect(markup).toContain('启动诊断');
      expect(markup).not.toContain('tuff-status-wrap');
      expect(markup).toContain('隐患列表');
      expect(markup).not.toContain('工艺混合模型');
      expect(markup).not.toContain('工艺预警');
      expect(markup).toContain('潜在风险');
      expect(markup).toContain('氧气流量控制阀卡涩偏开');
      expect(markup).toContain('严重 · 可能性低');
      expect(markup).toContain('纯文本后果');
      expect(markup.match(/class="csq-tag/g)).toHaveLength(1);
      expect(markup).toContain('核查氧气流量、煤浆流量及煤浆浓度数据');
      expect(markup).toContain('校验氧气流量计和煤浆流量计');
    },
  );

  it.each(['plant', 'unit'] as const)(
    'keeps HybridModelPanel at %s level when there are no active hazards and lists multiple hazards when present',
    (level) => {
      const idleMarkup = renderToStaticMarkup(
        <RightAnalysisPanel
          level={level}
          alertActive={false}
          activeWarning={null}
          activeWarnings={[]}
          activeWarningCount={0}
          diagnosisWarning={null}
          agentRun={{ status: 'working', label: '巡检中', startedAt: 0, steps: [] }}
          diagnosisActive={false}
          visibleAnalysisStep={0}
          showRecoveredAnalysis={false}
          demoAgent={false}
          onToggleRecovered={() => {}}
          points={[]}
        />,
      );

      expect(idleMarkup).toContain('工艺混合模型');
      expect(idleMarkup).not.toContain('hazard-list-panel');
      expect(idleMarkup).toContain('正在智能监测隐患');
      expect(idleMarkup).toContain('已调用 38 个专业智能体');
      expect(idleMarkup).toContain('运行中');

      const secondWarning: WarningEventDto = {
        ...warning,
        id: 'diagnosis-second',
        title: '第二个隐患标题',
        unitName: '变换单元',
        time: '10:05',
      };

      const multiMarkup = renderToStaticMarkup(
        <RightAnalysisPanel
          level={level}
          alertActive
          activeWarning={warning}
          activeWarnings={[warning, secondWarning]}
          activeWarningCount={2}
          diagnosisWarning={warning}
          agentRun={{ status: 'stopped', label: '智能体未配置', startedAt: 0, steps: [] }}
          diagnosisActive={false}
          visibleAnalysisStep={4}
          showRecoveredAnalysis={false}
          demoAgent={false}
          onToggleRecovered={() => {}}
          points={[]}
        />,
      );

      expect(multiMarkup).toContain('隐患列表');
      expect(multiMarkup).toContain('2 条');
      expect(multiMarkup).toContain(warning.title);
      expect(multiMarkup).toContain(secondWarning.title);
      expect(multiMarkup).not.toContain('工艺混合模型');
      expect(multiMarkup).not.toContain('工艺预警');
      expect(multiMarkup).toContain(`隐患播报：${warning.unitName}${warning.title}`);
      expect(multiMarkup).toContain('待接入');
      expect(multiMarkup).not.toContain('正在智能监测隐患');
      expect(multiMarkup).not.toContain('已调用 38 个专业智能体');
    },
  );

  it('renders patrol steps and scope detail in AgentStatusPanel when no active hazard is present', () => {
    const markup = renderToStaticMarkup(
      <AgentStatusPanel
        data={{
          status: 'working',
          label: '气化单元智能体正在验证氧煤比分析路径',
          detail: '工厂全流程 · 5 秒自动轮巡',
          startedAt: Date.now(),
          steps: [
            { id: 'p-1', label: '空气压缩智能体正在获取异常分析路径' },
            { id: 'p-2', label: '深冷分离智能体已进入工况诊断过程' },
            { id: 'p-3', label: '原料气预处理智能体正在调取专家分析链路' },
            { id: 'p-4', label: '酸性气体吸收智能体正在验证风险推演依据' },
          ],
        }}
        maxSteps={4}
      />,
    );

    expect(markup).toContain('气化单元智能体正在验证氧煤比分析路径');
    expect(markup).toContain('工厂全流程 · 5 秒自动轮巡');
    expect(markup).toContain('空气压缩智能体正在获取异常分析路径');
    expect(markup).toContain('酸性气体吸收智能体正在验证风险推演依据');
    expect(markup).toContain('协同中');
  });

  it('keeps the patrol roster in the collaboration status panel at factory level while a hazard is active', () => {
    const patrolRun = {
      status: 'working' as const,
      label: '气化单元智能体正在验证氧煤比分析路径',
      detail: '工厂全流程 · 5 秒自动轮巡',
      startedAt: 0,
      steps: [
        { id: 'p-1', label: '空气压缩智能体正在获取异常分析路径' },
        { id: 'p-2', label: '深冷分离智能体已进入工况诊断过程' },
      ],
    };

    const alertMarkup = renderToStaticMarkup(
      <RightAnalysisPanel
        level="factory"
        alertActive
        activeWarning={warning}
        activeWarningCount={1}
        diagnosisWarning={warning}
        agentRun={{ status: 'stopped', label: '智能体未配置', startedAt: 0, steps: [] }}
        agentStatusRun={patrolRun}
        visibleAnalysisStep={4}
        showRecoveredAnalysis={false}
        onStartDiagnosis={() => {}}
        onToggleRecovered={() => {}}
        points={[]}
      />,
    );

    expect(alertMarkup).toContain('智能体协同状态');
    expect(alertMarkup).toContain('气化单元智能体正在验证氧煤比分析路径');
    expect(alertMarkup).toContain('工厂全流程 · 5 秒自动轮巡');
    expect(alertMarkup).toContain('空气压缩智能体正在获取异常分析路径');
    expect(alertMarkup).not.toContain('智能体未配置');

    const fallbackMarkup = renderToStaticMarkup(
      <RightAnalysisPanel
        level="factory"
        alertActive
        activeWarning={warning}
        activeWarningCount={1}
        diagnosisWarning={warning}
        agentRun={{ status: 'stopped', label: '智能体未配置', startedAt: 0, steps: [] }}
        visibleAnalysisStep={4}
        showRecoveredAnalysis={false}
        onStartDiagnosis={() => {}}
        onToggleRecovered={() => {}}
        points={[]}
      />,
    );

    expect(fallbackMarkup).toContain('智能体协同状态');
    expect(fallbackMarkup).toContain('智能体未配置');
  });
});
