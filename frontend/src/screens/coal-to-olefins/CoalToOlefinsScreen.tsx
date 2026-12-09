import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentRunDto,
  DataDomain,
  DomainSourceMode,
} from '../../contracts/data-source.contract';
import type {
  GasificationUnitId,
  SceneTelemetryStats,
  TwinFocusLevel,
  TwinViewMode,
} from '../../contracts/scene-controller.contract';
import { compositeDataProvider } from '../../providers/compositeDataProvider';
import { useEarlyWarningStore } from '../../stores/earlyWarningStore';
import { CenterTwinStage } from './components/CenterTwinStage';
import { CockpitTopbar } from './components/CockpitTopbar';
import { LeftOperationsPanel } from './components/LeftOperationsPanel';
import { GASIFICATION_UNITS } from './components/PlantAndUnitPanels';
import { RightAnalysisPanel } from './components/RightAnalysisPanel';
import { EQUIP_TO_ASSET, KEY_POINTS, ZONE_TO_ASSET } from './points';
import './styles/cockpit.css';

const DIAGNOSIS_STEPS = [
  { id: 'risk', label: '潜在风险识别完成', detail: '炉温超限与耐火材料损伤风险', durationMs: 1000 },
  { id: 'cause', label: '发生原因分析完成', detail: '氧气流量偏高', durationMs: 1000 },
  { id: 'effect', label: '可能后果推演完成', detail: '完成 5 项后果排序', durationMs: 1000 },
  { id: 'action', label: '行动建议生成完成', detail: '生成 6 项处置建议', durationMs: 1000 },
];

const FACTORY_PATROL_AGENTS = [
  '气化单元智能体正在验证氧煤比分析路径',
  '空气压缩智能体正在获取异常分析路径',
  '深冷分离智能体已进入工况诊断过程',
  '原料气预处理智能体正在调取专家分析链路',
  '酸性气体吸收智能体正在验证风险推演依据',
  '硫磺回收智能体正在核验跨装置关联证据',
  '甲醇合成智能体正在验证诊断推理依据',
  'MTO反应智能体正在生成协同处置策略',
  '乙烯分离智能体正在验证最终决策依据',
];
const PLANT_PATROL_AGENTS = [
  '气化智能体已进入氧煤比异常诊断过程',
  '磨煤智能体正在获取关联分析路径',
  '制浆智能体正在调取工艺专家分析链路',
  '闪蒸智能体正在验证风险推演依据',
  '灰水智能体正在核验跨单元关联证据',
  '变换智能体正在验证处置决策依据',
];
const UNIT_PATROL_AGENTS = [
  '数据感知智能体正在轮巡实时变量',
  '趋势诊断智能体正在获取关联分析路径',
  '机理推演智能体正在核验诊断推理依据',
  '决策验证智能体正在验证处置决策依据',
];
const PATROL_INTERVAL_MS = 5000;

export default function CoalToOlefinsScreen() {
  const dataMode = useEarlyWarningStore((s) => s.dataMode);
  const transportStatus = useEarlyWarningStore((s) => s.transportStatus);
  const warnings = useEarlyWarningStore((s) => s.warnings);
  const activeWarning = useEarlyWarningStore((s) => s.activeWarning);
  const agentRunFromStore = useEarlyWarningStore((s) => s.agentRun);
  const selectedUnit = useEarlyWarningStore((s) => s.selectedUnit);
  const focusLevel = useEarlyWarningStore((s) => s.focusLevel);
  const viewMode = useEarlyWarningStore((s) => s.viewMode);
  const selectedEquipCode = useEarlyWarningStore((s) => s.selectedEquipCode);

  const setFocusLevel = useEarlyWarningStore((s) => s.setFocusLevel);
  const setSelectedUnit = useEarlyWarningStore((s) => s.setSelectedUnit);
  const setViewMode = useEarlyWarningStore((s) => s.setViewMode);
  const setSelectedEquipCode = useEarlyWarningStore((s) => s.setSelectedEquipCode);

  const [sceneStats, setSceneStats] = useState<SceneTelemetryStats>({
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    fps: 0,
    paused: false,
    disposed: false,
  });

  const [diagnosisStartedAt, setDiagnosisStartedAt] = useState<number | null>(null);
  const [diagnosisStep, setDiagnosisStep] = useState(0);
  const [showRecoveredAnalysis, setShowRecoveredAnalysis] = useState(false);
  const [agentCycle, setAgentCycle] = useState(0);
  const diagnosisTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const agentPatrolStartedAt = useRef(Date.now());

  const alertActive = activeWarning !== null && activeWarning.status === 'active';

  useEffect(() => {
    const assetIds = Array.from(
      new Set([
        ...Object.values(ZONE_TO_ASSET).map((z) => z.assetId),
        ...Object.values(EQUIP_TO_ASSET).map((e) => e.assetId),
      ]),
    );
    const tagIds = KEY_POINTS.map((p) => p.tagId);
    let stopFn: (() => Promise<void>) | null = null;
    let mounted = true;

    compositeDataProvider
      .startOpcStream(assetIds, tagIds)
      .then((stop) => {
        if (mounted) {
          stopFn = stop;
        } else {
          void stop();
        }
      })
      .catch(() => undefined);

    return () => {
      mounted = false;
      if (stopFn) {
        void stopFn().catch(() => undefined);
      }
    };
  }, []);

  useEffect(() => {
    void compositeDataProvider.refreshWarnings().catch(() => undefined);
  }, [dataMode.warning]);

  useEffect(() => {
    void compositeDataProvider.loadAgentRun(focusLevel, selectedUnit, alertActive).catch(() => undefined);
  }, [focusLevel, selectedUnit, alertActive, dataMode.agent]);

  useEffect(() => {
    setShowRecoveredAnalysis(false);
  }, [alertActive]);

  useEffect(() => {
    if (alertActive) return;
    const timer = setInterval(() => setAgentCycle((cycle) => cycle + 1), PATROL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [alertActive]);

  useEffect(() => {
    setAgentCycle(0);
  }, [focusLevel]);

  useEffect(
    () => () => {
      diagnosisTimers.current.forEach(clearTimeout);
    },
    [],
  );

  const handleDomainModeChange = useCallback(
    (domain: DataDomain, mode: DomainSourceMode) => {
      compositeDataProvider.setMode({ [domain]: mode });
    },
    [],
  );

  const handleReportHazard = useCallback(() => {
    if (alertActive) {
      void compositeDataProvider.recoverHazard().catch(() => undefined);
    } else {
      void compositeDataProvider.triggerHazard('R1201').catch(() => undefined);
    }
  }, [alertActive]);

  const handleStartDiagnosis = useCallback(() => {
    diagnosisTimers.current.forEach(clearTimeout);
    diagnosisTimers.current = [];
    setDiagnosisStartedAt(Date.now());
    setDiagnosisStep(0);
    setSelectedUnit('gas');
    setFocusLevel('unit');
    setViewMode('3d');
    [700, 1400, 2100, 2800].forEach((delay, idx) => {
      diagnosisTimers.current.push(setTimeout(() => setDiagnosisStep(idx + 1), delay));
    });
  }, [setFocusLevel, setSelectedUnit, setViewMode]);

  const handleSelectPlant = useCallback(() => {
    setSelectedUnit('gas');
    setFocusLevel('plant');
    setViewMode('3d');
  }, [setFocusLevel, setSelectedUnit, setViewMode]);

  const handleSelectUnit = useCallback(
    (unitId: GasificationUnitId) => {
      setSelectedUnit(unitId);
      setFocusLevel('unit');
      setViewMode('3d');
    },
    [setFocusLevel, setSelectedUnit, setViewMode],
  );

  const handlePickEquipment = useCallback(
    (equipCode: string, unitId: GasificationUnitId) => {
      setSelectedUnit(unitId);
      setSelectedEquipCode(equipCode);
    },
    [setSelectedEquipCode, setSelectedUnit],
  );

  const handleChangeLevel = useCallback(
    (level: TwinFocusLevel) => {
      setFocusLevel(level);
    },
    [setFocusLevel],
  );

  const handleChangeViewMode = useCallback(
    (mode: TwinViewMode) => {
      setViewMode(mode);
    },
    [setViewMode],
  );

  const handleAskAgent = useCallback(
    (prompt: string, unitId: GasificationUnitId) => compositeDataProvider.askAgent(prompt, unitId),
    [],
  );

  const activeUnitMeta = useMemo(
    () => GASIFICATION_UNITS.find((u) => u.id === selectedUnit) ?? GASIFICATION_UNITS[2],
    [selectedUnit],
  );

  const effectiveAgentRun = useMemo<AgentRunDto>(() => {
    if (!alertActive) {
      const [agents, scope] =
        focusLevel === 'factory'
          ? [FACTORY_PATROL_AGENTS, '工厂全流程']
          : focusLevel === 'plant'
            ? [PLANT_PATROL_AGENTS, '气化装置']
            : [UNIT_PATROL_AGENTS, `${activeUnitMeta.name}单元`];
      const indexed = agents.map((label, index) => ({ id: `patrol-${scope}-${index}`, label }));
      const start = agentCycle % indexed.length;
      const rotated = [...indexed.slice(start), ...indexed.slice(0, start)];
      return {
        label: rotated[0].label,
        detail: `${scope} · ${PATROL_INTERVAL_MS / 1000} 秒自动轮巡`,
        startedAt: agentPatrolStartedAt.current,
        steps: rotated.slice(1, 5),
        status: 'working',
      };
    }
    if (focusLevel === 'unit' && diagnosisStartedAt !== null) {
      const current = DIAGNOSIS_STEPS[Math.min(diagnosisStep, DIAGNOSIS_STEPS.length - 1)];
      return {
        label:
          diagnosisStep === DIAGNOSIS_STEPS.length
            ? '氧煤比偏高诊断报告已生成'
            : `正在执行：${current.label}`,
        detail: diagnosisStep === DIAGNOSIS_STEPS.length ? undefined : current.detail,
        startedAt: diagnosisStartedAt,
        steps: DIAGNOSIS_STEPS.slice(0, diagnosisStep),
        status: diagnosisStep === DIAGNOSIS_STEPS.length ? 'done' : 'working',
      };
    }
    if (agentRunFromStore) return agentRunFromStore;
    return {
      status: 'working',
      label:
        focusLevel === 'factory'
          ? '工厂级智能体持续协同监测'
          : focusLevel === 'plant'
            ? '气化装置智能体持续协同监测'
            : `正在推演${activeUnitMeta.name}单元运行状态`,
      detail: '覆盖煤制烯烃全流程关键装置',
      startedAt: Date.now() - 180_000,
      steps: [],
    };
  }, [activeUnitMeta.name, agentCycle, agentRunFromStore, alertActive, diagnosisStartedAt, diagnosisStep, focusLevel]);

  const visibleAnalysisStep = alertActive
    ? diagnosisStartedAt === null
      ? DIAGNOSIS_STEPS.length
      : diagnosisStep
    : showRecoveredAnalysis
      ? DIAGNOSIS_STEPS.length
      : 0;

  return (
    <div
      className="ew-cockpit-root"
      data-focus-level={focusLevel}
      data-view-mode={viewMode}
      data-selected-unit={selectedUnit}
      data-warning-active={String(alertActive)}
      data-scene-paused={String(sceneStats.paused)}
      data-scene-disposed={String(sceneStats.disposed)}
      data-draw-calls={String(sceneStats.drawCalls)}
    >
      <main className="app-shell">
        <CockpitTopbar
          alertActive={alertActive}
          transportStatus={transportStatus}
          dataMode={dataMode}
          onModeChange={handleDomainModeChange}
          onToggleAlert={handleReportHazard}
        />

        <div className="workspace">
          <aside className="left-panel panel">
            <LeftOperationsPanel
              level={focusLevel}
              unitTitle={`${activeUnitMeta.name}单元总览`}
              selectedUnit={selectedUnit}
              onSelectUnit={setSelectedUnit}
              alertActive={alertActive}
              warnings={warnings}
            />
          </aside>

          <CenterTwinStage
            focusLevel={focusLevel}
            viewMode={viewMode}
            selectedUnit={selectedUnit}
            selectedEquipCode={selectedEquipCode}
            alertActive={alertActive}
            onChangeLevel={handleChangeLevel}
            onChangeViewMode={handleChangeViewMode}
            onSelectPlant={handleSelectPlant}
            onSelectUnit={handleSelectUnit}
            onPickEquipment={handlePickEquipment}
            onCloseEquipment={() => setSelectedEquipCode(null)}
            onStatsChange={setSceneStats}
            onAskAgent={handleAskAgent}
          />

          <aside className="right-panel panel">
            <RightAnalysisPanel
              level={focusLevel}
              selectedUnit={selectedUnit}
              alertActive={alertActive}
              activeWarning={activeWarning}
              agentRun={effectiveAgentRun}
              diagnosisActive={diagnosisStartedAt !== null && alertActive}
              visibleAnalysisStep={visibleAnalysisStep}
              showRecoveredAnalysis={showRecoveredAnalysis}
              onReportHazard={handleReportHazard}
              onStartDiagnosis={handleStartDiagnosis}
              onToggleRecovered={() => setShowRecoveredAnalysis((v) => !v)}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}
