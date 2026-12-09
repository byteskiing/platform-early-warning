import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import type {
  HistoryRangePreset,
  KeyPointConfig,
} from '../../../contracts/data-source.contract';
import type {
  EquipmentInspectionMode,
  TwinFocusLevel,
} from '../../../contracts/scene-controller.contract';
import { compositeDataProvider } from '../../../providers/compositeDataProvider';
import { useEarlyWarningStore } from '../../../stores/earlyWarningStore';
import { EQUIP_TO_ASSET, KEY_POINTS } from '../points';
import { StatusPill } from './AgentAvatar';
import { TrendChart } from './CockpitCharts';

type InspectableEquipCode = 'R1201' | 'T1301' | 'X1301';

const INSPECTABLE_EQUIP: ReadonlySet<string> = new Set(['R1201', 'T1301', 'X1301']);
const INSPECTION_MODES: Array<{ key: EquipmentInspectionMode; label: string }> = [
  { key: 'exterior', label: '外观' },
  { key: 'translucent', label: '半透明' },
  { key: 'cutaway', label: '剖切' },
  { key: 'interior', label: '内部' },
];
const CLIP_RANGES: Record<InspectableEquipCode, { min: number; max: number; defaultVal: number }> = {
  R1201: { min: -12.5, max: -5.0, defaultVal: -8.0 },
  T1301: { min: -13.5, max: -9.5, defaultVal: -11.0 },
  X1301: { min: -8.6, max: -6.8, defaultVal: -7.6 },
};

interface EquipmentOpcDrawerProps {
  equipCode: string | null;
  focusLevel: TwinFocusLevel;
  /** Runtime-resolved point table; falls back to the static demo table. */
  points?: KeyPointConfig[];
  onClose: () => void;
  onEnterUnitView: () => void;
  onSetInspection: (equipCode: InspectableEquipCode, mode: EquipmentInspectionMode, clipZ?: number) => void;
}

export function EquipmentOpcDrawer({
  equipCode,
  focusLevel,
  points,
  onClose,
  onEnterUnitView,
  onSetInspection,
}: EquipmentOpcDrawerProps) {
  const tagsById = useEarlyWarningStore((s) => s.tagsById);
  const serverStatesById = useEarlyWarningStore((s) => s.serverStatesById);
  const resolveTagHealth = useEarlyWarningStore((s) => s.resolveTagHealth);
  void tagsById;
  void serverStatesById;

  const [inspectMode, setInspectMode] = useState<EquipmentInspectionMode>('exterior');
  const [clipZ, setClipZ] = useState(0);
  const [rangePreset, setRangePreset] = useState<HistoryRangePreset>('2h');
  const [trendSeries, setTrendSeries] = useState<number[]>([]);
  const [trendSource, setTrendSource] = useState<string>('');

  const equipMeta = equipCode ? EQUIP_TO_ASSET[equipCode] : undefined;

  const source = points ?? KEY_POINTS;
  const equipPoints = useMemo<KeyPointConfig[]>(() => {
    if (!equipCode) return [];
    const byEquip = source.filter((pt) => pt.equipCode === equipCode);
    if (byEquip.length > 0) return byEquip;
    if (equipMeta) {
      return source.filter((pt) => equipMeta.tagIds.includes(pt.tagId));
    }
    return source.filter((pt) => pt.equipCode === 'R1201').slice(0, 3);
  }, [equipCode, equipMeta, source]);

  const primaryPoint = equipPoints[0];

  useEffect(() => {
    if (!equipCode) return;
    setInspectMode('exterior');
    if (INSPECTABLE_EQUIP.has(equipCode)) {
      setClipZ(CLIP_RANGES[equipCode as InspectableEquipCode].defaultVal);
    }
  }, [equipCode]);

  useEffect(() => {
    if (!equipCode || !primaryPoint) return;
    // Points that lost their binding (or were never configured) have no
    // source to query; the trend area keeps its empty state instead.
    if (primaryPoint.bindingStatus && primaryPoint.bindingStatus !== 'bound' && primaryPoint.bindingStatus !== 'demo') {
      setTrendSeries([]);
      setTrendSource('');
      return;
    }
    let cancelled = false;
    compositeDataProvider
      .queryHistoryByPoint(primaryPoint, rangePreset)
      .then((res) => {
        if (cancelled) return;
        const pts = res.series[0]?.points ?? [];
        setTrendSeries(pts.map((p) => p.value));
        setTrendSource(res.resolvedProvider || res.resolvedSource);
      })
      .catch(() => {
        if (!cancelled) setTrendSeries([]);
      });
    return () => {
      cancelled = true;
    };
  }, [equipCode, primaryPoint, rangePreset]);

  if (!equipCode) return null;

  const canInspect = INSPECTABLE_EQUIP.has(equipCode);
  const clipBounds = canInspect ? CLIP_RANGES[equipCode as InspectableEquipCode] : null;

  const handleModeClick = (mode: EquipmentInspectionMode) => {
    setInspectMode(mode);
    if (canInspect) {
      onSetInspection(equipCode as InspectableEquipCode, mode, mode === 'cutaway' ? clipZ : undefined);
    }
  };

  return (
    <aside className="equip-drawer" data-testid="equipment-opc-drawer" aria-label={`设备点位详情 ${equipCode}`}>
      <div className="equip-drawer-head">
        <div>
          <h4>
            {equipCode} · {equipMeta?.name || '工艺设备'}
          </h4>
          <small>
            资产编码: {equipMeta?.assetCode || equipCode} · 介质: {equipMeta?.media || '工艺介质'}
          </small>
        </div>
        <button type="button" className="qa-close-btn" aria-label="关闭设备抽屉" onClick={onClose}>
          <X size={14} />
        </button>
      </div>

      <div className="equip-drawer-body">
        {focusLevel !== 'unit' && (
          <button
            type="button"
            onClick={onEnterUnitView}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 5,
              height: 30,
              border: '1px solid rgba(50, 200, 237, 0.45)',
              borderRadius: 8,
              background: 'rgba(0, 75, 141, 0.42)',
              color: '#d9f7ff',
              fontSize: 12,
            }}
          >
            <span>进入单元三维详图</span>
            <ArrowUpRight size={13} />
          </button>
        )}

        {canInspect && focusLevel === 'unit' && (
          <div className="equip-inspect-bar">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#9ab4c4' }}>
              <span>设备三维剖视与透视</span>
              <span>{equipCode}</span>
            </div>
            <div className="equip-inspect-btns">
              {INSPECTION_MODES.map((m) => (
                <button
                  key={m.key}
                  type="button"
                  className={inspectMode === m.key ? 'active' : ''}
                  onClick={() => handleModeClick(m.key)}
                >
                  {m.label}
                </button>
              ))}
            </div>
            {inspectMode === 'cutaway' && clipBounds && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11, color: '#9ab4c4' }}>
                <span>剖切位置</span>
                <input
                  type="range"
                  min={clipBounds.min}
                  max={clipBounds.max}
                  step={0.1}
                  value={clipZ}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    setClipZ(next);
                    onSetInspection(equipCode as InspectableEquipCode, 'cutaway', next);
                  }}
                  style={{ flex: 1 }}
                />
              </label>
            )}
          </div>
        )}
        {canInspect && focusLevel !== 'unit' && (
          <div className="equip-inspect-bar" style={{ fontSize: 11, color: '#8aa5b5' }}>
            进入单元三维详图后可对 {equipCode} 进行半透明/剖切/内部透视
          </div>
        )}

        <div className="equip-tag-list">
          {equipPoints.map((pt) => {
            // Bound but not-yet-received points keep waiting; unbound rows show 未配置.
            if (pt.bindingStatus && pt.bindingStatus !== 'bound' && pt.bindingStatus !== 'demo') {
              return (
                <div key={`unbound-${pt.pointKey}-${pt.equipCode}`} className="equip-tag-row" data-testid={`equip-unbound-${pt.pointKey}`}>
                  <div className="equip-tag-top">
                    <span>{pt.label}</span>
                    <StatusPill tone="neutral">未配置</StatusPill>
                  </div>
                  <div className="equip-tag-val">
                    <strong>—</strong>
                    <span style={{ fontSize: 11, color: '#8aa5b5' }}>尚未绑定实际 OPC 点位</span>
                  </div>
                </div>
              );
            }
            const health = resolveTagHealth(pt.tagId);
            const rawVal = health.tag?.value;
            const formattedVal =
              typeof rawVal === 'number'
                ? Number.isInteger(rawVal)
                  ? rawVal.toLocaleString('en-US')
                  : rawVal.toFixed(2)
                : rawVal !== undefined && rawVal !== null
                  ? String(rawVal)
                  : pt.nominal.toString();
            const serverLabel = health.serverState
              ? `${health.serverState.serverName} (${health.serverState.isConnected ? '在线' : '离线'})`
              : `OPC Server #${pt.serverId}`;

            return (
              <div
                key={pt.tagId}
                className={`equip-tag-row ${!health.isHealthy ? 'is-fault' : ''}`}
                data-testid={`equip-tag-${pt.tagId}`}
              >
                <div className="equip-tag-top">
                  <span>{pt.label}</span>
                  <StatusPill tone={health.isHealthy ? 'positive' : 'negative'}>
                    {health.isHealthy ? 'Good' : health.tag?.quality ?? 'Bad'}
                  </StatusPill>
                </div>
                <div className="equip-tag-val">
                  <strong>
                    {formattedVal}
                    <small style={{ fontSize: 11, marginLeft: 4, color: '#8aa5b5' }}>{pt.unit}</small>
                  </strong>
                  <span style={{ fontSize: 11, color: health.isHealthy ? '#7f91a1' : '#ff8c94' }}>
                    {health.isHealthy ? `参考 ${pt.nominal}` : health.reason || '链路/质量异常'}
                  </span>
                </div>
                <div className="equip-tag-meta">
                  <span>{pt.address}</span>
                  <span>{serverLabel}</span>
                </div>
              </div>
            );
          })}
        </div>

        {primaryPoint && (
          <div className="equip-trend-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: 12 }}>{primaryPoint.label} 历史趋势</span>
              <div className="equip-range-tabs">
                {(['24h', '2h', '1h'] as HistoryRangePreset[]).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className={rangePreset === preset ? 'active' : ''}
                    onClick={() => setRangePreset(preset)}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <TrendChart
              data={trendSeries.length >= 2 ? trendSeries : [primaryPoint.nominal, primaryPoint.nominal]}
              target={primaryPoint.highLimit}
              grid
              className="text-brand"
            />
            <div className="chart-axis">
              <span>-{rangePreset}</span>
              <span>{trendSource || 'LivePreferred'}</span>
              <span>现在</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
