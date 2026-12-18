import { ArrowLeft, RefreshCw } from 'lucide-react';
import {
  PlatformNotificationTrigger,
  type NotificationClientStore,
  type NotificationDeliveryDto,
} from '@designer-common/platform-notifications';
import { earlyWarningNotificationStore } from '../../../providers/notificationStore';
import { EarlyWarningBrand } from '../../../components/EarlyWarningBrand';

interface CockpitTopbarProps {
  activeWarningCount: number;
  warningIssue?: string;
  onRefreshHazards?: () => void;
  refreshing?: boolean;
  updatedAt?: number;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  onBack: () => void;
  dataIssue?: string;
  screenAssetIds?: readonly string[];
  notificationStore?: NotificationClientStore;
  onSelectNotification?: (item: NotificationDeliveryDto) => boolean | void | Promise<boolean | void>;
}

export function CockpitTopbar({
  activeWarningCount,
  warningIssue,
  onRefreshHazards,
  refreshing,
  updatedAt,
  transportStatus,
  onBack,
  dataIssue,
  screenAssetIds,
  notificationStore,
  onSelectNotification,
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
          {updatedAt != null && (
            <span title="隐患最近更新时间">隐患更新 {new Date(updatedAt).toLocaleTimeString('zh-CN', { hour12: false })}</span>
          )}
        </div>
        {onRefreshHazards && (
          <button type="button" className="top-icon-btn" aria-label="刷新隐患" title="刷新隐患"
            disabled={refreshing} aria-busy={refreshing} onClick={onRefreshHazards}>
            <RefreshCw size={16} />
          </button>
        )}

        <button type="button" className="top-icon-btn" onClick={onBack} aria-label="返回驾驶舱列表">
          <ArrowLeft size={16} />
        </button>

        <PlatformNotificationTrigger
          targetModule="early-warning"
          resourceIds={screenAssetIds}
          variant="cockpit"
          label="预警通知"
          ariaLabel={`预警通知，${notice}`}
          panelTitle="驾驶舱预警通知"
          store={notificationStore ?? earlyWarningNotificationStore}
          onSelectNotification={onSelectNotification}
        />

        <div className="operator">
          <span>装置经理</span>
          <small>气化装置 · 协同值守</small>
        </div>
      </div>
    </header>
  );
}
