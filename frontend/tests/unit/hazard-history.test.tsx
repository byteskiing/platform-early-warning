import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { WarningEventDto } from '@/contracts/data-source.contract';
import { UnitDiagnosisPanel } from '@/screens/coal-to-olefins/components/PlantAndUnitPanels';
import { unitHazard } from '@/screens/coal-to-olefins/hazardSelection';

const receivedAt = '2026-12-09T07:21:13+08:00';
const warning: WarningEventDto = {
  id: 'wash-tower-hazard', code: 'H-83', severity: 'P2', title: '洗气塔历史告警',
  status: 'inactive', unitId: '', unitName: 'T1301', equipCode: 'T1301',
  time: receivedAt, lastTriggeredAt: receivedAt, durationSec: 0, summary: '',
  riskStatement: '', causes: [], consequences: [], actions: [],
};

describe('Real hazard analysis record', () => {
  it('selects a historical hazard for the relevant unit or selected equipment', () => {
    const flash = { ...warning, id: 'flash-hazard', equipCode: 'V1303' };
    const furnace = { ...warning, id: 'furnace-hazard', equipCode: 'R1201', status: 'active' as const };
    expect(unitHazard([furnace, warning, flash], 'gas', 'T1301')).toBe(warning);
    expect(unitHazard([furnace, warning, flash], 'flash', null)).toBe(flash);
  });

  it('shows the selected real event timestamp and state, without borrowing events across screen versions', () => {
    const client = new QueryClient();
    client.setQueryData(['early-warning-hazard-events', 'screen1', 4, warning.id], {
      pages: [{ items: [{ eventId: 'event1', equipmentEventName: '洗气塔联锁状态', isActive: false, receivedAt }] }],
      pageParams: [undefined],
    });
    function render(version: number, expanded = true) {
      return renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <UnitDiagnosisPanel alertActive={false} activeWarning={warning} visibleStep={4}
            hazardEventContext={{ screenId: 'screen1', version }} showRecovered={expanded} onToggleRecovered={() => undefined} />
        </QueryClientProvider>,
      );
    }
    const record = render(4);
    expect(record).toContain(`dateTime="${receivedAt}"`);
    expect(record).toContain('洗气塔联锁状态');
    expect(record).toContain('解除');
    expect(render(5)).toContain('正在读取分析记录');
    expect(render(5)).not.toContain('洗气塔联锁状态');
    expect(render(4, false)).not.toContain('洗气塔联锁状态');
  });
});
