import { useEffect, useState } from 'react';
import { ArrowUpRight, X } from 'lucide-react';
import type {
  HistoryRangePreset,
  KeyPointConfig,
} from '../../../contracts/data-source.contract';
import type {
  EquipmentInspectionMode,
  TwinFocusLevel,
} from '../../../contracts/scene-controller.contract';
import { EQUIPMENT_PRESENTATION } from '../points';
import { usePointHistory, useRuntimeReadings } from './runtimeReadings';
import { StatusPill } from './AgentAvatar';
import { TrendChart } from './CockpitCharts';

type InspectableEquipCode = 'R1201' | 'T1301' | 'X1301';

const SHARED_SCENES: Record<string, string> = { V1207A: 'R1201', V1207B: 'R1201', V1210: 'R1201', V1305: 'V1303', V1309: 'V1403', 'R-03': 'R-02' };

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
  points?: KeyPointConfig[];
  onClose: () => void;
  onEnterUnitView: () => void;
  onSetInspection: (equipCode: InspectableEquipCode, mode: EquipmentInspectionMode, clipZ?: number) => void;
}

export function EquipmentOpcDrawer({
  equipCode,
  focusLevel,
  points = [],
  onClose,
  onEnterUnitView,
  onSetInspection,
}: EquipmentOpcDrawerProps) {
  const { read, cards, pointForCard } = useRuntimeReadings(points);
  const [inspectMode, setInspectMode] = useState<EquipmentInspectionMode>('exterior');
  const [clipZ, setClipZ] = useState(0);
  const [rangePreset, setRangePreset] = useState<HistoryRangePreset>('2h');
  const equipMeta = equipCode ? EQUIPMENT_PRESENTATION[equipCode] : undefined;
  const scene = equipCode ? (SHARED_SCENES[equipCode] ?? equipCode) : null;
  const equipPoints = points.filter((point) => point.equipCode === scene);
  const trendCard = cards?.find((card) => card.region === 'equipment-details' && card.kind === 'trend' && card.sceneKey === scene);
  const primaryPoint = trendCard ? pointForCard(trendCard.id) : equipPoints[0];
  const history = usePointHistory(primaryPoint, rangePreset);

  useEffect(() => {
    if (!equipCode) return;
    setInspectMode('exterior');
    if (INSPECTABLE_EQUIP.has(equipCode)) {
      setClipZ(CLIP_RANGES[equipCode as InspectableEquipCode].defaultVal);
    }
  }, [equipCode]);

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
            {equipMeta?.media}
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
          {equipPoints.length === 0 && <p role="status">暂无已声明点位</p>}
          {equipPoints.map((pt) => {
            const reading = read(pt);
            return (
              <div key={pt.pointKey} className={`equip-tag-row ${reading.value === null ? 'is-fault' : ''}`}
                data-testid={pt.bindingStatus === 'bound' ? `equip-tag-${pt.tagId}` : `equip-unbound-${pt.pointKey}`}>
                <div className="equip-tag-top">
                  <span>{pt.label}{reading.mock && ' · 演示'}</span>
                  <StatusPill tone={reading.value === null ? 'negative' : 'positive'}>{reading.value === null ? reading.status : 'Good'}</StatusPill>
                </div>
                <div className="equip-tag-val"><strong>{reading.display}<small>{pt.unit}</small></strong></div>
                <div className="equip-tag-meta">
                  <span>{reading.address}</span>
                  {reading.server ? <span>{reading.server.serverName} · {reading.server.isConnected ? '在线' : '离线'}</span>
                    : pt.serverId > 0 && <span>OPC Server #{pt.serverId}</span>}
                  {reading.value !== null && <time>{reading.status}</time>}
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
            {history.values.length > 1 ? <TrendChart data={history.values} grid className="text-brand" /> : <p role="status">{history.status}</p>}
            <div className="chart-axis">
              <span>-{rangePreset}</span>
              <span>{history.source}</span>
              <span>现在</span>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
