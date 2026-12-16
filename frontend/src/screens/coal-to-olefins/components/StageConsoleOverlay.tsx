import type { TwinFocusLevel } from '../../../contracts/scene-controller.contract';

interface StageConsoleOverlayProps {
  focusLevel: TwinFocusLevel;
  onChangeLevel: (level: TwinFocusLevel) => void;
}

export function StageConsoleOverlay({
  focusLevel,
  onChangeLevel,
}: StageConsoleOverlayProps) {
  return (
    <div className="layer-console">
      <div className="layer-heading">
        <span>空间层级</span>
        <button
          type="button"
          className="layer-back"
          disabled={focusLevel === 'factory'}
          onClick={() => onChangeLevel(focusLevel === 'unit' ? 'plant' : 'factory')}
          aria-label={focusLevel === 'unit' ? '返回气化装置' : '返回工厂总览'}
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
          气化单元
        </button>
      </div>
    </div>
  );
}
