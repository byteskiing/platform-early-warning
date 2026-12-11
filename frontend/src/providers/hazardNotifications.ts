import {
  HubConnectionBuilder,
  LogLevel,
  type HubConnection,
  type IRetryPolicy,
} from '@microsoft/signalr';
import type { QueryClient } from '@tanstack/react-query';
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
  return error instanceof Error && ENDED_SUBSCRIPTION_CODES.includes(error.message);
}

/**
 * Re-reads the snapshot and any history opened under the same screen version.
 * A snapshot read that is still running is cancelled so the next one starts
 * after the change; the history is a cursor chain over an older picture and
 * restarts from its first page.
 */
export function refreshHazardQueries(queryClient: QueryClient, screenId: string, version: number) {
  const list = hazardListQueryKey(screenId, version);
  // A late response of the cancelled read must never reach the view.
  void queryClient.cancelQueries({ queryKey: list }).then(() =>
    queryClient.invalidateQueries({ queryKey: list }));
  void queryClient.resetQueries({ queryKey: hazardEventsQueryKey(screenId, version) });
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
  let starting: Promise<void> | null = null;
  let restart: ReturnType<typeof setTimeout> | null = null;

  const refresh = () => refreshHazardQueries(queryClient, screenId, version);

  const subscribe = async () => {
    await connection.invoke('SubscribeScreen', screenId, version);
    onStatus?.('connected');
    // The read covers the gap between the snapshot the view already holds and this subscription.
    refresh();
  };

  const endSubscription = async () => {
    // The runtime read brings the next version or the access error; nothing is retried for this one.
    ended = true;
    onStatus?.('unauthorized');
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

  const connect = (): Promise<void> => {
    if (disposed || ended) return Promise.resolve();
    // Never two starts for one subscription.
    return starting ??= (async () => {
      onStatus?.('connecting');
      try {
        await connection.start();
        if (disposed) {
          await connection.stop().catch(() => undefined);
          return;
        }
        await subscribe();
      } catch (error) {
        if (disposed) {
          await connection.stop().catch(() => undefined);
        } else if (endedSubscription(error)) {
          await endSubscription();
        } else {
          restartLater();
        }
      } finally {
        starting = null;
      }
    })();
  };

  connection.on(HAZARDS_CHANGED_EVENT, (payload: ScreenHazardsChanged) => {
    if (disposed || payload?.screenId !== screenId || payload.version !== version) return;
    refresh();
  });
  connection.onreconnecting(() => {
    if (!disposed) onStatus?.('reconnecting');
  });
  connection.onreconnected(async () => {
    if (disposed) return;
    try {
      // Reconnect re-authorizes: subscribe again before anything is delivered.
      await subscribe();
    } catch (error) {
      if (endedSubscription(error)) await endSubscription();
      else restartLater();
    }
  });
  connection.onclose(() => {
    if (!disposed) restartLater();
  });

  void connect();

  return async () => {
    disposed = true;
    if (restart) clearTimeout(restart);
    await starting?.catch(() => undefined);
    await connection.stop().catch(() => undefined);
  };
}
