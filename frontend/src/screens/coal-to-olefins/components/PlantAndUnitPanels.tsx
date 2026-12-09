import type { GasificationUnitId } from '../../../contracts/scene-controller.contract';
import type { WarningEventDto } from '../../../contracts/data-source.contract';

export interface UnitMetaItem {
  id: GasificationUnitId;
  name: string;
  health: number;
  agents: number;
  load: number;
  state: string;
  objects: number;
  description: string;
}

export const GASIFICATION_UNITS: UnitMetaItem[] = [
  {
    id: 'coal',
    name: '磨煤',
    health: 96,
    agents: 5,
    load: 88,
    state: '稳定运行',
    objects: 5,
    description: '负责原煤破碎、磨制与粉煤输送，保障后续制浆系统的连续稳定供料。',
  },
  {
    id: 'slurry',
    name: '制浆',
    health: 94,
    agents: 2,
    load: 92,
    state: '稳定运行',
    objects: 4,
    description: '负责煤浆配制、浓度调节与储存输送，是气化炉进料质量的关键环节。',
  },
  {
    id: 'gas',
    name: '气化',
    health: 72,
    agents: 10,
    load: 94,
    state: '稳定运行',
    objects: 6,
    description: '负责气化炉本体、激冷与排渣系统的温度、压力和进口监测与预警，是气化装置的核心单元。',
  },
  {
    id: 'flash',
    name: '闪蒸',
    health: 89,
    agents: 4,
    load: 86,
    state: '稳定运行',
    objects: 4,
    description: '负责高温黑水闪蒸降压与热量回收，维持系统水平衡与能耗稳定。',
  },
  {
    id: 'water',
    name: '灰水',
    health: 93,
    agents: 2,
    load: 82,
    state: '正常运行',
    objects: 3,
    description: '负责灰水收集、沉降与循环利用，保障系统水质及排放合规。',
  },
  {
    id: 'shift',
    name: '变换',
    health: 91,
    agents: 5,
    load: 90,
    state: '稳定运行',
    objects: 5,
    description: '负责合成气一氧化碳变换反应与温度控制，调节氢碳比满足下游需求。',
  },
];

const DEFAULT_CAUSES = ['氧气流量偏高，煤浆浓度波动导致氧煤比越限'];
const DEFAULT_CONSEQUENCES = [
  { text: '严重时引发联锁停车', severity: '严重' as const, likelihood: '低' as const },
  { text: '烧嘴头部过热损坏', severity: '严重' as const, likelihood: '中' as const },
  { text: '耐火砖侵蚀加快，缩短检修周期', severity: '较重' as const, likelihood: '高' as const },
  { text: '灰渣流动性异常，可能局部结渣', severity: '较重' as const, likelihood: '中' as const },
  { text: '气化炉炉膛温度升高', severity: '一般' as const, likelihood: '高' as const },
];
const DEFAULT_ACTIONS = [
  '核查氧气流量、煤浆流量及煤浆浓度数据',
  '校验氧气流量计和煤浆流量计',
  '检查氧气调节阀开度与反馈是否一致',
  '检查煤浆泵运行状态及出口压力，调整至设计值',
  '将氧煤比逐步调至设计值',
  '重点监视炉温、烧嘴壁温和合成气成分',
];

export function PlantOverviewPanel({
  selectedUnit,
  alertActive,
  onSelectTab,
  onEnterUnit,
}: {
  selectedUnit: GasificationUnitId;
  alertActive: boolean;
  onSelectTab: (unitId: GasificationUnitId) => void;
  onEnterUnit: (unitId: GasificationUnitId) => void;
}) {
  const unit = GASIFICATION_UNITS.find((u) => u.id === selectedUnit) ?? GASIFICATION_UNITS[2];
  const isAlert = alertActive && selectedUnit === 'gas';

  return (
    <div className="plant-ov">
      <div className="plant-ov-tabs" role="tablist" aria-label="装置单元">
        {GASIFICATION_UNITS.map((item) => {
          const itemAlert = alertActive && item.id === 'gas';
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={item.id === selectedUnit}
              className={`plant-ov-tab ${item.id === selectedUnit ? 'is-selected' : ''} ${itemAlert ? 'is-alert' : ''}`}
              onClick={() => onSelectTab(item.id)}
            >
              <span>
                <i />
                <b>{item.name}</b>
              </span>
              <small>{item.load}%</small>
            </button>
          );
        })}
      </div>

      <div className="ew-inset plant-ov-empty">
        {isAlert ? '当前隐患 1 项：气化炉氧煤比偏高 (P2)' : `${unit.name}单元当前无隐患`}
      </div>

      <div className="ew-inset plant-ov-entry">
        <div>
          <strong style={{ display: 'block', marginBottom: 4 }}>
            {unit.name}单元 · 健康指数 {unit.health.toFixed(1)}%
          </strong>
          <p style={{ margin: 0, color: '#8ba2af', lineHeight: 1.45 }}>{unit.description}</p>
        </div>
        <button type="button" onClick={() => onEnterUnit(selectedUnit)}>
          进入单元 ›
        </button>
      </div>

      <div className={`ew-inset plant-ov-load ${isAlert ? 'is-alert' : ''}`}>
        <div style={{ display: 'flex', justifyContent: 'space-between', color: '#7f91a1' }}>
          <span>单元负荷</span>
          <span>{isAlert ? '异常工况' : unit.state}</span>
        </div>
        <div style={{ marginTop: 6 }}>
          <strong>
            {unit.load}
            <small style={{ fontSize: 16, marginLeft: 3 }}>%</small>
          </strong>
        </div>
      </div>
    </div>
  );
}

export function UnitDiagnosisPanel({
  alertActive,
  activeWarning,
  visibleStep,
  showRecovered,
  onToggleRecovered,
}: {
  alertActive: boolean;
  activeWarning: WarningEventDto | null;
  visibleStep: number;
  showRecovered: boolean;
  onToggleRecovered: () => void;
}) {
  const causes = activeWarning?.causes?.length ? activeWarning.causes : DEFAULT_CAUSES;
  const consequences = activeWarning?.consequences?.length ? activeWarning.consequences : DEFAULT_CONSEQUENCES;
  const actions = activeWarning?.actions?.length ? activeWarning.actions : DEFAULT_ACTIONS;
  const title = activeWarning?.title || '氧煤比偏高';
  const code = activeWarning?.code || 'IW-20250618-003';
  const riskText = activeWarning?.riskStatement || '气化炉氧化气氛过强，炉温超限，耐火材料损伤风险增加';

  return (
    <>
      <div className={`ew-panel warning-head ${alertActive ? '' : 'is-recovered'}`}>
        <div>
          <span className="severity">{alertActive ? '工艺预警' : '已恢复'}</span>
          <h2>{title}</h2>
        </div>
        <div className="warning-head-meta">
          <div>{code}</div>
          <div>气化单元</div>
          {!alertActive && (
            <button type="button" className="analysis-record-button" onClick={onToggleRecovered}>
              {showRecovered ? '收起分析记录' : '查看分析记录'}
            </button>
          )}
        </div>
      </div>

      <div className="alert-scroll">
        {!alertActive && visibleStep === 0 && (
          <div className="ew-inset" style={{ padding: 14 }}>
            <span style={{ color: '#16c7a5', fontSize: 12 }}>分析记录已归档</span>
            <p style={{ margin: '6px 0 0', color: '#7f91a1', fontSize: 12 }}>
              点击上方“查看分析记录”查看本次隐患诊断结果。
            </p>
          </div>
        )}
        {visibleStep >= 1 && (
          <div className="ew-inset risk-box">
            <h4>潜在风险</h4>
            <p>{riskText}</p>
          </div>
        )}
        {visibleStep >= 2 && (
          <section className="detail-section">
            <div className="section-title">
              <span>发生原因</span>
            </div>
            <div className="cause-row">
              {causes.map((item, idx) => (
                <span key={item}>
                  <b style={{ color: '#32c8ed' }}>{String(idx + 1).padStart(2, '0')}</b>
                  <span>{item}</span>
                </span>
              ))}
            </div>
          </section>
        )}
        {visibleStep >= 3 && (
          <section className="detail-section">
            <div className="section-title">
              <span>可能后果</span>
              <em>按严重程度排序</em>
            </div>
            <ol className="consequence-list">
              {consequences.map((item, idx) => (
                <li key={item.text} className={item.severity === '严重' ? 'critical' : ''}>
                  <span>{idx + 1}</span>
                  <p>{item.text}</p>
                  <em className={`csq-tag sev-${item.severity}`}>
                    {item.severity} · {item.likelihood}
                  </em>
                </li>
              ))}
            </ol>
          </section>
        )}
        {visibleStep >= 4 && (
          <section className="detail-section actions">
            <div className="section-title">
              <span>行动建议</span>
              <em>按优先级排序</em>
            </div>
            <ol>
              {actions.map((item, idx) => (
                <li key={item}>
                  <span>{idx + 1}</span>
                  <p>{item}</p>
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>
    </>
  );
}
