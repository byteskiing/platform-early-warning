import {
  HubConnectionBuilder,
  HubConnectionState,
  LogLevel,
  type HubConnection,
  type IRetryPolicy,
} from '@microsoft/signalr';
import type { InfiniteData, Query, QueryClient } from '@tanstack/react-query';
import { requirePlatformAccessToken } from './platformSession';
import { getGatewayUrl } from './runtimeConfig';

export const HAZARDS_HUB_PATH = '/api/v1/early-warning/hubs/hazards';
export const HAZARDS_CHANGED_EVENT = 'ScreenHazardsChanged';

export type HazardNotifyStatus = 'connecting' | 'connected' | 'reconnecting' | 'unavailable' | 'unauthorized';

export const hazardListQueryKey = (screenId: string, version: number) =>
  ['early-warning-hazards', screenId, version] as const;
export const hazardEventsQueryKey = (screenId: string, version: number) =>
  ['early-warning-hazard-events', screenId, version] as const;

interface ScreenHazardsChanged {
  screenId?: string;
  version?: number;
}

// The broker or the network may stay down for a while, so reconnecting never gives up.
const RECONNECT_DELAYS_MS = [0, 2_000, 5_000, 10_000, 30_000];
const RESTART_DELAY_MS = 30_000;

const retryPolicy: IRetryPolicy = {
  nextRetryDelayInMilliseconds: (context) => RECONNECT_DELAYS_MS[Math.min(context.previousRetryCount, RECONNECT_DELAYS_MS.length - 1)],
};

// The server answers these codes when the subscribed version or the access ended.
const ENDED_SUBSCRIPTION_CODES = ['access_denied', 'not_found', 'binding_conflict'];

function endedSubscription(error: unknown): boolean {
  // ASP.NET Core wraps HubException messages in invocation context.
  return error instanceof Error && ENDED_SUBSCRIPTION_CODES.some((code) =>
    error.message === code || error.message.endsWith(`HubException: ${code}`));
}

// Queue one trailing read per active query. A slow history must not delay the
// snapshot, and a stream of hints must never cancel a polling or notification read.
const pendingReads = new WeakSet<Query>();

function requestRead(client: QueryClient, query: Query, history: boolean) {
  if (!query.isActive() || pendingReads.has(query)) return;
  if (query.state.fetchStatus !== 'idle' && query.promise) {
    pendingReads.add(query);
    const afterRead = () => {
      pendingReads.delete(query);
      if (client.getQueryCache().get(query.queryHash) === query) requestRead(client, query, history);
    };
    void query.promise.then(afterRead, afterRead);
    return;
  }

  const { queryKey } = query;
  if (history) {
    // Retain the visible first page while rebuilding from the original cursor.
    const data = client.getQueryData<InfiniteData<unknown>>(queryKey);
    if (data && data.pages.length > 1) {
      client.setQueryData(queryKey, { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) });
    }
  }
  void client.refetchQueries({ queryKey, exact: true, type: 'active' }, { cancelRefetch: false });
}

export function refreshHazardQueries(client: QueryClient, screenId: string, version: number) {
  const cache = client.getQueryCache();
  const list = cache.find({ queryKey: hazardListQueryKey(screenId, version) });
  if (list) requestRead(client, list, false);
  for (const history of cache.findAll({ queryKey: hazardEventsQueryKey(screenId, version) })) {
    requestRead(client, history, true);
  }
}

export function buildHazardHubConnection(): HubConnection {
  return new HubConnectionBuilder()
    .withUrl(getGatewayUrl() + HAZARDS_HUB_PATH, { accessTokenFactory: requirePlatformAccessToken })
    .withAutomaticReconnect(retryPolicy)
    .configureLogging(LogLevel.Warning)
    .build();
}

export interface HazardNotificationOptions {
  screenId: string;
  version: number;
  queryClient: QueryClient;
  onStatus?: (status: HazardNotifyStatus) => void;
  /** Test seam: a stand-in for the SignalR connection. */
  buildConnection?: () => HubConnection;
}

/**
 * Keeps the cockpit subscribed to one active screen version and turns each
 * notification into a re-read. Handlers are registered before the connection
 * starts; a successful subscribe or reconnect re-reads, which covers whatever
 * changed while the channel was down. Only notifications for exactly this
 * screen and version are accepted.
 */
export function subscribeHazardNotifications({
  screenId, version, queryClient, onStatus, buildConnection = buildHazardHubConnection,
}: HazardNotificationOptions): () => Promise<void> {
  const connection = buildConnection();
  let disposed = false;
  let ended = false;
  let starting = false;
  let restart: ReturnType<typeof setTimeout> | null = null;

  const refresh = () => refreshHazardQueries(queryClient, screenId, version);

  const subscribe = async () => {
    await connection.invoke('SubscribeScreen', screenId, version);
    if (disposed || ended) return;
    onStatus?.('connected');
    // The read covers the gap between the snapshot the view already holds and this subscription.
    refresh();
  };

  const endSubscription = async () => {
    // The runtime read brings the next version or the access error; nothing is retried for this one.
    ended = true;
    onStatus?.('unauthorized');
    void queryClient.invalidateQueries({ queryKey: ['early-warning-runtime', screenId] });
    void queryClient.resetQueries({ queryKey: hazardListQueryKey(screenId, version) });
    void queryClient.resetQueries({ queryKey: hazardEventsQueryKey(screenId, version) });
    await connection.stop().catch(() => undefined);
  };

  const restartLater = () => {
    if (disposed || ended || restart) return;
    // Notifications are only a timing hint: polling keeps the view correct until the channel returns.
    onStatus?.('unavailable');
    restart = setTimeout(() => {
      restart = null;
      void connect();
    }, RESTART_DELAY_MS);
  };

  const connect = async () => {
    if (disposed || ended || starting) return;
    // An invocation can fail with a healthy transport. Automatic reconnect
    // owns the intermediate transport states and calls us when ready.
    const state = connection.state;
    if (state !== HubConnectionState.Disconnected && state !== HubConnectionState.Connected) return;
    starting = true;
    onStatus?.('connecting');
    try {
      if (state === HubConnectionState.Disconnected) await connection.start();
      if (!disposed) await subscribe();
    } catch (error) {
      if (disposed) return;
      if (endedSubscription(error)) await endSubscription();
      else restartLater();
    } finally {
      starting = false;
    }
  };

  connection.on(HAZARDS_CHANGED_EVENT, (payload: ScreenHazardsChanged) => {
    if (disposed || ended || payload?.screenId !== screenId || payload.version !== version) return;
    refresh();
  });
  connection.onreconnecting(() => {
    if (restart) clearTimeout(restart);
    restart = null;
    if (!disposed && !ended) onStatus?.('reconnecting');
  });
  connection.onreconnected(() => {
    if (restart) clearTimeout(restart);
    restart = null;
    return connect();
  });
  connection.onclose(() => {
    if (!disposed) restartLater();
  });

  void connect();

  return async () => {
    disposed = true;
    if (restart) clearTimeout(restart);
    await connection.stop().catch(() => undefined);
  };
}
