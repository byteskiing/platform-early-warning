import { isStandaloneMock } from '@/providers/runtimeConfig';
import { ArrowLeft, Bell } from 'lucide-react';
import { EarlyWarningBrand } from '../../../components/EarlyWarningBrand';

interface CockpitTopbarProps {
  activeWarningCount: number;
  warningIssue?: string;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  onBack: () => void;
  hasMockPoints: boolean;
  dataIssue?: string;
  onToggleAlert?: () => void;
}

export function CockpitTopbar({
  activeWarningCount,
  warningIssue,
  transportStatus,
  onBack,
  onToggleAlert,
  hasMockPoints,
  dataIssue,
}: CockpitTopbarProps) {
  const warningLabel = activeWarningCount ? `当前隐患 ${activeWarningCount} 条` : '无当前隐患';
  const notice = warningIssue ? [activeWarningCount ? warningLabel : null, warningIssue].filter(Boolean).join(' · ') : warningLabel;
  return (
    <header className="topbar">
      <div className="brand">
        <EarlyWarningBrand />
      </div>

      <div className="top-actions">
        <div className="top-summary">
          <span>
            <i className={`live-dot ${transportStatus !== 'connected' ? 'is-offline' : ''}`} />
            {dataIssue ?? (transportStatus === 'connected' ? '系统运行中' : transportStatus === 'reconnecting' ? '重连中' : '链路断开')}
          </span>
          <b />
          <span>
            节拍 <strong>500ms</strong>
          </span>
        </div>

        <span data-testid="data-mode-pill">{isStandaloneMock ? 'Mock 演示' : hasMockPoints ? '联调' : '现场'}</span>
        <button type="button" className="top-icon-btn" onClick={onBack} aria-label="返回驾驶舱列表">
          <ArrowLeft size={16} />
        </button>

        <button
          type="button"
          className="top-icon-btn"
          onClick={onToggleAlert}
          disabled={!onToggleAlert}
          aria-label={`通知，${notice}`}
          title={onToggleAlert ? (activeWarningCount ? '点击恢复模拟预警' : '点击触发氧煤比预警演练') : notice}
        >
          <Bell size={16} />
          {activeWarningCount > 0 && <i>{activeWarningCount}</i>}
        </button>

        <div className="operator">
          <span>装置经理</span>
          <small>气化装置 · 协同值守</small>
        </div>
      </div>
    </header>
  );
}
