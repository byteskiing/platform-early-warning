import { useMemo } from 'react';
import { TrendingUp, X } from 'lucide-react';
import type { KeyPointConfig } from '../../../contracts/data-source.contract';
import { useEarlyWarningStore } from '../../../stores/earlyWarningStore';
import { EQUIP_TO_ASSET, KEY_POINTS } from '../points';

interface EquipmentOpcDrawerProps {
  equipCode: string | null;
  onClose: () => void;
}

export function EquipmentOpcDrawer({
  equipCode,
  onClose,
}: EquipmentOpcDrawerProps) {
  const tagsById = useEarlyWarningStore((s) => s.tagsById);
  const serverStatesById = useEarlyWarningStore((s) => s.serverStatesById);
  const resolveTagHealth = useEarlyWarningStore((s) => s.resolveTagHealth);
  void tagsById;
  void serverStatesById;

  const equipMeta = equipCode ? EQUIP_TO_ASSET[equipCode] : undefined;

  const equipPoints = useMemo<KeyPointConfig[]>(() => {
    if (!equipCode) return [];
    const byEquip = KEY_POINTS.filter((pt) => pt.equipCode === equipCode);
    if (byEquip.length > 0) return byEquip;
    if (equipMeta) {
      return KEY_POINTS.filter((pt) => equipMeta.tagIds.includes(pt.tagId));
    }
    return KEY_POINTS.filter((pt) => pt.equipCode === 'R1201').slice(0, 3);
  }, [equipCode, equipMeta]);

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
          <X size={14} />
        </button>
      </div>
      <div className="equip-drawer-body">
        <div className="equip-tag-list">
          {equipPoints.map((pt) => {
            const health = resolveTagHealth(pt.tagId);
            const rawVal = health.tag?.value;
            const formattedVal =
              !health.isHealthy || rawVal === undefined || rawVal === null
                ? '--'
                : typeof rawVal === 'number'
                  ? !Number.isFinite(rawVal)
                    ? '--'
                    : Number.isInteger(rawVal)
                      ? rawVal.toLocaleString('en-US')
                      : rawVal.toFixed(2)
                  : String(rawVal);

            return (
              <div
                key={pt.tagId}
                className="equip-tag-row"
                data-testid={`equip-tag-${pt.tagId}`}
              >
                <span className="equip-tag-label">{pt.label}</span>
                <div className="equip-tag-val" title={health.reason}>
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
