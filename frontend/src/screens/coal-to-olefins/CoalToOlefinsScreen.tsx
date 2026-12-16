import { isMockMode } from '@/providers/runtimeConfig';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentRunDto } from '../../contracts/data-source.contract';
import type {
  GasificationUnitId,
  SceneTelemetryStats,
  TwinFocusLevel,
} from '../../contracts/scene-controller.contract';
import { compositeDataProvider } from '../../providers/compositeDataProvider';
import { runtimePointRows, type ScreenRuntimeView } from '../../providers/screenRuntime';
import { useScreenWarnings } from '../../providers/useScreenWarnings';
import { useEarlyWarningStore } from '../../stores/earlyWarningStore';
import { CenterTwinStage } from './components/CenterTwinStage';
import { CockpitTopbar } from './components/CockpitTopbar';
import { LeftOperationsPanel } from './components/LeftOperationsPanel';
import { GASIFICATION_UNITS } from './units';
import { RightAnalysisPanel } from './components/RightAnalysisPanel';
import { activeHazardsByUnit, projectModelWarnings, selectActiveWarning, unitHazard, unitOfWarning } from './hazardSelection';
import './styles/cockpit.css';

const DIAGNOSIS_STEP_COUNT = 4;
const PATROL_INTERVAL_MS = 5000;

export default function CoalToOlefinsScreen({ screenId, screenName, runtime, onBack, onSwitchSource }: {
  screenId?: string;
  screenName?: string;
  /** Resolved runtime configuration; demo sessions receive the mock runtime. */
  runtime?: ScreenRuntimeView;
  onBack: () => void;
  onSwitchSource?: () => void;
}) {
  void screenName;
  const transportStatus = useEarlyWarningStore((s) => s.transportStatus);
  const hazardNotifyStatus = useEarlyWarningStore((s) => s.hazardNotifyStatus);
  const agentRunFromStore = useEarlyWarningStore((s) => s.agentRun);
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

  const [diagnosisStartedAt, setDiagnosisStartedAt] = useState<number | null>(null);
  const [diagnosisStep, setDiagnosisStep] = useState(0);
  const [agentCycle, setAgentCycle] = useState(0);
  const [expandedRecordKey, setExpandedRecordKey] = useState<string | null>(null);
  const diagnosisTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const keyPoints = useMemo(() => runtimePointRows(runtime?.runtime ?? null), [runtime?.runtime]);
  const version = runtime?.runtime?.activeVersion;
  const { warnings: sourceWarnings, issue: warningIssue, refresh, refreshing, updatedAt } = useScreenWarnings(screenId, version);
  const models = runtime?.runtime?.modelScenes;
  const names = runtime?.runtime?.sceneNames;
  const warnings = useMemo(() => projectModelWarnings(sourceWarnings, models, names), [sourceWarnings, models, names]);
  const activeWarnings = warnings.filter((warning) => warning.status === 'active');
  const activeByUnit = useMemo(() => activeHazardsByUnit(warnings), [warnings]);
  const { activeWarning, visibleActiveCount } = useMemo(
    () => selectActiveWarning(warnings, focusLevel, selectedUnit, selectedEquipCode),
    [warnings, focusLevel, selectedUnit, selectedEquipCode],
  );
  const alertActive = activeWarning !== null;
  const demoWarning = isMockMode;
  const demoAgent = isMockMode;
  const diagnosisWarning = demoWarning
    ? activeWarning ?? warnings.find((warning) => warning.status === 'recovered' && warning.equipCode === 'R1201') ?? null
    : unitHazard(warnings, selectedUnit, selectedEquipCode);
  const recordKey = diagnosisWarning && `${screenId}/${version}/${diagnosisWarning.id}`;
  const showRecoveredAnalysis = recordKey !== null && expandedRecordKey === recordKey;
  useEffect(() => {
    if (demoAgent) void compositeDataProvider.loadAgentRun(focusLevel, selectedUnit, alertActive).catch(() => undefined);
  }, [focusLevel, selectedUnit, alertActive, demoAgent]);

  useEffect(() => {
    setAgentCycle(0);
    if (!demoAgent || alertActive) return;
    const timer = window.setInterval(() => setAgentCycle((cycle) => cycle + 1), PATROL_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [demoAgent, alertActive, focusLevel, selectedUnit]);

  useEffect(() => {
    setExpandedRecordKey(null);
  }, [recordKey, diagnosisWarning?.status]);

  useEffect(
    () => () => {
      diagnosisTimers.current.forEach(clearTimeout);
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
    const targetUnit = (activeWarning ? unitOfWarning(activeWarning) : undefined) ?? 'gas';
    setSelectedUnit(targetUnit);
    setFocusLevel('unit');
    setViewMode('3d');
    if (demoWarning) {
      setDiagnosisStartedAt(Date.now());
      setDiagnosisStep(0);
      [700, 1400, 2100, 2800].forEach((delay, idx) => {
        diagnosisTimers.current.push(setTimeout(() => setDiagnosisStep(idx + 1), delay));
      });
    }
  }, [activeWarning, demoWarning, setFocusLevel, setSelectedUnit, setViewMode]);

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

  const handleAskAgent = useCallback(
    (prompt: string, unitId: GasificationUnitId) => compositeDataProvider.askAgent(prompt, unitId),
    [],
  );

  const activeUnitMeta = useMemo(
    () => GASIFICATION_UNITS.find((u) => u.id === selectedUnit) ?? GASIFICATION_UNITS[2],
    [selectedUnit],
  );

  const agentRun: AgentRunDto = demoAgent && agentRunFromStore ? agentRunFromStore : {
    status: 'stopped', label: demoAgent ? '等待演示智能体' : '智能体未配置', startedAt: Date.now(), steps: [],
  };

  const patrolSteps = agentRun.steps ?? [];
  const patrolOffset = patrolSteps.length > 1 && !alertActive ? agentCycle % patrolSteps.length : 0;
  const effectiveAgentRun = patrolOffset > 0
    ? { ...agentRun, steps: [...patrolSteps.slice(patrolOffset), ...patrolSteps.slice(0, patrolOffset)] }
    : agentRun;

  const visibleAnalysisStep = alertActive
    ? diagnosisStartedAt === null
      ? DIAGNOSIS_STEP_COUNT
      : diagnosisStep
    : showRecoveredAnalysis
      ? DIAGNOSIS_STEP_COUNT
      : 0;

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
      data-source-mode={isMockMode ? 'mock' : 'real'}
      data-hazard-notify={isMockMode ? 'demo' : hazardNotifyStatus}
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
          onSwitchSource={onSwitchSource}
          dataIssue={runtime?.error}
          onToggleAlert={demoWarning ? handleReportHazard : undefined}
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
              demoWarning={demoWarning}
              points={keyPoints}
            />
          </aside>

          <CenterTwinStage
            focusLevel={focusLevel}
            viewMode={viewMode}
            selectedUnit={selectedUnit}
            selectedEquipCode={selectedEquipCode}
            activeByUnit={activeByUnit}
            points={keyPoints}
            onChangeLevel={handleChangeLevel}
            onSelectPlant={handleSelectPlant}
            onSelectUnit={handleSelectUnit}
            onPickEquipment={handlePickEquipment}
            onCloseEquipment={() => setSelectedEquipCode(null)}
            onStatsChange={publishSceneDiagnostics}
            onAskAgent={demoAgent ? handleAskAgent : undefined}
          />

          <aside className="right-panel panel">
            <RightAnalysisPanel
              level={focusLevel}
              alertActive={alertActive}
              activeWarning={activeWarning}
              activeWarningCount={visibleActiveCount}
              warningIssue={warningIssue}
              points={keyPoints}
              diagnosisWarning={diagnosisWarning}
              hazardEventContext={!demoWarning && screenId && version != null ? { screenId, version } : undefined}
              agentRun={effectiveAgentRun}
              diagnosisActive={diagnosisStartedAt !== null && alertActive}
              visibleAnalysisStep={visibleAnalysisStep}
              showRecoveredAnalysis={showRecoveredAnalysis}
              onReportHazard={demoWarning ? handleReportHazard : undefined}
              demoAgent={demoAgent}
              onStartDiagnosis={handleStartDiagnosis}
              onToggleRecovered={() => setExpandedRecordKey((key) => key === recordKey ? null : recordKey)}
            />
          </aside>
        </div>
      </main>
    </div>
  );
}
