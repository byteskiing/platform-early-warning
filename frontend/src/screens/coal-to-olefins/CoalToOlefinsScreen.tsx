import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
import { GASIFICATION_UNITS } from './units';
import { RightAnalysisPanel } from './components/RightAnalysisPanel';
import { activeHazardsByUnit, gasificationHazardActive, projectModelWarnings, selectActiveWarning, unitHazard, unitOfWarning } from './hazardSelection';
import './styles/cockpit.css';

const DIAGNOSIS_STEP_COUNT = 4;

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

  const [expandedRecordKey, setExpandedRecordKey] = useState<string | null>(null);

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

  const activeUnitMeta = useMemo(
    () => GASIFICATION_UNITS.find((u) => u.id === selectedUnit) ?? GASIFICATION_UNITS[2],
    [selectedUnit],
  );

  const agentRun: AgentRunDto = {
    status: 'stopped', label: '智能体未配置', startedAt: Date.now(), steps: [],
  };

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
              hazardEventContext={screenId && version != null ? { screenId, version } : undefined}
              agentRun={agentRun}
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
