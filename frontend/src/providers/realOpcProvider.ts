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
import { platformFetch, requirePlatformAccessToken } from './platformSession';
import { getGatewayUrl } from './runtimeConfig';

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

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (!headers.has('Content-Type') && init?.body) {
    headers.set('Content-Type', 'application/json');
  }
  const response = await platformFetch(url, { ...init, headers });
  if (!response.ok) {
    const text = await response.text().catch(() => '');
    throw new Error(text || `HTTP ${response.status} ${response.statusText}`);
  }
  return (await response.json()) as T;
}

/** A one-shot, permission-checked read against the configured Equipment tag. */
export async function readConfiguredTag(tagId: number, signal: AbortSignal): Promise<TagValueDto | null> {
  signal.throwIfAborted();
  const connection = new HubConnectionBuilder()
    .withUrl(getGatewayUrl() + '/hubs/opc', { accessTokenFactory: requirePlatformAccessToken })
    .configureLogging(LogLevel.Warning)
    .build();
  const stop = () => connection.stop().catch(() => undefined);
  signal.addEventListener('abort', stop, { once: true });
  try {
    await connection.start();
    signal.throwIfAborted();
    return await connection.invoke<TagValueDto | null>('ReadConfiguredTag', tagId);
  } finally {
    signal.removeEventListener('abort', stop);
    await stop();
  }
}

export async function subscribeSignalROpc(
  hubUrl: string,
  assetIds: number[],
  tagIds: number[],
  onBatch: (update: OpcBatchUpdate) => void,
  onTransportStatus?: (status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void,
  accessTokenFactory?: () => string | Promise<string>,
  signal?: AbortSignal,
): Promise<() => Promise<void>> {
  signal?.throwIfAborted();
  const dispatcher = new DoubleBufferedOpcDispatcher(onBatch, 500);
  let stopped = false;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(
      hubUrl,
      accessTokenFactory
        ? { accessTokenFactory }
        : { withCredentials: false },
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
    dispatcher.flush();
    onTransportStatus?.('reconnecting', err?.message);
  });

  connection.onreconnected(async () => {
    try {
      await applySubscriptions();
      if (!stopped && connection.state === HubConnectionState.Connected) onTransportStatus?.('connected');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      onTransportStatus?.('disconnected', msg);
      await stop();
    }
  });

  connection.onclose((err) => {
    if (!stopped) {
      dispatcher.flush();
      onTransportStatus?.('disconnected', err?.message);
    }
  });

  let shutdown: Promise<void> | undefined;
  const stop = () => {
    stopped = true;
    dispatcher.dispose();
    return shutdown ??= connection.stop().catch(() => undefined);
  };
  const abort = () => { void stop(); };
  signal?.addEventListener('abort', abort, { once: true });
  dispatcher.start();

  try {
    await connection.start();
    signal?.throwIfAborted();
    await applySubscriptions();
    if (!stopped && connection.state === HubConnectionState.Connected) onTransportStatus?.('connected');
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    onTransportStatus?.('disconnected', msg);
    signal?.removeEventListener('abort', abort);
    await stop();
    throw err;
  }

  return async () => {
    signal?.removeEventListener('abort', abort);
    await stop();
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
    signal?: AbortSignal,
  ): Promise<() => Promise<void>> {
    const base = getGatewayUrl();
    const hubUrl = base ? `${base}/hubs/opc` : '/hubs/opc';
    return subscribeSignalROpc(
      hubUrl,
      assetIds,
      tagIds,
      onBatch,
      onTransportStatus,
      requirePlatformAccessToken,
      signal,
    );
  }

  async queryHistory(
    request: UnifiedTelemetryQueryRequestDto,
  ): Promise<UnifiedTelemetryQueryResponseDto> {
    const base = getGatewayUrl();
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

  async fetchWarnings(): Promise<WarningEventDto[]> {
    throw new Error('请通过已发布画面读取预警记录');
  }

  async triggerWarning(): Promise<WarningEventDto> { throw new Error('预警演练仅用于演示'); }
  async recoverWarnings(): Promise<void> { throw new Error('预警演练仅用于演示'); }
  async fetchAgentRun(): Promise<AgentRunDto> { throw new Error('智能体未配置'); }
  async askAgent(): Promise<AgentQaResponseDto> { throw new Error('智能体未配置'); }
}

export const realOpcProvider = new RealOpcProvider();
