import { useState, type MouseEvent } from 'react';
import { Popover } from '@mui/material';
import { Bell, Settings } from 'lucide-react';
import { EarlyWarningBrand } from '../../../components/EarlyWarningBrand';
import type { DataDomain, DomainSourceMode, EarlyWarningDataMode } from '../../../contracts/data-source.contract';

interface CockpitTopbarProps {
  alertActive: boolean;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  dataMode: EarlyWarningDataMode;
  onModeChange: (domain: DataDomain, mode: DomainSourceMode) => void;
  onToggleAlert: () => void;
}

const DOMAIN_LABELS: Record<DataDomain, string> = {
  opc: 'OPC 实时流',
  warning: '预警事件',
  agent: '智能体分析',
};

export function CockpitTopbar({
  alertActive,
  transportStatus,
  dataMode,
  onModeChange,
  onToggleAlert,
}: CockpitTopbarProps) {
  const [settingsAnchor, setSettingsAnchor] = useState<HTMLElement | null>(null);
  const modeMenuOpen = Boolean(settingsAnchor);

  const allMock = dataMode.opc === 'mock' && dataMode.warning === 'mock' && dataMode.agent === 'mock';
  const allReal = dataMode.opc === 'real' && dataMode.warning === 'real' && dataMode.agent === 'real';
  const modeLabel = allMock ? 'MOCK 全模拟' : allReal ? 'REAL 生产对接' : `混合(${dataMode.opc}/${dataMode.warning}/${dataMode.agent})`;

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

        <div className="data-mode-wrap">
          <button
            type="button"
            className="top-icon-btn"
            data-testid="data-mode-pill"
            onClick={(event: MouseEvent<HTMLButtonElement>) => setSettingsAnchor(event.currentTarget)}
            aria-label="数据源设置"
            aria-expanded={modeMenuOpen}
            aria-haspopup="dialog"
            aria-controls={modeMenuOpen ? 'ew-data-settings' : undefined}
          >
            <Settings size={17} />
          </button>
          <Popover
            open={modeMenuOpen}
            anchorEl={settingsAnchor}
            onClose={() => setSettingsAnchor(null)}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            disablePortal
            slotProps={{ paper: { className: 'data-mode-popover' } }}
          >
            <div id="ew-data-settings" role="dialog" aria-label="数据源设置">
              <div className="data-mode-popover-title">
                <span>数据源设置</span>
                <span>{modeLabel}</span>
              </div>
              {(['opc', 'warning', 'agent'] as DataDomain[]).map((domain) => (
                <div className="data-mode-row" key={domain}>
                  <span>{DOMAIN_LABELS[domain]}</span>
                  <div className="data-mode-toggle">
                    <button
                      type="button"
                      className={dataMode[domain] === 'mock' ? 'active' : ''}
                      aria-pressed={dataMode[domain] === 'mock'}
                      aria-label={`${DOMAIN_LABELS[domain]} Mock`}
                      onClick={() => onModeChange(domain, 'mock')}
                    >
                      Mock
                    </button>
                    <button
                      type="button"
                      className={dataMode[domain] === 'real' ? 'active' : ''}
                      aria-pressed={dataMode[domain] === 'real'}
                      aria-label={`${DOMAIN_LABELS[domain]} 真实`}
                      onClick={() => onModeChange(domain, 'real')}
                    >
                      真实
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </Popover>
        </div>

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
