import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AgentQaResponseDto,
  AgentRunDto,
  IDataSourceProvider,
  OpcBatchUpdate,
  OpcConnectionStateDto,
  TagValueDto,
  UnifiedTelemetryQueryRequestDto,
  UnifiedTelemetryQueryResponseDto,
  ScreenSummaryDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { CompositeDataProvider } from '@/providers/compositeDataProvider';
import { ScreensClient } from '@/providers/generated/early-warning-api-client';
import type { ScreenRuntimeState } from '@/stores/earlyWarningStore';

vi.mock('@/providers/platformSession', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/providers/platformSession')>();
  return {
    ...actual,
    // Provider tests run without a live platform session.
    requirePlatformAccessToken: vi.fn(async () => 'test-token'),
  };
});
import { DoubleBufferedOpcDispatcher } from '@/providers/realOpcProvider';
import { useEarlyWarningStore } from '@/stores/earlyWarningStore';

function makeTag(
  tagId: number,
  serverId: number,
  value: number,
  quality: TagValueDto['quality'] = 'Good',
  statusCode = 0,
): TagValueDto {
  return {
    tagId,
    address: `ns=2;s=CTO.Tag.${tagId}`,
    value,
    telemetrySequence: 1,
    source: {
      gatewayInstanceId: 'gw-test-1',
      serverId,
      address: `ns=2;s=CTO.Tag.${tagId}`,
      generation: 1,
    },
    statusCode,
    quality,
    sourceTimestamp: '2026-12-09T06:00:00.000Z',
    serverTimestamp: '2026-12-09T06:00:00.000Z',
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
  };
}

function makeServerState(
  serverId: number,
  isConnected: boolean,
  errorMessage: string | null = null,
): OpcConnectionStateDto {
  return {
    serverId,
    serverName: `CTO-OPC-Server-${serverId}`,
    isConnected,
    errorMessage,
    timestamp: '2026-12-09T06:00:00.000Z',
  };
}

function createSpyProvider(kind: 'mock' | 'real') {
  const stopFns: Array<ReturnType<typeof vi.fn<() => Promise<void>>>> = [];

  const provider: IDataSourceProvider = {
    kind,
    subscribeOpc: vi.fn(async () => {
      const stop = vi.fn(async () => undefined);
      stopFns.push(stop);
      return stop;
    }),
    queryHistory: vi.fn(async (req: UnifiedTelemetryQueryRequestDto): Promise<UnifiedTelemetryQueryResponseDto> => ({
      resolvedSource: 'LivePreferred',
      resolvedProvider: kind === 'mock' ? 'MockRingBuffer' : 'OpcUaArchive',
      requestedStartUtc: req.startTimeUtc,
      requestedEndUtc: req.endTimeUtc,
      series: [],
    })),
    fetchWarnings: vi.fn(async (): Promise<WarningEventDto[]> => []),
    triggerWarning: vi.fn(async (): Promise<WarningEventDto> => ({
      id: `${kind}-warn-1`,
      code: 'IW-001',
      severity: 'P1',
      title: `${kind}-warning`,
      status: 'active',
      unitId: 'gas',
      unitName: '气化单元',
      time: '12:00:00',
      durationSec: 10,
      summary: 'summary',
      riskStatement: 'risk',
      causes: [],
      consequences: [],
      actions: [],
    })),
    recoverWarnings: vi.fn(async () => undefined),
    fetchAgentRun: vi.fn(async (): Promise<AgentRunDto> => ({
      status: 'working',
      label: `${kind}-agent`,
      startedAt: Date.now(),
      steps: [],
    })),
    askAgent: vi.fn(async (prompt: string): Promise<AgentQaResponseDto> => ({
      answer: `${kind}:${prompt}`,
      metrics: [],
      trendBars: [],
    })),
    listScreens: vi.fn(async (): Promise<ScreenSummaryDto[]> => []),
    createScreen: vi.fn(async (): Promise<ScreenSummaryDto> => ({
      id: 'new', templateKey: 'coal-to-olefins', name: '新建', description: '', plantName: '',
      status: 'standby', zoneCount: 0, unitCount: 0, updatedAt: '',
    })),
    updateScreen: vi.fn(async (): Promise<ScreenSummaryDto> => ({
      id: 'new', templateKey: 'coal-to-olefins', name: '更新', description: '', plantName: '',
      status: 'standby', zoneCount: 0, unitCount: 0, updatedAt: '',
    })),
    deleteScreen: vi.fn(async (): Promise<void> => undefined),
  };

  return { provider, stopFns };
}

describe('DoubleBufferedOpcDispatcher', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('coalesces rapid updates within 500ms and emits only dirty entries', () => {
    const batches: OpcBatchUpdate[] = [];
    const dispatcher = new DoubleBufferedOpcDispatcher((batch) => batches.push(batch), 500);

    dispatcher.pushValue(makeTag(1001, 1, 411.0));
    dispatcher.pushValue(makeTag(1001, 1, 415.5));
    dispatcher.pushValue(makeTag(1002, 1, 1349.0));
    dispatcher.pushBatch([makeTag(1001, 1, 422.0)]);

    vi.advanceTimersByTime(499);
    expect(batches).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(batches).toHaveLength(1);
    expect(batches[0].tags).toHaveLength(2);
    const byId = new Map(batches[0].tags.map((t) => [t.tagId, t]));
    expect(byId.get(1001)?.value).toBe(422.0);
    expect(byId.get(1002)?.value).toBe(1349.0);

    // Next 500ms window with no writes emits nothing
    vi.advanceTimersByTime(500);
    expect(batches).toHaveLength(1);

    // Subsequent update emits only the newly dirtied tag
    dispatcher.pushValue(makeTag(2001, 2, 3.85));
    vi.advanceTimersByTime(500);
    expect(batches).toHaveLength(2);
    expect(batches[1].tags.map((t) => t.tagId)).toEqual([2001]);

    dispatcher.dispose();
  });
});

describe('EarlyWarningStore OPC fault isolation', () => {
  beforeEach(() => {
    useEarlyWarningStore.setState({
      tagsById: {},
      serverStatesById: {},
    });
  });

  it('waits for a new value from each affected point after server reconnection', () => {
    const store = useEarlyWarningStore.getState();
    const sibling = makeTag(20, 2, 20);
    const prior = { ...makeTag(10, 1, 10), telemetrySequence: 5 };
    store.applyOpcBatch({ tags: [prior, sibling], connectionStates: [], receivedAt: Date.now() });
    store.applyOpcBatch({ tags: [], connectionStates: [makeServerState(1, false)], receivedAt: Date.now() });
    store.applyOpcBatch({ tags: [], connectionStates: [makeServerState(1, true)], receivedAt: Date.now() });
    expect(store.resolveTagHealth(10).isHealthy).toBe(false);
    store.applyOpcBatch({ tags: [prior], connectionStates: [], receivedAt: Date.now() });
    expect(store.resolveTagHealth(10).isHealthy).toBe(false);
    expect(store.resolveTagHealth(20).isHealthy).toBe(true);
    store.applyOpcBatch({ tags: [{ ...prior, telemetrySequence: 6, value: 11 }], connectionStates: [], receivedAt: Date.now() });
    expect(store.resolveTagHealth(10)).toMatchObject({ isHealthy: true, tag: { value: 11 } });
  });

  it('rejects a late snapshot in the same gateway but accepts a restarted gateway with a new counter', () => {
    const store = useEarlyWarningStore.getState();
    const prior = makeTag(10, 1, 10);
    const cut = { ...prior, sourceInvalidated: true, telemetrySequence: 2 };
    const dispatcher = new DoubleBufferedOpcDispatcher((batch) => store.applyOpcBatch(batch));
    try {
      dispatcher.pushValue(cut);
      dispatcher.pushSnapshot({ values: [prior], generatedAt: prior.sourceTimestamp, gatewayInstanceId: 'gw-test-1', connectionStates: [] });
      dispatcher.flush();
      expect(store.resolveTagHealth(10).isHealthy).toBe(false);
      dispatcher.pushBatch([prior]);
      dispatcher.flush();
      expect(store.resolveTagHealth(10).isHealthy).toBe(false);
      dispatcher.pushValue({ ...prior, value: 15, source: { ...prior.source!, gatewayInstanceId: 'gw-test-2' } });
      dispatcher.flush();
      expect(store.resolveTagHealth(10)).toMatchObject({ isHealthy: true, tag: { value: 15 } });
    } finally {
      dispatcher.dispose();
    }
  });

  it('does not show a value from another server while the runtime binding is changing', () => {
    const store = useEarlyWarningStore.getState();
    store.applyOpcBatch({ tags: [makeTag(10, 1, 10)], connectionStates: [], receivedAt: Date.now() });
    expect(store.resolveTagHealth(10, 2).isHealthy).toBe(false);
    expect(store.resolveTagHealth(10, 1).isHealthy).toBe(true);
  });

  it('isolates Bad tag quality on tagId 1002 without affecting healthy tags on server 1 or server 2', () => {
    const store = useEarlyWarningStore.getState();
    store.applyOpcBatch({
      tags: [
        makeTag(1001, 1, 411.8, 'Good', 0),
        makeTag(1002, 1, 1348.0, 'Bad', 0x80000000),
        makeTag(2001, 2, 3.8, 'Good', 0),
      ],
      connectionStates: [
        makeServerState(1, true),
        makeServerState(2, true),
      ],
      receivedAt: Date.now(),
    });

    const health1001 = useEarlyWarningStore.getState().resolveTagHealth(1001);
    const health1002 = useEarlyWarningStore.getState().resolveTagHealth(1002);
    const health2001 = useEarlyWarningStore.getState().resolveTagHealth(2001);

    expect(health1001.isHealthy).toBe(true);
    expect(health1002.isHealthy).toBe(false);
    expect(health1002.reason).toContain('Bad');
    expect(health2001.isHealthy).toBe(true);
  });

  it('isolates serverId 1 disconnect via tag.source.serverId while keeping serverId 2 tags Good', () => {
    const store = useEarlyWarningStore.getState();
    store.applyOpcBatch({
      tags: [
        makeTag(1001, 1, 411.8, 'Good', 0),
        makeTag(1002, 1, 1348.0, 'Good', 0),
        makeTag(2001, 2, 3.8, 'Good', 0),
        // Tag whose serverId lives solely on tag.source.serverId
        makeTag(9901, 1, 10.5, 'Good', 0),
        makeTag(9902, 2, 20.5, 'Good', 0),
      ],
      connectionStates: [
        makeServerState(1, false, 'OPC Server 1 connection lost'),
        makeServerState(2, true),
      ],
      receivedAt: Date.now(),
    });

    const state = useEarlyWarningStore.getState();
    expect(state.resolveTagHealth(1001).isHealthy).toBe(false);
    expect(state.resolveTagHealth(1002).isHealthy).toBe(false);
    expect(state.resolveTagHealth(9901).isHealthy).toBe(false);
    expect(state.resolveTagHealth(9901).reason).toContain('OPC Server 1');

    expect(state.resolveTagHealth(2001).isHealthy).toBe(true);
    expect(state.resolveTagHealth(9902).isHealthy).toBe(true);
    expect(state.resolveTagHealth(2001).tag?.quality).toBe('Good');
  });
});

describe('CompositeDataProvider startup sources', () => {
  it('routes independent demo requests to the Mock Server', async () => {
    const mock = createSpyProvider('mock');
    const real = createSpyProvider('real');
    const composite = new CompositeDataProvider({ mock: mock.provider, real: real.provider, source: 'mock' });
    const stop = await composite.startOpcStream([], [42]);
    await composite.listScreens();
    await composite.refreshDemoWarnings('gas');
    await composite.loadAgentRun('plant', 'gas', false);
    expect(mock.provider.subscribeOpc).toHaveBeenCalledOnce();
    expect(mock.provider.listScreens).toHaveBeenCalledOnce();
    expect(mock.provider.fetchWarnings).toHaveBeenCalledWith('gas');
    expect(mock.provider.fetchAgentRun).toHaveBeenCalledOnce();
    expect(real.provider.subscribeOpc).not.toHaveBeenCalled();
    await stop();
  });

  it('keeps real mode isolated from the mock provider', async () => {
    const mock = createSpyProvider('mock');
    const real = createSpyProvider('real');
    const composite = new CompositeDataProvider({ mock: mock.provider, real: real.provider, source: 'real' });
    const stop = await composite.startOpcStream([], [42]);
    expect(real.provider.subscribeOpc).toHaveBeenCalledOnce();
    expect(mock.provider.subscribeOpc).not.toHaveBeenCalled();
    await stop();
    expect(real.stopFns[0]).toHaveBeenCalledOnce();
  });
});

describe('Unified runtime point resolution', () => {
  const basePoint = {
    tagId: 1002,
    pointKey: 'GASIFIER_TEMP',
    address: 'ns=2;s=demo',
    label: '气化炉温度',
    unit: '°C',
    equipCode: 'R1201',
    unitId: 'gas' as const,
    assetId: 3021,
    assetCode: 'CTO-P3-R1201',
    serverId: 1,
    nominal: 1348,
  };

  const runtime: ScreenRuntimeState = {
    screenId: 's1',
    name: '试例',
    activeVersion: 3,
    templateRevision: 'rev',
    bindingRevision: 'b1',
    cards: [
      { id: 'gasifier-temperature', region: 'unit-parameters', kind: 'number', sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP' },
      { id: 'scrubber-level', region: 'unit-parameters', kind: 'number', sceneKey: 'T1301', parameterKey: 'SCRUBBER_LEVEL' },
    ],
    points: [
      { sceneKey: 'R1201', parameterKey: 'GASIFIER_TEMP', label: '气化炉温度', unit: '°C', tagId: 4312, serverId: 7, bindingStatus: 'bound', referenceRevision: 'pt-rev-2', source: 'real' },
      { sceneKey: 'T1301', parameterKey: 'SCRUBBER_LEVEL', label: '洗涤塔液位', unit: '%', tagId: null, serverId: null, bindingStatus: 'unbound', referenceRevision: '' },
    ],
    issues: [],
  };

  it('switches a bound point onto its real tag and reports unbound rows without dropping them', async () => {
    const { runtimePointRows } = await import('@/providers/screenRuntime');
    const applied = runtimePointRows(runtime);
    expect(applied[0].tagId).toBe(4312);
    expect(applied[0].serverId).toBe(7);
    expect(applied[0].bindingStatus).toBe('bound');
    expect(applied[1].bindingStatus).toBe('unbound');
    // The row keeps its place in the layout even without a binding.
    expect(applied).toHaveLength(2);
  });

  it('drops a newly polling-only reading and keeps its subscription issue on the card', async () => {
    const { runtimePointRows } = await import('@/providers/screenRuntime');
    const { useEarlyWarningStore } = await import('@/stores/earlyWarningStore');
    const store = useEarlyWarningStore.getState();
    store.setRuntimeConfig(runtime);
    useEarlyWarningStore.setState({ tagsById: { 4312: makeTag(4312, 7, 1348) } });
    store.setRuntimeConfig({
      ...runtime, points: runtime.points.slice(1),
      issues: [{ key: 'R1201/GASIFIER_TEMP', code: 'subscription_required' }],
    });
    const state = useEarlyWarningStore.getState();
    expect(state.tagsById[4312]).toBeUndefined();
    expect(runtimePointRows(state.runtimeConfig)[0]).toMatchObject({ tagId: 0, bindingStatus: 'subscription_required' });
    store.setRuntimeConfig(null);
  });

  it('advances the runtime index and clears per-point caches when the configuration version moves', async () => {
    const { useEarlyWarningStore } = await import('@/stores/earlyWarningStore');
    useEarlyWarningStore.setState({ tagsById: { 1002: makeTag(1002, 1, 1348) } });
    useEarlyWarningStore.getState().setRuntimeConfig(runtime);
    const state = useEarlyWarningStore.getState();
    // FR-008/FR-014: a new runtime revision invalidates stale values.
    expect(state.tagsById).toEqual({});
    expect(state.pointIndex.get('r1201/GASIFIER_TEMP')?.tagId).toBe(4312);
    expect(state.pointIndex.get('r1201/GASIFIER_TEMP')?.referenceRevision).toBe('pt-rev-2');
  });

  it('queries history for one logical point with the resolved revision in real mode', async () => {
    const { useEarlyWarningStore } = await import('@/stores/earlyWarningStore');
    const { CompositeDataProvider } = await import('@/providers/compositeDataProvider');
    const real = createSpyProvider('real');
    const composite = new CompositeDataProvider({ real: real.provider });
    useEarlyWarningStore.getState().setRuntimeConfig(runtime);

    const history = vi.spyOn(ScreensClient.prototype, 'history').mockResolvedValueOnce({
      data: { series: [{ tagId: 4312, points: [{ value: 1340, statusCode: 0, timestampUnixMs: 1 }] }] },
    });
    try {
      await expect(composite.queryHistoryByPoint({
        ...basePoint, tagId: 4312, bindingStatus: 'bound', referenceRevision: 'pt-rev-2', source: 'real',
      }, '1h'))
        .resolves.toMatchObject({ series: [{ tagId: 4312, points: [{ value: 1340 }] }] });
      expect(history).toHaveBeenCalledWith('s1', expect.objectContaining({ referenceRevision: 'pt-rev-2' }), undefined);
      await expect(composite.queryHistoryByPoint({ ...basePoint, pointKey: 'SCRUBBER_LEVEL', equipCode: 'T1301' }, '1h'))
        .rejects.toThrow('尚未绑定');
    } finally {
      history.mockRestore();
    }
  });

  it('keeps healthy unchanged points, clears an old binding and separates identical mock tag IDs', () => {
    const store = useEarlyWarningStore.getState();
    const stable = { ...runtime.points[0], parameterKey: "GASIFIER_PRESSURE", tagId: 9999 };
    store.setRuntimeConfig({ ...runtime, points: [runtime.points[0], stable] });
    store.applyOpcBatch({ tags: [makeTag(4312, 7, 1315), makeTag(9999, 8, 9.8)], connectionStates: [], receivedAt: 0 });
    store.applyOpcBatch({ tags: [makeTag(4312, 7, 100)], connectionStates: [], receivedAt: 0 }, 'mock');
    expect(store.resolveTagHealth(4312).tag?.value).toBe(1315);
    expect(store.resolveTagHealth(4312, undefined, 'mock').tag?.value).toBe(100);
    const tagB = { ...runtime.points[0], tagId: 4500, referenceRevision: 'tag-b' };
    store.setRuntimeConfig({ ...runtime, points: [tagB, stable] });
    expect(store.resolveTagHealth(4312).tag).toBeUndefined();
    expect(store.resolveTagHealth(9999).tag?.value).toBe(9.8);
    expect(useEarlyWarningStore.getState().pointIndex.get("r1201/GASIFIER_TEMP")?.tagId).toBe(4500);
  });


});
