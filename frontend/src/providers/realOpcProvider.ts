import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
} from '@microsoft/signalr';
import type {
  IDataSourceProvider,
  OpcBatchUpdate,
  OpcConnectionStateDto,
  OpcTelemetrySnapshotDto,
  TagValueDto,
} from '@/contracts/data-source.contract';
import { getCachedPlatformAccessToken, requirePlatformAccessToken, subscribePlatformSession } from './platformSession';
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
    private paused = false,
  ) {}

  resume(): void {
    this.paused = false;
    this.start();
    this.flush();
  }

  start(): void {
    if (this.paused || this.disposed || this.timer !== null) return;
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
    if (this.paused || this.disposed) return false;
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
  let stopped = false;
  let unsubscribe: (() => void) | undefined;
  let shutdown: Promise<void> | undefined;
  type Stream = ReturnType<typeof createStream>;
  let candidate: Stream | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  function createStream(paused: boolean) {
    const dispatcher = new DoubleBufferedOpcDispatcher(onBatch, 500, paused);
    const connection = new HubConnectionBuilder()
      .withUrl(getGatewayUrl() + '/hubs/opc', { accessTokenFactory: requirePlatformAccessToken })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.Warning)
      .build();

    let snapshotCount = 0;
    const subscribe = async () => {
      // OpcHub awaits SendSnapshotAsync before completing each invocation.
      // The empty greeting sent on connect alone cannot establish readiness.
      const before = snapshotCount;
      if (assetIds.length) await connection.invoke('SubscribeToAssets', assetIds);
      if (tagIds.length) await connection.invoke('SubscribeToTags', tagIds);
      const expected = Number(assetIds.length > 0) + Number(tagIds.length > 0);
      if (candidate === stream && snapshotCount - before < expected) throw new Error('未收到 OPC 订阅快照');
    };
    const stream = {
      dispatcher,
      async start() {
        await connection.start();
        if (stopped || (active !== stream && candidate !== stream)) return;
        await subscribe();
        if (connection.state !== HubConnectionState.Connected) throw new Error('OPC 订阅连接已中断');
      },
      close() {
        dispatcher.dispose();
        return connection.stop().catch(() => undefined);
      },
    };
    const isActive = () => !stopped && active === stream;
    connection.on('OnTagValuesSnapshot', (snapshot: OpcTelemetrySnapshotDto) => {
      dispatcher.pushSnapshot(snapshot);
      snapshotCount++;
    });
    connection.on('OnTagValueChanged', (value: TagValueDto) => dispatcher.pushValue(value));
    connection.on('OnTagValuesBatch', (values: TagValueDto[]) => dispatcher.pushBatch(values));
    connection.on('OnConnectionStateChanged', (state: OpcConnectionStateDto) => {
      dispatcher.pushConnectionState(state);
      if (!state.isConnected) dispatcher.flush();
    });
    connection.onreconnecting((err) => {
      if (candidate === stream) return void discardCandidate();
      if (!isActive()) return;
      dispatcher.flush();
      onTransportStatus?.('reconnecting', err?.message);
    });
    connection.onreconnected(async () => {
      if (!isActive()) return;
      try {
        await subscribe();
        if (isActive() && connection.state === HubConnectionState.Connected) onTransportStatus?.('connected');
      } catch (err) {
        if (!isActive()) return;
        onTransportStatus?.('disconnected', err instanceof Error ? err.message : String(err));
        await stop();
      }
    });
    connection.onclose((err) => {
      if (candidate === stream) return void discardCandidate();
      if (!isActive()) return;
      dispatcher.flush();
      onTransportStatus?.('disconnected', err?.message);
    });
    return stream;
  }

  let active = createStream(false);

  function discardCandidate() {
    clearTimeout(deadline);
    const pending = candidate;
    candidate = undefined;
    return pending?.close();
  }

  async function rotate() {
    void discardCandidate();
    const next = createStream(true);
    candidate = next;
    deadline = setTimeout(() => void discardCandidate(), 15_000);
    try {
      await next.start();
    } catch {
      // Leave the live stream and its normal SignalR recovery in charge.
      if (candidate === next) await discardCandidate();
      return;
    }
    if (stopped || candidate !== next) return;
    clearTimeout(deadline);
    candidate = undefined;
    const previous = active;
    active = next;
    previous.dispatcher.flush();
    next.dispatcher.resume();
    onTransportStatus?.('connected');
    await previous.close();
  }

  function stop() {
    if (shutdown) return shutdown;
    stopped = true;
    unsubscribe?.();
    signal?.removeEventListener('abort', abort);
    shutdown = Promise.all([discardCandidate(), active.close()]).then(() => undefined);
    return shutdown;
  }
  const abort = () => { void stop(); };
  signal?.addEventListener('abort', abort, { once: true });
  let token = getCachedPlatformAccessToken();
  try {
    await active.start();
    signal?.throwIfAborted();
    if (!stopped) {
      onTransportStatus?.('connected');
      const checkRenewal = (next: string | null) => {
        if (stopped || next === token) return;
        const renewed = token && next;
        token = next;
        if (renewed) void rotate();
        else if (!next) {
          onTransportStatus?.('disconnected');
          void stop();
        }
      };
      unsubscribe = subscribePlatformSession(user => checkRenewal(user?.accessToken ?? null));
      checkRenewal(getCachedPlatformAccessToken());
    }
  } catch (err) {
    onTransportStatus?.('disconnected', err instanceof Error ? err.message : String(err));
    await stop();
    throw err;
  }

  return async () => {
    await stop();
    onTransportStatus?.('disconnected');
  };
}

export const realOpcProvider: IDataSourceProvider = { subscribeOpc };
