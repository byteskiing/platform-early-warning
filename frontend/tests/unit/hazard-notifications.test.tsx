import { InfiniteQueryObserver, QueryClient, QueryObserver } from '@tanstack/react-query';
import { HubConnectionState, type HubConnection } from '@microsoft/signalr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HAZARDS_CHANGED_EVENT,
  hazardEventsQueryKey,
  hazardListQueryKey,
  subscribeHazardNotifications,
  type HazardNotifyStatus,
} from '@/providers/hazardNotifications';

type Handler = (...args: never[]) => void;

/** Records the SignalR surface the subscription uses so tests drive it by hand. */
function fakeHub(options: { startError?: Error; invokeError?: Error } = {}) {
  const handlers = new Map<string, Handler>();
  const lifecycle = { reconnecting: undefined as Handler | undefined, reconnected: undefined as Handler | undefined, close: undefined as Handler | undefined };
  let state = HubConnectionState.Disconnected;
  let starts = 0;
  let stops = 0;
  const invocations: unknown[][] = [];
  const connection = {
    on: (event: string, handler: Handler) => { handlers.set(event, handler); },
    onreconnecting: (handler: Handler) => { lifecycle.reconnecting = handler; },
    onreconnected: (handler: Handler) => { lifecycle.reconnected = handler; },
    onclose: (handler: Handler) => { lifecycle.close = handler; },
    get state() { return state; },
    start: async () => {
      starts++;
      if (state !== HubConnectionState.Disconnected) throw new Error('Already connected');
      if (options.startError) throw options.startError;
      state = HubConnectionState.Connected;
    },
    stop: async () => { state = HubConnectionState.Disconnected; stops++; },
    invoke: async (method: string, ...args: unknown[]) => {
      invocations.push([method, ...args]);
      if (options.invokeError) throw options.invokeError;
    },
  } as unknown as HubConnection;
  return {
    connection,
    invocations,
    get starts() { return starts; },
    get stops() { return stops; },
    notify: (payload: unknown) => handlers.get(HAZARDS_CHANGED_EVENT)?.(payload as never),
    reconnect: () => lifecycle.reconnected?.(),
    close: () => { state = HubConnectionState.Disconnected; lifecycle.close?.(); },
  };
}

const flush = async (rounds = 4) => {
  for (let round = 0; round < rounds; round++) await new Promise<void>((resolve) => setTimeout(resolve, 0));
};

/** Active readers for one screen version: the hazard snapshot and an opened history. */
function openReaders(list: (signal: AbortSignal) => Promise<unknown>, events: () => Promise<unknown>) {
  const client = new QueryClient();
  client.mount();
  const snapshot = new QueryObserver(client, {
    queryKey: hazardListQueryKey('screen1', 4),
    queryFn: ({ signal }) => list(signal),
    retry: false,
    gcTime: 0,
  });
  const history = new InfiniteQueryObserver(client, {
    queryKey: [...hazardEventsQueryKey('screen1', 4), 'h1'],
    queryFn: ({ pageParam }) => pageParam === undefined ? events() : Promise.resolve({ items: [], nextCursor: null }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: { nextCursor?: string | null }) => page.nextCursor ?? undefined,
    retry: false,
    gcTime: 0,
  });
  const stopSnapshot = snapshot.subscribe(() => undefined);
  const stopHistory = history.subscribe(() => undefined);
  return {
    client,
    history,
    snapshotData: () => client.getQueryData(hazardListQueryKey('screen1', 4)),
    close: () => {
      stopSnapshot();
      stopHistory();
      client.unmount();
      client.clear();
    },
  };
}

const clients: Array<() => void> = [];
afterEach(() => {
  clients.forEach((close) => close());
  clients.length = 0;
  vi.useRealTimers();
});

function readers(list: (signal: AbortSignal) => Promise<unknown>, events: () => Promise<unknown>) {
  const open = openReaders(list, events);
  clients.push(open.close);
  return open;
}

describe('Hazard live notifications', () => {
  it('subscribes to the shown version and re-reads the snapshot and the open history', async () => {
    const list = vi.fn(async () => [{ id: 'h1' }]);
    const events = vi.fn(async () => ({ items: [{ eventId: 'e1' }], nextCursor: null }));
    const views = readers(list, events);
    await flush();
    list.mockClear();
    events.mockClear();
    const hub = fakeHub();
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await flush();

    // The handler is in place before the subscription; the first read covers the gap to it.
    expect(hub.invocations).toEqual([['SubscribeScreen', 'screen1', 4]]);
    expect(list).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledTimes(1);
    expect(statuses).toEqual(['connecting', 'connected']);
    list.mockClear();
    events.mockClear();

    hub.notify({ screenId: 'screen1', version: 4 });
    await flush();
    expect(list).toHaveBeenCalledTimes(1);
    expect(events).toHaveBeenCalledTimes(1);
    expect(views.snapshotData()).toEqual([{ id: 'h1' }]);
    list.mockClear();
    events.mockClear();

    // Another screen or another version never refreshes the view that is shown.
    hub.notify({ screenId: 'screen2', version: 4 });
    hub.notify({ screenId: 'screen1', version: 5 });
    await flush();
    expect(list).not.toHaveBeenCalled();
    expect(events).not.toHaveBeenCalled();

    await stop();
    expect(hub.stops).toBe(1);
  });

  it('finishes in-flight reads and coalesces a burst into one trailing read per query', async () => {
    const gates = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
    let running: AbortSignal | undefined;
    const list = vi.fn(async (signal: AbortSignal) => {
      if (list.mock.calls.length === 2) {
        running = signal;
        await gates[0].promise;
      }
      return [{ id: list.mock.calls.length }];
    });
    const events = vi.fn(async () => {
      if (events.mock.calls.length === 2) await gates[1].promise;
      return { items: [], nextCursor: null };
    });
    const views = readers(list, events);
    await flush();
    const hub = fakeHub();
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client, buildConnection: () => hub.connection,
    });
    await flush();
    for (let n = 0; n < 10; n++) hub.notify({ screenId: 'screen1', version: 4 });
    await flush();
    expect(running?.aborted).toBe(false);
    expect(list).toHaveBeenCalledTimes(2);
    expect(events).toHaveBeenCalledTimes(2);

    gates[0].resolve();
    await flush();
    expect(list).toHaveBeenCalledTimes(3);
    expect(views.snapshotData()).toEqual([{ id: 3 }]);
    expect(events).toHaveBeenCalledTimes(2);
    gates[1].resolve();
    await flush();
    expect(events).toHaveBeenCalledTimes(3);
    await stop();
  });

  it('discards old continuation pages and reads only page one after a change', async () => {
    const events = vi.fn(async () => ({ items: ['first'], nextCursor: 'old-cursor' }));
    const views = readers(async () => [], events);
    const hub = fakeHub();
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client, buildConnection: () => hub.connection,
    });
    await flush();
    await views.history.fetchNextPage();
    expect(views.history.getCurrentResult().data?.pages).toHaveLength(2);
    events.mockClear();
    hub.notify({ screenId: 'screen1', version: 4 });
    await flush();
    expect(events).toHaveBeenCalledTimes(1);
    expect(views.history.getCurrentResult().data?.pageParams).toEqual([undefined]);
    await stop();
  });

  it('retries only SubscribeScreen when a transient failure leaves the transport connected', async () => {
    const views = readers(async () => [], async () => ({ items: [], nextCursor: null }));
    await flush();
    vi.useFakeTimers();
    const options: { invokeError?: Error } = { invokeError: new Error('Equipment unavailable') };
    const hub = fakeHub(options);
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(statuses.at(-1)).toBe('unavailable');
    delete options.invokeError;
    await vi.advanceTimersByTimeAsync(30_000);
    expect(hub.starts).toBe(1);
    expect(hub.invocations).toHaveLength(2);
    expect(statuses.at(-1)).toBe('connected');
    await stop();
  });

  it('recovers a failed resubscription without starting another connection', async () => {
    const views = readers(async () => [], async () => ({ items: [], nextCursor: null }));
    await flush();
    vi.useFakeTimers();
    const options: { invokeError?: Error } = {};
    const hub = fakeHub(options);
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client, buildConnection: () => hub.connection,
    });
    await vi.advanceTimersByTimeAsync(0);
    options.invokeError = new Error('temporarily unavailable');
    await hub.reconnect();
    delete options.invokeError;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(hub.starts).toBe(1);
    expect(hub.invocations).toHaveLength(3);
    await stop();
  });

  it('re-reads after a reconnect, which subscribes again before anything is delivered', async () => {
    const list = vi.fn(async () => [{ id: 'h1' }]);
    const views = readers(list, async () => ({ items: [], nextCursor: null }));
    await flush();
    const hub = fakeHub();
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await flush();
    list.mockClear();

    // What changed while the channel was down is covered by this read.
    await hub.reconnect();
    await flush();

    expect(hub.invocations).toEqual([['SubscribeScreen', 'screen1', 4], ['SubscribeScreen', 'screen1', 4]]);
    expect(list).toHaveBeenCalledTimes(1);
    await stop();
  });

  it.each(['binding_conflict', 'access_denied', 'not_found'])(
    'ends the subscription on %s instead of retrying it',
    async (code) => {
      const views = readers(async () => [], async () => ({ items: [], nextCursor: null }));
      await flush();
      vi.useFakeTimers();
      const hub = fakeHub({ invokeError: new Error(`An unexpected error occurred invoking 'SubscribeScreen' on the server. HubException: ${code}`) });
      const statuses: HazardNotifyStatus[] = [];
      const stop = subscribeHazardNotifications({
        screenId: 'screen1', version: 4, queryClient: views.client,
        onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
      });
      await vi.advanceTimersByTimeAsync(120_000);

      // The runtime read brings the next version or the access error; this channel stops.
      expect(statuses).toEqual(['connecting', 'unauthorized']);
      expect(hub.stops).toBe(1);
      expect(hub.starts).toBe(1);
      await stop();
    },
  );

  it('restarts later when the channel cannot start or closes, without giving up', async () => {
    const views = readers(async () => [], async () => ({ items: [], nextCursor: null }));
    await flush();
    vi.useFakeTimers();
    const hub = fakeHub({ startError: new Error('WebSocket failed to connect.') });
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await vi.advanceTimersByTimeAsync(0);

    // Polling keeps the view correct while the channel is down.
    expect(statuses).toEqual(['connecting', 'unavailable']);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(hub.starts).toBe(2);

    hub.close();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(hub.starts).toBe(3);
    await stop();
  });

  it('ignores notifications and restarts that arrive after the screen or version was switched away', async () => {
    const list = vi.fn(async () => []);
    const views = readers(list, async () => ({ items: [], nextCursor: null }));
    await flush();
    vi.useFakeTimers();
    const hub = fakeHub();
    const statuses: HazardNotifyStatus[] = [];
    const stop = subscribeHazardNotifications({
      screenId: 'screen1', version: 4, queryClient: views.client,
      onStatus: (status) => statuses.push(status), buildConnection: () => hub.connection,
    });
    await vi.advanceTimersByTimeAsync(0);
    list.mockClear();

    await stop();
    hub.notify({ screenId: 'screen1', version: 4 });
    hub.close();
    await vi.advanceTimersByTimeAsync(120_000);

    expect(list).not.toHaveBeenCalled();
    expect(hub.starts).toBe(1);
    expect(statuses).not.toContain('unavailable');
  });
});
