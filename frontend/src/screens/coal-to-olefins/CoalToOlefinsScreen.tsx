import { isStandaloneMock } from '@/providers/runtimeConfig';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AgentRunDto } from '../../contracts/data-source.contract';
import type {
  GasificationUnitId,
  SceneTelemetryStats,
  TwinFocusLevel,
  TwinViewMode,
} from '../../contracts/scene-controller.contract';
import { compositeDataProvider } from '../../providers/compositeDataProvider';
import { runtimePointRows, type ScreenRuntimeView } from '../../providers/screenRuntime';
import { useEarlyWarningStore } from '../../stores/earlyWarningStore';
import { CenterTwinStage } from './components/CenterTwinStage';
import { CockpitTopbar } from './components/CockpitTopbar';
import { LeftOperationsPanel } from './components/LeftOperationsPanel';
import { GASIFICATION_UNITS } from './components/PlantAndUnitPanels';
import { RightAnalysisPanel } from './components/RightAnalysisPanel';
import { unitHazard } from './hazardSelection';
import './styles/cockpit.css';

const DIAGNOSIS_STEP_COUNT = 4;

export default function CoalToOlefinsScreen({ screenId, screenName, runtime, onBack }: {
  screenId?: string;
  screenName?: string;
  /** Resolved runtime configuration; demo sessions receive the mock runtime. */
  runtime?: ScreenRuntimeView;
  onBack: () => void;
}) {
  void screenName;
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
  const [expandedRecordKey, setExpandedRecordKey] = useState<string | null>(null);
  const [warningIssue, setWarningIssue] = useState<string>();
  const diagnosisTimers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const alertActive = activeWarning !== null && activeWarning.status === 'active';

  const keyPoints = useMemo(() => runtimePointRows(runtime?.runtime ?? null), [runtime?.runtime]);
  const version = runtime?.runtime?.activeVersion;
  const demoWarning = isStandaloneMock;
  const demoAgent = isStandaloneMock;
  const diagnosisWarning = demoWarning
    ? activeWarning ?? warnings.find((warning) => warning.status === 'recovered' && warning.equipCode === 'R1201') ?? null
    : unitHazard(warnings, selectedUnit, selectedEquipCode);
  const recordKey = diagnosisWarning && `${screenId}/${version}/${diagnosisWarning.id}`;
  const showRecoveredAnalysis = recordKey !== null && expandedRecordKey === recordKey;
  useEffect(() => {
    if (!screenId || (!demoWarning && version == null)) return;
    const controller = new AbortController();
    setWarningIssue(undefined);
    useEarlyWarningStore.getState().setWarnings([]);
    void compositeDataProvider.refreshWarnings(undefined, screenId, version, controller.signal).catch(() => {
      if (!controller.signal.aborted) setWarningIssue('无法读取预警记录');
    });
    return () => controller.abort();
  }, [screenId, version]);

  useEffect(() => {
    if (demoAgent) void compositeDataProvider.loadAgentRun(focusLevel, selectedUnit, alertActive).catch(() => undefined);
  }, [focusLevel, selectedUnit, alertActive, demoAgent]);

  useEffect(() => {
    setExpandedRecordKey(null);
  }, [alertActive]);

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

  const effectiveAgentRun: AgentRunDto = demoAgent && agentRunFromStore ? agentRunFromStore : {
    status: 'stopped', label: demoAgent ? '等待演示智能体' : '智能体未配置', startedAt: Date.now(), steps: [],
  };

  const visibleAnalysisStep = alertActive
    ? diagnosisStartedAt === null
      ? DIAGNOSIS_STEP_COUNT
      : diagnosisStep
    : showRecoveredAnalysis
      ? DIAGNOSIS_STEP_COUNT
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
      data-source-mode={isStandaloneMock ? 'mock' : 'real'}
    >
      <main className="app-shell">
        <CockpitTopbar
          alertActive={alertActive}
          transportStatus={transportStatus}
          onBack={onBack}
          dataIssue={runtime?.error}
          hasMockPoints={keyPoints.some((point) => point.source === 'mock')}
          onToggleAlert={demoWarning ? handleReportHazard : undefined}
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
            alertActive={alertActive}
            points={keyPoints}
            onChangeLevel={handleChangeLevel}
            onChangeViewMode={handleChangeViewMode}
            onSelectPlant={handleSelectPlant}
            onSelectUnit={handleSelectUnit}
            onPickEquipment={handlePickEquipment}
            onCloseEquipment={() => setSelectedEquipCode(null)}
            onStatsChange={setSceneStats}
            onAskAgent={demoAgent ? handleAskAgent : undefined}
          />

          <aside className="right-panel panel">
            <RightAnalysisPanel
              level={focusLevel}
              selectedUnit={selectedUnit}
              alertActive={alertActive}
              activeWarning={activeWarning}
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
