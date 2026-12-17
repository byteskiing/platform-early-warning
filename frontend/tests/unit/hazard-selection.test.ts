import { describe, expect, it } from 'vitest';
import type { WarningEventDto } from '@/contracts/data-source.contract';
import { gasificationHazardActive } from '@/screens/coal-to-olefins/hazardSelection';

function warning(equipCode: string | undefined, status: WarningEventDto['status']): WarningEventDto {
  return {
    id: `${equipCode ?? 'none'}-${status}`, code: 'C', title: 'T', status,
    unitId: '', unitName: '', equipCode, time: '', durationSec: 0,
    summary: '', riskStatement: '', causes: [], consequences: [], actions: [],
  };
}

describe('gasificationHazardActive', () => {
  it('opens for an active gasification plant (气化装置) hazard', () => {
    expect(gasificationHazardActive([warning('gasification', 'active')])).toBe(true);
  });

  it('opens for an active gasification unit (气化单元) hazard, including its equipment', () => {
    expect(gasificationHazardActive([warning('gas', 'active')])).toBe(true);
    expect(gasificationHazardActive([warning('R1201', 'active')])).toBe(true);
    expect(gasificationHazardActive([warning('T1301', 'active')])).toBe(true);
    expect(gasificationHazardActive([warning('V1210', 'active')])).toBe(true);
  });

  it('stays closed for hazards in units that are not connected yet', () => {
    expect(gasificationHazardActive([warning('V-01', 'active')])).toBe(false);
    expect(gasificationHazardActive([warning('M-01', 'active')])).toBe(false);
    expect(gasificationHazardActive([warning('V1303', 'active')])).toBe(false);
    expect(gasificationHazardActive([warning('R-02', 'active')])).toBe(false);
  });

  it('closes when the hazard is no longer active or none remain', () => {
    expect(gasificationHazardActive([warning('gasification', 'recovered')])).toBe(false);
    expect(gasificationHazardActive([warning('R1201', 'inactive')])).toBe(false);
    expect(gasificationHazardActive([warning('gasification', 'disabled')])).toBe(false);
    expect(gasificationHazardActive([])).toBe(false);
  });

  it('opens when a bound hazard is active alongside unconnected ones', () => {
    expect(gasificationHazardActive([warning('V-01', 'active'), warning('R1201', 'active')])).toBe(true);
  });
});
