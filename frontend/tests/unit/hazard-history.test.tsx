import { environmentManager, focusManager, QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { WarningEventDto } from '@/contracts/data-source.contract';
import { UnitDiagnosisPanel } from '@/screens/coal-to-olefins/components/PlantAndUnitPanels';
import { Process2DMap } from '@/screens/coal-to-olefins/components/Process2DMap';
import { activeHazardsByUnit, unitHazard } from '@/screens/coal-to-olefins/hazardSelection';
import { ScreensClient, SwaggerException } from '@/providers/generated/early-warning-api-client';
import { compositeDataProvider } from '@/providers/compositeDataProvider';
import { screenWarningsQuery, useScreenWarnings } from '@/providers/useScreenWarnings';

const receivedAt = '2026-12-09T07:21:13+08:00';
const warning: WarningEventDto = {
  id: 'wash-tower-hazard', code: 'H-83', severity: 'P2', title: '洗气塔历史告警',
  status: 'inactive', unitId: '', unitName: 'T1301', equipCode: 'T1301',
  time: receivedAt, lastTriggeredAt: receivedAt, durationSec: 0, summary: '',
  riskStatement: '', causes: [], consequences: [], actions: [],
};

describe('Real hazard analysis record', () => {
  it('retains stale authorized data on temporary outages, clears after denial and supports manual reload', async () => {
    const read = vi.spyOn(ScreensClient.prototype, 'hazards')
      .mockResolvedValueOnce({ items: [{ id: 'h1', name: '洗气塔报警', sceneKey: 'T1301', status: 'active' }], issues: [] })
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockRejectedValueOnce(new SwaggerException('denied', 403, '', {}, null))
      .mockRejectedValueOnce(new TypeError('offline'));
    const client = new QueryClient();
    const watcher = new QueryObserver(client, screenWarningsQuery('screen1', 4));
    const unsubscribe = watcher.subscribe(() => undefined);
    let refresh: (() => void) | undefined;
    function WarningState() {
      const result = useScreenWarnings('screen1', 4);
      refresh = result.refresh;
      return <>{result.warnings[0]?.title} {result.issue} {result.updatedAt}</>;
    }
    const view = () => renderToStaticMarkup(<QueryClientProvider client={client}><WarningState /></QueryClientProvider>);
    try {
      await vi.waitFor(() => expect(watcher.getCurrentResult().isSuccess).toBe(true));
      expect(view()).toContain('洗气塔报警');
      refresh!();
      await vi.waitFor(() => expect(watcher.getCurrentResult().isError).toBe(true));
      expect(view()).toContain('数据已过期');
      expect(view()).toContain('洗气塔报警');
      await watcher.refetch();
      expect(view()).not.toContain('洗气塔报警');
      await watcher.refetch();
      expect(view()).not.toContain('洗气塔报警');
    } finally {
      unsubscribe();
      client.clear();
      read.mockRestore();
    }
  });

  it('polls visible screens, keeps healthy scene records after partial failure, and refreshes when visible again', async () => {
    const serverEnvironment = environmentManager.isServer();
    environmentManager.setIsServer(() => false);
    vi.useFakeTimers();
    focusManager.setFocused(true);
    const read = vi.spyOn(ScreensClient.prototype, 'hazards')
      .mockResolvedValueOnce({ items: [], issues: [] })
      .mockResolvedValueOnce({ items: [{ id: 'h1', name: '洗气塔报警', sceneKey: 'T1301', status: 'active' }],
        issues: [{ key: 'R1201', code: 'hazard_unavailable' }] })
      .mockResolvedValue({ items: [{ id: 'h1', name: '洗气塔报警', sceneKey: 'T1301', status: 'inactive' }], issues: [] });
    const client = new QueryClient();
    client.mount();
    const watcher = new QueryObserver(client, screenWarningsQuery('screen1', 4));
    const unsubscribe = watcher.subscribe(() => undefined);
    function WarningState() {
      const { warnings, issue } = useScreenWarnings('screen1', 4);
      return <>{warnings.map((warning) => warning.title).join()} {issue}</>;
    }
    try {
      await vi.advanceTimersByTimeAsync(0);
      expect(read).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(30_000);
      expect(watcher.getCurrentResult().data?.warnings[0].status).toBe('active');
      const partial = renderToStaticMarkup(<QueryClientProvider client={client}><WarningState /></QueryClientProvider>);
      expect(partial).toContain('洗气塔报警');
      expect(partial).toContain('无法读取预警记录（R1201）');
      focusManager.setFocused(false);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(read).toHaveBeenCalledTimes(2);
      focusManager.setFocused(true);
      await vi.advanceTimersByTimeAsync(0);
      expect(read).toHaveBeenCalledTimes(3);
      expect(watcher.getCurrentResult().data?.warnings[0].status).toBe('inactive');
      expect(watcher.getCurrentResult().data?.unavailableScenes).toEqual([]);
    } finally {
      unsubscribe();
      client.unmount();
      client.clear();
      read.mockRestore();
      focusManager.setFocused(undefined);
      environmentManager.setIsServer(() => serverEnvironment);
      vi.useRealTimers();
    }
  });

  it('maps real hazard timestamps to the short local clock time the mock rows show', async () => {
    const read = vi.spyOn(ScreensClient.prototype, 'hazards').mockResolvedValue({
      items: [{ id: 'h1', name: '洗气塔报警', sceneKey: 'T1301', status: 'recovered', lastTriggeredAt: receivedAt }],
      issues: [],
    });
    try {
      const { warnings } = await compositeDataProvider.readScreenWarnings('screen1', 4, new AbortController().signal);
      const local = new Date(receivedAt);
      expect(warnings[0].time).toMatch(/^\d{2}:\d{2}$/);
      expect(warnings[0].time).toBe(
        `${String(local.getHours()).padStart(2, '0')}:${String(local.getMinutes()).padStart(2, '0')}`,
      );
    } finally {
      read.mockRestore();
    }
  });

  it('marks only the unit that owns the active scene, including simultaneous and recovered hazards', () => {
    const water = { ...warning, id: 'water', status: 'active' as const, equipCode: 'V1403' };
    const flash = { ...water, id: 'flash', equipCode: 'flash' };
    const unknown = { ...water, id: 'other', equipCode: 'unmapped' };
    const warnings = [water, flash, unknown, { ...warning, status: 'recovered' as const }];
    const groups = activeHazardsByUnit(warnings);
    expect(groups.get('water')).toEqual([water]);
    expect(groups.get('flash')).toEqual([flash]);
    expect(groups.has('gas')).toBe(false);
    expect(unitHazard([water, unknown], 'gas', null)).toBeNull();
    expect(unitHazard([water], 'gas', 'V1403')).toBeNull();
    const map = renderToStaticMarkup(
      <Process2DMap focusLevel="plant" selectedUnit="gas" activeByUnit={groups}
        onSelectPlant={() => undefined} onSelectUnit={() => undefined} />,
    );
    expect(map).toContain('map-water warning');
    expect(map).toContain('map-flash warning');
    expect(map).not.toContain('map-gas warning');
  });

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
