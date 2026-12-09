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
  WarningEventDto,
} from '@/contracts/data-source.contract';
import { CompositeDataProvider } from '@/providers/compositeDataProvider';
import { mockDataProvider } from '@/providers/mockDataProvider';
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
      dataMode: { opc: 'mock', warning: 'mock', agent: 'mock' },
    });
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
        // Tag without static KEY_POINTS entry whose serverId lives solely on tag.source.serverId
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

describe('CompositeDataProvider independent domain routing', () => {
  it('stops the old stream and discards a late mock directory result on a full source switch', async () => {
    const mock = createSpyProvider('mock');
    const real = createSpyProvider('real');
    const composite = new CompositeDataProvider({ mock: mock.provider, real: real.provider });
    composite.setSourceMode('mock');
    await composite.startOpcStream([], [42]);

    let release!: () => void;
    const mockList = vi.spyOn(mockDataProvider, 'listScreens').mockImplementation(() => new Promise((resolve) => {
      release = () => resolve([{
        id: 'demo', templateKey: 'coal-to-olefins', name: '演示', description: '', plantName: '',
        status: 'active', zoneCount: 0, unitCount: 0, updatedAt: '',
      }]);
    }));
    try {
      const pending = composite.listScreens();
      composite.setSourceMode('real');
      release();
      await pending;
      expect(composite.getMode()).toEqual({ opc: 'real', warning: 'real', agent: 'real' });
      expect(useEarlyWarningStore.getState().screens).toEqual([]);
      expect(mock.stopFns[0]).toHaveBeenCalledOnce();
      expect(real.provider.subscribeOpc).not.toHaveBeenCalled();
    } finally {
      mockList.mockRestore();
    }
  });

  beforeEach(() => {
    useEarlyWarningStore.setState({
      dataMode: { opc: 'mock', warning: 'mock', agent: 'mock' },
    });
  });

  it('clears values from the previous source when each domain changes', () => {
    const composite = new CompositeDataProvider({
      mock: createSpyProvider('mock').provider,
      real: createSpyProvider('real').provider,
    });
    useEarlyWarningStore.setState({
      tagsById: { 1001: makeTag(1001, 1, 'Good') },
      serverStatesById: { 1: makeServerState(1, true) },
      transportStatus: 'connected',
      warnings: [{ id: 'old', status: 'active' } as any],
      activeWarning: { id: 'old', status: 'active' } as any,
      agentRun: { label: 'old' } as any,
    });

    composite.setMode({ opc: 'real', warning: 'real', agent: 'real' });

    expect(useEarlyWarningStore.getState()).toMatchObject({
      tagsById: {}, serverStatesById: {}, transportStatus: 'disconnected',
      warnings: [], activeWarning: null, agentRun: null,
    });
  });

  it('ignores a previous source response even after switching back', async () => {
    const mock = createSpyProvider('mock').provider;
    const real = createSpyProvider('real').provider;
    let resolveWarnings!: (warnings: any[]) => void;
    mock.fetchWarnings = vi.fn(() => new Promise((resolve) => { resolveWarnings = resolve; }));
    const composite = new CompositeDataProvider({ mock, real });
    const pending = composite.refreshWarnings();
    composite.setMode({ warning: 'real' });
    composite.setMode({ warning: 'mock' });
    resolveWarnings([{ id: 'old', status: 'active' }]);
    await pending;
    expect(useEarlyWarningStore.getState().warnings).toEqual([]);
  });

  it('routes opc, warning, and agent independently across mock and real modes', async () => {
    const mockSpy = createSpyProvider('mock');
    const realSpy = createSpyProvider('real');
    const composite = new CompositeDataProvider({
      mock: mockSpy.provider,
      real: realSpy.provider,
    });

    composite.setMode({ opc: 'real', warning: 'mock', agent: 'mock' });
    expect(composite.getMode()).toEqual({ opc: 'real', warning: 'mock', agent: 'mock' });

    const stop = await composite.startOpcStream([3021], [1001, 1002]);
    expect(realSpy.provider.subscribeOpc).toHaveBeenCalledTimes(1);
    expect(mockSpy.provider.subscribeOpc).not.toHaveBeenCalled();

    await composite.queryHistory([1001], '2h');
    expect(realSpy.provider.queryHistory).toHaveBeenCalledTimes(1);
    expect(mockSpy.provider.queryHistory).not.toHaveBeenCalled();

    await composite.refreshWarnings('gas');
    expect(mockSpy.provider.fetchWarnings).toHaveBeenCalledWith('gas');
    expect(realSpy.provider.fetchWarnings).not.toHaveBeenCalled();

    await composite.loadAgentRun('plant', 'gas', false);
    const qa = await composite.askAgent('为什么偏高', 'gas');
    expect(qa.answer).toBe('mock:为什么偏高');
    expect(mockSpy.provider.fetchAgentRun).toHaveBeenCalledTimes(1);
    expect(realSpy.provider.fetchAgentRun).not.toHaveBeenCalled();

    // Switch warning & agent to real independently without touching opc
    composite.setMode({ warning: 'real', agent: 'real' });
    expect(composite.getMode()).toEqual({ opc: 'real', warning: 'real', agent: 'real' });
    expect(realSpy.stopFns[0]).not.toHaveBeenCalled();

    await composite.refreshWarnings('gas');
    expect(realSpy.provider.fetchWarnings).toHaveBeenCalledTimes(1);

    const qaReal = await composite.askAgent('如何处理', 'gas');
    expect(qaReal.answer).toBe('real:如何处理');
    expect(realSpy.provider.askAgent).toHaveBeenCalledTimes(1);

    // Switch only opc back to mock -> unsubscribes real OPC stream and subscribes mock
    composite.setMode({ opc: 'mock' });
    await vi.waitFor(() => {
      expect(realSpy.stopFns[0]).toHaveBeenCalledTimes(1);
      expect(mockSpy.provider.subscribeOpc).toHaveBeenCalledTimes(1);
    });
    expect(composite.getMode()).toEqual({ opc: 'mock', warning: 'real', agent: 'real' });

    await stop();
  });
});
