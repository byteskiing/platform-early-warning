import { Crosshair, Home, RotateCcw } from 'lucide-react';
import type {
  SceneLayerVisibility,
  SceneTelemetryStats,
  TwinFocusLevel,
  TwinViewMode,
} from '../../../contracts/scene-controller.contract';

const LAYER_LABELS: Array<{ key: keyof SceneLayerVisibility; label: string }> = [
  { key: 'equipment', label: '工艺设备' },
  { key: 'pipeline', label: '工艺管线' },
  { key: 'pads', label: '装置地坪' },
  { key: 'flow', label: '流向粒子' },
  { key: 'hazard', label: '预警环' },
];

interface StageConsoleOverlayProps {
  focusLevel: TwinFocusLevel;
  viewMode: TwinViewMode;
  activeUnitName: string;
  layers: SceneLayerVisibility;
  sceneStats: SceneTelemetryStats;
  onChangeLevel: (level: TwinFocusLevel) => void;
  onChangeViewMode: (mode: TwinViewMode) => void;
  onToggleLayer: (layer: keyof SceneLayerVisibility) => void;
  onResetView: () => void;
  onFocusGasifier: () => void;
}

export function StageConsoleOverlay({
  focusLevel,
  viewMode,
  activeUnitName,
  layers,
  sceneStats,
  onChangeLevel,
  onChangeViewMode,
  onToggleLayer,
  onResetView,
  onFocusGasifier,
}: StageConsoleOverlayProps) {
  return (
    <>
      <div className="layer-console">
        <div className="layer-heading">
          <span>空间层级</span>
          <button
            type="button"
            className="layer-back"
            disabled={focusLevel === 'factory'}
            onClick={() => onChangeLevel(focusLevel === 'unit' ? 'plant' : 'factory')}
            aria-label={focusLevel === 'unit' ? '返回装置总览' : '返回工厂总览'}
          >
            ← 返回
          </button>
        </div>
        <div className="level-tree">
          <button
            type="button"
            data-testid="level-factory"
            className={focusLevel === 'factory' ? 'active' : ''}
            onClick={() => onChangeLevel('factory')}
          >
            <i />
            工厂总览
          </button>
          <button
            type="button"
            data-testid="level-plant"
            className={focusLevel === 'plant' ? 'active' : ''}
            onClick={() => onChangeLevel('plant')}
          >
            <i />
            气化装置
          </button>
          <button
            type="button"
            data-testid="level-unit"
            className={focusLevel === 'unit' ? 'active' : ''}
            onClick={() => onChangeLevel('unit')}
          >
            <i />
            {focusLevel === 'unit' ? `${activeUnitName}单元` : '单元聚焦'}
          </button>
        </div>

        <div className="layer-divider" />
        <div className="layer-toggles">
          {LAYER_LABELS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={layers[item.key] ? 'on' : ''}
              onClick={() => onToggleLayer(item.key)}
            >
              <em>{item.label}</em>
              <span>
                <i />
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="view-switch" role="group" aria-label="三维与二维视图切换">
        <button
          type="button"
          data-testid="view-mode-3d"
          className={viewMode === '3d' ? 'active' : ''}
          onClick={() => onChangeViewMode('3d')}
        >
          3D
        </button>
        <button
          type="button"
          data-testid="view-mode-2d"
          className={viewMode === '2d' ? 'active' : ''}
          onClick={() => onChangeViewMode('2d')}
        >
          2D
        </button>
      </div>

      {viewMode === '3d' && (
        <div className="model-controls">
          <button type="button" title="复位当前视角" aria-label="复位当前视角" onClick={onResetView}>
            <RotateCcw size={13} />
          </button>
          <button type="button" title="工厂总览" aria-label="工厂总览" onClick={() => onChangeLevel('factory')}>
            <Home size={13} />
          </button>
          {focusLevel === 'unit' && (
            <button type="button" title="聚焦 R1201 气化炉" aria-label="聚焦气化炉" onClick={onFocusGasifier}>
              <Crosshair size={13} />
            </button>
          )}
        </div>
      )}

      <div className="stage-foot">
        <span>
          层级: <b>{focusLevel}</b>
        </span>
        <span>
          DrawCalls: <b>{sceneStats.drawCalls}</b>
        </span>
        <span>
          FPS: <b>{sceneStats.paused ? 'PAUSED' : sceneStats.fps}</b>
        </span>
      </div>
    </>
  );
}
