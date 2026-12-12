import type { WarningEventDto } from '@/contracts/data-source.contract';
import type { GasificationUnitId } from '@/contracts/scene-controller.contract';
import { EQUIPMENT_PRESENTATION } from './points';
import { GASIFICATION_UNITS } from './components/PlantAndUnitPanels';

/** Preserve the business instance on the wire. Only the fixed model consumes presentation keys. */
export function projectModelWarnings(
  warnings: WarningEventDto[],
  models: Readonly<Record<string, string>> | undefined,
  names: Readonly<Record<string, string>> | undefined,
): WarningEventDto[] {
  if (!models) return warnings;
  const modelByScene = new Map(Object.entries(models).map(([model, scene]) => [scene, model]));
  return warnings.map((warning) => {
    const scene = warning.equipCode;
    if (!scene) return warning;
    return { ...warning, unitName: names?.[scene] ?? scene, equipCode: modelByScene.get(scene) ?? scene };
  });
}

function unitOf(warning: WarningEventDto): GasificationUnitId | undefined {
  const scene = warning.equipCode;
  if (!scene) return undefined;
  return GASIFICATION_UNITS.find((unit) => unit.id === scene)?.id ?? EQUIPMENT_PRESENTATION[scene]?.unitId;
}

export type ActiveByUnit = ReadonlyMap<GasificationUnitId, readonly WarningEventDto[]>;

export function activeHazardsByUnit(warnings: WarningEventDto[]): ActiveByUnit {
  const units = new Map<GasificationUnitId, WarningEventDto[]>();
  for (const warning of warnings) {
    if (warning.status !== 'active') continue;
    const unit = unitOf(warning);
    if (!unit) continue;
    const group = units.get(unit);
    if (group) group.push(warning);
    else units.set(unit, [warning]);
  }
  return units;
}

export function unitHazard(
  warnings: WarningEventDto[],
  unitId: GasificationUnitId,
  selectedEquipment: string | null,
): WarningEventDto | null {
  const records = warnings.filter((warning) => warning.id && unitOf(warning) === unitId &&
    (warning.status === 'active' || warning.lastTriggeredAt));
  records.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') ||
    (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0));
  return records.find((warning) => selectedEquipment && warning.equipCode === selectedEquipment)
    ?? records[0]
    ?? null;
}
