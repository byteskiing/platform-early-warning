import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { KeyPointConfig, TagValueDto } from '../../src/contracts/data-source.contract';
import type { useEarlyWarningStore } from '../../src/stores/earlyWarningStore';
import { EquipmentOpcDrawer } from '../../src/screens/coal-to-olefins/components/EquipmentOpcDrawer';

type StoreState = ReturnType<typeof useEarlyWarningStore.getState>;
const { resolveTagHealth } = vi.hoisted(() => ({ resolveTagHealth: vi.fn<StoreState['resolveTagHealth']>() }));

vi.mock('../../src/stores/earlyWarningStore', () => ({
  useEarlyWarningStore: (selector: (state: Pick<StoreState, 'tagsById' | 'serverStatesById' | 'resolveTagHealth'>) => unknown) =>
    selector({ tagsById: {}, serverStatesById: {}, resolveTagHealth }),
}));

const points: KeyPointConfig[] = [
  { equipCode: 'R1201', pointKey: 'TEMPERATURE', tagId: 1001, serverId: 1, bindingStatus: 'bound',
    source: 'real', label: 'Furnace temperature', address: 'test-address', unit: '°C', fractionDigits: 2 },
];

function renderDrawer(equipCode: string | null = 'R1201') {
  return renderToStaticMarkup(<EquipmentOpcDrawer equipCode={equipCode} points={points} onClose={() => {}} />);
}

function makeTag(value: TagValueDto['value']): TagValueDto {
  return {
    tagId: 1001,
    address: 'test-address',
    value,
    telemetrySequence: 1,
    quality: 'Good',
    statusCode: 0,
    sourceTimestamp: '2026-12-10T03:00:00Z',
    serverTimestamp: '2026-12-10T03:00:00Z',
    assetId: 3021,
  };
}

describe('equipment realtime parameter card', () => {
  beforeEach(() => {
    resolveTagHealth.mockReset();
    resolveTagHealth.mockReturnValue({
      isHealthy: true,
      tag: makeTag(123.45),
    });
  });

  it('only renders the selected equipment parameters, units and reserved trend icons', () => {
    const markup = renderDrawer();
    for (const point of points) {
      expect(markup).toContain(point.label);
      expect(markup).toContain(`equip-value-${point.tagId}`);
      expect(markup).not.toContain(point.address);
    }
    expect(markup.match(/class="equip-tag-row"/g)).toHaveLength(points.length);
    expect(markup.match(/class="equip-trend-button"/g)).toHaveLength(points.length);
    expect(markup.match(/disabled=""/g)).toHaveLength(points.length);
    expect(markup).toContain('123.45');
    expect(markup).toContain('关闭设备抽屉');
    expect(markup).not.toMatch(/equip-inspect|equip-trend-card|equip-range-tabs|equip-tag-meta|status-pill/);
    expect(markup).not.toMatch(/资产编码|介质:|参考|Good|Bad|OPC Server|历史趋势|进入单元三维详图/);
    expect(resolveTagHealth).toHaveBeenCalledWith(1001, 1, 'real');
  });

  it.each([
    { isHealthy: false, reason: 'No telemetry received' },
    { isHealthy: false, reason: 'Quality Bad' },
    { isHealthy: false, reason: 'Server disconnected' },
    { isHealthy: true, value: null },
    { isHealthy: true, value: undefined },
    { isHealthy: true, value: 'invalid' },
    { isHealthy: true, value: Number.NaN },
    { isHealthy: true, value: Number.POSITIVE_INFINITY },
  ])('does not present missing or invalid values as live readings (%j)', ({ isHealthy, reason, ...reading }) => {
    resolveTagHealth.mockReturnValue({
      isHealthy,
      reason,
      tag: makeTag('value' in reading ? reading.value : 123.45),
    });
    const markup = renderDrawer();
    expect(markup).toContain('>--</strong>');
    expect(markup).not.toContain('123.45');
  });

  it.each([0, 1000])('preserves valid realtime values (%s)', (value) => {
    resolveTagHealth.mockReturnValue({
      isHealthy: true,
      tag: makeTag(value),
    });
    const expected = value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    expect(renderDrawer()).toContain(`>${expected}</strong>`);
  });

  it('renders nothing when no equipment is selected', () => {
    expect(renderDrawer(null)).toBe('');
  });
});
