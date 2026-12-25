import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { AgentRunDto } from '../../contracts/data-source.contract';
import type {
  GasificationUnitId,
  SceneTelemetryStats,
  TwinFocusLevel,
} from '../../contracts/scene-controller.contract';
import { runtimePointRows, type ScreenRuntimeView } from '../../providers/screenRuntime';
import { useScreenWarnings } from '../../providers/useScreenWarnings';
import { useEarlyWarningStore } from '../../stores/earlyWarningStore';
import { CenterTwinStage } from './components/CenterTwinStage';
import { CockpitTopbar } from './components/CockpitTopbar';
import { LeftOperationsPanel } from './components/LeftOperationsPanel';
import { EQUIPMENT_PRESENTATION } from './points';
import { GASIFICATION_UNITS } from './units';
import { RightAnalysisPanel } from './components/RightAnalysisPanel';
import { activeHazardsByUnit, gasificationHazardActive, projectModelWarnings, selectActiveWarning, topRecoveredHazards, unitHazard, unitOfWarning } from './hazardSelection';
import './styles/cockpit.css';

const DIAGNOSIS_STEP_COUNT = 4;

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
const PATROL_INTERVAL_MS = 5000;

function buildPatrolAgentRun(focusLevel: TwinFocusLevel, cycle: number, startedAt: number): AgentRunDto {
  const [agents, scope] = focusLevel === 'factory'
    ? [FACTORY_PATROL_AGENTS, '工厂全流程']
    : [PLANT_PATROL_AGENTS, '气化装置'];
  const indexed = agents.map((label, index) => ({ id: `patrol-${scope}-${index}`, label }));
  const start = cycle % indexed.length;
  const rotated = [...indexed.slice(start), ...indexed.slice(0, start)];
  return {
    label: rotated[0].label,
    detail: `${scope} · ${PATROL_INTERVAL_MS / 1000} 秒自动轮巡`,
    startedAt,
    steps: rotated.slice(1, 5),
    status: 'working',
  };
}

export default function CoalToOlefinsScreen({ screenId, screenName, runtime, onBack }: {
  screenId?: string;
  screenName?: string;
  runtime?: ScreenRuntimeView;
  onBack: () => void;
}) {
  void screenName;
  const transportStatus = useEarlyWarningStore((s) => s.transportStatus);
  const hazardNotifyStatus = useEarlyWarningStore((s) => s.hazardNotifyStatus);
  const selectedUnit = useEarlyWarningStore((s) => s.selectedUnit);
  const focusLevel = useEarlyWarningStore((s) => s.focusLevel);
  const viewMode = useEarlyWarningStore((s) => s.viewMode);
  const selectedEquipCode = useEarlyWarningStore((s) => s.selectedEquipCode);

  const setFocusLevel = useEarlyWarningStore((s) => s.setFocusLevel);
  const setSelectedUnit = useEarlyWarningStore((s) => s.setSelectedUnit);
  const setViewMode = useEarlyWarningStore((s) => s.setViewMode);
  const setSelectedEquipCode = useEarlyWarningStore((s) => s.setSelectedEquipCode);

  const cockpitRef = useRef<HTMLDivElement>(null);
  const publishSceneDiagnostics = useCallback(({ paused, disposed, drawCalls }: SceneTelemetryStats) => {
    const dataset = cockpitRef.current?.dataset;
    if (!dataset) return;
    const nextPaused = String(paused);
    const nextDisposed = String(disposed);
    const nextDrawCalls = String(drawCalls);
    if (dataset.scenePaused !== nextPaused) dataset.scenePaused = nextPaused;
    if (dataset.sceneDisposed !== nextDisposed) dataset.sceneDisposed = nextDisposed;
    if (dataset.drawCalls !== nextDrawCalls) dataset.drawCalls = nextDrawCalls;
  }, []);

  const [searchParams] = useSearchParams();
  const [expandedRecordKey, setExpandedRecordKey] = useState<string | null>(null);

  const screenAssetIds = useMemo(
    () => (runtime?.runtime?.assetIds ?? []).map(String),
    [runtime?.runtime?.assetIds],
  );
  const keyPoints = useMemo(() => runtimePointRows(runtime?.runtime ?? null), [runtime?.runtime]);
  const version = runtime?.runtime?.activeVersion;
  const { warnings: sourceWarnings, issue: warningIssue, refresh, refreshing, updatedAt } = useScreenWarnings(screenId, version);
  const models = runtime?.runtime?.modelScenes;
  const names = runtime?.runtime?.sceneNames;
  const warnings = useMemo(() => projectModelWarnings(sourceWarnings, models, names), [sourceWarnings, models, names]);
  const activeWarnings = warnings.filter((warning) => warning.status === 'active');
  const activeByUnit = useMemo(() => activeHazardsByUnit(warnings), [warnings]);
  const hazardRingActive = useMemo(() => gasificationHazardActive(warnings), [warnings]);
  const sortedActiveWarnings = useMemo(
    () => [...activeWarnings].sort((a, b) => (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0)),
    [activeWarnings],
  );
  const scopedActiveWarnings = useMemo(() => {
    if (focusLevel === 'unit') {
      const unitWarnings = activeByUnit.get(selectedUnit);
      if (unitWarnings && unitWarnings.length > 0) {
        return [...unitWarnings].sort((a, b) => (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0));
      }
    }
    return sortedActiveWarnings;
  }, [activeByUnit, focusLevel, selectedUnit, sortedActiveWarnings]);
  const { activeWarning, visibleActiveCount } = useMemo(
    () => selectActiveWarning(warnings, focusLevel, selectedUnit, selectedEquipCode),
    [warnings, focusLevel, selectedUnit, selectedEquipCode],
  );
  const alertActive = activeWarning !== null;
  const diagnosisWarning = unitHazard(warnings, selectedUnit, selectedEquipCode);
  const recoveredWarnings = useMemo(() => topRecoveredHazards(warnings), [warnings]);
  const recordKey = diagnosisWarning && `${screenId}/${version}/${diagnosisWarning.id}`;
  const showRecoveredAnalysis = recordKey !== null && expandedRecordKey === recordKey;
  useEffect(() => {
    setExpandedRecordKey(null);
  }, [recordKey, diagnosisWarning?.status]);

  const handleStartDiagnosis = useCallback(() => {
    const targetUnit = (activeWarning ? unitOfWarning(activeWarning) : undefined) ?? 'gas';
    setSelectedUnit(targetUnit);
    setFocusLevel('unit');
    setViewMode('3d');
  }, [activeWarning, setFocusLevel, setSelectedUnit, setViewMode]);

  const handleSelectPlant = useCallback(() => {
    setSelectedUnit('gas');
    setFocusLevel('plant');
    setViewMode('3d');
  }, [setFocusLevel, setSelectedUnit]);

  const handleSelectUnit = useCallback(
    (unitId: GasificationUnitId) => {
      setSelectedUnit(unitId);
      setFocusLevel('unit');
      setViewMode('3d');
    },
    [setFocusLevel, setSelectedUnit],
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

  const focusByAssetOrScene = useCallback(
    (assetIdStr?: string | null, explicitSceneKey?: string | null): boolean => {
      const numericAssetId = assetIdStr ? Number(assetIdStr) : Number.NaN;
      const mappedScene = Number.isFinite(numericAssetId)
        ? runtime?.runtime?.sceneKeyByAssetId?.[numericAssetId]
        : undefined;
      const sceneKey = mappedScene ?? explicitSceneKey ?? undefined;
      if (!sceneKey) {
        return false;
      }

      const modelByScene = models
        ? Object.entries(models).find(([, scene]) => scene === sceneKey)?.[0]
        : undefined;
      const targetKey = modelByScene ?? sceneKey;

      if (targetKey === 'factory') {
        setSelectedUnit('gas');
        setFocusLevel('plant');
        setViewMode('3d');
        setSelectedEquipCode(null);
        return true;
      }

      const unitMatch = GASIFICATION_UNITS.find((u) => u.id === targetKey);
      if (unitMatch) {
        setSelectedUnit(unitMatch.id);
        setFocusLevel('unit');
        setViewMode('3d');
        setSelectedEquipCode(null);
        return true;
      }

      if (targetKey === 'gasification') {
        setSelectedUnit('gas');
        setFocusLevel('unit');
        setViewMode('3d');
        setSelectedEquipCode(null);
        return true;
      }

      const equip = EQUIPMENT_PRESENTATION[targetKey];
      if (equip) {
        setSelectedUnit(equip.unitId);
        setFocusLevel('unit');
        setViewMode('3d');
        setSelectedEquipCode(targetKey);
        return true;
      }

      return Boolean(mappedScene);
    },
    [models, runtime?.runtime?.sceneKeyByAssetId, setFocusLevel, setSelectedEquipCode, setSelectedUnit, setViewMode],
  );

  const locateAssetId = searchParams.get('assetId');
  const locateSceneKey = searchParams.get('sceneKey');
  const appliedLocateRef = useRef<string | null>(null);
  useEffect(() => {
    if (!runtime?.runtime || (!locateAssetId && !locateSceneKey)) return;
    const key = `${screenId ?? ''}:${locateAssetId ?? ''}:${locateSceneKey ?? ''}`;
    if (appliedLocateRef.current === key) return;
    if (focusByAssetOrScene(locateAssetId, locateSceneKey)) {
      appliedLocateRef.current = key;
    }
  }, [focusByAssetOrScene, locateAssetId, locateSceneKey, runtime?.runtime, screenId]);

  const activeUnitMeta = useMemo(
    () => GASIFICATION_UNITS.find((u) => u.id === selectedUnit) ?? GASIFICATION_UNITS[2],
    [selectedUnit],
  );

  const agentPatrolStartedAt = useRef(Date.now());
  const [agentCycle, setAgentCycle] = useState(0);
  // The collaboration-status panel stays on screen at factory level while a
  // hazard is active, so the patrol rotation there must not stop with alertActive.
  const patrolActive = focusLevel === 'factory' || (focusLevel === 'plant' && !alertActive);
  useEffect(() => {
    if (!patrolActive) return undefined;
    const timer = window.setInterval(() => {
      setAgentCycle((cycle) => cycle + 1);
    }, PATROL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [patrolActive]);

  const agentRun = useMemo<AgentRunDto>(() => {
    if (!alertActive && (focusLevel === 'factory' || focusLevel === 'plant')) {
      return buildPatrolAgentRun(focusLevel, agentCycle, agentPatrolStartedAt.current);
    }
    return {
      status: 'stopped', label: '智能体未配置', startedAt: Date.now(), steps: [],
    };
  }, [agentCycle, alertActive, focusLevel]);

  const agentStatusRun = useMemo<AgentRunDto>(() => {
    if (patrolActive) {
      return buildPatrolAgentRun(focusLevel, agentCycle, agentPatrolStartedAt.current);
    }
    return {
      status: 'stopped', label: '智能体未配置', startedAt: Date.now(), steps: [],
    };
  }, [agentCycle, patrolActive, focusLevel]);

  const visibleAnalysisStep = alertActive || showRecoveredAnalysis ? DIAGNOSIS_STEP_COUNT : 0;

  return (
    <div
      ref={cockpitRef}
      className="ew-cockpit-root"
      data-focus-level={focusLevel}
      data-view-mode={viewMode}
      data-selected-unit={selectedUnit}
      data-warning-active={String(activeWarnings.length > 0)}
      data-scene-paused="false"
      data-scene-disposed="false"
      data-draw-calls="0"
      data-hazard-notify={hazardNotifyStatus}
    >
      <main className="app-shell">
        <CockpitTopbar
          activeWarningCount={activeWarnings.length}
          warningIssue={warningIssue}
          transportStatus={transportStatus}
          onRefreshHazards={refresh}
          refreshing={refreshing}
          updatedAt={updatedAt}
          onBack={onBack}
          dataIssue={runtime?.error}
          screenAssetIds={screenAssetIds}
          onSelectNotification={(item) => focusByAssetOrScene(item.resourceId)}
        />

        <div className="workspace">
          <aside className="left-panel panel">
            <LeftOperationsPanel
              level={focusLevel}
              unitTitle={`${activeUnitMeta.name}单元总览`}
              selectedUnit={selectedUnit}
              onSelectUnit={setSelectedUnit}
              activeByUnit={activeByUnit}
              warnings={warnings}
              warningIssue={warningIssue}
              points={keyPoints}
            />
          </aside>

          <CenterTwinStage
            focusLevel={focusLevel}
            viewMode={viewMode}
            selectedUnit={selectedUnit}
            selectedEquipCode={selectedEquipCode}
            activeByUnit={activeByUnit}
            hazardRingActive={hazardRingActive}
            points={keyPoints}
            onChangeLevel={handleChangeLevel}
            onSelectPlant={handleSelectPlant}
            onSelectUnit={handleSelectUnit}
            onPickEquipment={handlePickEquipment}
            onCloseEquipment={() => setSelectedEquipCode(null)}
            onStatsChange={publishSceneDiagnostics}
            onFallbackTo2D={() => setViewMode('2d')}
          />

          <aside className="right-panel panel">
            <RightAnalysisPanel
              level={focusLevel}
              alertActive={alertActive}
              activeWarning={activeWarning}
              activeWarnings={scopedActiveWarnings}
              activeWarningCount={visibleActiveCount}
              warningIssue={warningIssue}
              points={keyPoints}
              diagnosisWarning={diagnosisWarning}
              recoveredWarnings={recoveredWarnings}
              hazardEventContext={screenId && version != null ? { screenId, version } : undefined}
              agentRun={agentRun}
              agentStatusRun={agentStatusRun}
              visibleAnalysisStep={visibleAnalysisStep}
              showRecoveredAnalysis={showRecoveredAnalysis}
              onStartDiagnosis={handleStartDiagnosis}
              onToggleRecovered={() => setExpandedRecordKey((key) => key === recordKey ? null : recordKey)}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}
