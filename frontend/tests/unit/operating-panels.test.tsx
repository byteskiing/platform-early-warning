import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { TagValueDto, WarningEventDto } from '@/contracts/data-source.contract';
import { runtimePointRows } from '@/providers/screenRuntime';
import { activeHazardsByUnit, projectModelWarnings } from '@/screens/coal-to-olefins/hazardSelection';
import { EquipmentOpcDrawer } from '@/screens/coal-to-olefins/components/EquipmentOpcDrawer';
import { LeftOperationsPanel } from '@/screens/coal-to-olefins/components/LeftOperationsPanel';
import { useEarlyWarningStore, type ScreenRuntimeState } from '@/stores/earlyWarningStore';

vi.mock('@/stores/earlyWarningStore', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/stores/earlyWarningStore')>();
  const useStore = actual.useEarlyWarningStore;
  return { ...actual, useEarlyWarningStore: Object.assign(
    (select: (state: ReturnType<typeof useStore.getState>) => unknown) => select(useStore.getState()),
    useStore,
  ) };
});

describe('Instance-scoped equipment display', () => {
  const view: ScreenRuntimeState = {
    screenId: 'site', name: '0802', activeVersion: 2, templateRevision: 'demo',
    modelScenes: { R1201: 'S0019', V1303: 'S0027' },
    sceneNames: { S0019: '一号气化炉', S0027: '高压闪蒸罐' },
    cards: [
      { id: 'gasifier-temperature', sceneKey: 'S0019', parameterKey: 'GASIFIER_TEMP', kind: 'number', region: 'unit-parameters' },
      { id: 'flash-pressure', sceneKey: 'S0027', parameterKey: 'FLASH_HP_PRESSURE', kind: 'number', region: 'equipment-details' },
    ],
    points: [
      { sceneKey: 'S0019', parameterKey: 'GASIFIER_TEMP', tagId: 728, label: '真实炉温', bindingStatus: 'bound', referenceRevision: 'a' },
      { sceneKey: 'S0027', parameterKey: 'FLASH_HP_PRESSURE', tagId: 555, label: '高压罐压力', bindingStatus: 'bound', referenceRevision: 'b' },
    ],
    issues: [],
  };

  it('keeps the original model pick while using the correct instance for the drawer and hazard', () => {
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(view);
    try {
      const drawer = (model: string) => renderToStaticMarkup(
        <EquipmentOpcDrawer equipCode={model} points={runtimePointRows(view)} onClose={() => undefined} />,
      );
      expect(drawer('R1201')).toContain('真实炉温');
      expect(drawer('R1201')).toContain('S0019 · 一号气化炉');
      expect(drawer('V1303')).toContain('高压罐压力');
      for (const model of ['V1207A', 'V1207B', 'V1210', 'V1305', 'V1309', 'R-03']) {
        expect(drawer(model)).toContain('暂无已声明点位');
      }
      const warning: WarningEventDto = {
        id: 'a', code: 'h', title: '温度高', status: 'active', unitId: '', unitName: '', equipCode: 'S0019',
        time: '', durationSec: 0, summary: '', riskStatement: '', causes: [], consequences: [], actions: [],
      };
      const projected = projectModelWarnings([warning], view.modelScenes, view.sceneNames);
      expect(activeHazardsByUnit(projected).get('gas')?.[0]).toMatchObject({ equipCode: 'R1201', unitName: '一号气化炉' });
      expect(warning.equipCode).toBe('S0019');
      expect(runtimePointRows(view)[0].equipCode).toBe('S0019');
    } finally {
      store.setRuntimeConfig(null);
    }
  });

  it('clears an open device when its unit, screen or model assignment changes', () => {
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(view);
    try {
      store.setSelectedUnit('gas');
      store.setSelectedEquipCode('R1201');
      store.setRuntimeConfig({ ...view });
      expect(useEarlyWarningStore.getState().selectedEquipCode).toBe('R1201');
      store.setSelectedUnit('flash');
      expect(useEarlyWarningStore.getState().selectedEquipCode).toBeNull();
      store.setSelectedEquipCode('V1303');
      store.setRuntimeConfig({ ...view, modelScenes: { V1303: 'S0044' } });
      expect(useEarlyWarningStore.getState().selectedEquipCode).toBeNull();
      store.setSelectedEquipCode('V1303');
      store.setRuntimeConfig({ ...view, screenId: 'other' });
      expect(useEarlyWarningStore.getState().selectedEquipCode).toBeNull();
    } finally {
      store.setRuntimeConfig(null);
      store.setSelectedUnit('gas');
    }
  });

  it('hides source timestamps on the plant load and health summaries', () => {
    const client = new QueryClient();
    const store = useEarlyWarningStore.getState();
    const timestamp = new Date().toISOString();
    const screen: ScreenRuntimeState = {
      ...view,
      cards: [
        { id: 'plant-total-load', sceneKey: 'PLANT', parameterKey: 'PLANT_TOTAL_LOAD', kind: 'number', fractionDigits: 1 },
        { id: 'plant-health-index', sceneKey: 'PLANT', parameterKey: 'PLANT_HEALTH_INDEX', kind: 'number', fractionDigits: 1 },
      ],
      points: [
        { sceneKey: 'PLANT', parameterKey: 'PLANT_TOTAL_LOAD', label: '装置负荷', unit: '%', tagId: 9101, serverId: 11, bindingStatus: 'bound', referenceRevision: 'load' },
        { sceneKey: 'PLANT', parameterKey: 'PLANT_HEALTH_INDEX', label: '装置健康指数', unit: '%', tagId: 9102, serverId: 11, bindingStatus: 'bound', referenceRevision: 'health' },
      ],
    };
    store.setRuntimeConfig(screen);
    store.applyOpcBatch({
      tags: [
        { tagId: 9101, address: 'load', value: 75, telemetrySequence: 1, quality: 'Good', statusCode: 0, sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 20 },
        { tagId: 9102, address: 'health', value: 92.8, telemetrySequence: 1, quality: 'Good', statusCode: 0, sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 20 },
      ],
      connectionStates: [{ serverId: 11, serverName: 'unit test', isConnected: true, timestamp }], receivedAt: Date.now(),
    });
    try {
      const markup = renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LeftOperationsPanel level="plant" unitTitle="气化装置" selectedUnit="gas" onSelectUnit={() => undefined}
            activeByUnit={new Map()} warnings={[]} points={runtimePointRows(screen)} />
        </QueryClientProvider>,
      );
      expect(markup).toContain('当前装置负荷');
      expect(markup).toContain('75.0');
      expect(markup).toContain('92.8');
      expect(markup).not.toContain(new Date(timestamp).toLocaleTimeString());
    } finally {
      store.setRuntimeConfig(null);
      client.clear();
    }
  });

  it('never shows gasifier readings on the flash page and keeps uncommissioned plant rows', () => {
    const client = new QueryClient();
    const store = useEarlyWarningStore.getState();
    const screen: ScreenRuntimeState = {
      ...view,
      cards: view.cards.map((card) => card.id === 'flash-pressure' ? { ...card, id: 'flash-hp-pressure' } : card),
      points: view.points.map((point) => ({ ...point, serverId: 11 })),
    };
    const timestamp = new Date().toISOString();
    store.setRuntimeConfig(screen);
    store.applyOpcBatch({
      tags: screen.points.map(({ tagId }) => ({
        tagId: tagId!, address: 'tag', value: tagId === 728 ? 1337 : 3.5, quality: 'Good', statusCode: 0,
        telemetrySequence: 1, sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 20,
      })),
      connectionStates: [{ serverId: 11, serverName: 'unit test', isConnected: true, timestamp }], receivedAt: Date.now(),
    });
    try {
      const render = (level: 'unit' | 'plant') => renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LeftOperationsPanel level={level} unitTitle="闪蒸单元总览" selectedUnit="flash" onSelectUnit={() => undefined}
            activeByUnit={new Map()} warnings={[]} points={runtimePointRows(screen)} />
        </QueryClientProvider>,
      );
      const unit = render('unit');
      expect(unit).toContain('高压闪蒸压力');
      expect(unit).toContain('aria-label="3.5"');
      expect(unit).not.toContain('氧煤比');
      expect(unit).not.toContain('is-green');
      expect(unit).not.toContain('1,337');
      expect(unit).not.toContain('偏高');
      const plant = render('plant');
      expect(plant).toContain('data-testid="plant-gsf-state"');
      expect(plant).toContain('data-testid="plant-carbon-conversion"');
      expect(plant).not.toContain('1,337');
    } finally {
      store.setRuntimeConfig(null);
      client.clear();
    }
  });
});

describe('Original gasifier temperature panel', () => {
  const client = new QueryClient();
  function render(tagId: number, value: number, quality: TagValueDto['quality'] = 'Good', connected = true, warning?: WarningEventDto): string {
    const runtime: ScreenRuntimeState = {
      screenId: 'site-screen', name: '气化装置', activeVersion: 1, templateRevision: 'template',
      cards: [{
        id: warning ? 'gasifier-oxygen-coal-ratio' : 'gasifier-temperature', region: 'unit-parameters', kind: 'number', fractionDigits: 0,
        sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP',
      }],
      points: [{
        sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP', label: '气化炉温度', unit: '°C',
        tagId, serverId: 11, bindingStatus: 'bound', referenceRevision: String(tagId),
      }],
      issues: [],
    };
    const timestamp = new Date().toISOString();
    const tag: TagValueDto = {
      tagId, address: 'test-tag', value, telemetrySequence: 1, statusCode: quality === 'Bad' ? 0x80000000 : 0, quality,
      sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 12,
    };
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(runtime);
    store.applyOpcBatch({ tags: [tag], connectionStates: [{
      serverId: 11, serverName: 'Gateway unit test', isConnected: connected, timestamp,
    }], receivedAt: Date.now() });

    return renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <LeftOperationsPanel
          level="unit" unitTitle="气化单元总览" selectedUnit="gas" onSelectUnit={() => undefined}
          activeByUnit={activeHazardsByUnit(warning ? [warning] : [])} warnings={warning ? [warning] : []} points={runtimePointRows(runtime)}
        />
      </QueryClientProvider>,
    );
  }

  it('judges the field oxygen/coal ratio from the measurement even during an active hazard', () => {
    const warning: WarningEventDto = {
      id: 'water', status: 'active', title: '灰水隐患', equipCode: 'V1403', unitId: 'water',
      unitName: '灰水', code: 'H1', severity: 'P2', time: '', durationSec: 0, summary: '',
      riskStatement: '', causes: [], consequences: [], actions: [],
    };
    expect(render(8803, 405, 'Good', true, warning)).not.toContain('偏高');
    expect(render(8804, 405, 'Good', true, { ...warning, equipCode: 'R1201' })).not.toContain('偏高');
    expect(render(8805, 413, 'Good', true, warning)).toContain('偏高');
  });

  it('scopes the green trend legend to the gasification unit', () => {
    expect(render(8701, 1337)).toContain('process-primary-chart-legend is-green');
  });
  it('renders live values from both configured Tag IDs in the same original card', () => {
    expect(render(8701, 1337)).toContain('1,337');
    const after = render(8802, 1375);
    expect(after).toContain('data-testid="gasifier-temperature"');
    expect(after).toContain('1,375');
    expect(after).toContain('煤浆浓度');
    expect(after).toContain('data-testid="scrubber-syngas-output"');
    expect(after).toContain('暂不可用');
    expect(after).not.toContain('1,337');
  });
  it('shows source quality and connection faults instead of a cached temperature', () => {
    const bad = render(8802, 1375, 'Bad');
    expect(bad).toContain('Quality Bad');
    expect(bad).not.toContain('1,375');
    const offline = render(8802, 1375, 'Good', false);
    expect(offline).toContain('OPC Server 11 disconnected');
    expect(offline).not.toContain('1,375');
  });
});

describe('Factory overview panel', () => {
  const client = new QueryClient();

  function hazard(id: string, title: string, status: WarningEventDto['status'], lastTriggeredAt?: string): WarningEventDto {
    return {
      id, code: 'GSF', title, status, unitId: '', unitName: '气化装置', equipCode: 'gasification',
      lastTriggeredAt, time: '', durationSec: 0, summary: '', riskStatement: '', causes: [], consequences: [], actions: [],
    };
  }

  function renderFactory(healthValue: number, loadValue = 78.6, warnings: WarningEventDto[] = []): string {
    const runtime: ScreenRuntimeState = {
      screenId: 'site-screen', name: '全厂总览', activeVersion: 1, templateRevision: 'template',
      cards: [
        { id: 'factory-total-load', region: 'factory-overview', kind: 'number', fractionDigits: 1, sceneKey: 'FACTORY', parameterKey: 'FACTORY_TOTAL_LOAD' },
        { id: 'factory-health-index', region: 'factory-overview', kind: 'number', fractionDigits: 1, sceneKey: 'FACTORY', parameterKey: 'FACTORY_HEALTH_INDEX' },
      ],
      points: [
        { sceneKey: 'FACTORY', parameterKey: 'FACTORY_TOTAL_LOAD', label: '全厂综合负荷', unit: '%', tagId: 3001, serverId: 11, bindingStatus: 'bound', referenceRevision: 'load' },
        { sceneKey: 'FACTORY', parameterKey: 'FACTORY_HEALTH_INDEX', label: '全厂健康指数', unit: '%', tagId: 3002, serverId: 11, bindingStatus: 'bound', referenceRevision: 'health' },
      ],
      issues: [],
    };
    const timestamp = new Date().toISOString();
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(runtime);
    store.applyOpcBatch({
      tags: [
        { tagId: 3001, address: 'load', value: loadValue, telemetrySequence: 1, statusCode: 0, quality: 'Good', sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 300 },
        { tagId: 3002, address: 'health', value: healthValue, telemetrySequence: 1, statusCode: 0, quality: 'Good', sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 300 },
      ],
      connectionStates: [{ serverId: 11, serverName: 'Factory OPC', isConnected: true, timestamp }],
      receivedAt: Date.now(),
    });
    try {
      return renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LeftOperationsPanel
            level="factory" unitTitle="工厂运行总览" selectedUnit="gas" onSelectUnit={() => undefined}
            activeByUnit={new Map()} warnings={warnings} points={runtimePointRows(runtime)}
          />
        </QueryClientProvider>,
      );
    } finally {
      store.setRuntimeConfig(null);
    }
  }

  it('renders the three-card layout with centered load pie, trend card, live badge, and 95% health threshold', () => {
    const normal = renderFactory(97.2);
    expect(normal).toContain('工厂运行总览');
    expect(normal).toContain('class="process-live"');
    expect(normal).toContain('实时');
    expect(normal).toContain('class="ew-panel factory-load-primary"');
    expect(normal).toContain('实时负荷');
    expect(normal).not.toContain('工厂实时负荷');
    expect(normal).not.toContain('稳态运行');
    expect(normal).toContain('class="ew-panel chart-panel"');
    expect(normal).toContain('工厂负荷趋势');
    expect(normal).toContain('近 24 h');
    expect(normal).toContain('<span>00:00</span><span>12:00</span><span>现在</span>');
    expect(normal).toContain('工厂健康指数');
    expect(normal).toContain('健康线 ≥ 95%');
    expect(normal).toContain('总体运行正常');
    expect(normal).toContain('5 套装置稳定在线');

    const belowThreshold = renderFactory(94.9);
    expect(belowThreshold).toContain('factory-health-summary-copy is-warning');
    expect(belowThreshold).toContain('低于健康线');
    expect(belowThreshold).toContain('5 套装置稳定在线');
    expect(belowThreshold).not.toContain('总体运行正常');
  });

  it('orders the factory hazard list with active hazards first and recovered after, excluding the rest', () => {
    const html = renderFactory(97.2, 78.6, [
      hazard('r1', '洗气塔顶水气量过高', 'recovered', '2026-12-17T16:56:00+08:00'),
      hazard('a1', '合成气品质偏离', 'active', '2026-12-17T15:00:00+08:00'),
      hazard('i1', '未触发隐患', 'inactive'),
      hazard('a2', '洗气塔塔板堵塞', 'active', '2026-12-17T17:30:00+08:00'),
      hazard('d1', '停用隐患', 'disabled'),
      hazard('r2', '气化炉负荷过高', 'recovered', '2026-12-17T11:26:00+08:00'),
    ]);
    expect(html.indexOf('洗气塔塔板堵塞')).toBeLessThan(html.indexOf('合成气品质偏离'));
    expect(html.indexOf('合成气品质偏离')).toBeLessThan(html.indexOf('洗气塔顶水气量过高'));
    expect(html.indexOf('洗气塔顶水气量过高')).toBeLessThan(html.indexOf('气化炉负荷过高'));
    expect(html).not.toContain('未触发隐患');
    expect(html).not.toContain('停用隐患');
    expect(html).toContain('最近 4 条');
  });

  it('shows every listed hazard in the scrollable list instead of a five-item window', () => {
    const html = renderFactory(97.2, 78.6, Array.from({ length: 7 }, (_, index) =>
      hazard(`a${index}`, `激活隐患${index + 1}`, 'active', `2026-12-17T1${index}:00:00+08:00`)));
    for (let index = 1; index <= 7; index += 1) {
      expect(html).toContain(`激活隐患${index}`);
    }
    expect(html).toContain('最近 7 条');
  });
});

describe('Gasification oxygen/coal ratio comparison trend', () => {
  function historyPayload(tagId: number, pairs: Array<[number, number]>) {
    return {
      resolvedSource: 'Timescale',
      resolvedProvider: 'Timescale',
      requestedStartUtc: '2026-12-21T00:00:00Z',
      requestedEndUtc: '2026-12-21T02:00:00Z',
      series: [{
        tagId,
        points: pairs.map(([timestampUnixMs, value]) => ({ timestampUnixMs, value, statusCode: 0, isGood: true })),
        coverage: { pointCount: pairs.length, isComplete: true, source: 'Timescale' },
      }],
    };
  }

  it('draws live and forecast in the shared 405-425 domain aligned by time', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    const runtime: ScreenRuntimeState = {
      screenId: 'site-screen', name: '气化装置', activeVersion: 12, templateRevision: 'template',
      cards: [
        { id: 'gasifier-oxygen-coal-ratio', region: 'unit-parameters', kind: 'number', fractionDigits: 2, sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO' },
        { id: 'gasifier-oxygen-coal-ratio-forecast', region: 'unit-parameters', kind: 'number', fractionDigits: 1, sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO_FORECAST' },
      ],
      points: [
        { sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO', label: '氧煤比', unit: 'Nm³/m³', tagId: 876, serverId: 5, bindingStatus: 'bound', referenceRevision: 'live-rev' },
        { sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO_FORECAST', label: '氧煤比预测', unit: 'Nm³/m³', tagId: 1049, serverId: 5, bindingStatus: 'bound', referenceRevision: 'forecast-rev' },
      ],
      issues: [],
    };
    client.setQueryData(
      ['early-warning-history', 'site-screen', 'S0019', 'OXYGEN_COAL_RATIO', 876, 'live-rev', '2h'],
      historyPayload(876, [[0, 412], [1_000, 413]]),
    );
    client.setQueryData(
      ['early-warning-history', 'site-screen', 'S0019', 'OXYGEN_COAL_RATIO_FORECAST', 1049, 'forecast-rev', '2h'],
      historyPayload(1049, [[0, 420], [2_000, 420]]),
    );
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(runtime);
    try {
      const markup = renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LeftOperationsPanel level="unit" unitTitle="气化单元总览" selectedUnit="gas" onSelectUnit={() => undefined}
            activeByUnit={new Map()} warnings={[]} points={runtimePointRows(runtime)} />
        </QueryClientProvider>,
      );
      expect(markup).toContain('class="trend-line" d="M0 24.8 C25 24.8 25 23.2 50 23.2"');
      expect(markup).toContain('class="trend-line trend-compare" d="M0 12 C50 12 50 12 100 12"');
    } finally {
      store.setRuntimeConfig(null);
      client.clear();
    }
  });

  it('extends the live trend with a pushed live reading inside the fixed domain', () => {
    const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity, retry: false } } });
    const runtime: ScreenRuntimeState = {
      screenId: 'site-screen', name: '气化装置', activeVersion: 12, templateRevision: 'template',
      cards: [
        { id: 'gasifier-oxygen-coal-ratio', region: 'unit-parameters', kind: 'number', fractionDigits: 2, sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO' },
        { id: 'gasifier-oxygen-coal-ratio-forecast', region: 'unit-parameters', kind: 'number', fractionDigits: 1, sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO_FORECAST' },
      ],
      points: [
        { sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO', label: '氧煤比', unit: 'Nm³/m³', tagId: 876, serverId: 5, bindingStatus: 'bound', referenceRevision: 'live-rev' },
        { sceneKey: 'S0019', parameterKey: 'OXYGEN_COAL_RATIO_FORECAST', label: '氧煤比预测', unit: 'Nm³/m³', tagId: 1049, serverId: 5, bindingStatus: 'bound', referenceRevision: 'forecast-rev' },
      ],
      issues: [],
    };
    const base = 1_700_000_000_000;
    client.setQueryData(
      ['early-warning-history', 'site-screen', 'S0019', 'OXYGEN_COAL_RATIO', 876, 'live-rev', '2h'],
      historyPayload(876, [[base, 412], [base + 1_000, 412]]),
    );
    client.setQueryData(
      ['early-warning-history', 'site-screen', 'S0019', 'OXYGEN_COAL_RATIO_FORECAST', 1049, 'forecast-rev', '2h'],
      historyPayload(1049, [[base, 420], [base + 1_000, 420]]),
    );
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(runtime);
    const timestamp = new Date(base + 2_000).toISOString();
    store.applyOpcBatch({
      tags: [
        {
          tagId: 876, address: 'OX_COAL_R1', value: 414, telemetrySequence: 2, quality: 'Good', statusCode: 0,
          sourceTimestamp: timestamp, serverTimestamp: timestamp, assetId: 285,
          source: { gatewayInstanceId: 'test', serverId: 5, address: 'OX_COAL_R1', generation: 1 },
        },
      ],
      connectionStates: [{ serverId: 5, serverName: 'DVINST', isConnected: true, timestamp }],
      receivedAt: base + 2_000,
    });
    try {
      const markup = renderToStaticMarkup(
        <QueryClientProvider client={client}>
          <LeftOperationsPanel level="unit" unitTitle="气化单元总览" selectedUnit="gas" onSelectUnit={() => undefined}
            activeByUnit={new Map()} warnings={[]} points={runtimePointRows(runtime)} />
        </QueryClientProvider>,
      );
      expect(markup).toContain('class="trend-line" d="M0 24.8 C25 24.8 25 24.8 50 24.8 C75 24.8 75 21.6 100 21.6"');
      expect(markup).toContain('class="trend-line trend-compare" d="M0 12 C25 12 25 12 50 12"');
    } finally {
      store.setRuntimeConfig(null);
      client.clear();
    }
  });
});
