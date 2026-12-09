import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import type { AgentQaResponseDto } from '../../../contracts/data-source.contract';
import type { GasificationUnitId } from '../../../contracts/scene-controller.contract';
import { AgentAvatar } from './AgentAvatar';

interface QaFloatingPanelProps {
  selectedUnit: GasificationUnitId;
  onAskAgent: (prompt: string, unitId: GasificationUnitId) => Promise<AgentQaResponseDto>;
}

export function QaFloatingPanel({ selectedUnit, onAskAgent }: QaFloatingPanelProps) {
  const [qaOpen, setQaOpen] = useState(false);
  const [question, setQuestion] = useState('气化炉氧煤比偏高是什么原因？');
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [result, setResult] = useState<AgentQaResponseDto | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (qaOpen) {
      closeRef.current?.focus();
    }
  }, [qaOpen]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = question.trim();
    if (!trimmed || isAnalyzing) return;
    setIsAnalyzing(true);
    try {
      const response = await onAskAgent(trimmed, selectedUnit);
      setResult(response);
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (!qaOpen) {
    return (
      <button
        ref={launcherRef}
        type="button"
        className="qa-launcher"
        aria-haspopup="dialog"
        aria-expanded={false}
        onClick={() => setQaOpen(true)}
      >
        <span className="qa-orb" aria-hidden="true" />
        <span>智能问答</span>
      </button>
    );
  }

  return (
    <section
      className="qa-panel"
      role="dialog"
      aria-label="预警智能体问答面板"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          setQaOpen(false);
          launcherRef.current?.focus();
        }
      }}
    >
      <header>
        <h3>预警智能体</h3>
        <button
          ref={closeRef}
          type="button"
          className="qa-close-btn"
          aria-label="关闭问答"
          onClick={() => {
            setQaOpen(false);
            launcherRef.current?.focus();
          }}
        >
          <X size={14} />
        </button>
      </header>

      <div className="qa-thread">
        <div className="qa-question-bubble">{question}</div>
        {!result && !isAnalyzing && (
          <p className="qa-hint">点击下方“发送”，开始关联实时工艺数据。</p>
        )}
        {isAnalyzing && (
          <div className="qa-analyzing" aria-live="polite">
            <AgentAvatar name="预警智能体" size="sm" status="working" />
            <span>正在分析煤浆浓度、氧气流量等关联变量...</span>
          </div>
        )}
        {result && !isAnalyzing && (
          <div className="qa-result" aria-live="polite">
            <p style={{ margin: 0 }}>{result.answer}</p>
            {result.metrics.length > 0 && (
              <div className="qa-result-metrics">
                {result.metrics.map((metric) => (
                  <span key={metric.label}>
                    <small style={{ color: '#7f91a1' }}>{metric.label}</small>
                    <b>
                      {metric.value}
                      {metric.unit ? ` ${metric.unit}` : ''}
                    </b>
                  </span>
                ))}
              </div>
            )}
            {result.trendBars.length > 0 && (
              <div className="qa-bars" aria-label="近五分钟关联变量趋势">
                {result.trendBars.map((bar, index) => (
                  <span key={index}>
                    <i style={{ height: `${Math.min(100, Math.max(10, bar.primary))}%` }} />
                    <b style={{ height: `${Math.min(100, Math.max(10, bar.secondary))}%` }} />
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <form className="qa-composer" onSubmit={handleSubmit}>
        <span className="qa-orb" aria-hidden="true" />
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          aria-label="输入工艺诊断问题"
        />
        <button type="submit" disabled={isAnalyzing || !question.trim()}>
          {isAnalyzing ? '分析中' : '发送'}
        </button>
      </form>
    </section>
  );
}
