import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
} from '@microsoft/signalr';
import type {
  AgentQaResponseDto,
  AgentRunDto,
  IDataSourceProvider,
  OpcBatchUpdate,
  OpcConnectionStateDto,
  OpcTelemetrySnapshotDto,
  TagValueDto,
  UnifiedTelemetryQueryRequestDto,
  UnifiedTelemetryQueryResponseDto,
  WarningEventDto,
} from '@/contracts/data-source.contract';

export class DoubleBufferedOpcDispatcher {
  private writeTags = new Map<number, TagValueDto>();
  private writeServers = new Map<number, OpcConnectionStateDto>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;

  constructor(
    private readonly onFlush: (batch: OpcBatchUpdate) => void,
    private readonly intervalMs = 500,
  ) {}

  start(): void {
    if (this.disposed || this.timer !== null) return;
    this.timer = setInterval(() => {
      this.flush();
    }, this.intervalMs);
  }

  pushSnapshot(snapshot: OpcTelemetrySnapshotDto): void {
    if (this.disposed) return;
    this.start();
    if (Array.isArray(snapshot.values)) {
      for (const value of snapshot.values) {
        this.writeTags.set(value.tagId, value);
      }
    }
    if (Array.isArray(snapshot.connectionStates)) {
      for (const state of snapshot.connectionStates) {
        this.writeServers.set(state.serverId, state);
      }
    }
  }

  pushValue(value: TagValueDto): void {
    if (this.disposed) return;
    this.start();
    this.writeTags.set(value.tagId, value);
  }

  pushBatch(values: TagValueDto[]): void {
    if (this.disposed || !Array.isArray(values)) return;
    this.start();
    for (const value of values) {
      this.writeTags.set(value.tagId, value);
    }
  }

  pushConnectionState(state: OpcConnectionStateDto): void {
    if (this.disposed) return;
    this.start();
    this.writeServers.set(state.serverId, state);
  }

  flush(): boolean {
    if (this.disposed) return false;
    if (this.writeTags.size === 0 && this.writeServers.size === 0) {
      return false;
    }

    const dirtyTags = Array.from(this.writeTags.values());
    const dirtyServers = Array.from(this.writeServers.values());
    this.writeTags = new Map();
    this.writeServers = new Map();

    this.onFlush({
      tags: dirtyTags,
      connectionStates: dirtyServers,
      receivedAt: Date.now(),
    });
    return true;
  }

  dispose(): void {
    this.disposed = true;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    this.writeTags.clear();
    this.writeServers.clear();
  }
}

function resolveRealApiBaseUrl(): string {
  const configured =
    import.meta.env.API_GATEWAY_URL ||
    import.meta.env.API_URL ||
    '';
  return configured.replace(/\/$/, '');
}

function getStoredAccessToken(): string {
  if (typeof window === 'undefined') return '';
  try {
    return (
      window.localStorage?.getItem('access_token') ||
      window.sessionStorage?.getItem('access_token') ||
      ''
    );
  } catch {
    return '';
  }
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const token = getStoredAccessToken();
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  const response = await fetch(url, { ...init, headers });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `HTTP ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

export async function subscribeSignalROpc(
  hubUrl: string,
  assetIds: number[],
  tagIds: number[],
  onBatch: (update: OpcBatchUpdate) => void,
  onTransportStatus?: (status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void,
  accessTokenFactory?: () => string | Promise<string>,
): Promise<() => Promise<void>> {
  const dispatcher = new DoubleBufferedOpcDispatcher(onBatch, 500);
  let stopped = false;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(
      hubUrl,
      accessTokenFactory
        ? { accessTokenFactory }
        : {},
    )
    .withAutomaticReconnect()
    .configureLogging(LogLevel.Warning)
    .build();

  const applySubscriptions = async () => {
    if (stopped || connection.state !== HubConnectionState.Connected) return;
    if (assetIds.length > 0) {
      await connection.invoke('SubscribeToAssets', assetIds);
    }
    if (tagIds.length > 0) {
      await connection.invoke('SubscribeToTags', tagIds);
    }
  };

  connection.on('OnTagValuesSnapshot', (snapshot: OpcTelemetrySnapshotDto) => {
    dispatcher.pushSnapshot(snapshot);
  });

  connection.on('OnTagValueChanged', (value: TagValueDto) => {
    dispatcher.pushValue(value);
  });

  connection.on('OnTagValuesBatch', (values: TagValueDto[]) => {
    dispatcher.pushBatch(values);
  });

  connection.on('OnConnectionStateChanged', (state: OpcConnectionStateDto) => {
    dispatcher.pushConnectionState(state);
    if (!state.isConnected) {
      dispatcher.flush();
    }
  });

  connection.onreconnecting((err) => {
    onTransportStatus?.('reconnecting', err?.message);
  });

  connection.onreconnected(async () => {
    onTransportStatus?.('connected');
    try {
      await applySubscriptions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onTransportStatus?.('disconnected', msg);
    }
  });

  connection.onclose((err) => {
    if (!stopped) {
      onTransportStatus?.('disconnected', err?.message);
    }
  });

  dispatcher.start();

  try {
    await connection.start();
    onTransportStatus?.('connected');
    await applySubscriptions();
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onTransportStatus?.('disconnected', msg);
    dispatcher.dispose();
    throw err;
  }

  return async () => {
    stopped = true;
    dispatcher.dispose();
    if (connection.state !== HubConnectionState.Disconnected) {
      await connection.stop().catch(() => undefined);
    }
    onTransportStatus?.('disconnected');
  };
}

export class RealOpcProvider implements IDataSourceProvider {
  readonly kind = 'real' as const;

  async subscribeOpc(
    assetIds: number[],
    tagIds: number[],
    onBatch: (update: OpcBatchUpdate) => void,
    onTransportStatus?: (status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void,
  ): Promise<() => Promise<void>> {
    const base = resolveRealApiBaseUrl();
    const hubUrl = base ? `${base}/hubs/opc` : '/hubs/opc';
    return subscribeSignalROpc(
      hubUrl,
      assetIds,
      tagIds,
      onBatch,
      onTransportStatus,
      () => getStoredAccessToken(),
    );
  }

  async queryHistory(
    request: UnifiedTelemetryQueryRequestDto,
  ): Promise<UnifiedTelemetryQueryResponseDto> {
    const base = resolveRealApiBaseUrl();
    const url = base ? `${base}/api/v1/opc/history/query` : '/api/v1/opc/history/query';
    return fetchJson<UnifiedTelemetryQueryResponseDto>(url, {
      method: 'POST',
      body: JSON.stringify({
        tagIds: request.tagIds,
        startTimeUtc: request.startTimeUtc,
        endTimeUtc: request.endTimeUtc,
        sourcePreference: request.sourcePreference ?? 'LivePreferred',
        samplingMode: request.samplingMode ?? 'Raw',
      }),
    });
  }

  async fetchWarnings(unitId?: string): Promise<WarningEventDto[]> {
    const base = resolveRealApiBaseUrl();
    const query = unitId ? `?unitId=${encodeURIComponent(unitId)}` : '';
    const url = `${base}/api/v1/early-warning/warnings${query}`;
    return fetchJson<WarningEventDto[]>(url);
  }

  async triggerWarning(equipCode?: string): Promise<WarningEventDto> {
    const base = resolveRealApiBaseUrl();
    return fetchJson<WarningEventDto>(`${base}/api/v1/early-warning/warnings/trigger`, {
      method: 'POST',
      body: JSON.stringify({ equipCode }),
    });
  }

  async recoverWarnings(): Promise<void> {
    const base = resolveRealApiBaseUrl();
    await fetchJson<{ ok: boolean }>(`${base}/api/v1/early-warning/warnings/recover`, {
      method: 'POST',
    });
  }

  async fetchAgentRun(
    level: 'factory' | 'plant' | 'unit',
    unitId: string,
    warningActive: boolean,
  ): Promise<AgentRunDto> {
    const base = resolveRealApiBaseUrl();
    const params = new URLSearchParams({
      level,
      unitId,
      warningActive: String(warningActive),
    });
    return fetchJson<AgentRunDto>(`${base}/api/v1/early-warning/agent/run?${params.toString()}`);
  }

  async askAgent(prompt: string, unitId: string): Promise<AgentQaResponseDto> {
    const base = resolveRealApiBaseUrl();
    return fetchJson<AgentQaResponseDto>(`${base}/api/v1/early-warning/agent/qa`, {
      method: 'POST',
      body: JSON.stringify({ prompt, unitId }),
    });
  }
}

export const realOpcProvider = new RealOpcProvider();
