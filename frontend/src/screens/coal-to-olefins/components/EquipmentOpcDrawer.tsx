import { TrendingUp, X } from 'lucide-react';
import type { KeyPointConfig } from '../../../contracts/data-source.contract';
import { EQUIPMENT_PRESENTATION } from '../points';
import { useRuntimeReadings } from './runtimeReadings';

const SHARED_SCENES: Record<string, string> = { V1207A: 'R1201', V1207B: 'R1201', V1210: 'R1201', V1305: 'V1303', V1309: 'V1403', 'R-03': 'R-02' };

interface EquipmentOpcDrawerProps {
  equipCode: string | null;
  points?: KeyPointConfig[];
  onClose: () => void;
}

export function EquipmentOpcDrawer({
  equipCode,
  points = [],
  onClose,
}: EquipmentOpcDrawerProps) {
  const { read } = useRuntimeReadings(points);
  const equipMeta = equipCode ? EQUIPMENT_PRESENTATION[equipCode] : undefined;
  const sceneKey = equipCode ? SHARED_SCENES[equipCode] ?? equipCode : null;
  const equipPoints = points.filter((point) => point.equipCode === sceneKey);

  if (!equipCode) return null;

  return (
    <aside className="equip-drawer" data-testid="equipment-opc-drawer" aria-label={`设备点位详情 ${equipCode}`}>
      <div className="equip-drawer-head">
        <div>
          <h4>
            {equipCode} · {equipMeta?.name || '工艺设备'}
          </h4>
        </div>
        <button type="button" className="qa-close-btn" aria-label="关闭设备抽屉" onClick={onClose}>
          <X size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="equip-drawer-body">
        <div className="equip-tag-list">
          {equipPoints.length === 0 && <p role="status">暂无已声明点位</p>}
          {equipPoints.map((pt) => {
            const reading = read(pt);
            const formattedVal = reading.value === null ? '--' : reading.display;

            return (
              <div
                key={pt.pointKey}
                className="equip-tag-row"
                data-testid={`equip-tag-${pt.tagId}`}
              >
                <span className="equip-tag-label">{pt.label}{reading.mock && ' · 演示'}</span>
                <div className="equip-tag-val" title={reading.status || undefined}>
                  <strong data-testid={`equip-value-${pt.tagId}`}>
                    {formattedVal}
                  </strong>
                  <small>{pt.unit}</small>
                </div>
                <button
                  type="button"
                  className="equip-trend-button"
                  aria-label={`${pt.label}趋势（预留）`}
                  title="趋势（预留）"
                  disabled
                >
                  <TrendingUp size={14} aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>

      </div>
    </aside>
  );
}
