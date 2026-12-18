import { useEffect, useId, useState, type ReactNode } from 'react';
import type { AgentRunDto } from '../../../contracts/data-source.contract';

const sizeMap = { sm: 34, md: 44, lg: 64 };

export function AgentAvatar({
  name,
  src,
  status = 'working',
  size = 'md',
}: {
  name: string;
  src?: string;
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
        {src ? <img src={src} width={px} height={px} alt="" draggable={false} /> : <AgentRobotIcon />}
      </span>
      <span className={`agent-state ${status}`} aria-hidden="true" />
    </span>
  );
}

function AgentRobotIcon() {
  const id = useId().replace(/:/g, '');
  return (
    <svg viewBox="0 0 120 120" fill="none">
      <defs>
        <linearGradient id={`${id}-shell`} x1="31" y1="13" x2="89" y2="83">
          <stop stopColor="#A7F7FF" />
          <stop offset=".42" stopColor="#40C6EE" />
          <stop offset="1" stopColor="#14549E" />
        </linearGradient>
        <linearGradient id={`${id}-face`} x1="30" y1="29" x2="85" y2="69">
          <stop stopColor="#C7FFFF" />
          <stop offset=".6" stopColor="#78EBF3" />
          <stop offset="1" stopColor="#34B4DA" />
        </linearGradient>
        <linearGradient id={`${id}-body`} x1="26" y1="75" x2="94" y2="115">
          <stop stopColor="#55D4F3" />
          <stop offset=".5" stopColor="#1388C2" />
          <stop offset="1" stopColor="#0A3E80" />
        </linearGradient>
        <radialGradient id={`${id}-eye`}>
          <stop stopColor="#174E8B" />
          <stop offset="1" stopColor="#071D50" />
        </radialGradient>
        <filter id={`${id}-shadow`} x="-30%" y="-30%" width="160%" height="180%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <ellipse cx="62" cy="112" rx="35" ry="5" fill="#001A35" opacity=".6" filter={`url(#${id}-shadow)`} />
      <path d="M53 17V9h13v8" fill="#287FBE" stroke="#083667" strokeWidth="3" strokeLinejoin="round" />
      <circle cx="60" cy="8" r="6" fill="#42D0F0" stroke="#083667" strokeWidth="3" />
      <circle cx="58" cy="6" r="2" fill="#E1FFFF" opacity=".8" />
      <path
        d="M39 78c3-5 12-8 21-8 12 0 23 4 26 12l4 20c1 5-3 9-8 9H40c-6 0-9-4-8-9l3-16c1-3 2-5 4-8Z"
        fill={`url(#${id}-body)`}
        stroke="#083667"
        strokeWidth="3"
      />
      <rect x="46" y="86" width="29" height="16" rx="4" fill="#0B4C87" stroke="#073B72" strokeWidth="2" />
      <rect x="49" y="89" width="23" height="10" rx="2" fill="#49DDF1" opacity=".9" />
      <ellipse cx="23" cy="52" rx="9" ry="14" fill="#176AA7" stroke="#083667" strokeWidth="3" />
      <ellipse cx="98" cy="52" rx="9" ry="14" fill="#176AA7" stroke="#083667" strokeWidth="3" />
      <path
        d="M24 42c0-18 15-27 36-27s36 9 36 27v13c0 17-14 25-36 25S24 72 24 55V42Z"
        fill={`url(#${id}-shell)`}
        stroke="#083667"
        strokeWidth="3.5"
      />
      <path
        d="M30 43c0-13 11-19 30-19s30 6 30 19v12c0 13-10 19-30 19s-30-6-30-19V43Z"
        fill={`url(#${id}-face)`}
        stroke="#0B4C82"
        strokeWidth="3"
      />
      <ellipse cx="47" cy="49" rx="6" ry="8" fill={`url(#${id}-eye)`} />
      <ellipse cx="73" cy="49" rx="6" ry="8" fill={`url(#${id}-eye)`} />
      <circle cx="45" cy="46" r="2" fill="white" />
      <circle cx="71" cy="46" r="2" fill="white" />
      <path d="M54 61c3 4 9 4 12 0" stroke="#083667" strokeWidth="3" strokeLinecap="round" />
    </svg>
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
  const showLatestStepAsCurrent = latestStep?.durationMs !== undefined;
  const currentLabel = showLatestStepAsCurrent
    ? latestStep.label
    : (data.label || (working ? '等待协同步骤更新' : ''));
  const currentDetail = showLatestStepAsCurrent
    ? `步骤耗时 ${formatElapsed(latestStep.durationMs!)}`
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
