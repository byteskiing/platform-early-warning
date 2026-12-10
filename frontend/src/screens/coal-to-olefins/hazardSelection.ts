import type { WarningEventDto } from '@/contracts/data-source.contract';
import type { GasificationUnitId } from '@/contracts/scene-controller.contract';
import { EQUIPMENT_PRESENTATION } from './points';
import { GASIFICATION_UNITS } from './components/PlantAndUnitPanels';

export function unitHazard(
  warnings: WarningEventDto[],
  unitId: GasificationUnitId,
  selectedEquipment: string | null,
): WarningEventDto | null {
  const records = warnings.filter((warning) => warning.id && (warning.status === 'active' || warning.lastTriggeredAt));
  records.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') ||
    (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0));
  const unitOf = (warning: WarningEventDto) => {
    const scene = warning.equipCode;
    if (!scene) return undefined;
    const namedUnit = GASIFICATION_UNITS.find((unit) => unit.id === scene);
    if (namedUnit) return namedUnit.id;
    return EQUIPMENT_PRESENTATION[scene]?.unitId;
  };
  return records.find((warning) => selectedEquipment && warning.equipCode === selectedEquipment)
    ?? records.find((warning) => unitOf(warning) === unitId)
    ?? records.find((warning) => unitOf(warning) === undefined)
    ?? null;
}
