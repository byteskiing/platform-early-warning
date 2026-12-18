import type { WarningEventDto } from '@/contracts/data-source.contract';
import type { GasificationUnitId, TwinFocusLevel } from '@/contracts/scene-controller.contract';
import { EQUIPMENT_PRESENTATION } from './points';
import { GASIFICATION_UNITS } from './units';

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

export function unitOfWarning(warning: WarningEventDto): GasificationUnitId | undefined {
  const scene = warning.equipCode;
  if (!scene) return undefined;
  return GASIFICATION_UNITS.find((unit) => unit.id === scene)?.id ?? EQUIPMENT_PRESENTATION[scene]?.unitId;
}

export type ActiveByUnit = ReadonlyMap<GasificationUnitId, readonly WarningEventDto[]>;

export function activeHazardsByUnit(warnings: WarningEventDto[]): ActiveByUnit {
  const units = new Map<GasificationUnitId, WarningEventDto[]>();
  for (const warning of warnings) {
    if (warning.status !== 'active') continue;
    const unit = unitOfWarning(warning);
    if (!unit) continue;
    const group = units.get(unit);
    if (group) group.push(warning);
    else units.set(unit, [warning]);
  }
  return units;
}

/** Model key of the gasification plant (气化装置) position; the same key sceneDisplayName resolves. */
const GASIFICATION_PLANT_MODEL_KEY = 'gasification';

/**
 * The cockpit hazard rings are bound to the gasification plant (气化装置) and the
 * gasification unit (气化单元) only; the other units are not connected yet. A
 * plant-level hazard carries the fixed plant model key, while unit-level hazards
 * resolve to the gas unit through {@link unitOfWarning} (its equipment included).
 */
export function gasificationHazardActive(warnings: WarningEventDto[]): boolean {
  return warnings.some((warning) => warning.status === 'active' &&
    (warning.equipCode === GASIFICATION_PLANT_MODEL_KEY || unitOfWarning(warning) === 'gas'));
}

export function selectActiveWarning(
  warnings: WarningEventDto[],
  focusLevel: TwinFocusLevel,
  selectedUnit: GasificationUnitId,
  selectedEquipCode: string | null,
): { activeWarning: WarningEventDto | null; visibleActiveCount: number } {
  const active = warnings
    .filter((warning) => warning.status === 'active')
    .sort((a, b) => (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0));

  if (active.length === 0) {
    return { activeWarning: null, visibleActiveCount: 0 };
  }

  if (focusLevel === 'unit') {
    const matched = (selectedEquipCode && active.find((w) => w.equipCode === selectedEquipCode))
      ?? active.find((w) => unitOfWarning(w) === selectedUnit)
      ?? active[0];
    return { activeWarning: matched, visibleActiveCount: active.length };
  }

  return { activeWarning: active[0], visibleActiveCount: active.length };
}

/**
 * The factory cockpit history list orders current (active) hazards first and
 * recovered ones after, most recently triggered first inside each group.
 * Untriggered and disabled records stay out; the panel scrolls the full list.
 */
export function factoryHazardList(warnings: WarningEventDto[]): WarningEventDto[] {
  const groupRank = (warning: WarningEventDto) => (warning.status === 'active' ? 0 : 1);
  return warnings
    .filter((warning) => warning.status === 'active' || warning.status === 'recovered')
    .sort((a, b) => groupRank(a) - groupRank(b) ||
      (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0));
}

export function unitHazard(
  warnings: WarningEventDto[],
  unitId: GasificationUnitId,
  selectedEquipment: string | null,
): WarningEventDto | null {
  const records = warnings.filter((warning) => warning.id && unitOfWarning(warning) === unitId &&
    (warning.status === 'active' || warning.lastTriggeredAt));
  records.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active') ||
    (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0));
  return records.find((warning) => selectedEquipment && warning.equipCode === selectedEquipment)
    ?? records[0]
    ?? null;
}

/**
 * Top N most recently recovered hazards across the cockpit, used at the unit
 * level when no active or unit-specific hazard is selected.
 */
export function topRecoveredHazards(warnings: WarningEventDto[], limit = 5): WarningEventDto[] {
  return warnings
    .filter((warning) => warning.status === 'recovered')
    .sort((a, b) => (Date.parse(b.lastTriggeredAt ?? '') || 0) - (Date.parse(a.lastTriggeredAt ?? '') || 0))
    .slice(0, limit);
}
