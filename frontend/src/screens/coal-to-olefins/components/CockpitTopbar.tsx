import { useState } from 'react';
import { ArrowLeft, Bell, Database } from 'lucide-react';
import type { DataDomain, DomainSourceMode, EarlyWarningDataMode } from '../../../contracts/data-source.contract';

interface CockpitTopbarProps {
  title: string;
  subtitle: string;
  alertActive: boolean;
  transportStatus: 'connected' | 'reconnecting' | 'disconnected';
  dataMode: EarlyWarningDataMode;
  onModeChange: (domain: DataDomain, mode: DomainSourceMode) => void;
  onBack: () => void;
  onToggleAlert: () => void;
}

const DOMAIN_LABELS: Record<DataDomain, string> = {
  opc: 'OPC 实时流',
  warning: '预警事件',
  agent: '智能体分析',
};

export function CockpitTopbar({
  title,
  subtitle,
  alertActive,
  transportStatus,
  dataMode,
  onModeChange,
  onBack,
  onToggleAlert,
}: CockpitTopbarProps) {
  const [modeMenuOpen, setModeMenuOpen] = useState(false);

  const allMock = dataMode.opc === 'mock' && dataMode.warning === 'mock' && dataMode.agent === 'mock';
  const allReal = dataMode.opc === 'real' && dataMode.warning === 'real' && dataMode.agent === 'real';
  const modeLabel = allMock ? 'MOCK 全模拟' : allReal ? 'REAL 生产对接' : `混合(${dataMode.opc}/${dataMode.warning}/${dataMode.agent})`;

  return (
    <header className="topbar">
      <div className="brand">
        <button type="button" className="top-back-btn" onClick={onBack} aria-label="返回驾驶舱列表">
          <ArrowLeft size={14} />
          <span>列表</span>
        </button>
        <div className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 36 36" width="32" height="32" fill="none">
            <polygon points="18,2 32,10 32,26 18,34 4,26 4,10" stroke="#32c8ed" strokeWidth="1.8" fill="#082034" />
            <polygon points="18,7 27,12 27,24 18,29 9,24 9,12" stroke="#318fc8" strokeWidth="1.2" fill="#0d2f4a" />
            <circle cx="18" cy="18" r="4.5" fill="#32c8ed" />
          </svg>
        </div>
        <div className="brand-titles">
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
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
            className="data-mode-pill"
            data-testid="data-mode-pill"
            onClick={() => setModeMenuOpen((v) => !v)}
            aria-expanded={modeMenuOpen}
          >
            <Database size={13} />
            <span>{modeLabel}</span>
          </button>
          {modeMenuOpen && (
            <div className="data-mode-popover" role="dialog" aria-label="数据源域切换">
              <div className="data-mode-popover-title">
                <span>数据源域模式切换</span>
                <button
                  type="button"
                  onClick={() => setModeMenuOpen(false)}
                  style={{ border: 0, background: 'transparent', color: '#8ab4c9', fontSize: 11 }}
                >
                  关闭
                </button>
              </div>
              {(['opc', 'warning', 'agent'] as DataDomain[]).map((domain) => (
                <div className="data-mode-row" key={domain}>
                  <span>{DOMAIN_LABELS[domain]}</span>
                  <div className="data-mode-toggle">
                    <button
                      type="button"
                      className={dataMode[domain] === 'mock' ? 'active' : ''}
                      onClick={() => onModeChange(domain, 'mock')}
                    >
                      Mock
                    </button>
                    <button
                      type="button"
                      className={dataMode[domain] === 'real' ? 'active' : ''}
                      onClick={() => onModeChange(domain, 'real')}
                    >
                      Real
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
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
