import { useEffect, useState, type ReactNode } from 'react';
import type { AgentRunDto } from '../../../contracts/data-source.contract';
import agentRobot from '../../../../assets/agent-robot.png';

const sizeMap = { sm: 34, md: 44, lg: 64 };

export function AgentAvatar({
  name,
  status = 'working',
  size = 'md',
}: {
  name: string;
  status?: 'working' | 'online' | 'warning' | 'idle';
  size?: 'sm' | 'md' | 'lg';
}) {
  const px = sizeMap[size];
  return (
    <span
      className="agent-avatar"
      role="img"
      aria-label={`${name}，${status === 'working' ? '分析中' : status === 'warning' ? '预警' : status === 'idle' ? '待接入' : '在线'}`}
      style={{ width: px, height: px }}
    >
      <span className="agent-face" aria-hidden="true">
        <img src={agentRobot} alt="" draggable={false} />
      </span>
      <span className={`agent-state ${status}`} aria-hidden="true" />
    </span>
  );
}

export function StatusPill({
  tone = 'neutral',
  children,
}: {
  tone?: 'positive' | 'warning' | 'negative' | 'brand' | 'neutral';
  children: ReactNode;
}) {
  return (
    <span className={`status-pill ${tone}`}>
      <span className="status-dot" />
      {children}
    </span>
  );
}

export function AgentThinking() {
  return (
    <span className="thinking" aria-label="智能体正在分析">
      <i />
      <i />
      <i />
    </span>
  );
}

export function formatElapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
}

export function AgentStatusPanel({
  data,
  maxSteps = 4,
  showCurrent = true,
}: {
  data: AgentRunDto;
  maxSteps?: number;
  showCurrent?: boolean;
}) {
  const [now, setNow] = useState(Date.now());
  const working = data.status === 'working';

  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [working]);

  const elapsed = Math.max(0, now - data.startedAt);
  const steps = (data.steps ?? []).slice(-maxSteps);
  const latestStep = steps[steps.length - 1];
  const currentLabel = latestStep?.label ?? (working ? '等待协同步骤更新' : data.label);
  const currentDetail = latestStep
    ? latestStep.durationMs !== undefined
      ? `步骤耗时 ${formatElapsed(latestStep.durationMs)}`
      : undefined
    : data.detail;

  return (
    <div className="ew-agent-status" role="region" aria-label="预警协同智能体状态">
      {steps.length > 0 && (
        <ol className="ew-agent-steps">
          {steps.map((step) => (
            <li key={step.id}>
              <span className="ew-agent-step-dot" aria-hidden="true" />
              <span className="ew-agent-step-label">{step.label}</span>
              {step.durationMs !== undefined && (
                <span className="ew-agent-elapsed">{formatElapsed(step.durationMs)}</span>
              )}
            </li>
          ))}
        </ol>
      )}
      {showCurrent && (
        <div className="ew-agent-current">
          <StatusPill tone={working ? 'brand' : data.status === 'error' ? 'negative' : data.status === 'done' ? 'positive' : 'neutral'}>
            {working ? '协同中' : data.status === 'error' ? '异常' : data.status === 'done' ? '完成' : '待接入'}
          </StatusPill>
          <div className="ew-agent-current-copy">
            <p>{currentLabel}</p>
            {currentDetail && <small>{currentDetail}</small>}
          </div>
          <time className="ew-agent-elapsed">{formatElapsed(elapsed)}</time>
        </div>
      )}
    </div>
  );
}
