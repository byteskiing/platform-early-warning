import { ArrowLeft, Bell } from 'lucide-react';
import { EarlyWarningBrand } from '../../../components/EarlyWarningBrand';

interface CockpitTopbarProps {
  alertActive: boolean;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  onBack: () => void;
  onToggleAlert: () => void;
}

export function CockpitTopbar({
  alertActive,
  transportStatus,
  onBack,
  onToggleAlert,
}: CockpitTopbarProps) {
  return (
    <header className="topbar">
      <div className="brand">
        <EarlyWarningBrand />
      </div>

      <div className="top-actions">
        <div className="top-summary">
          <span>
            <i className={`live-dot ${transportStatus !== 'connected' ? 'is-offline' : ''}`} />
            {transportStatus === 'connected' ? '系统运行中' : transportStatus === 'reconnecting' ? '重连中' : '链路断开'}
          </span>
          <b />
          <span>
            节拍 <strong>500ms</strong>
          </span>
        </div>

        <span data-testid="data-mode-pill">Mock 演示</span>
        <button type="button" className="top-icon-btn" onClick={onBack} aria-label="返回驾驶舱列表">
          <ArrowLeft size={16} />
        </button>

        <button
          type="button"
          className="top-icon-btn"
          onClick={onToggleAlert}
          aria-label={alertActive ? '通知，1 条当前隐患，点击切换' : '通知，无当前隐患，点击触发模拟预警'}
          title={alertActive ? '当前存在工艺预警（点击恢复）' : '点击触发氧煤比预警演练'}
        >
          <Bell size={16} />
          {alertActive && <i>1</i>}
        </button>

        <div className="operator">
          <span>装置经理</span>
          <small>气化装置 · 协同值守</small>
        </div>
      </div>
    </header>
  );
}
