import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
} from '@microsoft/signalr';
import type {
  IDataSourceProvider,
  OpcBatchUpdate,
  OpcConnectionStateDto,
  OpcTelemetrySnapshotDto,
  TagValueDto,
} from '@/contracts/data-source.contract';
import { requirePlatformAccessToken } from './platformSession';
import { isOlderObservation } from './opcObservation';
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
    this.pushBatch(snapshot.values);
    if (Array.isArray(snapshot.connectionStates)) {
      for (const state of snapshot.connectionStates) {
        this.writeServers.set(state.serverId, state);
      }
    }
  }

  pushValue(value: TagValueDto): void {
    if (this.disposed) return;
    this.start();
    if (!isOlderObservation(this.writeTags.get(value.tagId), value)) this.writeTags.set(value.tagId, value);
  }

  pushBatch(values: TagValueDto[]): void {
    if (this.disposed || !Array.isArray(values)) return;
    for (const value of values) this.pushValue(value);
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

async function subscribeOpc(
  assetIds: number[],
  tagIds: number[],
  onBatch: (update: OpcBatchUpdate) => void,
  onTransportStatus?: (status: 'connected' | 'reconnecting' | 'disconnected', error?: string) => void,
  signal?: AbortSignal,
): Promise<() => Promise<void>> {
  signal?.throwIfAborted();
  const dispatcher = new DoubleBufferedOpcDispatcher(onBatch, 500);
  let stopped = false;

  const connection: HubConnection = new HubConnectionBuilder()
    .withUrl(getGatewayUrl() + '/hubs/opc', { accessTokenFactory: requirePlatformAccessToken })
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

export const realOpcProvider: IDataSourceProvider = { subscribeOpc };
